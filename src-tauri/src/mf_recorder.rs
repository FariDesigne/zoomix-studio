use std::path::Path;
use windows::core::{GUID, HRESULT, PCWSTR};
use windows::Win32::Media::MediaFoundation::{
    IMFAttributes, IMFMediaBuffer, IMFSample, IMFSinkWriter, MFCreateAttributes,
    MFCreateMemoryBuffer, MFCreateMediaType, MFCreateSample, MFCreateSinkWriterFromURL,
    MFMediaType_Audio, MFMediaType_Video, MFShutdown, MFStartup, MFVideoFormat_H264,
    MFVideoFormat_RGB32, MFAudioFormat_AAC, MFAudioFormat_PCM, MF_LOW_LATENCY,
    MF_MT_AAC_PAYLOAD_TYPE, MF_MT_ALL_SAMPLES_INDEPENDENT, MF_MT_AUDIO_AVG_BYTES_PER_SECOND,
    MF_MT_AUDIO_BITS_PER_SAMPLE, MF_MT_AUDIO_BLOCK_ALIGNMENT, MF_MT_AUDIO_NUM_CHANNELS,
    MF_MT_AUDIO_SAMPLES_PER_SECOND, MF_MT_AVG_BITRATE, MF_MT_DEFAULT_STRIDE, MF_MT_FRAME_RATE,
    MF_MT_FRAME_SIZE, MF_MT_INTERLACE_MODE, MF_MT_MAX_KEYFRAME_SPACING, MF_MT_MPEG2_PROFILE,
    MF_MT_PIXEL_ASPECT_RATIO, MF_MT_MAJOR_TYPE, MF_MT_SUBTYPE,
    MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, MF_SINK_WRITER_DISABLE_THROTTLING, MF_VERSION,
};
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

const RPC_E_CHANGED_MODE_CODE: i32 = -2147417850; // 0x80010106
const MF_VIDEO_INTERLACE_PROGRESSIVE: u32 = 2;
const H264_PROFILE_HIGH: u32 = 100;
const H264_PROFILE_MAIN: u32 = 77;
const AAC_AVG_BYTES_PER_SEC_192K: u32 = 24_000;
const PCM_SAMPLE_RATE: u32 = 48_000;
const PCM_CHANNELS: u32 = 2;
const PCM_BITS_PER_SAMPLE: u32 = 16;
const PCM_BLOCK_ALIGN: u32 = PCM_CHANNELS * (PCM_BITS_PER_SAMPLE / 8);
const PCM_AVG_BYTES_PER_SEC: u32 = PCM_SAMPLE_RATE * PCM_BLOCK_ALIGN;

#[inline]
fn pack_u64_pair(high: u32, low: u32) -> u64 {
    ((high as u64) << 32) | (low as u64)
}

fn fmt_mf_err(step: &str, err: windows::core::Error) -> String {
    format!("{step}: {err} (0x{:08X})", err.code().0 as u32)
}

struct ComGuard {
    should_uninit: bool,
}

impl ComGuard {
    fn init() -> Result<Self, String> {
        let hr: HRESULT = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        if hr.is_ok() {
            Ok(Self {
                should_uninit: true,
            })
        } else if hr.0 == RPC_E_CHANGED_MODE_CODE {
            Ok(Self {
                should_uninit: false,
            })
        } else {
            Err(format!("CoInitializeEx failed: 0x{:08X}", hr.0 as u32))
        }
    }
}

impl Drop for ComGuard {
    fn drop(&mut self) {
        if self.should_uninit {
            unsafe {
                CoUninitialize();
            }
        }
    }
}

struct MfStartupGuard;

impl MfStartupGuard {
    fn init() -> Result<Self, String> {
        unsafe { MFStartup(MF_VERSION, 0) }
            .map_err(|e| fmt_mf_err("MFStartup failed", e))?;
        Ok(Self)
    }
}

impl Drop for MfStartupGuard {
    fn drop(&mut self) {
        unsafe {
            let _ = MFShutdown();
        }
    }
}

