use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Position, RunEvent, Size, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorConfigPayload {
    pub cursor_size: Option<f64>,
    pub cursor_style: Option<String>,
    pub cursor_category: Option<String>,
    pub hide_when_idle: Option<bool>,
    pub click_sound: Option<bool>,
    pub click_effect_mode: Option<String>,
    pub click_effect_variant: Option<String>,
    pub show_spotlight: Option<bool>,
    pub show_click_ripple: Option<bool>,
    pub spotlight_color: Option<String>,
    pub spotlight_size: Option<f64>,
    pub spotlight_opacity: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorNormalizedPoint {
    pub x: f64,
    pub y: f64,
    pub left_down: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OverlayStateEvent {
    x: f64,
    y: f64,
    visible: bool,
    just_clicked: bool,
}

static OS_CURSOR_HIDDEN: AtomicBool = AtomicBool::new(false);

fn is_custom_cursor_config(cfg: &Option<CursorConfigPayload>) -> bool {
    match cfg {
        Some(c) => match &c.cursor_style {
            Some(style) => !style.is_empty() && style != "system",
            None => false,
        },
        None => false,
    }
}

#[cfg(windows)]
mod platform_cursor {
    use super::OS_CURSOR_HIDDEN;
    use std::sync::atomic::Ordering;
    use windows_sys::Win32::Graphics::Gdi::{CreateBitmap, DeleteObject};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateCursor, CreateIconIndirect, SetSystemCursor, SystemParametersInfoW, ICONINFO,
        SPI_SETCURSORS,
    };

    const CURSOR_IDS: [u32; 14] = [
        32512, 32513, 32514, 32515, 32516, 32642, 32643, 32644, 32645, 32646, 32648, 32649, 32650,
        32651,
    ];

    unsafe fn create_blank_cursor() -> *mut core::ffi::c_void {
        let h_inst = GetModuleHandleW(std::ptr::null());
        let and_mask = [0xFFu8; 128];
        let xor_mask = [0x00u8; 128];
        let h_cur = CreateCursor(
            h_inst,
            0,
            0,
            32,
            32,
            and_mask.as_ptr() as *const _,
            xor_mask.as_ptr() as *const _,
        );
        if !h_cur.is_null() {
            return h_cur;
        }

        let one_and: [u8; 4] = [0xFF, 0xFF, 0xFF, 0xFF];
        let one_xor: [u8; 4] = [0x00, 0x00, 0x00, 0x00];
        let h_and = CreateBitmap(1, 1, 1, 1, one_and.as_ptr() as *const _);
        let h_xor = CreateBitmap(1, 1, 1, 1, one_xor.as_ptr() as *const _);
        let ii = ICONINFO {
            fIcon: 0,
            xHotspot: 0,
            yHotspot: 0,
            hbmMask: h_and,
            hbmColor: h_xor,
        };
        let h_icon = CreateIconIndirect(&ii);
        if !h_and.is_null() {
            DeleteObject(h_and);
        }
        if !h_xor.is_null() {
            DeleteObject(h_xor);
        }
        h_icon
    }

    pub fn set_os_cursor_hidden(hide: bool) {
        let currently_hidden = OS_CURSOR_HIDDEN.load(Ordering::SeqCst);
        if hide == currently_hidden {
            return;
        }
        unsafe {
            if hide {
                for id in CURSOR_IDS {
                    let h_cur = create_blank_cursor();
                    if !h_cur.is_null() {
                        SetSystemCursor(h_cur, id);
                    }
                }
                OS_CURSOR_HIDDEN.store(true, Ordering::SeqCst);
            } else {
                SystemParametersInfoW(SPI_SETCURSORS, 0, std::ptr::null_mut(), 0);
                OS_CURSOR_HIDDEN.store(false, Ordering::SeqCst);
            }
        }
    }

    pub fn force_restore_os_cursor() {
        if OS_CURSOR_HIDDEN.swap(false, Ordering::SeqCst) {
            unsafe {
                SystemParametersInfoW(SPI_SETCURSORS, 0, std::ptr::null_mut(), 0);
            }
        }
    }

    pub fn is_left_button_down() -> bool {
        unsafe { (GetAsyncKeyState(VK_LBUTTON as i32) as u16 & 0x8000) != 0 }
    }
}

#[cfg(target_os = "macos")]
mod platform_cursor {
    use super::OS_CURSOR_HIDDEN;
    use std::sync::atomic::Ordering;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGMainDisplayID() -> u32;
        fn CGDisplayHideCursor(display: u32) -> i32;
        fn CGDisplayShowCursor(display: u32) -> i32;
        fn CGEventSourceButtonState(state_id: u32, button: u32) -> bool;
    }

    pub fn set_os_cursor_hidden(hide: bool) {
        let currently_hidden = OS_CURSOR_HIDDEN.load(Ordering::SeqCst);
        if hide == currently_hidden {
            return;
        }
        unsafe {
            let main_display = CGMainDisplayID();
            if hide {
                CGDisplayHideCursor(main_display);
                OS_CURSOR_HIDDEN.store(true, Ordering::SeqCst);
            } else {
                CGDisplayShowCursor(main_display);
                OS_CURSOR_HIDDEN.store(false, Ordering::SeqCst);
            }
        }
    }

    pub fn force_restore_os_cursor() {
        if OS_CURSOR_HIDDEN.swap(false, Ordering::SeqCst) {
            unsafe {
                CGDisplayShowCursor(CGMainDisplayID());
            }
        }
    }

    pub fn is_left_button_down() -> bool {
        unsafe { CGEventSourceButtonState(0, 0) }
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod platform_cursor {
    use super::OS_CURSOR_HIDDEN;
    use std::sync::atomic::Ordering;

    pub fn set_os_cursor_hidden(hide: bool) {
        OS_CURSOR_HIDDEN.store(hide, Ordering::SeqCst);
    }

    pub fn force_restore_os_cursor() {
        OS_CURSOR_HIDDEN.store(false, Ordering::SeqCst);
    }

    pub fn is_left_button_down() -> bool {
        false
    }
}

struct CursorSafetyGuard;
impl Drop for CursorSafetyGuard {
    fn drop(&mut self) {
        platform_cursor::force_restore_os_cursor();
    }
}

#[derive(Default)]
struct TrackerInner {
    active: bool,
    paused: bool,
    desired_hide: bool,
    config: Option<CursorConfigPayload>,
    ticker_running: bool,
}

#[derive(Clone, Default)]
struct TrackerState {
    inner: Arc<Mutex<TrackerInner>>,
}

impl TrackerState {
    fn sync_os_cursor(&self) {
        let should_hide = {
            let guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            guard.active && !guard.paused && guard.desired_hide
        };
        platform_cursor::set_os_cursor_hidden(should_hide);
    }
}

fn find_monitor_for_point(app: &AppHandle, x: f64, y: f64) -> Option<tauri::Monitor> {
    if let Ok(Some(mon)) = app.monitor_from_point(x, y) {
        return Some(mon);
    }
    if let Ok(monitors) = app.available_monitors() {
        for m in &monitors {
            let pos = m.position();
            let size = m.size();
            let left = pos.x as f64;
            let top = pos.y as f64;
            let right = left + size.width as f64;
            let bottom = top + size.height as f64;
            if x >= left && x < right && y >= top && y < bottom {
                return Some(m.clone());
            }
        }
        if let Some(first) = monitors.into_iter().next() {
            return Some(first);
        }
    }
    app.primary_monitor().ok().flatten()
}

fn ensure_overlay_window(app: &AppHandle, state: &TrackerState) {
    let cur_pt = app
        .cursor_position()
        .unwrap_or(PhysicalPosition::new(0.0, 0.0));
    let mon = find_monitor_for_point(app, cur_pt.x, cur_pt.y);

    let (mon_x, mon_y, mon_w, mon_h, scale) = if let Some(ref m) = mon {
        let pos = m.position();
        let size = m.size();
        (
            pos.x,
            pos.y,
            size.width.max(100),
            size.height.max(100),
            m.scale_factor().max(1.0),
        )
    } else {
        (0, 0, 1920, 1080, 1.0)
    };

    let (cfg_snapshot, is_paused) = {
        let g = state.inner.lock().unwrap_or_else(|e| e.into_inner());
        (g.config.clone(), g.paused)
    };

    if let Some(existing) = app.get_webview_window("overlay") {
        let _ = existing.set_position(Position::Physical(PhysicalPosition::new(mon_x, mon_y)));
        let _ = existing.set_size(Size::Physical(PhysicalSize::new(mon_w, mon_h)));
        let _ = existing.set_content_protected(true);
        let _ = existing.set_ignore_cursor_events(true);
        let _ = existing.set_always_on_top(true);
        if let Some(cfg) = cfg_snapshot {
            let _ = app.emit_to("overlay", "kadr:overlay-config", cfg);
        }
        if !is_paused {
            let _ = existing.show();
        }
    } else {
        let logical_x = mon_x as f64 / scale;
        let logical_y = mon_y as f64 / scale;
        let logical_w = mon_w as f64 / scale;
        let logical_h = mon_h as f64 / scale;

        let builder = WebviewWindowBuilder::new(
            app,
            "overlay",
            WebviewUrl::App("overlay.html".into()),
        )
        .title("Zoomix Studio Overlay")
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .focused(false)
        .focusable(false)
        .content_protected(true)
        .visible(false)
        .position(logical_x, logical_y)
        .inner_size(logical_w, logical_h);

        if let Ok(win) = builder.build() {
            let _ = win.set_position(Position::Physical(PhysicalPosition::new(mon_x, mon_y)));
            let _ = win.set_size(Size::Physical(PhysicalSize::new(mon_w, mon_h)));
            let _ = win.set_ignore_cursor_events(true);
            let _ = win.set_content_protected(true);
            let _ = win.set_always_on_top(true);

            let app_clone = app.clone();
            let state_clone = state.clone();
            if !is_paused {
                let _ = win.show();
            }
            if let Some(cfg) = cfg_snapshot {
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(160));
                    let still_active = {
                        let g = state_clone.inner.lock().unwrap_or_else(|e| e.into_inner());
                        g.active
                    };
                    if still_active {
                        let _ = app_clone.emit_to("overlay", "kadr:overlay-config", cfg);
                    }
                });
            }
        }
    }

    // Start single background 100Hz ticker thread while active
    let should_spawn = {
        let mut g = state.inner.lock().unwrap_or_else(|e| e.into_inner());
        if g.ticker_running {
            false
        } else {
            g.ticker_running = true;
            true
        }
    };

    if should_spawn {
        let app_handle = app.clone();
        let state_handle = state.clone();
        std::thread::spawn(move || {
            let mut prev_left_down = false;
            let mut last_mon_bounds: Option<(i32, i32, u32, u32, f64)> = None;
            let mut cfg_resend_ticks: u32 = 0;

            loop {
                let (active, paused, cfg_opt) = {
                    let g = state_handle.inner.lock().unwrap_or_else(|e| e.into_inner());
                    (g.active, g.paused, g.config.clone())
                };

                if !active {
                    break;
                }

                if !paused {
                    if let Some(overlay_win) = app_handle.get_webview_window("overlay") {
                        if let Ok(cur_pt) = app_handle.cursor_position() {
                            let mon_info = find_monitor_for_point(&app_handle, cur_pt.x, cur_pt.y)
                                .map(|m| {
                                    let p = m.position();
                                    let s = m.size();
                                    (p.x, p.y, s.width, s.height, m.scale_factor().max(1.0))
                                })
                                .unwrap_or((0, 0, 1920, 1080, 1.0));

                            if last_mon_bounds != Some(mon_info) {
                                last_mon_bounds = Some(mon_info);
                                let _ = overlay_win.set_position(Position::Physical(
                                    PhysicalPosition::new(mon_info.0, mon_info.1),
                                ));
                                let _ = overlay_win.set_size(Size::Physical(PhysicalSize::new(
                                    mon_info.2, mon_info.3,
                                )));
                                let _ = overlay_win.set_always_on_top(true);
                                let _ = overlay_win.set_content_protected(true);
                                let _ = overlay_win.set_ignore_cursor_events(true);
                            }

                            // Periodically re-sync config shortly after overlay launch so WebView catches it even on slow first load
                            if cfg_resend_ticks < 25 {
                                cfg_resend_ticks += 1;
                                if cfg_resend_ticks == 10 || cfg_resend_ticks == 24 {
                                    if let Some(ref cfg) = cfg_opt {
                                        let _ = app_handle.emit_to("overlay", "kadr:overlay-config", cfg);
                                    }
                                }
                            }

                            let left_down = platform_cursor::is_left_button_down();
                            let just_clicked = left_down && !prev_left_down;
                            prev_left_down = left_down;

                            let logical_x = (cur_pt.x - mon_info.0 as f64) / mon_info.4;
                            let logical_y = (cur_pt.y - mon_info.1 as f64) / mon_info.4;

                            let payload = OverlayStateEvent {
                                x: logical_x,
                                y: logical_y,
                                visible: true,
                                just_clicked,
                            };
                            let _ = app_handle.emit_to("overlay", "kadr:overlay-state", payload);
                        }
                    }
                } else {
                    prev_left_down = false;
                }

                std::thread::sleep(Duration::from_millis(10));
            }

            let mut g = state_handle.inner.lock().unwrap_or_else(|e| e.into_inner());
            g.ticker_running = false;
        });
    }
}

