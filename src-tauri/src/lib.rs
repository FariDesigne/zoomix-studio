use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, RunEvent, State, WindowEvent};
#[cfg(not(windows))]
use std::time::Duration;
#[cfg(not(windows))]
use tauri::{PhysicalSize, Position, Size, WebviewUrl, WebviewWindowBuilder};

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

static OS_CURSOR_MODIFIED: AtomicBool = AtomicBool::new(false);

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
    use super::{CursorConfigPayload, OS_CURSOR_MODIFIED};
    use std::sync::atomic::Ordering;
    use windows_sys::Win32::Graphics::Gdi::{CreateBitmap, DeleteObject};
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateIconIndirect, SetSystemCursor, SystemParametersInfoW, HCURSOR, ICONINFO,
        SPI_SETCURSORS,
    };

    #[derive(Clone, Copy)]
    enum CursorKind {
        Arrow,
        Modern,
        Hand,
        Dot,
        IBeam,
    }

    #[derive(Clone, Copy)]
    enum PointerRole {
        Primary,
        Hand,
        IBeam,
    }

    const CURSOR_ROLE_SLOTS: [(u32, PointerRole); 5] = [
        (32512, PointerRole::Primary), // OCR_NORMAL (Standard Arrow)
        (32650, PointerRole::Primary), // OCR_APPSTARTING (Arrow + background activity)
        (32516, PointerRole::Primary), // OCR_UP (Alternate vertical pointer)
        (32649, PointerRole::Hand),    // OCR_HAND (Links & interactive buttons)
        (32513, PointerRole::IBeam),   // OCR_IBEAM (Text hover & selection)
    ];

    struct PresetStyle {
        fill: [u8; 4],
        stroke: [u8; 4],
        accent: [u8; 4],
        kind: CursorKind,
        hollow: bool,
        shaded: bool,
        cross: bool,
    }

    fn rgba(r: u8, g: u8, b: u8, a: u8) -> [u8; 4] {
        [r, g, b, a]
    }

    fn preset_for_style(style_id: &str) -> PresetStyle {
        match style_id {
            "arrow-black" => PresetStyle {
                fill: rgba(15, 23, 42, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Arrow,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "arrow-white" => PresetStyle {
                fill: rgba(255, 255, 255, 255),
                stroke: rgba(15, 23, 42, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Arrow,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "arrow-hollow" => PresetStyle {
                fill: rgba(0, 0, 0, 0),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Arrow,
                hollow: true,
                shaded: false,
                cross: false,
            },
            "arrow-3d" => PresetStyle {
                fill: rgba(248, 250, 252, 255),
                stroke: rgba(30, 41, 59, 255),
                accent: rgba(148, 163, 184, 255),
                kind: CursorKind::Arrow,
                hollow: false,
                shaded: true,
                cross: false,
            },
            "arrow-orange" => PresetStyle {
                fill: rgba(249, 115, 22, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Arrow,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "arrow-purple" => PresetStyle {
                fill: rgba(168, 85, 247, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Arrow,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "arrow-cyan" => PresetStyle {
                fill: rgba(56, 189, 248, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Arrow,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "modern-rounded" => PresetStyle {
                fill: rgba(255, 255, 255, 255),
                stroke: rgba(15, 23, 42, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Modern,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "modern-minimal" => PresetStyle {
                fill: rgba(17, 24, 39, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Modern,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "modern-neon" => PresetStyle {
                fill: rgba(79, 110, 247, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Modern,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "modern-gold" => PresetStyle {
                fill: rgba(250, 204, 21, 255),
                stroke: rgba(15, 23, 42, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Modern,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "hand-white" => PresetStyle {
                fill: rgba(255, 255, 255, 255),
                stroke: rgba(15, 23, 42, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Hand,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "hand-black" => PresetStyle {
                fill: rgba(24, 28, 38, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Hand,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "hand-blue" => PresetStyle {
                fill: rgba(59, 130, 246, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Hand,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "hand-amber" => PresetStyle {
                fill: rgba(251, 146, 60, 255),
                stroke: rgba(15, 23, 42, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Hand,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "dot-ring" => PresetStyle {
                fill: rgba(79, 110, 247, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Dot,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "dot-solid" => PresetStyle {
                fill: rgba(250, 204, 21, 255),
                stroke: rgba(15, 23, 42, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Dot,
                hollow: false,
                shaded: false,
                cross: false,
            },
            "dot-cross" => PresetStyle {
                fill: rgba(244, 63, 94, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Dot,
                hollow: true,
                shaded: false,
                cross: true,
            },
            _ => PresetStyle {
                fill: rgba(24, 28, 38, 255),
                stroke: rgba(255, 255, 255, 255),
                accent: rgba(0, 0, 0, 0),
                kind: CursorKind::Arrow,
                hollow: false,
                shaded: false,
                cross: false,
            },
        }
    }

    fn point_in_poly(px: f32, py: f32, poly: &[(f32, f32)]) -> bool {
        let mut inside = false;
        let n = poly.len();
        if n < 3 {
            return false;
        }
        let mut j = n - 1;
        for i in 0..n {
            let (xi, yi) = poly[i];
            let (xj, yj) = poly[j];
            let intersects = ((yi > py) != (yj > py))
                && (px < (xj - xi) * (py - yi) / ((yj - yi) + 1e-6) + xi);
            if intersects {
                inside = !inside;
            }
            j = i;
        }
        inside
    }

    fn dist_to_segment(px: f32, py: f32, ax: f32, ay: f32, bx: f32, by: f32) -> f32 {
        let vx = bx - ax;
        let vy = by - ay;
        let wx = px - ax;
        let wy = py - ay;
        let len_sq = vx * vx + vy * vy;
        let t = if len_sq > 1e-6 {
            ((wx * vx + wy * vy) / len_sq).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let dx = px - (ax + t * vx);
        let dy = py - (ay + t * vy);
        (dx * dx + dy * dy).sqrt()
    }

    fn dist_to_poly_edge(px: f32, py: f32, poly: &[(f32, f32)]) -> f32 {
        let mut best = f32::MAX;
        let n = poly.len();
        for i in 0..n {
            let (ax, ay) = poly[i];
            let (bx, by) = poly[(i + 1) % n];
            let d = dist_to_segment(px, py, ax, ay, bx, by);
            if d < best {
                best = d;
            }
        }
        best
    }

    fn blend_over(dst: &mut [u8], src: [u8; 4], cov: f32) {
        let alpha = (src[3] as f32 / 255.0) * cov.clamp(0.0, 1.0);
        if alpha <= 0.001 {
            return;
        }
        let da = dst[3] as f32 / 255.0;
        let out_a = alpha + da * (1.0 - alpha);
        if out_a <= 0.001 {
            return;
        }
        // Windows 32bpp HICON/HCURSOR expects BGRA byte order
        let sr = src[0] as f32;
        let sg = src[1] as f32;
        let sb = src[2] as f32;
        let dr = dst[2] as f32;
        let dg = dst[1] as f32;
        let db = dst[0] as f32;

        let out_r = (sr * alpha + dr * da * (1.0 - alpha)) / out_a;
        let out_g = (sg * alpha + dg * da * (1.0 - alpha)) / out_a;
        let out_b = (sb * alpha + db * da * (1.0 - alpha)) / out_a;

        dst[0] = out_b.round().clamp(0.0, 255.0) as u8;
        dst[1] = out_g.round().clamp(0.0, 255.0) as u8;
        dst[2] = out_r.round().clamp(0.0, 255.0) as u8;
        dst[3] = (out_a * 255.0).round().clamp(0.0, 255.0) as u8;
    }

    fn render_custom_cursor_bitmap(
        cfg: &CursorConfigPayload,
        role: PointerRole,
    ) -> (usize, u32, u32, Vec<u8>) {
        let style_id = cfg.cursor_style.as_deref().unwrap_or("arrow-black");
        let preset = preset_for_style(style_id);
        let mult = cfg.cursor_size.unwrap_or(2.0).clamp(0.8, 3.5) as f32;
        let effective_kind = match role {
            PointerRole::Primary => preset.kind,
            PointerRole::Hand => CursorKind::Hand,
            PointerRole::IBeam => CursorKind::IBeam,
        };

        // Keep bitmap dimension a multiple of 16 so 1-bpp AND mask is strictly WORD-aligned
        let dim: usize = if mult > 2.1 { 96 } else { 64 };
        let mut pixels = vec![0u8; dim * dim * 4];
        let unit = mult * 1.15;

        let (hx, hy) = match effective_kind {
            CursorKind::Arrow | CursorKind::Modern => (3u32, 3u32),
            CursorKind::Hand => ((dim as f32 * 0.36).round() as u32, 3u32),
            CursorKind::Dot | CursorKind::IBeam => ((dim / 2) as u32, (dim / 2) as u32),
        };

        let ox = hx as f32;
        let oy = hy as f32;

        match effective_kind {
            CursorKind::Arrow | CursorKind::Modern => {
                let s = 1.05 * unit;
                let poly: Vec<(f32, f32)> = if matches!(effective_kind, CursorKind::Arrow) {
                    vec![
                        (ox, oy),
                        (ox, oy + 17.0 * s),
                        (ox + 4.2 * s, oy + 13.1 * s),
                        (ox + 7.4 * s, oy + 19.6 * s),
                        (ox + 9.8 * s, oy + 18.4 * s),
                        (ox + 6.6 * s, oy + 11.9 * s),
                        (ox + 12.2 * s, oy + 11.9 * s),
                    ]
                } else {
                    vec![
                        (ox, oy),
                        (ox + 1.2 * s, oy + 10.0 * s),
                        (ox + 3.6 * s, oy + 15.8 * s),
                        (ox + 8.2 * s, oy + 10.6 * s),
                        (ox + 15.5 * s, oy + 8.2 * s),
                    ]
                };
                let stroke_half = (0.9 * s).max(1.0);
                for y in 0..dim {
                    for x in 0..dim {
                        let px = x as f32 + 0.5;
                        let py = y as f32 + 0.5;
                        let idx = (y * dim + x) * 4;
                        let inside = point_in_poly(px, py, &poly);
                        let edge_d = dist_to_poly_edge(px, py, &poly);
                        // Subtle drop shadow
                        let sh_inside = point_in_poly(px - 1.2, py - 1.8, &poly);
                        let sh_edge = dist_to_poly_edge(px - 1.2, py - 1.8, &poly);
                        if sh_inside || sh_edge < stroke_half + 1.2 {
                            let sh_cov = if sh_inside {
                                0.28
                            } else {
                                (1.0 - (sh_edge - stroke_half) / 1.4).clamp(0.0, 1.0) * 0.25
                            };
                            blend_over(&mut pixels[idx..idx + 4], [0, 0, 0, 255], sh_cov);
                        }
                        if inside && !preset.hollow {
                            let fill_col = if preset.shaded
                                && point_in_poly(
                                    px,
                                    py,
                                    &[
                                        (ox, oy),
                                        (ox + 6.6 * s, oy + 11.9 * s),
                                        (ox + 12.2 * s, oy + 11.9 * s),
                                    ],
                                ) {
                                preset.accent
                            } else {
                                preset.fill
                            };
                            blend_over(&mut pixels[idx..idx + 4], fill_col, 1.0);
                        }
                        if edge_d <= stroke_half + 0.75 {
                            let cov = (stroke_half + 0.75 - edge_d).clamp(0.0, 1.0);
                            blend_over(&mut pixels[idx..idx + 4], preset.stroke, cov);
                        }
                    }
                }
            }
            CursorKind::Hand => {
                let s = 0.98 * unit;
                let poly: Vec<(f32, f32)> = vec![
                    (ox, oy),
                    (ox - 1.8 * s, oy + 2.0 * s),
                    (ox - 1.8 * s, oy + 10.0 * s),
                    (ox - 4.8 * s, oy + 8.5 * s),
                    (ox - 6.2 * s, oy + 10.2 * s),
                    (ox - 1.5 * s, oy + 16.5 * s),
                    (ox + 7.2 * s, oy + 16.5 * s),
                    (ox + 8.5 * s, oy + 9.2 * s),
                    (ox + 5.8 * s, oy + 7.6 * s),
                    (ox + 1.9 * s, oy + 7.2 * s),
                    (ox + 1.9 * s, oy + 1.8 * s),
                ];
                let hand_fill = if preset.fill[3] == 0 {
                    rgba(15, 23, 42, 235)
                } else {
                    preset.fill
                };
                let stroke_half = (0.85 * s).max(1.0);
                for y in 0..dim {
                    for x in 0..dim {
                        let px = x as f32 + 0.5;
                        let py = y as f32 + 0.5;
                        let idx = (y * dim + x) * 4;
                        let sh_inside = point_in_poly(px - 1.1, py - 1.6, &poly);
                        let sh_edge = dist_to_poly_edge(px - 1.1, py - 1.6, &poly);
                        if sh_inside || sh_edge < stroke_half + 1.1 {
                            let sh_cov = if sh_inside {
                                0.26
                            } else {
                                (1.0 - (sh_edge - stroke_half) / 1.3).clamp(0.0, 1.0) * 0.22
                            };
                            blend_over(&mut pixels[idx..idx + 4], [0, 0, 0, 255], sh_cov);
                        }
                        let inside = point_in_poly(px, py, &poly);
                        let edge_d = dist_to_poly_edge(px, py, &poly);
                        if inside {
                            blend_over(&mut pixels[idx..idx + 4], hand_fill, 1.0);
                        }
                        if edge_d <= stroke_half + 0.75 {
                            let cov = (stroke_half + 0.75 - edge_d).clamp(0.0, 1.0);
                            blend_over(&mut pixels[idx..idx + 4], preset.stroke, cov);
                        }
                    }
                }
            }
            CursorKind::Dot => {
                let r = (7.0 * unit).min((dim as f32) * 0.38);
                let stroke_half = (1.1 * unit).max(1.2);
                for y in 0..dim {
                    for x in 0..dim {
                        let px = x as f32 + 0.5;
                        let py = y as f32 + 0.5;
                        let d = ((px - ox).powi(2) + (py - oy).powi(2)).sqrt();
                        let idx = (y * dim + x) * 4;
                        if d <= r + 0.5 {
                            let fill_cov = if preset.hollow { 0.3 } else { 1.0 };
                            let edge_aa = (r + 0.5 - d).clamp(0.0, 1.0);
                            blend_over(
                                &mut pixels[idx..idx + 4],
                                preset.fill,
                                fill_cov * edge_aa,
                            );
                        }
                        let ring_d = (d - r).abs();
                        if ring_d <= stroke_half + 0.75 {
                            let cov = (stroke_half + 0.75 - ring_d).clamp(0.0, 1.0);
                            let ring_col = if preset.hollow {
                                preset.fill
                            } else {
                                preset.stroke
                            };
                            blend_over(&mut pixels[idx..idx + 4], ring_col, cov);
                        }
                        if preset.cross {
                            let cross_len = r * 1.45;
                            let dx = (px - ox).abs();
                            let dy = (py - oy).abs();
                            let on_h = dy <= 1.2 && dx <= cross_len;
                            let on_v = dx <= 1.2 && dy <= cross_len;
                            if on_h || on_v {
                                blend_over(&mut pixels[idx..idx + 4], preset.stroke, 1.0);
                            }
                        }
                    }
                }
            }
            CursorKind::IBeam => {
                let half_h = (9.5 * unit).min(dim as f32 * 0.38);
                let stem_half_w = (1.15 * unit).max(1.2);
                let serif_half_w = (4.8 * unit).min(dim as f32 * 0.24).max(stem_half_w + 1.5);
                let serif_h = (2.1 * unit).max(1.8).min(half_h * 0.45);
                let poly: Vec<(f32, f32)> = vec![
                    (ox - serif_half_w, oy - half_h),
                    (ox + serif_half_w, oy - half_h),
                    (ox + serif_half_w, oy - half_h + serif_h),
                    (ox + stem_half_w, oy - half_h + serif_h),
                    (ox + stem_half_w, oy + half_h - serif_h),
                    (ox + serif_half_w, oy + half_h - serif_h),
                    (ox + serif_half_w, oy + half_h),
                    (ox - serif_half_w, oy + half_h),
                    (ox - serif_half_w, oy + half_h - serif_h),
                    (ox - stem_half_w, oy + half_h - serif_h),
                    (ox - stem_half_w, oy - half_h + serif_h),
                    (ox - serif_half_w, oy - half_h + serif_h),
                ];
                let ibeam_fill = if preset.fill[3] == 0 {
                    rgba(15, 23, 42, 240)
                } else {
                    preset.fill
                };
                let stroke_half = (0.75 * unit).clamp(0.85, 1.8);
                for y in 0..dim {
                    for x in 0..dim {
                        let px = x as f32 + 0.5;
                        let py = y as f32 + 0.5;
                        let idx = (y * dim + x) * 4;
                        let sh_inside = point_in_poly(px - 1.0, py - 1.4, &poly);
                        let sh_edge = dist_to_poly_edge(px - 1.0, py - 1.4, &poly);
                        if sh_inside || sh_edge < stroke_half + 1.1 {
                            let sh_cov = if sh_inside {
                                0.26
                            } else {
                                (1.0 - (sh_edge - stroke_half) / 1.3).clamp(0.0, 1.0) * 0.22
                            };
                            blend_over(&mut pixels[idx..idx + 4], [0, 0, 0, 255], sh_cov);
                        }
                        let inside = point_in_poly(px, py, &poly);
                        let edge_d = dist_to_poly_edge(px, py, &poly);
                        if inside {
                            blend_over(&mut pixels[idx..idx + 4], ibeam_fill, 1.0);
                        }
                        if edge_d <= stroke_half + 0.7 {
                            let cov = (stroke_half + 0.7 - edge_d).clamp(0.0, 1.0);
                            blend_over(&mut pixels[idx..idx + 4], preset.stroke, cov);
                        }
                    }
                }
            }
        }

        (dim, hx, hy, pixels)
    }

    unsafe fn create_custom_hcursor(cfg: &CursorConfigPayload, role: PointerRole) -> HCURSOR {
        let (dim, hx, hy, bgra) = render_custom_cursor_bitmap(cfg, role);
        let mask_bytes = vec![0u8; (dim / 8) * dim];
        let h_mask = CreateBitmap(
            dim as i32,
            dim as i32,
            1,
            1,
            mask_bytes.as_ptr() as *const _,
        );
        let h_color = CreateBitmap(
            dim as i32,
            dim as i32,
            1,
            32,
            bgra.as_ptr() as *const _,
        );
        if h_mask.is_null() || h_color.is_null() {
            if !h_mask.is_null() {
                DeleteObject(h_mask);
            }
            if !h_color.is_null() {
                DeleteObject(h_color);
            }
            return std::ptr::null_mut();
        }
        let ii = ICONINFO {
            fIcon: 0,
            xHotspot: hx,
            yHotspot: hy,
            hbmMask: h_mask,
            hbmColor: h_color,
        };
        let h_cur = CreateIconIndirect(&ii);
        DeleteObject(h_mask);
        DeleteObject(h_color);
        h_cur
    }

    pub fn apply_custom_cursor(cfg: Option<&CursorConfigPayload>) {
        let Some(c) = cfg else {
            force_restore_os_cursor();
            return;
        };
        unsafe {
            // Reset to defaults first so every cursor slot starts clean
            SystemParametersInfoW(SPI_SETCURSORS, 0, std::ptr::null_mut(), 0);
            let mut applied_any = false;
            for (id, role) in CURSOR_ROLE_SLOTS {
                let h_cur = create_custom_hcursor(c, role);
                if !h_cur.is_null() {
                    if SetSystemCursor(h_cur, id) != 0 {
                        applied_any = true;
                    }
                }
            }
            OS_CURSOR_MODIFIED.store(applied_any, Ordering::SeqCst);
        }
    }

    pub fn force_restore_os_cursor() {
        OS_CURSOR_MODIFIED.store(false, Ordering::SeqCst);
        unsafe {
            SystemParametersInfoW(SPI_SETCURSORS, 0, std::ptr::null_mut(), 0);
        }
    }

    pub fn is_left_button_down() -> bool {
        unsafe { (GetAsyncKeyState(VK_LBUTTON as i32) as u16 & 0x8000) != 0 }
    }
}

#[cfg(target_os = "macos")]
mod platform_cursor {
    use super::{CursorConfigPayload, OS_CURSOR_MODIFIED};
    use std::sync::atomic::Ordering;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGMainDisplayID() -> u32;
        fn CGDisplayHideCursor(display: u32) -> i32;
        fn CGDisplayShowCursor(display: u32) -> i32;
        fn CGEventSourceButtonState(state_id: u32, button: u32) -> bool;
    }

    pub fn apply_custom_cursor(cfg: Option<&CursorConfigPayload>) {
        let hide = cfg.is_some();
        let currently_hidden = OS_CURSOR_MODIFIED.load(Ordering::SeqCst);
        if hide == currently_hidden {
            return;
        }
        unsafe {
            let main_display = CGMainDisplayID();
            if hide {
                CGDisplayHideCursor(main_display);
                OS_CURSOR_MODIFIED.store(true, Ordering::SeqCst);
            } else {
                CGDisplayShowCursor(main_display);
                OS_CURSOR_MODIFIED.store(false, Ordering::SeqCst);
            }
        }
    }

    pub fn force_restore_os_cursor() {
        if OS_CURSOR_MODIFIED.swap(false, Ordering::SeqCst) {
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
    use super::{CursorConfigPayload, OS_CURSOR_MODIFIED};
    use std::sync::atomic::Ordering;

    pub fn apply_custom_cursor(cfg: Option<&CursorConfigPayload>) {
        OS_CURSOR_MODIFIED.store(cfg.is_some(), Ordering::SeqCst);
    }

    pub fn force_restore_os_cursor() {
        OS_CURSOR_MODIFIED.store(false, Ordering::SeqCst);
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
    desired_custom: bool,
    config: Option<CursorConfigPayload>,
    ticker_running: bool,
}

#[derive(Clone, Default)]
struct TrackerState {
    inner: Arc<Mutex<TrackerInner>>,
}

impl TrackerState {
    fn sync_os_cursor(&self) {
        let (should_apply, cfg_snapshot) = {
            let guard = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            (
                guard.active && !guard.paused && guard.desired_custom,
                guard.config.clone(),
            )
        };
        if should_apply {
            platform_cursor::apply_custom_cursor(cfg_snapshot.as_ref());
        } else {
            platform_cursor::force_restore_os_cursor();
        }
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

// On Windows, the native visible custom HCURSOR renders directly at 0ms latency without spawning
// a fullscreen transparent WebView2 overlay that can block clicks or get stuck on exit.
// On macOS, a transparent click-through overlay renders custom cursor + click effects.
#[cfg(not(windows))]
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
            let _ = existing.set_ignore_cursor_events(true);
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
                let _ = win.set_ignore_cursor_events(true);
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

                            if cfg_resend_ticks < 25 {
                                cfg_resend_ticks += 1;
                                if cfg_resend_ticks == 10 || cfg_resend_ticks == 24 {
                                    if let Some(ref cfg) = cfg_opt {
                                        let _ = app_handle.emit_to(
                                            "overlay",
                                            "kadr:overlay-config",
                                            cfg,
                                        );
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

#[cfg(windows)]
fn ensure_overlay_window(_app: &AppHandle, _state: &TrackerState) {
    // Windows transforms the real hardware cursor directly via CreateIconIndirect + SetSystemCursor.
    // Skipping a fullscreen transparent WebView2 overlay prevents invisible-cursor and click-blocking bugs.
}

fn close_overlay_window(app: &AppHandle) {
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.destroy();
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
        g.desired_custom = is_custom_cursor_config(&g.config);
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
                let _ = overlay.set_ignore_cursor_events(true);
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
        g.desired_custom = false;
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
        g.desired_custom = is_custom_cursor_config(&g.config);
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
    // Always restore default OS cursors on startup so any prior crash cannot leave an altered cursor
    platform_cursor::force_restore_os_cursor();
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
                        g.desired_custom = false;
                    }
                    platform_cursor::force_restore_os_cursor();
                    close_overlay_window(app);
                    if matches!(event, WindowEvent::Destroyed) {
                        app.exit(0);
                    }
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
                g.desired_custom = false;
            }
            platform_cursor::force_restore_os_cursor();
            close_overlay_window(app_handle);
        }
    });
}