struct BufferLockGuard<'a> {
    buf: &'a IMFMediaBuffer,
}

impl<'a> BufferLockGuard<'a> {
    unsafe fn lock(buf: &'a IMFMediaBuffer) -> Result<(Self, *mut u8), String> {
        let mut ptr: *mut u8 = std::ptr::null_mut();
        buf.Lock(&mut ptr, None, None)
            .map_err(|e| fmt_mf_err("IMFMediaBuffer::Lock failed", e))?;
        Ok((Self { buf }, ptr))
    }
}

impl Drop for BufferLockGuard<'_> {
    fn drop(&mut self) {
        unsafe {
            let _ = self.buf.Unlock();
        }
    }
}

#[derive(Clone, Copy)]
struct EncoderTierConfig {
    enable_hardware: bool,
    low_latency: bool,
    h264_profile: u32,
    set_keyframe_spacing: bool,
}

fn configure_writer_for_tier(
    path_u16: &[u16],
    width: u32,
    height: u32,
    fps: u32,
    video_bitrate_bps: u32,
    keyframe_spacing: u32,
    want_audio: bool,
    tier: EncoderTierConfig,
) -> Result<(IMFSinkWriter, u32, Option<u32>), String> {
    unsafe {
        let mut attrs: Option<IMFAttributes> = None;
        MFCreateAttributes(&mut attrs, 4)
            .map_err(|e| fmt_mf_err("MFCreateAttributes failed", e))?;
        let attrs = attrs.ok_or_else(|| "MFCreateAttributes returned None".to_string())?;

        attrs
            .SetUINT32(
                &MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS,
                if tier.enable_hardware { 1 } else { 0 },
            )
            .map_err(|e| fmt_mf_err("Set hardware transforms failed", e))?;

        let _ = attrs.SetUINT32(&MF_SINK_WRITER_DISABLE_THROTTLING, 1);
        if tier.low_latency {
            let _ = attrs.SetUINT32(&MF_LOW_LATENCY, 1);
        }

        let writer = MFCreateSinkWriterFromURL(
            PCWSTR(path_u16.as_ptr()),
            None,
            Some(&attrs),
        )
        .map_err(|e| fmt_mf_err("MFCreateSinkWriterFromURL failed", e))?;

        let frame_size = pack_u64_pair(width, height);
        let frame_rate = pack_u64_pair(fps, 1);
        let pixel_aspect = pack_u64_pair(1, 1);

        let out_video_type = MFCreateMediaType()
            .map_err(|e| fmt_mf_err("MFCreateMediaType video out failed", e))?;
        let mt_video: GUID = MFMediaType_Video;
        let sub_h264: GUID = MFVideoFormat_H264;
        out_video_type
            .SetGUID(&MF_MT_MAJOR_TYPE, &mt_video)
            .map_err(|e| fmt_mf_err("Set video out major type failed", e))?;
        out_video_type
            .SetGUID(&MF_MT_SUBTYPE, &sub_h264)
            .map_err(|e| fmt_mf_err("Set video out subtype failed", e))?;
        out_video_type
            .SetUINT32(&MF_MT_AVG_BITRATE, video_bitrate_bps)
            .map_err(|e| fmt_mf_err("Set video bitrate failed", e))?;
        out_video_type
            .SetUINT32(&MF_MT_INTERLACE_MODE, MF_VIDEO_INTERLACE_PROGRESSIVE)
            .map_err(|e| fmt_mf_err("Set video interlace mode failed", e))?;
        out_video_type
            .SetUINT64(&MF_MT_FRAME_SIZE, frame_size)
            .map_err(|e| fmt_mf_err("Set video frame size failed", e))?;
        out_video_type
            .SetUINT64(&MF_MT_FRAME_RATE, frame_rate)
            .map_err(|e| fmt_mf_err("Set video frame rate failed", e))?;
        out_video_type
            .SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pixel_aspect)
            .map_err(|e| fmt_mf_err("Set video aspect ratio failed", e))?;
        let _ = out_video_type.SetUINT32(&MF_MT_MPEG2_PROFILE, tier.h264_profile);
        if tier.set_keyframe_spacing {
            let _ = out_video_type.SetUINT32(&MF_MT_MAX_KEYFRAME_SPACING, keyframe_spacing);
        }

        let video_stream_idx = writer
            .AddStream(&out_video_type)
            .map_err(|e| fmt_mf_err("AddStream H264 failed", e))?;

        let in_video_type = MFCreateMediaType()
            .map_err(|e| fmt_mf_err("MFCreateMediaType video in failed", e))?;
        let sub_rgb32: GUID = MFVideoFormat_RGB32;
        in_video_type
            .SetGUID(&MF_MT_MAJOR_TYPE, &mt_video)
            .map_err(|e| fmt_mf_err("Set video in major type failed", e))?;
        in_video_type
            .SetGUID(&MF_MT_SUBTYPE, &sub_rgb32)
            .map_err(|e| fmt_mf_err("Set video in subtype failed", e))?;
        in_video_type
            .SetUINT32(&MF_MT_INTERLACE_MODE, MF_VIDEO_INTERLACE_PROGRESSIVE)
            .map_err(|e| fmt_mf_err("Set video in interlace failed", e))?;
        in_video_type
            .SetUINT64(&MF_MT_FRAME_SIZE, frame_size)
            .map_err(|e| fmt_mf_err("Set video in frame size failed", e))?;
        in_video_type
            .SetUINT64(&MF_MT_FRAME_RATE, frame_rate)
            .map_err(|e| fmt_mf_err("Set video in frame rate failed", e))?;
        in_video_type
            .SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pixel_aspect)
            .map_err(|e| fmt_mf_err("Set video in aspect ratio failed", e))?;
        in_video_type
            .SetUINT32(&MF_MT_DEFAULT_STRIDE, width.saturating_mul(4))
            .map_err(|e| fmt_mf_err("Set video default stride failed", e))?;
        let _ = in_video_type.SetUINT32(&MF_MT_ALL_SAMPLES_INDEPENDENT, 1);

        writer
            .SetInputMediaType(video_stream_idx, &in_video_type, None)
            .map_err(|e| fmt_mf_err("SetInputMediaType RGB32 failed", e))?;

        // Audio stream configuration is best-effort so stripped Windows builds never abort video recording
        let audio_stream_idx = if want_audio {
            configure_aac_audio_stream(&writer).ok()
        } else {
            None
        };

        writer
            .BeginWriting()
            .map_err(|e| fmt_mf_err("IMFSinkWriter::BeginWriting failed", e))?;

        Ok((writer, video_stream_idx, audio_stream_idx))
    }
}