fn close_overlay_window(app: &AppHandle) {
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.close();
    }
}

#[tauri::command]
fn start_cursor_tracker(
    app: AppHandle,
    state: State<'_, TrackerState>,
    cursor_config: Option<CursorConfigPayload>,
) -> bool {
    {
        let mut g = state.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.active = true;
        g.paused = false;
        if cursor_config.is_some() {
            g.config = cursor_config;
        }
        g.desired_hide = is_custom_cursor_config(&g.config);
    }
    state.sync_os_cursor();
    ensure_overlay_window(&app, &state);
    true
}

#[tauri::command]
fn set_cursor_paused(app: AppHandle, state: State<'_, TrackerState>, paused: bool) -> bool {
    {
        let mut g = state.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.paused = paused;
    }
    state.sync_os_cursor();
    if let Some(overlay) = app.get_webview_window("overlay") {
        if paused {
            let _ = overlay.hide();
        } else {
            let is_active = state.inner.lock().unwrap_or_else(|e| e.into_inner()).active;
            if is_active {
                let _ = overlay.set_always_on_top(true);
                let _ = overlay.show();
            }
        }
    }
    true
}

#[tauri::command]
fn stop_cursor_tracker(app: AppHandle, state: State<'_, TrackerState>) -> bool {
    {
        let mut g = state.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.active = false;
        g.paused = false;
        g.desired_hide = false;
    }
    platform_cursor::force_restore_os_cursor();
    close_overlay_window(&app);
    true
}

