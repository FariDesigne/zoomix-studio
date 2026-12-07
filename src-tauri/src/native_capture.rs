use base64::Engine as _;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use image::{ExtendedColorType, ImageEncoder};
use serde::{Deserialize, Serialize};
#[cfg(windows)]
use std::collections::VecDeque;
#[cfg(windows)]
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
#[cfg(windows)]
use std::sync::Condvar;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[allow(dead_code)]
static MAIN_WINDOW_HWND: AtomicIsize = AtomicIsize::new(0);

#[allow(dead_code)]
pub fn set_main_hwnd(raw: isize) {
    MAIN_WINDOW_HWND.store(raw, Ordering::SeqCst);
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopCaptureSourceDto {
    pub id: String,
    pub name: String,
    pub display_id: String,
    pub is_screen: bool,
    pub width: u32,
    pub height: u32,
    pub thumbnail_data_url: String,
    pub app_icon_data_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartNativeCaptureOptions {
    pub source_id: String,
    pub is_screen: bool,
    pub fps: u32,
    pub quality: String,
    pub include_cursor: bool,
    pub include_system_audio: bool,
    #[serde(default)]
    pub include_mic_audio: bool,
    pub include_window_popups: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeCaptureInfo {
    pub width: u32,
    pub height: u32,
    pub pixel_format: String,
    pub has_system_audio: bool,
    pub has_mic_audio: bool,
    pub direct_to_disk: bool,
    pub is_screen: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeRecordingResult {
    pub file_path: String,
    pub stream_url: String,
    pub width: u32,
    pub height: u32,
    pub duration_sec: f64,
    pub has_audio: bool,
    pub first_video_ts_us: u64,
}

#[allow(dead_code)]
#[derive(Default)]
struct FrameSlot {
    seq: u64,
    width: u32,
    height: u32,
    timestamp_us: u64,
    pixel_format: u8, // 0 = RGBA, 1 = BGRA
    closed: bool,
    packet: Vec<u8>,
}

#[allow(dead_code)]
#[inline]
fn write_frame_header(
    buf: &mut [u8],
    seq: u32,
    width: u32,
    height: u32,
    ts_us: u64,
    fmt: u8,
    flags: u8,
) {
    buf[0..4].copy_from_slice(&seq.to_le_bytes());
    buf[4..8].copy_from_slice(&width.to_le_bytes());
    buf[8..12].copy_from_slice(&height.to_le_bytes());
    buf[12..20].copy_from_slice(&ts_us.to_le_bytes());
    buf[20] = fmt;
    buf[21] = flags;
    buf[22] = 0;
    buf[23] = 0;
}

#[allow(dead_code)]
#[derive(Default)]
struct AudioSlot {
    sample_rate: u32,
    channels: u32,
    chunk_start_ts_us: u64,
    has_start_ts: bool,
    last_end_ts_us: Option<u64>,
    samples: Vec<f32>,
}

#[derive(Default, Clone, Copy)]
struct CaptureBounds {
    active: bool,
    origin_x: f64,
    origin_y: f64,
    width: f64,
    height: f64,
}

struct SessionTiming {
    started_at: Instant,
    paused_accum_ns: u128,
    pause_started: Option<Instant>,
}

impl SessionTiming {
    fn new() -> Self {
        Self {
            started_at: Instant::now(),
            paused_accum_ns: 0,
            pause_started: None,
        }
    }

    fn set_paused(&mut self, paused: bool) {
        if paused {
            if self.pause_started.is_none() {
                self.pause_started = Some(Instant::now());
            }
        } else if let Some(p_start) = self.pause_started.take() {
            self.paused_accum_ns = self.paused_accum_ns.saturating_add(p_start.elapsed().as_nanos());
        }
    }

    fn elapsed_active_us(&self) -> u64 {
        let mut total_paused = self.paused_accum_ns;
        if let Some(p_start) = self.pause_started {
            total_paused = total_paused.saturating_add(p_start.elapsed().as_nanos());
        }
        let raw_ns = self.started_at.elapsed().as_nanos();
        (raw_ns.saturating_sub(total_paused) / 1_000) as u64
    }
}

#[cfg(windows)]
#[derive(Debug, Clone)]
struct FinishedTempRecording {
    file_path: PathBuf,
    width: u32,
    height: u32,
    duration_sec: f64,
    has_audio: bool,
    first_video_ts_us: u64,
}

#[cfg(windows)]
type WinCaptureControl = windows_capture::capture::CaptureControl<
    win_impl::WinCaptureHandler,
    Box<dyn std::error::Error + Send + Sync>,
>;

struct ActiveSessionHandles {
    stop_flag: Arc<AtomicBool>,
    #[cfg(windows)]
    win_control: Option<WinCaptureControl>,
    #[cfg(windows)]
    raw_notify: Arc<Condvar>,
    #[cfg(windows)]
    encoder_join: Option<std::thread::JoinHandle<Result<Option<FinishedTempRecording>, String>>>,
}

#[derive(Clone)]
pub struct NativeCaptureState {
    frame_slot: Arc<Mutex<FrameSlot>>,
    audio_slot: Arc<Mutex<AudioSlot>>,
    bounds: Arc<Mutex<CaptureBounds>>,
    timing: Arc<Mutex<Option<SessionTiming>>>,
    paused: Arc<AtomicBool>,
    handles: Arc<Mutex<Option<ActiveSessionHandles>>>,
}

impl Default for NativeCaptureState {
    fn default() -> Self {
        Self {
            frame_slot: Arc::new(Mutex::new(FrameSlot::default())),
            audio_slot: Arc::new(Mutex::new(AudioSlot::default())),
            bounds: Arc::new(Mutex::new(CaptureBounds::default())),
            timing: Arc::new(Mutex::new(None)),
            paused: Arc::new(AtomicBool::new(false)),
            handles: Arc::new(Mutex::new(None)),
        }
    }
}

impl NativeCaptureState {
    pub fn active_bounds(&self) -> Option<(f64, f64, f64, f64)> {
        let g = self.bounds.lock().unwrap_or_else(|e| e.into_inner());
        if g.active && g.width > 1.0 && g.height > 1.0 {
            Some((g.origin_x, g.origin_y, g.width, g.height))
        } else {
            None
        }
    }

    pub fn elapsed_active_us(&self) -> Option<u64> {
        let g = self.timing.lock().unwrap_or_else(|e| e.into_inner());
        g.as_ref().map(|t| t.elapsed_active_us())
    }

    pub fn stop(&self) {
        let _ = self.stop_internal(false);
    }

    pub fn stop_and_finish(&self) -> Result<Option<NativeRecordingResult>, String> {
        self.stop_internal(true)
    }

    fn stop_internal(&self, keep_output: bool) -> Result<Option<NativeRecordingResult>, String> {
        let taken = {
            let mut g = self.handles.lock().unwrap_or_else(|e| e.into_inner());
            g.take()
        };
        #[cfg(windows)]
        let mut finished: Option<FinishedTempRecording> = None;
        #[cfg(windows)]
        let mut encode_err: Option<String> = None;

        #[allow(unused_mut)]
        if let Some(mut h) = taken {
            h.stop_flag.store(true, Ordering::SeqCst);
            #[cfg(windows)]
            {
                h.raw_notify.notify_all();
                if let Some(ctrl) = h.win_control.take() {
                    let _ = ctrl.stop();
                }
                if let Some(join) = h.encoder_join.take() {
                    match join.join() {
                        Ok(Ok(res_opt)) => {
                            finished = res_opt;
                        }
                        Ok(Err(err)) => {
                            encode_err = Some(err);
                        }
                        Err(_) => {
                            encode_err = Some("Encoder thread panicked".to_string());
                        }
                    }
                }
            }
        }

        self.paused.store(false, Ordering::SeqCst);
        {
            let mut b = self.bounds.lock().unwrap_or_else(|e| e.into_inner());
            b.active = false;
        }
        {
            let mut t = self.timing.lock().unwrap_or_else(|e| e.into_inner());
            *t = None;
        }

        #[cfg(windows)]
        {
            if let Some(done) = finished {
                if !keep_output {
                    let _ = std::fs::remove_file(&done.file_path);
                    return Ok(None);
                }
                let stream_url = crate::local_media_server::register_recording_file(done.file_path.clone())?;
                return Ok(Some(NativeRecordingResult {
                    file_path: done.file_path.to_string_lossy().to_string(),
                    stream_url,
                    width: done.width,
                    height: done.height,
                    duration_sec: done.duration_sec,
                    has_audio: done.has_audio,
                    first_video_ts_us: done.first_video_ts_us,
                }));
            }
            if let Some(err) = encode_err {
                if keep_output {
                    return Err(err);
                }
            }
            Ok(None)
        }

        #[cfg(not(windows))]
        {
            let _ = keep_output;
            Ok(None)
        }
    }

    pub fn set_paused(&self, is_paused: bool) {
        self.paused.store(is_paused, Ordering::SeqCst);
        let mut t = self.timing.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(ref mut tm) = *t {
            tm.set_paused(is_paused);
        }
    }

    pub fn poll_frame(&self, last_seq: u32) -> Vec<u8> {
        let mut slot = self.frame_slot.lock().unwrap_or_else(|e| e.into_inner());
        if slot.closed {
            let mut out = vec![0u8; 24];
            write_frame_header(
                &mut out,
                slot.seq.max(last_seq as u64 + 1) as u32,
                slot.width,
                slot.height,
                slot.timestamp_us,
                slot.pixel_format,
                1, // bit 0 = closed
            );
            return out;
        }
        if self.paused.load(Ordering::SeqCst)
            || slot.packet.len() <= 24
            || slot.seq <= (last_seq as u64)
        {
            return Vec::new();
        }
        std::mem::take(&mut slot.packet)
    }

    pub fn poll_audio(&self) -> Vec<u8> {
        let mut audio = self.audio_slot.lock().unwrap_or_else(|e| e.into_inner());
        if audio.samples.is_empty() || audio.sample_rate == 0 || audio.channels == 0 {
            return Vec::new();
        }
        let sr = audio.sample_rate;
        let ch = audio.channels;
        let start_ts_us = audio.chunk_start_ts_us;
        audio.has_start_ts = false;
        let samples = std::mem::take(&mut audio.samples);
        drop(audio);

        let mut out = Vec::with_capacity(16 + samples.len() * 4);
        out.extend_from_slice(&sr.to_le_bytes());
        out.extend_from_slice(&ch.to_le_bytes());
        out.extend_from_slice(&start_ts_us.to_le_bytes());
        for s in samples {
            out.extend_from_slice(&s.to_le_bytes());
        }
        out
    }
}

fn compute_target_dimensions(src_w: u32, src_h: u32, quality: &str) -> (u32, u32) {
    let sw = src_w.max(2);
    let sh = src_h.max(2);
    let (mut w, mut h) = if quality == "excellent" {
        (sw, sh)
    } else {
        let portrait = sh > sw;
        let (cap_w, cap_h) = if quality == "good" {
            if portrait { (1080u32, 1920u32) } else { (1920u32, 1080u32) }
        } else {
            if portrait { (900u32, 1600u32) } else { (1600u32, 900u32) }
        };
        let scale = (cap_w as f64 / sw as f64)
            .min(cap_h as f64 / sh as f64)
            .min(1.0);
        (
            ((sw as f64 * scale).round() as u32).max(2),
            ((sh as f64 * scale).round() as u32).max(2),
        )
    };
    w = (w & !1).max(2);
    h = (h & !1).max(2);
    (w, h)
}

#[allow(dead_code)]
fn compute_raw_recording_bitrate(width: u32, height: u32, fps: u32, quality: &str) -> u32 {
    let pixels = (width.max(320) as f64) * (height.max(240) as f64);
    let ref_1080p = (1920 * 1080) as f64;
    let area_factor = (pixels / ref_1080p).powf(0.68);
    let fps_factor = if fps >= 120 {
        1.95
    } else if fps >= 60 {
        1.42
    } else {
        1.0
    };
    let quality_factor = match quality {
        "excellent" => 1.18,
        "good" => 1.0,
        _ => 0.85,
    };
    // Base 26 Mbps for 1080p30 -> >= 20 Mbps at 1080p and >= 50 Mbps at 4K
    let raw = 26_000_000.0 * area_factor * fps_factor * quality_factor;
    raw.clamp(14_000_000.0, 110_000_000.0).round() as u32
}

fn encode_rgb_to_jpeg_data_url(rgb: &[u8], w: u32, h: u32) -> String {
    if w == 0 || h == 0 || rgb.len() < (w as usize) * (h as usize) * 3 {
        return String::new();
    }
    let mut jpeg_bytes: Vec<u8> = Vec::with_capacity(16 * 1024);
    let enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg_bytes, 78);
    if enc
        .write_image(rgb, w, h, ExtendedColorType::Rgb8)
        .is_err()
    {
        return String::new();
    }
    format!(
        "data:image/jpeg;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(&jpeg_bytes)
    )
}

#[allow(dead_code)]
fn start_system_audio_loopback(
    audio_slot: Arc<Mutex<AudioSlot>>,
    timing: Arc<Mutex<Option<SessionTiming>>>,
    paused: Arc<AtomicBool>,
    stop_flag: Arc<AtomicBool>,
) -> bool {
    let host = cpal::default_host();
    let Some(output_dev) = host.default_output_device() else {
        return false;
    };
    let Ok(supported_cfg) = output_dev.default_output_config() else {
        return false;
    };

    let sample_rate = supported_cfg.sample_rate().0.max(8000);
    let channels = supported_cfg.channels().max(1) as u32;
    let sample_format = supported_cfg.sample_format();
    let stream_cfg: cpal::StreamConfig = supported_cfg.into();

    {
        let mut g = audio_slot.lock().unwrap_or_else(|e| e.into_inner());
        g.sample_rate = sample_rate;
        g.channels = channels;
        g.chunk_start_ts_us = 0;
        g.has_start_ts = false;
        g.last_end_ts_us = None;
        g.samples.clear();
    }

    let (ready_tx, ready_rx) = std::sync::mpsc::channel::<bool>();

    fn push_audio_samples(
        dst: &Arc<Mutex<AudioSlot>>,
        timing: &Arc<Mutex<Option<SessionTiming>>>,
        paused: &AtomicBool,
        max_samples: usize,
        sample_rate: u32,
        channels: u32,
        chunk: &[f32],
    ) {
        if paused.load(Ordering::Relaxed) || chunk.is_empty() {
            return;
        }
        let now_us = {
            let t = timing.lock().unwrap_or_else(|e| e.into_inner());
            match *t {
                Some(ref tm) => tm.elapsed_active_us(),
                None => 0,
            }
        };
        let ch_usize = (channels as usize).max(1);
        let frames = (chunk.len() / ch_usize) as u64;
        let dur_us = (frames.saturating_mul(1_000_000)) / (sample_rate as u64).max(1);
        let cb_start_us = now_us.saturating_sub(dur_us);

        let mut g = dst.lock().unwrap_or_else(|e| e.into_inner());
        let effective_start_us = if let Some(prev_end) = g.last_end_ts_us {
            if cb_start_us > prev_end.saturating_add(45_000) {
                cb_start_us
            } else {
                prev_end
            }
        } else {
            cb_start_us
        };
        let effective_end_us = effective_start_us.saturating_add(dur_us);

        if g.samples.is_empty() || !g.has_start_ts {
            g.chunk_start_ts_us = effective_start_us;
            g.has_start_ts = true;
        } else {
            let prev_end = g.last_end_ts_us.unwrap_or(effective_start_us);
            if effective_start_us > prev_end.saturating_add(45_000) {
                let gap_us = effective_start_us.saturating_sub(prev_end);
                let gap_frames = ((gap_us.saturating_mul(sample_rate as u64)) / 1_000_000) as usize;
                let gap_samples = gap_frames.saturating_mul(ch_usize);
                if gap_samples > 0 && g.samples.len() + gap_samples <= max_samples {
                    let new_len = g.samples.len() + gap_samples;
                    g.samples.resize(new_len, 0.0);
                }
            }
        }
        g.last_end_ts_us = Some(effective_end_us);

        if g.samples.len() + chunk.len() > max_samples {
            let overflow = (g.samples.len() + chunk.len()) - max_samples;
            let overflow_frames = (overflow + ch_usize - 1) / ch_usize;
            let drain_n = overflow_frames.saturating_mul(ch_usize).min(g.samples.len());
            g.samples.drain(..drain_n);
            let drained_frames = (drain_n / ch_usize) as u64;
            let drained_us =
                (drained_frames.saturating_mul(1_000_000)) / (sample_rate as u64).max(1);
            g.chunk_start_ts_us = g.chunk_start_ts_us.saturating_add(drained_us);
        }
        g.samples.extend_from_slice(chunk);
    }

    std::thread::spawn(move || {
        let max_samples = (sample_rate as usize) * (channels as usize) * 2;
        let err_fn = |_err: cpal::StreamError| {};
        let audio_slot_cb = audio_slot.clone();
        let timing_cb = timing.clone();
        let paused_cb = paused.clone();

        let stream_res = match sample_format {
            cpal::SampleFormat::F32 => output_dev.build_input_stream(
                &stream_cfg,
                move |data: &[f32], _: &cpal::InputCallbackInfo| {
                    push_audio_samples(
                        &audio_slot_cb,
                        &timing_cb,
                        &paused_cb,
                        max_samples,
                        sample_rate,
                        channels,
                        data,
                    );
                },
                err_fn,
                None,
            ),
            cpal::SampleFormat::I16 => output_dev.build_input_stream(
                &stream_cfg,
                move |data: &[i16], _: &cpal::InputCallbackInfo| {
                    let converted: Vec<f32> = data.iter().map(|&s| (s as f32) / 32768.0).collect();
                    push_audio_samples(
                        &audio_slot_cb,
                        &timing_cb,
                        &paused_cb,
                        max_samples,
                        sample_rate,
                        channels,
                        &converted,
                    );
                },
                err_fn,
                None,
            ),
            cpal::SampleFormat::I32 => output_dev.build_input_stream(
                &stream_cfg,
                move |data: &[i32], _: &cpal::InputCallbackInfo| {
                    let converted: Vec<f32> =
                        data.iter().map(|&s| (s as f32) / 2_147_483_648.0).collect();
                    push_audio_samples(
                        &audio_slot_cb,
                        &timing_cb,
                        &paused_cb,
                        max_samples,
                        sample_rate,
                        channels,
                        &converted,
                    );
                },
                err_fn,
                None,
            ),
            cpal::SampleFormat::U16 => output_dev.build_input_stream(
                &stream_cfg,
                move |data: &[u16], _: &cpal::InputCallbackInfo| {
                    let converted: Vec<f32> =
                        data.iter().map(|&s| ((s as f32) - 32768.0) / 32768.0).collect();
                    push_audio_samples(
                        &audio_slot_cb,
                        &timing_cb,
                        &paused_cb,
                        max_samples,
                        sample_rate,
                        channels,
                        &converted,
                    );
                },
                err_fn,
                None,
            ),
            _ => {
                let _ = ready_tx.send(false);
                return;
            }
        };

        let Ok(stream) = stream_res else {
            let _ = ready_tx.send(false);
            return;
        };

        if stream.play().is_err() {
            let _ = ready_tx.send(false);
            return;
        }

        let _ = ready_tx.send(true);

        while !stop_flag.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(20));
        }

        drop(stream);
    });

    ready_rx.recv_timeout(Duration::from_millis(600)).unwrap_or(false)
}

#[cfg(windows)]
mod win_impl {
    use super::*;
    use crate::mf_recorder::MfMp4Encoder;
    use std::sync::OnceLock;
    use windows_capture::capture::{Context, GraphicsCaptureApiHandler};
    use windows_capture::frame::Frame;
    use windows_capture::graphics_capture_api::InternalCaptureControl;
    use windows_capture::monitor::Monitor;
    use windows_capture::settings::{
        ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings,
        MinimumUpdateIntervalSettings, SecondaryWindowSettings, Settings,
    };
    use windows_capture::window::Window;
    use windows_sys::Win32::Foundation::{HWND, RECT};
    use windows_sys::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, GetMonitorInfoW, ReleaseDC, SelectObject, SetStretchBltMode, StretchBlt,
        BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HALFTONE, HBITMAP, HGDIOBJ,
        HMONITOR, MONITORINFO, RGBQUAD, SRCCOPY,
    };
    use windows_sys::Win32::Storage::Xps::PrintWindow;
    use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetWindowRect, IsIconic, IsWindow};

    const PW_RENDERFULLCONTENT_FLAG: u32 = 2;
    const TARGET_AUDIO_SR: u32 = 48_000;
    const AUDIO_ENCODE_BLOCK_FRAMES: usize = 1024;
    const AUDIO_JITTER_CUSHION_US: u64 = 35_000;

    type DwmGetWindowAttributeFn =
        unsafe extern "system" fn(HWND, u32, *mut core::ffi::c_void, u32) -> i32;

    static DWM_GET_ATTR_ADDR: OnceLock<usize> = OnceLock::new();

    fn get_dwm_get_attribute() -> Option<DwmGetWindowAttributeFn> {
        let addr = *DWM_GET_ATTR_ADDR.get_or_init(|| unsafe {
            let dll: Vec<u16> = "dwmapi.dll\0".encode_utf16().collect();
            let hmod = LoadLibraryW(dll.as_ptr());
            if hmod.is_null() {
                return 0;
            }
            match GetProcAddress(hmod, b"DwmGetWindowAttribute\0".as_ptr()) {
                Some(f) => f as usize,
                None => 0,
            }
        });
        if addr == 0 {
            None
        } else {
            Some(unsafe { std::mem::transmute::<usize, DwmGetWindowAttributeFn>(addr) })
        }
    }

    fn is_window_cloaked(hwnd: HWND) -> bool {
        let Some(dwm_get) = get_dwm_get_attribute() else {
            return false;
        };
        const DWMWA_CLOAKED: u32 = 14;
        let mut cloaked: u32 = 0;
        let hr = unsafe {
            dwm_get(
                hwnd,
                DWMWA_CLOAKED,
                &mut cloaked as *mut u32 as *mut core::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            )
        };
        hr == 0 && cloaked != 0
    }

    fn get_window_physical_rect(hwnd: HWND) -> Option<RECT> {
        if let Some(dwm_get) = get_dwm_get_attribute() {
            const DWMWA_EXTENDED_FRAME_BOUNDS: u32 = 9;
            let mut rc: RECT = unsafe { std::mem::zeroed() };
            let hr = unsafe {
                dwm_get(
                    hwnd,
                    DWMWA_EXTENDED_FRAME_BOUNDS,
                    &mut rc as *mut RECT as *mut core::ffi::c_void,
                    std::mem::size_of::<RECT>() as u32,
                )
            };
            if hr == 0 && rc.right > rc.left && rc.bottom > rc.top {
                return Some(rc);
            }
        }
        let mut rc: RECT = unsafe { std::mem::zeroed() };
        if unsafe { GetWindowRect(hwnd, &mut rc) } != 0 && rc.right > rc.left && rc.bottom > rc.top {
            Some(rc)
        } else {
            None
        }
    }

    fn get_monitor_rect(hmon: HMONITOR) -> Option<(RECT, bool)> {
        let mut mi: MONITORINFO = unsafe { std::mem::zeroed() };
        mi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if unsafe { GetMonitorInfoW(hmon, &mut mi) } != 0 {
            Some((mi.rcMonitor, (mi.dwFlags & 1) != 0))
        } else {
            None
        }
    }

    fn capture_rect_thumbnail_jpeg(x: i32, y: i32, w: i32, h: i32) -> String {
        if w <= 0 || h <= 0 {
            return String::new();
        }
        let scale = (360.0 / (w as f64)).min(202.0 / (h as f64)).min(1.0);
        let tw = ((w as f64 * scale).round() as i32).max(64);
        let th = ((h as f64 * scale).round() as i32).max(36);

        unsafe {
            let screen_dc = GetDC(std::ptr::null_mut());
            if screen_dc.is_null() {
                return String::new();
            }
            let dst_dc = CreateCompatibleDC(screen_dc);
            let dst_bmp: HBITMAP = CreateCompatibleBitmap(screen_dc, tw, th);
            if dst_dc.is_null() || dst_bmp.is_null() {
                if !dst_bmp.is_null() {
                    let _ = DeleteObject(dst_bmp as HGDIOBJ);
                }
                if !dst_dc.is_null() {
                    let _ = DeleteDC(dst_dc);
                }
                let _ = ReleaseDC(std::ptr::null_mut(), screen_dc);
                return String::new();
            }
            let old = SelectObject(dst_dc, dst_bmp as HGDIOBJ);
            let _ = SetStretchBltMode(dst_dc, HALFTONE);
            let ok = StretchBlt(dst_dc, 0, 0, tw, th, screen_dc, x, y, w, h, SRCCOPY) != 0;
            let data_url = if ok {
                read_hbmp_to_jpeg(dst_dc, dst_bmp, tw, th)
            } else {
                String::new()
            };
            let _ = SelectObject(dst_dc, old);
            let _ = DeleteObject(dst_bmp as HGDIOBJ);
            let _ = DeleteDC(dst_dc);
            let _ = ReleaseDC(std::ptr::null_mut(), screen_dc);
            data_url
        }
    }

    fn capture_window_thumbnail_jpeg(hwnd: HWND, win_rect: RECT) -> String {
        let w = (win_rect.right - win_rect.left).max(1);
        let h = (win_rect.bottom - win_rect.top).max(1);
        let scale = (360.0 / (w as f64)).min(202.0 / (h as f64)).min(1.0);
        let tw = ((w as f64 * scale).round() as i32).max(64);
        let th = ((h as f64 * scale).round() as i32).max(36);

        unsafe {
            let screen_dc = GetDC(std::ptr::null_mut());
            if screen_dc.is_null() {
                return String::new();
            }
            let src_dc = CreateCompatibleDC(screen_dc);
            let src_bmp = CreateCompatibleBitmap(screen_dc, w, h);
            let dst_dc = CreateCompatibleDC(screen_dc);
            let dst_bmp = CreateCompatibleBitmap(screen_dc, tw, th);

            let mut url = String::new();
            if !src_dc.is_null() && !src_bmp.is_null() && !dst_dc.is_null() && !dst_bmp.is_null() {
                let old_src = SelectObject(src_dc, src_bmp as HGDIOBJ);
                let old_dst = SelectObject(dst_dc, dst_bmp as HGDIOBJ);

                let printed = PrintWindow(hwnd, src_dc, PW_RENDERFULLCONTENT_FLAG) != 0;
                if !printed {
                    let _ = BitBlt(
                        src_dc,
                        0,
                        0,
                        w,
                        h,
                        screen_dc,
                        win_rect.left,
                        win_rect.top,
                        SRCCOPY,
                    );
                }

                let _ = SetStretchBltMode(dst_dc, HALFTONE);
                if StretchBlt(dst_dc, 0, 0, tw, th, src_dc, 0, 0, w, h, SRCCOPY) != 0 {
                    url = read_hbmp_to_jpeg(dst_dc, dst_bmp, tw, th);
                }

                let _ = SelectObject(src_dc, old_src);
                let _ = SelectObject(dst_dc, old_dst);
            }

            if !src_bmp.is_null() {
                let _ = DeleteObject(src_bmp as HGDIOBJ);
            }
            if !src_dc.is_null() {
                let _ = DeleteDC(src_dc);
            }
            if !dst_bmp.is_null() {
                let _ = DeleteObject(dst_bmp as HGDIOBJ);
            }
            if !dst_dc.is_null() {
                let _ = DeleteDC(dst_dc);
            }
            let _ = ReleaseDC(std::ptr::null_mut(), screen_dc);
            url
        }
    }

    unsafe fn read_hbmp_to_jpeg(hdc: windows_sys::Win32::Graphics::Gdi::HDC, hbmp: HBITMAP, w: i32, h: i32) -> String {
        let mut bi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [RGBQUAD {
                rgbBlue: 0,
                rgbGreen: 0,
                rgbRed: 0,
                rgbReserved: 0,
            }],
        };

        let mut bgra = vec![0u8; (w as usize) * (h as usize) * 4];
        let lines = GetDIBits(
            hdc,
            hbmp,
            0,
            h as u32,
            bgra.as_mut_ptr() as *mut core::ffi::c_void,
            &mut bi,
            DIB_RGB_COLORS,
        );
        if lines == 0 {
            return String::new();
        }
        let mut rgb = Vec::with_capacity((w as usize) * (h as usize) * 3);
        for px in bgra.chunks_exact(4) {
            rgb.push(px[2]);
            rgb.push(px[1]);
            rgb.push(px[0]);
        }
        encode_rgb_to_jpeg_data_url(&rgb, w as u32, h as u32)
    }

    pub fn list_sources() -> Vec<DesktopCaptureSourceDto> {
        let mut results: Vec<DesktopCaptureSourceDto> = Vec::new();
        let main_hwnd_raw = MAIN_WINDOW_HWND.load(Ordering::SeqCst);
        let own_pid = std::process::id();

        if let Ok(monitors) = Monitor::enumerate() {
            for (idx, mon) in monitors.into_iter().enumerate() {
                let hmon = mon.as_raw_hmonitor() as HMONITOR;
                let (rc, is_primary) = get_monitor_rect(hmon).unwrap_or((
                    RECT {
                        left: 0,
                        top: 0,
                        right: mon.width().unwrap_or(1920) as i32,
                        bottom: mon.height().unwrap_or(1080) as i32,
                    },
                    idx == 0,
                ));
                let w = (rc.right - rc.left).max(1) as u32;
                let h = (rc.bottom - rc.top).max(1) as u32;
                let raw_name = mon.name().unwrap_or_default().trim().to_string();
                let name = if raw_name.is_empty() {
                    if is_primary {
                        format!("Display {} (Primary)", idx + 1)
                    } else {
                        format!("Display {}", idx + 1)
                    }
                } else {
                    raw_name
                };
                let thumb = capture_rect_thumbnail_jpeg(rc.left, rc.top, w as i32, h as i32);
                let hmon_id = (mon.as_raw_hmonitor() as usize).to_string();
                results.push(DesktopCaptureSourceDto {
                    id: format!("screen:{}", hmon_id),
                    name,
                    display_id: hmon_id,
                    is_screen: true,
                    width: w,
                    height: h,
                    thumbnail_data_url: thumb,
                    app_icon_data_url: None,
                });
            }
        }

        if let Ok(windows) = Window::enumerate() {
            for win in windows {
                if !win.is_valid() {
                    continue;
                }
                let hwnd_ptr = win.as_raw_hwnd();
                let hwnd = hwnd_ptr as HWND;
                let hwnd_isize = hwnd_ptr as isize;
                if main_hwnd_raw != 0 && hwnd_isize == main_hwnd_raw {
                    continue;
                }
                if win.process_id().ok() == Some(own_pid) {
                    continue;
                }
                if unsafe { IsIconic(hwnd) } != 0 || is_window_cloaked(hwnd) {
                    continue;
                }
                let title = win.title().unwrap_or_default().trim().to_string();
                if title.is_empty()
                    || title == "Program Manager"
                    || title == "Windows Input Experience"
                    || title == "Microsoft Text Input Application"
                {
                    continue;
                }
                let Some(rc) = get_window_physical_rect(hwnd) else {
                    continue;
                };
                let w = (rc.right - rc.left) as u32;
                let h = (rc.bottom - rc.top) as u32;
                if w < 80 || h < 60 {
                    continue;
                }
                let thumb = capture_window_thumbnail_jpeg(hwnd, rc);
                if thumb.is_empty() {
                    continue;
                }
                let mon_id = win
                    .monitor()
                    .map(|m| (m.as_raw_hmonitor() as usize).to_string())
                    .unwrap_or_default();
                let hwnd_id = (hwnd_ptr as usize).to_string();
                results.push(DesktopCaptureSourceDto {
                    id: format!("win:{}", hwnd_id),
                    name: title,
                    display_id: mon_id,
                    is_screen: false,
                    width: w,
                    height: h,
                    thumbnail_data_url: thumb,
                    app_icon_data_url: None,
                });
            }
        }

        results
    }

    #[derive(Default)]
    struct RawFrameSlot {
        seq: u64,
        width: usize,
        height: usize,
        timestamp_us: u64,
        closed: bool,
        bgra: Vec<u8>,
    }

    struct RawFrameHub {
        slot: Mutex<RawFrameSlot>,
        notify: Arc<Condvar>,
    }

    struct AudioChunkItem {
        start_ts_us: u64,
        stereo_48k: Vec<f32>,
    }

    struct InlineResampler {
        src_sr: u32,
        phase: f64,
        prev_l: f32,
        prev_r: f32,
        has_prev: bool,
    }

    impl InlineResampler {
        fn new(src_sr: u32) -> Self {
            Self {
                src_sr,
                phase: 0.0,
                prev_l: 0.0,
                prev_r: 0.0,
                has_prev: false,
            }
        }

        fn push_interleaved(&mut self, samples: &[f32], ch: usize, out: &mut Vec<f32>) {
            let total_frames = samples.len() / ch;
            if total_frames == 0 {
                return;
            }
            if self.src_sr == TARGET_AUDIO_SR {
                out.reserve(total_frames * 2);
                for f in 0..total_frames {
                    let b = f * ch;
                    let l = samples[b];
                    let r = if ch > 1 { samples[b + 1] } else { l };
                    out.push(l);
                    out.push(r);
                }
                let lb = (total_frames - 1) * ch;
                self.prev_l = samples[lb];
                self.prev_r = if ch > 1 { samples[lb + 1] } else { self.prev_l };
                self.has_prev = true;
                self.phase = 0.0;
                return;
            }

            let step = (self.src_sr as f64) / (TARGET_AUDIO_SR as f64);
            let mut phase = self.phase;
            while phase < (total_frames - 1) as f64 {
                let i0 = phase.floor() as isize;
                let frac = (phase - i0 as f64) as f32;
                let (l0, r0) = if i0 < 0 {
                    if self.has_prev {
                        (self.prev_l, self.prev_r)
                    } else {
                        let l = samples[0];
                        (l, if ch > 1 { samples[1] } else { l })
                    }
                } else {
                    let b0 = (i0 as usize) * ch;
                    let l = samples[b0];
                    (l, if ch > 1 { samples[b0 + 1] } else { l })
                };
                let i1 = ((i0 + 1).max(0) as usize).min(total_frames - 1);
                let b1 = i1 * ch;
                let l1 = samples[b1];
                let r1 = if ch > 1 { samples[b1 + 1] } else { l1 };
                out.push(l0 + (l1 - l0) * frac);
                out.push(r0 + (r1 - r0) * frac);
                phase += step;
            }
            let lb = (total_frames - 1) * ch;
            self.prev_l = samples[lb];
            self.prev_r = if ch > 1 { samples[lb + 1] } else { self.prev_l };
            self.has_prev = true;
            self.phase = phase - total_frames as f64;
        }
    }

    struct DirectAudioStream {
        queue: Arc<Mutex<VecDeque<AudioChunkItem>>>,
    }

    impl DirectAudioStream {
        fn spawn(
            is_loopback: bool,
            timing: Arc<Mutex<Option<SessionTiming>>>,
            paused: Arc<AtomicBool>,
            stop_flag: Arc<AtomicBool>,
        ) -> Option<Self> {
            let host = cpal::default_host();
            let (device, supported_cfg) = if is_loopback {
                let dev = host.default_output_device()?;
                let cfg = dev.default_output_config().ok()?;
                (dev, cfg)
            } else {
                let dev = host.default_input_device()?;
                let cfg = dev.default_input_config().ok()?;
                (dev, cfg)
            };

            let sample_rate = supported_cfg.sample_rate().0.max(8000);
            let channels = (supported_cfg.channels() as usize).max(1);
            let sample_format = supported_cfg.sample_format();
            let stream_cfg: cpal::StreamConfig = supported_cfg.into();
            let queue = Arc::new(Mutex::new(VecDeque::<AudioChunkItem>::with_capacity(64)));
            let queue_thread = queue.clone();
            let (ready_tx, ready_rx) = std::sync::mpsc::channel::<bool>();

            std::thread::Builder::new()
                .name(if is_loopback {
                    "zoomix-sys-audio".to_string()
                } else {
                    "zoomix-mic-audio".to_string()
                })
                .spawn(move || {
                    let mut resampler = InlineResampler::new(sample_rate);
                    let mut f32_scratch: Vec<f32> = Vec::with_capacity(4096);
                    let err_fn = |_err: cpal::StreamError| {};

                    fn push_direct_audio_chunk(
                        raw_f32: &[f32],
                        sample_rate: u32,
                        channels: usize,
                        resampler: &mut InlineResampler,
                        queue: &Mutex<VecDeque<AudioChunkItem>>,
                        timing: &Mutex<Option<SessionTiming>>,
                        paused: &AtomicBool,
                    ) {
                        if paused.load(Ordering::Relaxed) || raw_f32.is_empty() {
                            return;
                        }
                        let src_frames = (raw_f32.len() / channels) as u64;
                        if src_frames == 0 {
                            return;
                        }
                        let now_us = {
                            let t = timing.lock().unwrap_or_else(|e| e.into_inner());
                            match *t {
                                Some(ref tm) => tm.elapsed_active_us(),
                                None => 0,
                            }
                        };
                        let dur_us = (src_frames.saturating_mul(1_000_000)) / (sample_rate as u64);
                        let start_ts_us = now_us.saturating_sub(dur_us);

                        let mut stereo_48k = Vec::with_capacity(src_frames as usize * 2 + 16);
                        resampler.push_interleaved(raw_f32, channels, &mut stereo_48k);
                        if stereo_48k.is_empty() {
                            return;
                        }
                        let mut q = queue.lock().unwrap_or_else(|e| e.into_inner());
                        while q.len() >= 250 {
                            q.pop_front();
                        }
                        q.push_back(AudioChunkItem {
                            start_ts_us,
                            stereo_48k,
                        });
                    }

                    let stream_res = match sample_format {
                        cpal::SampleFormat::F32 => {
                            let q = queue_thread.clone();
                            let t = timing.clone();
                            let p = paused.clone();
                            device.build_input_stream(
                                &stream_cfg,
                                move |data: &[f32], _: &cpal::InputCallbackInfo| {
                                    push_direct_audio_chunk(
                                        data,
                                        sample_rate,
                                        channels,
                                        &mut resampler,
                                        &q,
                                        &t,
                                        &p,
                                    );
                                },
                                err_fn,
                                None,
                            )
                        }
                        cpal::SampleFormat::I16 => {
                            let q = queue_thread.clone();
                            let t = timing.clone();
                            let p = paused.clone();
                            device.build_input_stream(
                                &stream_cfg,
                                move |data: &[i16], _: &cpal::InputCallbackInfo| {
                                    f32_scratch.clear();
                                    f32_scratch.extend(data.iter().map(|&s| (s as f32) / 32768.0));
                                    push_direct_audio_chunk(
                                        &f32_scratch,
                                        sample_rate,
                                        channels,
                                        &mut resampler,
                                        &q,
                                        &t,
                                        &p,
                                    );
                                },
                                err_fn,
                                None,
                            )
                        }
                        cpal::SampleFormat::I32 => {
                            let q = queue_thread.clone();
                            let t = timing.clone();
                            let p = paused.clone();
                            device.build_input_stream(
                                &stream_cfg,
                                move |data: &[i32], _: &cpal::InputCallbackInfo| {
                                    f32_scratch.clear();
                                    f32_scratch
                                        .extend(data.iter().map(|&s| (s as f32) / 2_147_483_648.0));
                                    push_direct_audio_chunk(
                                        &f32_scratch,
                                        sample_rate,
                                        channels,
                                        &mut resampler,
                                        &q,
                                        &t,
                                        &p,
                                    );
                                },
                                err_fn,
                                None,
                            )
                        }
                        cpal::SampleFormat::U16 => {
                            let q = queue_thread.clone();
                            let t = timing.clone();
                            let p = paused.clone();
                            device.build_input_stream(
                                &stream_cfg,
                                move |data: &[u16], _: &cpal::InputCallbackInfo| {
                                    f32_scratch.clear();
                                    f32_scratch.extend(
                                        data.iter().map(|&s| ((s as f32) - 32768.0) / 32768.0),
                                    );
                                    push_direct_audio_chunk(
                                        &f32_scratch,
                                        sample_rate,
                                        channels,
                                        &mut resampler,
                                        &q,
                                        &t,
                                        &p,
                                    );
                                },
                                err_fn,
                                None,
                            )
                        }
                        _ => {
                            let _ = ready_tx.send(false);
                            return;
                        }
                    };

                    let Ok(stream) = stream_res else {
                        let _ = ready_tx.send(false);
                        return;
                    };
                    if stream.play().is_err() {
                        let _ = ready_tx.send(false);
                        return;
                    }
                    let _ = ready_tx.send(true);

                    while !stop_flag.load(Ordering::SeqCst) {
                        std::thread::sleep(Duration::from_millis(20));
                    }
                    drop(stream);
                })
                .ok()?;

            if ready_rx.recv_timeout(Duration::from_millis(600)).unwrap_or(false) {
                Some(Self { queue })
            } else {
                None
            }
        }
    }

    struct StreamAudioAligner {
        queue: Arc<Mutex<VecDeque<AudioChunkItem>>>,
        origin_us: u64,
        cursor_us: u64,
        fifo: VecDeque<f32>,
    }

    impl StreamAudioAligner {
        fn new(queue: Arc<Mutex<VecDeque<AudioChunkItem>>>, origin_us: u64) -> Self {
            Self {
                queue,
                origin_us,
                cursor_us: origin_us,
                fifo: VecDeque::with_capacity(8192),
            }
        }

        fn pump_up_to(&mut self, abs_target_us: u64) {
            let drained_chunks: Vec<AudioChunkItem> = {
                let mut q = self.queue.lock().unwrap_or_else(|e| e.into_inner());
                let mut list = Vec::new();
                while let Some(front) = q.front() {
                    if front.start_ts_us <= abs_target_us.saturating_add(10_000) {
                        if let Some(item) = q.pop_front() {
                            list.push(item);
                        }
                    } else {
                        break;
                    }
                }
                list
            };

            for item in drained_chunks {
                let total_frames = item.stereo_48k.len() / 2;
                if total_frames == 0 {
                    continue;
                }
                let mut start_frame = 0usize;
                if item.start_ts_us < self.cursor_us {
                    let behind_us = self.cursor_us - item.start_ts_us;
                    if behind_us > 40_000 {
                        let skip = ((behind_us.saturating_mul(TARGET_AUDIO_SR as u64)) / 1_000_000)
                            as usize;
                        start_frame = skip;
                    }
                } else if item.start_ts_us > self.cursor_us.saturating_add(40_000) {
                    let gap_us = item.start_ts_us - self.cursor_us;
                    let gap_frames = ((gap_us.saturating_mul(TARGET_AUDIO_SR as u64)) / 1_000_000)
                        .min((TARGET_AUDIO_SR * 2) as u64) as usize;
                    for _ in 0..(gap_frames * 2) {
                        self.fifo.push_back(0.0);
                    }
                    self.cursor_us = self.cursor_us.saturating_add(
                        ((gap_frames as u64).saturating_mul(1_000_000)) / (TARGET_AUDIO_SR as u64),
                    );
                }

                if start_frame < total_frames {
                    let slice = &item.stereo_48k[(start_frame * 2)..];
                    self.fifo.extend(slice.iter().copied());
                    let pushed_frames = (slice.len() / 2) as u64;
                    self.cursor_us = self.cursor_us.saturating_add(
                        (pushed_frames.saturating_mul(1_000_000)) / (TARGET_AUDIO_SR as u64),
                    );
                }
            }

            if self.cursor_us < abs_target_us {
                let pad_us = abs_target_us - self.cursor_us;
                let pad_frames = ((pad_us.saturating_mul(TARGET_AUDIO_SR as u64)) / 1_000_000)
                    .min((TARGET_AUDIO_SR * 2) as u64) as usize;
                if pad_frames > 0 {
                    for _ in 0..(pad_frames * 2) {
                        self.fifo.push_back(0.0);
                    }
                    self.cursor_us = self.cursor_us.saturating_add(
                        ((pad_frames as u64).saturating_mul(1_000_000)) / (TARGET_AUDIO_SR as u64),
                    );
                }
            }
            let _ = self.origin_us;
        }
    }

    struct BilinearScaler {
        out_w: usize,
        out_h: usize,
        cached_src_w: usize,
        cached_src_h: usize,
        x_lut: Vec<(usize, usize, u32, u32)>,
        out_buf: Vec<u8>,
    }

    impl BilinearScaler {
        fn new(out_w: usize, out_h: usize) -> Self {
            Self {
                out_w,
                out_h,
                cached_src_w: 0,
                cached_src_h: 0,
                x_lut: Vec::new(),
                out_buf: vec![0u8; out_w * out_h * 4],
            }
        }

        fn scale<'a>(&'a mut self, src: &'a [u8], src_w: usize, src_h: usize) -> &'a [u8] {
            if src_w == self.out_w && src_h == self.out_h {
                return src;
            }
            if self.cached_src_w != src_w || self.cached_src_h != src_h {
                let scale_x = src_w as f64 / self.out_w as f64;
                let max_x = src_w.saturating_sub(1);
                self.x_lut = (0..self.out_w)
                    .map(|dx| {
                        let sx = ((dx as f64 + 0.5) * scale_x - 0.5).clamp(0.0, max_x as f64);
                        let x0 = sx.floor() as usize;
                        let x1 = (x0 + 1).min(max_x);
                        let wx1 = ((sx - x0 as f64) * 256.0).round().clamp(0.0, 256.0) as u32;
                        let wx0 = 256 - wx1;
                        (x0 * 4, x1 * 4, wx0, wx1)
                    })
                    .collect();
                self.cached_src_w = src_w;
                self.cached_src_h = src_h;
            }

            let scale_y = src_h as f64 / self.out_h as f64;
            let max_y = src_h.saturating_sub(1);
            let src_row_bytes = src_w * 4;
            let dst_row_bytes = self.out_w * 4;

            for dy in 0..self.out_h {
                let sy = ((dy as f64 + 0.5) * scale_y - 0.5).clamp(0.0, max_y as f64);
                let y0 = sy.floor() as usize;
                let y1 = (y0 + 1).min(max_y);
                let wy1 = ((sy - y0 as f64) * 256.0).round().clamp(0.0, 256.0) as u32;
                let wy0 = 256 - wy1;
                let row0 = &src[y0 * src_row_bytes..(y0 + 1) * src_row_bytes];
                let row1 = &src[y1 * src_row_bytes..(y1 + 1) * src_row_bytes];
                let dst_row = &mut self.out_buf[dy * dst_row_bytes..(dy + 1) * dst_row_bytes];

                for (dx, &(x0b, x1b, wx0, wx1)) in self.x_lut.iter().enumerate() {
                    let w00 = wx0 * wy0;
                    let w10 = wx1 * wy0;
                    let w01 = wx0 * wy1;
                    let w11 = wx1 * wy1;
                    let d = dx * 4;
                    let b = (row0[x0b] as u32) * w00
                        + (row0[x1b] as u32) * w10
                        + (row1[x0b] as u32) * w01
                        + (row1[x1b] as u32) * w11;
                    let g = (row0[x0b + 1] as u32) * w00
                        + (row0[x1b + 1] as u32) * w10
                        + (row1[x0b + 1] as u32) * w01
                        + (row1[x1b + 1] as u32) * w11;
                    let r = (row0[x0b + 2] as u32) * w00
                        + (row0[x1b + 2] as u32) * w10
                        + (row1[x0b + 2] as u32) * w01
                        + (row1[x1b + 2] as u32) * w11;
                    dst_row[d] = ((b + 32768) >> 16) as u8;
                    dst_row[d + 1] = ((g + 32768) >> 16) as u8;
                    dst_row[d + 2] = ((r + 32768) >> 16) as u8;
                    dst_row[d + 3] = 255;
                }
            }

            &self.out_buf
        }
    }

    pub struct WinCaptureFlags {
        raw_hub: Arc<RawFrameHub>,
        frame_slot: Arc<Mutex<FrameSlot>>,
        bounds: Arc<Mutex<CaptureBounds>>,
        timing: Arc<Mutex<Option<SessionTiming>>>,
        paused: Arc<AtomicBool>,
        stop_flag: Arc<AtomicBool>,
        min_frame_gap_us: u64,
        target_hwnd_raw: usize, // 0 for monitor capture
        crop_monitor_rect: Option<RECT>,
        crop_window_popups: bool,
    }

    pub struct WinCaptureHandler {
        flags: WinCaptureFlags,
        last_push_us: u64,
        scratch: Vec<u8>,
    }

    impl GraphicsCaptureApiHandler for WinCaptureHandler {
        type Flags = WinCaptureFlags;
        type Error = Box<dyn std::error::Error + Send + Sync>;

        fn new(ctx: Context<Self::Flags>) -> Result<Self, Self::Error> {
            Ok(Self {
                flags: ctx.flags,
                last_push_us: 0,
                scratch: Vec::new(),
            })
        }

        fn on_frame_arrived(
            &mut self,
            frame: &mut Frame,
            capture_control: InternalCaptureControl,
        ) -> Result<(), Self::Error> {
            if self.flags.stop_flag.load(Ordering::SeqCst) {
                capture_control.stop();
                return Ok(());
            }

            if self.flags.target_hwnd_raw != 0
                && unsafe { IsWindow(self.flags.target_hwnd_raw as HWND) } == 0
            {
                {
                    let mut fslot = self.flags.frame_slot.lock().unwrap_or_else(|e| e.into_inner());
                    fslot.closed = true;
                }
                let mut slot = self.flags.raw_hub.slot.lock().unwrap_or_else(|e| e.into_inner());
                slot.closed = true;
                self.flags.raw_hub.notify.notify_all();
                capture_control.stop();
                return Ok(());
            }

            if self.flags.paused.load(Ordering::SeqCst) {
                return Ok(());
            }

            let ts_us = {
                let g = self.flags.timing.lock().unwrap_or_else(|e| e.into_inner());
                match *g {
                    Some(ref t) => t.elapsed_active_us(),
                    None => 0,
                }
            };

            if self.last_push_us > 0
                && ts_us.saturating_sub(self.last_push_us) < self.flags.min_frame_gap_us
            {
                return Ok(());
            }

            let mut fb = frame.buffer()?;
            let src_w = fb.width() as usize;
            let src_h = fb.height() as usize;
            if src_w == 0 || src_h == 0 {
                return Ok(());
            }

            let raw = fb.as_raw_buffer();
            let row_bytes = src_w * 4;
            let expected_tight = row_bytes * src_h;
            if raw.len() < expected_tight {
                return Ok(());
            }
            let raw_stride = raw.len() / src_h;

            let (out_w, out_h) = if self.flags.crop_window_popups && self.flags.target_hwnd_raw != 0
            {
                let hwnd = self.flags.target_hwnd_raw as HWND;
                let mon_rc = self.flags.crop_monitor_rect.unwrap_or(RECT {
                    left: 0,
                    top: 0,
                    right: src_w as i32,
                    bottom: src_h as i32,
                });
                if let Some(w_rc) = get_window_physical_rect(hwnd) {
                    let cw = ((w_rc.right - w_rc.left).max(2) as usize).min(src_w);
                    let ch = ((w_rc.bottom - w_rc.top).max(2) as usize).min(src_h);
                    let rel_x = (w_rc.left - mon_rc.left).clamp(0, (src_w - cw) as i32) as usize;
                    let rel_y = (w_rc.top - mon_rc.top).clamp(0, (src_h - ch) as i32) as usize;

                    {
                        let mut b = self.flags.bounds.lock().unwrap_or_else(|e| e.into_inner());
                        b.active = true;
                        b.origin_x = (mon_rc.left + rel_x as i32) as f64;
                        b.origin_y = (mon_rc.top + rel_y as i32) as f64;
                        b.width = cw as f64;
                        b.height = ch as f64;
                    }

                    let cw_bytes = cw * 4;
                    self.scratch.clear();
                    self.scratch.reserve(cw_bytes * ch);
                    for y in 0..ch {
                        let s_off = (rel_y + y) * raw_stride + rel_x * 4;
                        self.scratch.extend_from_slice(&raw[s_off..s_off + cw_bytes]);
                    }
                    (cw, ch)
                } else {
                    copy_tight_bgra(raw, src_w, src_h, raw_stride, &mut self.scratch);
                    (src_w, src_h)
                }
            } else {
                if self.flags.target_hwnd_raw != 0 {
                    if let Some(w_rc) = get_window_physical_rect(self.flags.target_hwnd_raw as HWND) {
                        let mut b = self.flags.bounds.lock().unwrap_or_else(|e| e.into_inner());
                        b.active = true;
                        b.origin_x = w_rc.left as f64;
                        b.origin_y = w_rc.top as f64;
                        b.width = (w_rc.right - w_rc.left).max(1) as f64;
                        b.height = (w_rc.bottom - w_rc.top).max(1) as f64;
                    }
                }
                copy_tight_bgra(raw, src_w, src_h, raw_stride, &mut self.scratch);
                (src_w, src_h)
            };

            {
                let mut slot = self.flags.raw_hub.slot.lock().unwrap_or_else(|e| e.into_inner());
                slot.width = out_w;
                slot.height = out_h;
                slot.timestamp_us = ts_us;
                slot.closed = false;
                slot.seq = slot.seq.saturating_add(1);
                std::mem::swap(&mut slot.bgra, &mut self.scratch);
                self.flags.raw_hub.notify.notify_all();
            }

            self.last_push_us = ts_us;
            Ok(())
        }

        fn on_closed(&mut self) -> Result<(), Self::Error> {
            {
                let mut fslot = self.flags.frame_slot.lock().unwrap_or_else(|e| e.into_inner());
                fslot.closed = true;
            }
            let mut slot = self.flags.raw_hub.slot.lock().unwrap_or_else(|e| e.into_inner());
            slot.closed = true;
            self.flags.raw_hub.notify.notify_all();
            Ok(())
        }
    }

    #[inline]
    fn copy_tight_bgra(
        raw: &[u8],
        width: usize,
        height: usize,
        raw_stride: usize,
        dst: &mut Vec<u8>,
    ) {
        let row_bytes = width * 4;
        let expected_tight = row_bytes * height;
        dst.clear();
        dst.reserve(expected_tight);
        if raw_stride == row_bytes {
            dst.extend_from_slice(&raw[..expected_tight]);
        } else {
            for y in 0..height {
                let off = y * raw_stride;
                dst.extend_from_slice(&raw[off..off + row_bytes]);
            }
        }
    }

    fn cleanup_stale_temp_recordings(dir: &std::path::Path) {
        let Ok(entries) = std::fs::read_dir(dir) else {
            return;
        };
        let now = std::time::SystemTime::now();
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) != Some("mp4") {
                continue;
            }
            if let Ok(meta) = entry.metadata() {
                if let Ok(modified) = meta.modified() {
                    if let Ok(age) = now.duration_since(modified) {
                        if age.as_secs() > 6 * 3600 {
                            let _ = std::fs::remove_file(path);
                        }
                    }
                }
            }
        }
    }

    #[inline]
    fn pts_100ns_for_frame(frame_idx: u64, fps: u32) -> i64 {
        (((frame_idx as i128) * 10_000_000) / (fps as i128)) as i64
    }

    #[inline]
    fn soft_mix_sample(a: f32, b: f32) -> f32 {
        let sum = a + b;
        if sum > 0.98 || sum < -0.98 {
            (sum * 0.92).tanh()
        } else {
            sum
        }
    }

    #[inline]
    fn f32_to_i16(s: f32) -> i16 {
        (s.clamp(-1.0, 1.0) * 32767.0).round() as i16
    }

    pub fn start_capture(
        state: &NativeCaptureState,
        opts: &StartNativeCaptureOptions,
    ) -> Result<NativeCaptureInfo, String> {
        state.stop();

        {
            let mut slot = state.frame_slot.lock().unwrap_or_else(|e| e.into_inner());
            slot.seq = 0;
            slot.closed = false;
            slot.packet.clear();
        }
        {
            let mut audio = state.audio_slot.lock().unwrap_or_else(|e| e.into_inner());
            audio.samples.clear();
        }

        let cursor_mode = if opts.include_cursor {
            CursorCaptureSettings::WithCursor
        } else {
            CursorCaptureSettings::WithoutCursor
        };

        let fps = opts.fps.clamp(15, 120);
        let min_frame_gap_us = ((1_000_000.0 / (fps as f64)) * 0.65) as u64;
        let stop_flag = Arc::new(AtomicBool::new(false));
        state.paused.store(false, Ordering::SeqCst);

        {
            let mut tm = state.timing.lock().unwrap_or_else(|e| e.into_inner());
            *tm = Some(SessionTiming::new());
        }

        let notify = Arc::new(Condvar::new());
        let raw_hub = Arc::new(RawFrameHub {
            slot: Mutex::new(RawFrameSlot::default()),
            notify: notify.clone(),
        });

        let (out_w, out_h, win_control) = if opts.is_screen {
            let raw_id = opts
                .source_id
                .strip_prefix("screen:")
                .unwrap_or(&opts.source_id)
                .parse::<usize>()
                .map_err(|_| "Invalid monitor id".to_string())?;
            let mon = Monitor::from_raw_hmonitor(raw_id as *mut core::ffi::c_void);
            let hmon = raw_id as HMONITOR;
            let (rc, _) = get_monitor_rect(hmon).unwrap_or((
                RECT {
                    left: 0,
                    top: 0,
                    right: mon.width().unwrap_or(1920) as i32,
                    bottom: mon.height().unwrap_or(1080) as i32,
                },
                true,
            ));
            let src_w = (rc.right - rc.left).max(2) as u32;
            let src_h = (rc.bottom - rc.top).max(2) as u32;
            let (ow, oh) = compute_target_dimensions(src_w, src_h, &opts.quality);

            {
                let mut b = state.bounds.lock().unwrap_or_else(|e| e.into_inner());
                b.active = true;
                b.origin_x = rc.left as f64;
                b.origin_y = rc.top as f64;
                b.width = src_w as f64;
                b.height = src_h as f64;
            }

            let make_flags = || WinCaptureFlags {
                raw_hub: raw_hub.clone(),
                frame_slot: state.frame_slot.clone(),
                bounds: state.bounds.clone(),
                timing: state.timing.clone(),
                paused: state.paused.clone(),
                stop_flag: stop_flag.clone(),
                min_frame_gap_us,
                target_hwnd_raw: 0,
                crop_monitor_rect: None,
                crop_window_popups: false,
            };

            let settings = Settings::new(
                mon,
                cursor_mode,
                DrawBorderSettings::WithoutBorder,
                SecondaryWindowSettings::Default,
                MinimumUpdateIntervalSettings::Default,
                DirtyRegionSettings::Default,
                ColorFormat::Bgra8,
                make_flags(),
            );
            let ctrl = match WinCaptureHandler::start_free_threaded(settings) {
                Ok(c) => c,
                Err(_) => {
                    let fallback_mon = Monitor::from_raw_hmonitor(raw_id as *mut core::ffi::c_void);
                    let fallback_settings = Settings::new(
                        fallback_mon,
                        cursor_mode,
                        DrawBorderSettings::Default,
                        SecondaryWindowSettings::Default,
                        MinimumUpdateIntervalSettings::Default,
                        DirtyRegionSettings::Default,
                        ColorFormat::Bgra8,
                        make_flags(),
                    );
                    WinCaptureHandler::start_free_threaded(fallback_settings)
                        .map_err(|e| format!("Monitor capture failed: {e}"))?
                }
            };
            (ow, oh, ctrl)
        } else {
            let raw_id = opts
                .source_id
                .strip_prefix("win:")
                .unwrap_or(&opts.source_id)
                .parse::<usize>()
                .map_err(|_| "Invalid window id".to_string())?;
            let hwnd = raw_id as HWND;
            if unsafe { IsWindow(hwnd) } == 0 {
                return Err("Target window is no longer open".to_string());
            }
            let win_rc = get_window_physical_rect(hwnd)
                .ok_or_else(|| "Unable to read target window dimensions".to_string())?;
            let src_w = (win_rc.right - win_rc.left).max(2) as u32;
            let src_h = (win_rc.bottom - win_rc.top).max(2) as u32;
            let (ow, oh) = compute_target_dimensions(src_w, src_h, &opts.quality);

            {
                let mut b = state.bounds.lock().unwrap_or_else(|e| e.into_inner());
                b.active = true;
                b.origin_x = win_rc.left as f64;
                b.origin_y = win_rc.top as f64;
                b.width = src_w as f64;
                b.height = src_h as f64;
            }

            let win_obj = Window::from_raw_hwnd(raw_id as *mut core::ffi::c_void);
            if opts.include_window_popups {
                let mon = win_obj
                    .monitor()
                    .or_else(|| Monitor::primary().ok())
                    .ok_or_else(|| "Unable to locate monitor for window".to_string())?;
                let mon_raw = mon.as_raw_hmonitor();
                let (mon_rc, _) = get_monitor_rect(mon_raw as HMONITOR).unwrap_or((win_rc, false));

                let make_flags = || WinCaptureFlags {
                    raw_hub: raw_hub.clone(),
                    frame_slot: state.frame_slot.clone(),
                    bounds: state.bounds.clone(),
                    timing: state.timing.clone(),
                    paused: state.paused.clone(),
                    stop_flag: stop_flag.clone(),
                    min_frame_gap_us,
                    target_hwnd_raw: raw_id,
                    crop_monitor_rect: Some(mon_rc),
                    crop_window_popups: true,
                };

                let settings = Settings::new(
                    mon,
                    cursor_mode,
                    DrawBorderSettings::WithoutBorder,
                    SecondaryWindowSettings::Default,
                    MinimumUpdateIntervalSettings::Default,
                    DirtyRegionSettings::Default,
                    ColorFormat::Bgra8,
                    make_flags(),
                );
                let ctrl = match WinCaptureHandler::start_free_threaded(settings) {
                    Ok(c) => c,
                    Err(_) => {
                        let fallback_mon = Monitor::from_raw_hmonitor(mon_raw);
                        let fallback_settings = Settings::new(
                            fallback_mon,
                            cursor_mode,
                            DrawBorderSettings::Default,
                            SecondaryWindowSettings::Default,
                            MinimumUpdateIntervalSettings::Default,
                            DirtyRegionSettings::Default,
                            ColorFormat::Bgra8,
                            make_flags(),
                        );
                        WinCaptureHandler::start_free_threaded(fallback_settings)
                            .map_err(|e| format!("Window monitor capture failed: {e}"))?
                    }
                };
                (ow, oh, ctrl)
            } else {
                let make_flags = || WinCaptureFlags {
                    raw_hub: raw_hub.clone(),
                    frame_slot: state.frame_slot.clone(),
                    bounds: state.bounds.clone(),
                    timing: state.timing.clone(),
                    paused: state.paused.clone(),
                    stop_flag: stop_flag.clone(),
                    min_frame_gap_us,
                    target_hwnd_raw: raw_id,
                    crop_monitor_rect: None,
                    crop_window_popups: false,
                };

                let settings = Settings::new(
                    win_obj,
                    cursor_mode,
                    DrawBorderSettings::WithoutBorder,
                    SecondaryWindowSettings::Default,
                    MinimumUpdateIntervalSettings::Default,
                    DirtyRegionSettings::Default,
                    ColorFormat::Bgra8,
                    make_flags(),
                );
                let ctrl = match WinCaptureHandler::start_free_threaded(settings) {
                    Ok(c) => c,
                    Err(_) => {
                        let fallback_win = Window::from_raw_hwnd(raw_id as *mut core::ffi::c_void);
                        let fallback_settings = Settings::new(
                            fallback_win,
                            cursor_mode,
                            DrawBorderSettings::Default,
                            SecondaryWindowSettings::Default,
                            MinimumUpdateIntervalSettings::Default,
                            DirtyRegionSettings::Default,
                            ColorFormat::Bgra8,
                            make_flags(),
                        );
                        WinCaptureHandler::start_free_threaded(fallback_settings)
                            .map_err(|e| format!("Window capture failed: {e}"))?
                    }
                };
                (ow, oh, ctrl)
            }
        };

        let sys_stream = if opts.include_system_audio {
            DirectAudioStream::spawn(
                true,
                state.timing.clone(),
                state.paused.clone(),
                stop_flag.clone(),
            )
        } else {
            None
        };
        let has_system_audio = sys_stream.is_some();

        let mic_stream = if opts.include_mic_audio {
            DirectAudioStream::spawn(
                false,
                state.timing.clone(),
                state.paused.clone(),
                stop_flag.clone(),
            )
        } else {
            None
        };
        let has_mic_audio = mic_stream.is_some();
        let want_audio = has_system_audio || has_mic_audio;

        let video_bitrate = compute_raw_recording_bitrate(out_w, out_h, fps, &opts.quality);
        let temp_dir = std::env::temp_dir().join("zoomix-recordings");
        cleanup_stale_temp_recordings(&temp_dir);
        if let Err(e) = std::fs::create_dir_all(&temp_dir) {
            stop_flag.store(true, Ordering::SeqCst);
            let _ = win_control.stop();
            return Err(format!("Failed to create temp recording directory: {e}"));
        }
        let now_millis = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let output_path = temp_dir.join(format!("zoomix-rec-{}-{}.mp4", now_millis, std::process::id()));

        let (init_tx, init_rx) = std::sync::mpsc::channel::<Result<bool, String>>();
        let timing_enc = state.timing.clone();
        let paused_enc = state.paused.clone();
        let stop_enc = stop_flag.clone();
        let raw_hub_enc = raw_hub.clone();
        let output_path_enc = output_path.clone();

        let encoder_join = std::thread::Builder::new()
            .name("zoomix-mf-encoder".to_string())
            .spawn(move || -> Result<Option<FinishedTempRecording>, String> {
                let encoder = match MfMp4Encoder::create(
                    &output_path_enc,
                    out_w,
                    out_h,
                    fps,
                    video_bitrate,
                    want_audio,
                ) {
                    Ok(enc) => {
                        let _ = init_tx.send(Ok(enc.has_audio_stream()));
                        enc
                    }
                    Err(err) => {
                        let _ = init_tx.send(Err(err.clone()));
                        return Err(err);
                    }
                };

                let use_audio = encoder.has_audio_stream();
                let mut scaler = BilinearScaler::new(out_w as usize, out_h as usize);
                let mut active_src_w: usize = 0;
                let mut active_src_h: usize = 0;
                let mut active_bgra: Vec<u8> = Vec::new();
                let mut last_seq: u64 = 0;
                let mut first_video_ts_us: Option<u64> = None;

                // Wait for first frame from WGC (up to ~1.5s)
                {
                    let mut guard = raw_hub_enc.slot.lock().unwrap_or_else(|e| e.into_inner());
                    let wait_start = Instant::now();
                    while guard.seq == 0 && !guard.closed && !stop_enc.load(Ordering::SeqCst) {
                        if wait_start.elapsed() >= Duration::from_millis(1500) {
                            break;
                        }
                        let (next_g, _) = raw_hub_enc
                            .notify
                            .wait_timeout(guard, Duration::from_millis(25))
                            .unwrap_or_else(|e| e.into_inner());
                        guard = next_g;
                    }
                    if guard.seq > 0 && !guard.bgra.is_empty() {
                        last_seq = guard.seq;
                        active_src_w = guard.width;
                        active_src_h = guard.height;
                        first_video_ts_us = Some(guard.timestamp_us);
                        active_bgra.clear();
                        active_bgra.extend_from_slice(&guard.bgra);
                    }
                }

                let Some(origin_us) = first_video_ts_us else {
                    drop(encoder);
                    let _ = std::fs::remove_file(&output_path_enc);
                    return Ok(None);
                };

                let mut sys_aligner = sys_stream
                    .as_ref()
                    .map(|s| StreamAudioAligner::new(s.queue.clone(), origin_us));
                let mut mic_aligner = mic_stream
                    .as_ref()
                    .map(|s| StreamAudioAligner::new(s.queue.clone(), origin_us));

                let mut frame_idx: u64 = 0;
                let mut written_audio_frames: u64 = 0;
                let mut pcm_i16_scratch: Vec<i16> =
                    Vec::with_capacity(AUDIO_ENCODE_BLOCK_FRAMES * 2);

                let flush_audio_window = |target_rel_us: u64,
                                          flush_tail: bool,
                                          written_frames: &mut u64,
                                          sys_a: &mut Option<StreamAudioAligner>,
                                          mic_a: &mut Option<StreamAudioAligner>,
                                          pcm_buf: &mut Vec<i16>|
                 -> Result<(), String> {
                    if !use_audio {
                        return Ok(());
                    }
                    let abs_target = origin_us.saturating_add(target_rel_us);
                    if let Some(ref mut sa) = sys_a {
                        sa.pump_up_to(abs_target);
                    }
                    if let Some(ref mut ma) = mic_a {
                        ma.pump_up_to(abs_target);
                    }

                    let target_total_frames =
                        (target_rel_us.saturating_mul(TARGET_AUDIO_SR as u64)) / 1_000_000;
                    let mut remaining_needed =
                        target_total_frames.saturating_sub(*written_frames) as usize;
                    if remaining_needed == 0 {
                        return Ok(());
                    }

                    loop {
                        let sys_avail = sys_a.as_ref().map(|a| a.fifo.len() / 2);
                        let mic_avail = mic_a.as_ref().map(|a| a.fifo.len() / 2);
                        let ready_frames = match (sys_avail, mic_avail) {
                            (Some(s), Some(m)) => s.min(m),
                            (Some(s), None) => s,
                            (None, Some(m)) => m,
                            (None, None) => 0,
                        };
                        let avail = ready_frames.min(remaining_needed);
                        if avail == 0 {
                            break;
                        }
                        if !flush_tail && avail < AUDIO_ENCODE_BLOCK_FRAMES {
                            break;
                        }
                        let take = if flush_tail {
                            avail.min(AUDIO_ENCODE_BLOCK_FRAMES)
                        } else {
                            AUDIO_ENCODE_BLOCK_FRAMES
                        };
                        pcm_buf.clear();
                        for _ in 0..take {
                            let (sl, sr) = if let Some(ref mut sa) = sys_a {
                                (
                                    sa.fifo.pop_front().unwrap_or(0.0),
                                    sa.fifo.pop_front().unwrap_or(0.0),
                                )
                            } else {
                                (0.0, 0.0)
                            };
                            let (ml, mr) = if let Some(ref mut ma) = mic_a {
                                (
                                    ma.fifo.pop_front().unwrap_or(0.0),
                                    ma.fifo.pop_front().unwrap_or(0.0),
                                )
                            } else {
                                (0.0, 0.0)
                            };
                            let l = match (sys_a.is_some(), mic_a.is_some()) {
                                (true, true) => soft_mix_sample(sl, ml),
                                (true, false) => sl,
                                (false, true) => ml,
                                (false, false) => 0.0,
                            };
                            let r = match (sys_a.is_some(), mic_a.is_some()) {
                                (true, true) => soft_mix_sample(sr, mr),
                                (true, false) => sr,
                                (false, true) => mr,
                                (false, false) => 0.0,
                            };
                            pcm_buf.push(f32_to_i16(l));
                            pcm_buf.push(f32_to_i16(r));
                        }
                        let pts_100ns =
                            (((*written_frames as i128) * 10_000_000) / (TARGET_AUDIO_SR as i128)) as i64;
                        let next_written = *written_frames + take as u64;
                        let end_100ns =
                            (((next_written as i128) * 10_000_000) / (TARGET_AUDIO_SR as i128)) as i64;
                        encoder.write_audio_pcm_i16(pcm_buf, pts_100ns, end_100ns - pts_100ns)?;
                        *written_frames = next_written;
                        remaining_needed = remaining_needed.saturating_sub(take);
                    }
                    Ok(())
                };

                loop {
                    if stop_enc.load(Ordering::SeqCst) {
                        break;
                    }
                    if paused_enc.load(Ordering::SeqCst) {
                        std::thread::sleep(Duration::from_millis(12));
                        continue;
                    }

                    // Pull latest frame from WGC hub if newer arrived
                    let mut source_closed = false;
                    {
                        let guard = raw_hub_enc.slot.lock().unwrap_or_else(|e| e.into_inner());
                        if guard.closed {
                            source_closed = true;
                        } else if guard.seq > last_seq && !guard.bgra.is_empty() {
                            last_seq = guard.seq;
                            active_src_w = guard.width;
                            active_src_h = guard.height;
                            active_bgra.clear();
                            active_bgra.extend_from_slice(&guard.bgra);
                        }
                    }
                    if source_closed {
                        break;
                    }

                    let active_now_us = {
                        let g = timing_enc.lock().unwrap_or_else(|e| e.into_inner());
                        match *g {
                            Some(ref tm) => tm.elapsed_active_us(),
                            None => origin_us,
                        }
                    };
                    let rel_us = active_now_us.saturating_sub(origin_us);
                    let target_idx = (((rel_us as u128) * (fps as u128)) / 1_000_000) as u64;

                    while frame_idx <= target_idx && !stop_enc.load(Ordering::SeqCst) {
                        // Refresh newest frame before encoding catch-up frame
                        {
                            let guard = raw_hub_enc.slot.lock().unwrap_or_else(|e| e.into_inner());
                            if guard.seq > last_seq && !guard.bgra.is_empty() {
                                last_seq = guard.seq;
                                active_src_w = guard.width;
                                active_src_h = guard.height;
                                active_bgra.clear();
                                active_bgra.extend_from_slice(&guard.bgra);
                            }
                        }

                        let scaled = scaler.scale(&active_bgra, active_src_w, active_src_h);
                        let pts = pts_100ns_for_frame(frame_idx, fps);
                        let next_pts = pts_100ns_for_frame(frame_idx + 1, fps);
                        encoder.write_video_frame_bgra(scaled, pts, (next_pts - pts).max(1))?;
                        frame_idx += 1;
                    }

                    let video_head_us = ((frame_idx as u128 * 1_000_000) / (fps as u128)) as u64;
                    let safe_audio_us = video_head_us.saturating_sub(AUDIO_JITTER_CUSHION_US);
                    if safe_audio_us > 0 {
                        flush_audio_window(
                            safe_audio_us,
                            false,
                            &mut written_audio_frames,
                            &mut sys_aligner,
                            &mut mic_aligner,
                            &mut pcm_i16_scratch,
                        )?;
                    }

                    // Sleep efficiently until next CFR frame slot
                    let next_frame_rel_us = (((frame_idx as u128) * 1_000_000) / (fps as u128)) as u64;
                    let now_rel_us = {
                        let g = timing_enc.lock().unwrap_or_else(|e| e.into_inner());
                        match *g {
                            Some(ref tm) => tm.elapsed_active_us().saturating_sub(origin_us),
                            None => next_frame_rel_us,
                        }
                    };
                    let wait_us = next_frame_rel_us.saturating_sub(now_rel_us);
                    if wait_us > 500 {
                        std::thread::sleep(Duration::from_micros(wait_us.min(8_000)));
                    } else {
                        std::thread::yield_now();
                    }
                }

                if frame_idx == 0 && !active_bgra.is_empty() && active_src_w > 0 && active_src_h > 0 {
                    let scaled = scaler.scale(&active_bgra, active_src_w, active_src_h);
                    let pts = pts_100ns_for_frame(0, fps);
                    let next_pts = pts_100ns_for_frame(1, fps);
                    let _ = encoder.write_video_frame_bgra(scaled, pts, (next_pts - pts).max(1));
                    frame_idx = 1;
                }

                let final_video_dur_us = ((frame_idx as u128 * 1_000_000) / (fps as u128)) as u64;
                if final_video_dur_us > 0 {
                    let _ = flush_audio_window(
                        final_video_dur_us,
                        true,
                        &mut written_audio_frames,
                        &mut sys_aligner,
                        &mut mic_aligner,
                        &mut pcm_i16_scratch,
                    );
                }

                encoder.finalize()?;

                Ok(Some(FinishedTempRecording {
                    file_path: output_path_enc,
                    width: out_w,
                    height: out_h,
                    duration_sec: (frame_idx as f64) / (fps as f64),
                    has_audio: use_audio,
                    first_video_ts_us: origin_us,
                }))
            })
            .map_err(|e| format!("Failed to spawn encoder thread: {e}"))?;

        let encoder_audio_ready = match init_rx.recv_timeout(Duration::from_secs(4)) {
            Ok(Ok(has_a)) => has_a,
            Ok(Err(err)) => {
                stop_flag.store(true, Ordering::SeqCst);
                notify.notify_all();
                let _ = win_control.stop();
                let _ = encoder_join.join();
                return Err(err);
            }
            Err(_) => {
                stop_flag.store(true, Ordering::SeqCst);
                notify.notify_all();
                let _ = win_control.stop();
                let _ = encoder_join.join();
                return Err("Timed out initializing hardware video encoder".to_string());
            }
        };

        {
            let mut g = state.handles.lock().unwrap_or_else(|e| e.into_inner());
            *g = Some(ActiveSessionHandles {
                stop_flag,
                win_control: Some(win_control),
                raw_notify: notify,
                encoder_join: Some(encoder_join),
            });
        }

        Ok(NativeCaptureInfo {
            width: out_w,
            height: out_h,
            pixel_format: "bgra".to_string(),
            has_system_audio: has_system_audio && encoder_audio_ready,
            has_mic_audio: has_mic_audio && encoder_audio_ready,
            direct_to_disk: true,
            is_screen: opts.is_screen,
        })
    }
}