unsafe fn configure_aac_audio_stream(writer: &IMFSinkWriter) -> Result<u32, String> {
    let mt_audio: GUID = MFMediaType_Audio;
    let sub_aac: GUID = MFAudioFormat_AAC;
    let sub_pcm: GUID = MFAudioFormat_PCM;

    let out_audio = MFCreateMediaType()
        .map_err(|e| fmt_mf_err("MFCreateMediaType AAC failed", e))?;
    out_audio
        .SetGUID(&MF_MT_MAJOR_TYPE, &mt_audio)
        .map_err(|e| fmt_mf_err("Set audio out major failed", e))?;
    out_audio
        .SetGUID(&MF_MT_SUBTYPE, &sub_aac)
        .map_err(|e| fmt_mf_err("Set audio out subtype failed", e))?;
    out_audio
        .SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, PCM_BITS_PER_SAMPLE)
        .map_err(|e| fmt_mf_err("Set audio out bps failed", e))?;
    out_audio
        .SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, PCM_SAMPLE_RATE)
        .map_err(|e| fmt_mf_err("Set audio out sample rate failed", e))?;
    out_audio
        .SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, PCM_CHANNELS)
        .map_err(|e| fmt_mf_err("Set audio out channels failed", e))?;
    out_audio
        .SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, AAC_AVG_BYTES_PER_SEC_192K)
        .map_err(|e| fmt_mf_err("Set audio out avg bitrate failed", e))?;
    let _ = out_audio.SetUINT32(&MF_MT_AAC_PAYLOAD_TYPE, 0);

    let stream_idx = writer
        .AddStream(&out_audio)
        .map_err(|e| fmt_mf_err("AddStream AAC failed", e))?;

    let in_audio = MFCreateMediaType()
        .map_err(|e| fmt_mf_err("MFCreateMediaType PCM failed", e))?;
    in_audio
        .SetGUID(&MF_MT_MAJOR_TYPE, &mt_audio)
        .map_err(|e| fmt_mf_err("Set audio in major failed", e))?;
    in_audio
        .SetGUID(&MF_MT_SUBTYPE, &sub_pcm)
        .map_err(|e| fmt_mf_err("Set audio in subtype failed", e))?;
    in_audio
        .SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, PCM_BITS_PER_SAMPLE)
        .map_err(|e| fmt_mf_err("Set audio in bps failed", e))?;
    in_audio
        .SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, PCM_SAMPLE_RATE)
        .map_err(|e| fmt_mf_err("Set audio in sample rate failed", e))?;
    in_audio
        .SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, PCM_CHANNELS)
        .map_err(|e| fmt_mf_err("Set audio in channels failed", e))?;
    in_audio
        .SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, PCM_BLOCK_ALIGN)
        .map_err(|e| fmt_mf_err("Set audio in block align failed", e))?;
    in_audio
        .SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, PCM_AVG_BYTES_PER_SEC)
        .map_err(|e| fmt_mf_err("Set audio in avg bytes failed", e))?;

    writer
        .SetInputMediaType(stream_idx, &in_audio, None)
        .map_err(|e| fmt_mf_err("SetInputMediaType PCM failed", e))?;

    Ok(stream_idx)
}