#[tauri::command]
fn update_overlay_config(
    app: AppHandle,
    state: State<'_, TrackerState>,
    cursor_config: Option<CursorConfigPayload>,
) -> bool {
    {
        let mut g = state.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.config = cursor_config.clone();
        g.desired_hide = is_custom_cursor_config(&g.config);
    }
    state.sync_os_cursor();
    if let Some(cfg) = cursor_config {
        let _ = app.emit_to("overlay", "kadr:overlay-config", cfg);
    }
    true
}

#[tauri::command]
fn get_cursor_normalized(app: AppHandle) -> CursorNormalizedPoint {
    let pt = app
        .cursor_position()
        .unwrap_or(PhysicalPosition::new(0.0, 0.0));
    let mon = find_monitor_for_point(&app, pt.x, pt.y);
    let (mx, my, mw, mh) = if let Some(m) = mon {
        let pos = m.position();
        let size = m.size();
        (
            pos.x as f64,
            pos.y as f64,
            (size.width as f64).max(1.0),
            (size.height as f64).max(1.0),
        )
    } else {
        (0.0, 0.0, 1920.0, 1080.0)
    };

    let nx = ((pt.x - mx) / mw).clamp(0.0, 1.0);
    let ny = ((pt.y - my) / mh).clamp(0.0, 1.0);
    CursorNormalizedPoint {
        x: nx,
        y: ny,
        left_down: platform_cursor::is_left_button_down(),
    }
}