#[cfg(target_os = "macos")]
mod mac_impl {
    use super::*;
    use image::imageops::FilterType;
    use xcap::{Monitor, Window};

    fn rgba_image_to_thumb(img: &image::RgbaImage) -> String {
        let sw = img.width().max(1);
        let sh = img.height().max(1);
        let scale = (360.0 / sw as f64).min(202.0 / sh as f64).min(1.0);
        let tw = ((sw as f64 * scale).round() as u32).max(64);
        let th = ((sh as f64 * scale).round() as u32).max(36);
        let resized = image::imageops::resize(img, tw, th, FilterType::Triangle);
        let raw = resized.as_raw();
        let mut rgb = Vec::with_capacity((tw * th * 3) as usize);
        for px in raw.chunks_exact(4) {
            rgb.push(px[0]);
            rgb.push(px[1]);
            rgb.push(px[2]);
        }
        encode_rgb_to_jpeg_data_url(&rgb, tw, th)
    }

    pub fn list_sources() -> Vec<DesktopCaptureSourceDto> {
        let mut out: Vec<DesktopCaptureSourceDto> = Vec::new();
        if let Ok(monitors) = Monitor::all() {
            for (idx, mon) in monitors.into_iter().enumerate() {
                let id = mon.id().unwrap_or(idx as u32);
                let w = mon.width().unwrap_or(1920).max(1);
                let h = mon.height().unwrap_or(1080).max(1);
                let name = mon
                    .friendly_name()
                    .or_else(|_| mon.name())
                    .unwrap_or_else(|_| format!("Display {}", idx + 1));
                let thumb = mon
                    .capture_image()
                    .map(|img| rgba_image_to_thumb(&img))
                    .unwrap_or_default();
                out.push(DesktopCaptureSourceDto {
                    id: format!("screen:{}", id),
                    name,
                    display_id: id.to_string(),
                    is_screen: true,
                    width: w,
                    height: h,
                    thumbnail_data_url: thumb,
                    app_icon_data_url: None,
                });
            }
        }

        if let Ok(windows) = Window::all() {
            for win in windows {
                if win.is_minimized().unwrap_or(false) {
                    continue;
                }
                let title = win.title().unwrap_or_default().trim().to_string();
                let app_name = win.app_name().unwrap_or_default();
                if title.is_empty() || app_name.eq_ignore_ascii_case("Zoomix Studio") {
                    continue;
                }
                let w = win.width().unwrap_or(0);
                let h = win.height().unwrap_or(0);
                if w < 80 || h < 60 {
                    continue;
                }
                let Ok(img) = win.capture_image() else {
                    continue;
                };
                let thumb = rgba_image_to_thumb(&img);
                if thumb.is_empty() {
                    continue;
                }
                let id = win.id().unwrap_or(0);
                out.push(DesktopCaptureSourceDto {
                    id: format!("win:{}", id),
                    name: title,
                    display_id: String::new(),
                    is_screen: false,
                    width: w,
                    height: h,
                    thumbnail_data_url: thumb,
                    app_icon_data_url: None,
                });
            }
        }
        out
    }