pub struct MfMp4Encoder {
    _com: ComGuard,
    _mf: MfStartupGuard,
    writer: IMFSinkWriter,
    video_stream_idx: u32,
    audio_stream_idx: Option<u32>,
    expected_frame_bytes: usize,
}

impl MfMp4Encoder {
    pub fn create(
        output_path: &Path,
        width: u32,
        height: u32,
        fps: u32,
        video_bitrate_bps: u32,
        want_audio: bool,
    ) -> Result<Self, String> {
        let even_w = (width & !1).max(2);
        let even_h = (height & !1).max(2);
        let safe_fps = fps.clamp(15, 120);
        let keyframe_spacing = (safe_fps / 2).max(15);

        let com = ComGuard::init()?;
        let mf = MfStartupGuard::init()?;

        let mut path_u16: Vec<u16> = output_path
            .as_os_str()
            .to_string_lossy()
            .encode_utf16()
            .collect();
        path_u16.push(0);

        let tiers = [
            EncoderTierConfig {
                enable_hardware: true,
                low_latency: true,
                h264_profile: H264_PROFILE_HIGH,
                set_keyframe_spacing: true,
            },
            EncoderTierConfig {
                enable_hardware: true,
                low_latency: false,
                h264_profile: H264_PROFILE_MAIN,
                set_keyframe_spacing: false,
            },
            EncoderTierConfig {
                enable_hardware: false,
                low_latency: false,
                h264_profile: H264_PROFILE_MAIN,
                set_keyframe_spacing: false,
            },
        ];

        let mut last_err = String::from("Failed to initialize Media Foundation SinkWriter");
        for tier in tiers {
            if output_path.exists() {
                let _ = std::fs::remove_file(output_path);
            }
            match configure_writer_for_tier(
                &path_u16,
                even_w,
                even_h,
                safe_fps,
                video_bitrate_bps,
                keyframe_spacing,
                want_audio,
                tier,
            ) {
                Ok((writer, video_stream_idx, audio_stream_idx)) => {
                    return Ok(Self {
                        _com: com,
                        _mf: mf,
                        writer,
                        video_stream_idx,
                        audio_stream_idx,
                        expected_frame_bytes: (even_w as usize) * (even_h as usize) * 4,
                    });
                }
                Err(e) => {
                    last_err = e;
                }
            }
        }

        Err(last_err)
    }