#[tauri::command]
fn get_desktop_platform() -> &'static str {
    if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(windows) {
        "windows"
    } else {
        "linux"
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _safety_guard = CursorSafetyGuard;
    let prev_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        platform_cursor::force_restore_os_cursor();
        prev_hook(info);
    }));

    let app = tauri::Builder::default()
        .manage(TrackerState::default())
        .invoke_handler(tauri::generate_handler![
            start_cursor_tracker,
            set_cursor_paused,
            stop_cursor_tracker,
            update_overlay_config,
            get_cursor_normalized,
            get_desktop_platform,
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed = event {
                    let app = window.app_handle();
                    let state = app.state::<TrackerState>();
                    {
                        let mut g = state.inner.lock().unwrap_or_else(|e| e.into_inner());
                        g.active = false;
                        g.paused = false;
                        g.desired_hide = false;
                    }
                    platform_cursor::force_restore_os_cursor();
                    close_overlay_window(app);
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Zoomix Studio Tauri application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
            let state = app_handle.state::<TrackerState>();
            {
                let mut g = state.inner.lock().unwrap_or_else(|e| e.into_inner());
                g.active = false;
                g.paused = false;
                g.desired_hide = false;
            }
            platform_cursor::force_restore_os_cursor();
            close_overlay_window(app_handle);
        }
    });
}