    pub fn start_capture(
        state: &NativeCaptureState,
        opts: &StartNativeCaptureOptions,
    ) -> Result<NativeCaptureInfo, String> {
        state.stop();
        {
            let mut slot = state.frame_slot.lock().unwrap_or_else(|e| e.into_inner());
            slot.seq = 0;
            slot.closed = false;
            slot.packet.clear();
        }

        let stop_flag = Arc::new(AtomicBool::new(false));
        state.paused.store(false, Ordering::SeqCst);
        {
            let mut tm = state.timing.lock().unwrap_or_else(|e| e.into_inner());
            *tm = Some(SessionTiming::new());
        }

        let (src_w, src_h, mon_id_opt, win_id_opt) = if opts.is_screen {
            let target_id = opts
                .source_id
                .strip_prefix("screen:")
                .unwrap_or(&opts.source_id)
                .parse::<u32>()
                .map_err(|_| "Invalid monitor id".to_string())?;
            let monitors = Monitor::all().map_err(|e| format!("{e}"))?;
            let mon = monitors
                .into_iter()
                .find(|m| m.id().ok() == Some(target_id))
                .ok_or_else(|| "Selected display not found".to_string())?;
            let w = mon.width().unwrap_or(1920).max(2);
            let h = mon.height().unwrap_or(1080).max(2);
            let mx = mon.x().unwrap_or(0) as f64;
            let my = mon.y().unwrap_or(0) as f64;
            let mut b = state.bounds.lock().unwrap_or_else(|e| e.into_inner());
            b.active = true;
            b.origin_x = mx;
            b.origin_y = my;
            b.width = w as f64;
            b.height = h as f64;
            (w, h, Some(target_id), None)
        } else {
            let target_id = opts
                .source_id
                .strip_prefix("win:")
                .unwrap_or(&opts.source_id)
                .parse::<u32>()
                .map_err(|_| "Invalid window id".to_string())?;
            let windows = Window::all().map_err(|e| format!("{e}"))?;
            let win = windows
                .into_iter()
                .find(|w| w.id().ok() == Some(target_id))
                .ok_or_else(|| "Selected window not found".to_string())?;
            let w = win.width().unwrap_or(1280).max(2);
            let h = win.height().unwrap_or(720).max(2);
            let wx = win.x().unwrap_or(0) as f64;
            let wy = win.y().unwrap_or(0) as f64;
            let mut b = state.bounds.lock().unwrap_or_else(|e| e.into_inner());
            b.active = true;
            b.origin_x = wx;
            b.origin_y = wy;
            b.width = w as f64;
            b.height = h as f64;
            (w, h, None, Some(target_id))
        };

        let (out_w, out_h) = compute_target_dimensions(src_w, src_h, &opts.quality);
        let fps = opts.fps.clamp(15, 120);
        let interval = Duration::from_micros((1_000_000.0 / fps as f64) as u64);

        let frame_slot = state.frame_slot.clone();
        let bounds = state.bounds.clone();
        let timing = state.timing.clone();
        let paused = state.paused.clone();
        let stop_thread = stop_flag.clone();
        let is_screen = opts.is_screen;

        std::thread::spawn(move || {
            let mut missing_ticks: u32 = 0;
            while !stop_thread.load(Ordering::SeqCst) {
                let tick_start = Instant::now();
                if !paused.load(Ordering::SeqCst) {
                    let img_opt = if is_screen {
                        mon_id_opt.and_then(|mid| {
                            Monitor::all()
                                .ok()
                                .and_then(|list| list.into_iter().find(|m| m.id().ok() == Some(mid)))
                                .and_then(|m| m.capture_image().ok())
                        })
                    } else {
                        win_id_opt.and_then(|wid| {
                            Window::all()
                                .ok()
                                .and_then(|list| list.into_iter().find(|w| w.id().ok() == Some(wid)))
                                .and_then(|w| {
                                    if let (Ok(wx), Ok(wy), Ok(ww), Ok(wh)) =
                                        (w.x(), w.y(), w.width(), w.height())
                                    {
                                        let mut b = bounds.lock().unwrap_or_else(|e| e.into_inner());
                                        b.active = true;
                                        b.origin_x = wx as f64;
                                        b.origin_y = wy as f64;
                                        b.width = (ww as f64).max(1.0);
                                        b.height = (wh as f64).max(1.0);
                                    }
                                    w.capture_image().ok()
                                })
                        })
                    };

                    if let Some(img) = img_opt {
                        missing_ticks = 0;
                        let ts_us = {
                            let g = timing.lock().unwrap_or_else(|e| e.into_inner());
                            match *g {
                                Some(ref t) => t.elapsed_active_us(),
                                None => 0,
                            }
                        };
                        let final_img = if img.width() == out_w && img.height() == out_h {
                            img
                        } else {
                            image::imageops::resize(&img, out_w, out_h, FilterType::Triangle)
                        };
                        let raw = final_img.into_raw();
                        let mut pkt = Vec::with_capacity(24 + raw.len());
                        pkt.resize(24, 0);
                        pkt.extend_from_slice(&raw);
                        let mut slot = frame_slot.lock().unwrap_or_else(|e| e.into_inner());
                        slot.width = out_w;
                        slot.height = out_h;
                        slot.timestamp_us = ts_us;
                        slot.pixel_format = 0; // RGBA
                        slot.closed = false;
                        slot.seq = slot.seq.saturating_add(1);
                        let seq_u32 = slot.seq as u32;
                        write_frame_header(&mut pkt, seq_u32, out_w, out_h, ts_us, 0, 0);
                        slot.packet = pkt;
                    } else if !is_screen {
                        missing_ticks = missing_ticks.saturating_add(1);
                        if missing_ticks >= 20 {
                            let mut slot = frame_slot.lock().unwrap_or_else(|e| e.into_inner());
                            slot.closed = true;
                            break;
                        }
                    }
                }
                let elapsed = tick_start.elapsed();
                if elapsed < interval {
                    std::thread::sleep(interval - elapsed);
                }
            }
        });

        let has_system_audio = if opts.include_system_audio {
            start_system_audio_loopback(
                state.audio_slot.clone(),
                state.timing.clone(),
                state.paused.clone(),
                stop_flag.clone(),
            )
        } else {
            false
        };

        {
            let mut g = state.handles.lock().unwrap_or_else(|e| e.into_inner());
            *g = Some(ActiveSessionHandles { stop_flag });
        }

        Ok(NativeCaptureInfo {
            width: out_w,
            height: out_h,
            pixel_format: "rgba".to_string(),
            has_system_audio,
            has_mic_audio: false,
            direct_to_disk: false,
            is_screen: opts.is_screen,
        })
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod other_impl {
    use super::*;
    pub fn list_sources() -> Vec<DesktopCaptureSourceDto> {
        Vec::new()
    }
    pub fn start_capture(
        _state: &NativeCaptureState,
        _opts: &StartNativeCaptureOptions,
    ) -> Result<NativeCaptureInfo, String> {
        Err("Native capture is only supported on Windows and macOS".to_string())
    }
}

pub fn list_sources_platform() -> Vec<DesktopCaptureSourceDto> {
    #[cfg(windows)]
    {
        win_impl::list_sources()
    }
    #[cfg(target_os = "macos")]
    {
        mac_impl::list_sources()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        other_impl::list_sources()
    }
}

pub fn start_capture_platform(
    state: &NativeCaptureState,
    opts: &StartNativeCaptureOptions,
) -> Result<NativeCaptureInfo, String> {
    #[cfg(windows)]
    {
        win_impl::start_capture(state, opts)
    }
    #[cfg(target_os = "macos")]
    {
        mac_impl::start_capture(state, opts)
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        other_impl::start_capture(state, opts)
    }
}