    pub fn has_audio_stream(&self) -> bool {
        self.audio_stream_idx.is_some()
    }

    pub fn write_video_frame_bgra(
        &self,
        bgra: &[u8],
        pts_100ns: i64,
        dur_100ns: i64,
    ) -> Result<(), String> {
        if bgra.len() < self.expected_frame_bytes {
            return Err("Video frame buffer smaller than expected RGB32 frame".to_string());
        }
        unsafe {
            let buffer = MFCreateMemoryBuffer(self.expected_frame_bytes as u32)
                .map_err(|e| fmt_mf_err("MFCreateMemoryBuffer video failed", e))?;
            {
                let (_lock, dst_ptr) = BufferLockGuard::lock(&buffer)?;
                std::ptr::copy_nonoverlapping(bgra.as_ptr(), dst_ptr, self.expected_frame_bytes);
            }
            buffer
                .SetCurrentLength(self.expected_frame_bytes as u32)
                .map_err(|e| fmt_mf_err("SetCurrentLength video failed", e))?;

            let sample: IMFSample = MFCreateSample()
                .map_err(|e| fmt_mf_err("MFCreateSample video failed", e))?;
            sample
                .AddBuffer(&buffer)
                .map_err(|e| fmt_mf_err("AddBuffer video failed", e))?;
            sample
                .SetSampleTime(pts_100ns)
                .map_err(|e| fmt_mf_err("SetSampleTime video failed", e))?;
            sample
                .SetSampleDuration(dur_100ns)
                .map_err(|e| fmt_mf_err("SetSampleDuration video failed", e))?;

            self.writer
                .WriteSample(self.video_stream_idx, &sample)
                .map_err(|e| fmt_mf_err("WriteSample video failed", e))?;
        }
        Ok(())
    }

    pub fn write_audio_pcm_i16(
        &self,
        pcm_interleaved: &[i16],
        pts_100ns: i64,
        dur_100ns: i64,
    ) -> Result<(), String> {
        let Some(audio_idx) = self.audio_stream_idx else {
            return Ok(());
        };
        if pcm_interleaved.is_empty() {
            return Ok(());
        }
        let byte_len = pcm_interleaved.len() * std::mem::size_of::<i16>();
        unsafe {
            let buffer = MFCreateMemoryBuffer(byte_len as u32)
                .map_err(|e| fmt_mf_err("MFCreateMemoryBuffer audio failed", e))?;
            {
                let (_lock, dst_ptr) = BufferLockGuard::lock(&buffer)?;
                std::ptr::copy_nonoverlapping(
                    pcm_interleaved.as_ptr() as *const u8,
                    dst_ptr,
                    byte_len,
                );
            }
            buffer
                .SetCurrentLength(byte_len as u32)
                .map_err(|e| fmt_mf_err("SetCurrentLength audio failed", e))?;

            let sample: IMFSample = MFCreateSample()
                .map_err(|e| fmt_mf_err("MFCreateSample audio failed", e))?;
            sample
                .AddBuffer(&buffer)
                .map_err(|e| fmt_mf_err("AddBuffer audio failed", e))?;
            sample
                .SetSampleTime(pts_100ns)
                .map_err(|e| fmt_mf_err("SetSampleTime audio failed", e))?;
            sample
                .SetSampleDuration(dur_100ns)
                .map_err(|e| fmt_mf_err("SetSampleDuration audio failed", e))?;

            self.writer
                .WriteSample(audio_idx, &sample)
                .map_err(|e| fmt_mf_err("WriteSample audio failed", e))?;
        }
        Ok(())
    }

    pub fn finalize(self) -> Result<(), String> {
        unsafe {
            self.writer
                .Finalize()
                .map_err(|e| fmt_mf_err("IMFSinkWriter::Finalize failed", e))
        }
    }
}
