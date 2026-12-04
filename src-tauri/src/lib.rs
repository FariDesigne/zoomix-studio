use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, RunEvent, State, WebviewUrl,
    WebviewWindowBuilder, WindowEvent,
};
#[cfg(not(windows))]
use std::time::Duration;
#[cfg(not(windows))]
use tauri::{PhysicalSize, Position, Size};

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
    pub click_effect_speed: Option<f64>,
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

    fn push_cubic(
        poly: &mut Vec<(f32, f32)>,
        p0: (f32, f32),
        p1: (f32, f32),
        p2: (f32, f32),
        p3: (f32, f32),
        steps: usize,
    ) {
        for i in 1..=steps {
            let t = (i as f32) / (steps as f32);
            let u = 1.0 - t;
            let uu = u * u;
            let tt = t * t;
            let x = uu * u * p0.0 + 3.0 * uu * t * p1.0 + 3.0 * u * tt * p2.0 + tt * t * p3.0;
            let y = uu * u * p0.1 + 3.0 * uu * t * p1.1 + 3.0 * u * tt * p2.1 + tt * t * p3.1;
            poly.push((x, y));
        }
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
            CursorKind::Hand => ((dim as f32 * 0.36).round() as u32, 4u32),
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
                let s = 0.92 * unit;
                let pt = |u: f32, v: f32| -> (f32, f32) { (ox + u * s, oy + v * s) };
                let mut poly: Vec<(f32, f32)> = Vec::with_capacity(140);
                poly.push(pt(-1.35, 1.45));
                push_cubic(&mut poly, pt(-1.35, 1.45), pt(-1.35, 0.35), pt(-0.75, 0.0), pt(0.0, 0.0), 8);
                push_cubic(&mut poly, pt(0.0, 0.0), pt(0.75, 0.0), pt(1.35, 0.35), pt(1.35, 1.45), 8);
                poly.push(pt(1.35, 7.15));
                push_cubic(&mut poly, pt(1.35, 7.15), pt(1.35, 5.95), pt(2.05, 5.45), pt(2.65, 5.45), 6);
                push_cubic(&mut poly, pt(2.65, 5.45), pt(3.30, 5.45), pt(3.85, 5.95), pt(3.85, 7.25), 6);
                poly.push(pt(3.85, 7.80));
                push_cubic(&mut poly, pt(3.85, 7.80), pt(3.85, 6.60), pt(4.50, 6.15), pt(5.10, 6.15), 6);
                push_cubic(&mut poly, pt(5.10, 6.15), pt(5.75, 6.15), pt(6.30, 6.65), pt(6.30, 7.90), 6);
                poly.push(pt(6.30, 8.55));
                push_cubic(&mut poly, pt(6.30, 8.55), pt(6.30, 7.45), pt(6.90, 7.05), pt(7.50, 7.05), 6);
                push_cubic(&mut poly, pt(7.50, 7.05), pt(8.15, 7.05), pt(8.65, 7.55), pt(8.65, 8.75), 6);
                poly.push(pt(8.65, 12.60));
                push_cubic(&mut poly, pt(8.65, 12.60), pt(8.65, 14.70), pt(7.45, 16.40), pt(6.55, 17.50), 8);
                poly.push(pt(6.55, 18.60));
                push_cubic(&mut poly, pt(6.55, 18.60), pt(6.55, 19.15), pt(6.15, 19.45), pt(5.55, 19.45), 6);
                poly.push(pt(-0.95, 19.45));
                push_cubic(&mut poly, pt(-0.95, 19.45), pt(-1.55, 19.45), pt(-1.90, 19.10), pt(-1.90, 18.55), 6);
                poly.push(pt(-1.90, 17.10));
                push_cubic(&mut poly, pt(-1.90, 17.10), pt(-2.45, 15.85), pt(-4.05, 13.75), pt(-5.55, 11.45), 8);
                push_cubic(&mut poly, pt(-5.55, 11.45), pt(-6.20, 10.45), pt(-6.15, 9.20), pt(-5.35, 8.55), 8);
                push_cubic(&mut poly, pt(-5.35, 8.55), pt(-4.55, 7.90), pt(-3.35, 8.20), pt(-2.30, 9.45), 8);
                poly.push(pt(-1.35, 10.65));

                let creases = [
                    (pt(1.35, 7.15), pt(1.35, 10.35)),
                    (pt(3.85, 7.80), pt(3.85, 10.55)),
                    (pt(6.30, 8.55), pt(6.30, 10.85)),
                ];
                let hand_fill = if preset.fill[3] == 0 {
                    rgba(15, 23, 42, 235)
                } else {
                    preset.fill
                };
                let stroke_half = (0.70 * s).clamp(0.85, 1.9);
                let crease_half = (0.48 * s).clamp(0.55, 1.25);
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
                            let mut crease_d = f32::MAX;
                            for &(ca, cb) in &creases {
                                let d = dist_to_segment(px, py, ca.0, ca.1, cb.0, cb.1);
                                if d < crease_d {
                                    crease_d = d;
                                }
                            }
                            if crease_d <= crease_half + 0.65 {
                                let cov = (crease_half + 0.65 - crease_d).clamp(0.0, 1.0) * 0.72;
                                blend_over(&mut pixels[idx..idx + 4], preset.stroke, cov);
                            }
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
mod windows_click_overlay {
    use super::{platform_cursor, TrackerState};
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::OnceLock;
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, SIZE, WPARAM};
    use windows_sys::Win32::Graphics::Gdi::{
        CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetDC, ReleaseDC,
        SelectObject, BITMAPINFO, BITMAPINFOHEADER, BLENDFUNCTION, DIB_RGB_COLORS, HGDIOBJ,
        RGBQUAD,
    };
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::HiDpi::GetDpiForWindow;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetCursorPos,
        PeekMessageW, RegisterClassExW, SetWindowDisplayAffinity, SetWindowPos, ShowWindow,
        TranslateMessage, UpdateLayeredWindow, CS_HREDRAW, CS_VREDRAW, HTTRANSPARENT, HWND_TOPMOST,
        MSG, PM_REMOVE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SW_HIDE, SW_SHOWNOACTIVATE,
        WNDCLASSEXW, WM_ERASEBKGND, WM_MOUSEACTIVATE, WM_NCHITTEST, WS_EX_LAYERED,
        WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_EX_TRANSPARENT, WS_POPUP,
    };

    static OVERLAY_ACTIVE: AtomicBool = AtomicBool::new(false);
    static OVERLAY_THREAD_RUNNING: AtomicBool = AtomicBool::new(false);
    static OVERLAY_GEN: AtomicU64 = AtomicU64::new(0);
    static OVERLAY_CLASS_REGISTERED: OnceLock<bool> = OnceLock::new();

    const BI_RGB_COMP: u32 = 0;
    const ULW_ALPHA_FLAG: u32 = 2;
    const WDA_EXCLUDEFROMCAPTURE_FLAG: u32 = 0x0000_0011;
    const MA_NOACTIVATE_CODE: LRESULT = 3;

    unsafe extern "system" fn overlay_wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_NCHITTEST => HTTRANSPARENT as LRESULT,
            WM_MOUSEACTIVATE => MA_NOACTIVATE_CODE,
            WM_ERASEBKGND => 1,
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }

    fn ensure_overlay_class() -> bool {
        *OVERLAY_CLASS_REGISTERED.get_or_init(|| unsafe {
            let hinst = GetModuleHandleW(std::ptr::null());
            let class_name: Vec<u16> = "ZoomixLiveClickHaloWnd\0".encode_utf16().collect();
            let wc = WNDCLASSEXW {
                cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                style: CS_HREDRAW | CS_VREDRAW,
                lpfnWndProc: Some(overlay_wnd_proc),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: hinst,
                hIcon: std::ptr::null_mut(),
                hCursor: std::ptr::null_mut(),
                hbrBackground: std::ptr::null_mut(),
                lpszMenuName: std::ptr::null(),
                lpszClassName: class_name.as_ptr(),
                hIconSm: std::ptr::null_mut(),
            };
            RegisterClassExW(&wc) != 0
        })
    }

    unsafe fn create_overlay_hwnd(dim: i32) -> HWND {
        if !ensure_overlay_class() {
            return std::ptr::null_mut();
        }
        let hinst = GetModuleHandleW(std::ptr::null());
        let class_name: Vec<u16> = "ZoomixLiveClickHaloWnd\0".encode_utf16().collect();
        let title: Vec<u16> = "Zoomix Click Overlay\0".encode_utf16().collect();
        let hwnd = CreateWindowExW(
            WS_EX_LAYERED
                | WS_EX_TRANSPARENT
                | WS_EX_NOACTIVATE
                | WS_EX_TOOLWINDOW
                | WS_EX_TOPMOST,
            class_name.as_ptr(),
            title.as_ptr(),
            WS_POPUP,
            0,
            0,
            dim,
            dim,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            hinst,
            std::ptr::null(),
        );
        if !hwnd.is_null() {
            // Exclude live visual halo from capture so raw recording remains clean and editable
            let _ = SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE_FLAG);
        }
        hwnd
    }

    fn pump_messages() {
        unsafe {
            let mut msg: MSG = std::mem::zeroed();
            while PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_REMOVE) != 0 {
                let _ = TranslateMessage(&msg);
                let _ = DispatchMessageW(&msg);
            }
        }
    }

    fn parse_hex_rgb(hex: &str) -> [u8; 3] {
        let clean = hex.trim().trim_start_matches('#');
        if clean.len() == 3 {
            let bytes = clean.as_bytes();
            let expand = |b: u8| -> Option<u8> {
                let buf = [b, b];
                let s = std::str::from_utf8(&buf).ok()?;
                u8::from_str_radix(s, 16).ok()
            };
            if let (Some(r), Some(g), Some(b)) =
                (expand(bytes[0]), expand(bytes[1]), expand(bytes[2]))
            {
                return [r, g, b];
            }
        } else if clean.len() >= 6 {
            if let (Ok(r), Ok(g), Ok(b)) = (
                u8::from_str_radix(&clean[0..2], 16),
                u8::from_str_radix(&clean[2..4], 16),
                u8::from_str_radix(&clean[4..6], 16),
            ) {
                return [r, g, b];
            }
        }
        [250, 204, 21]
    }

    #[inline]
    fn blend_premul_pixel(buf: &mut [u8], dim: i32, x: i32, y: i32, rgb: [u8; 3], a_in: f32) {
        if x < 0 || y < 0 || x >= dim || y >= dim {
            return;
        }
        let a = a_in.clamp(0.0, 1.0);
        if a <= 0.002 {
            return;
        }
        let idx = ((y as usize) * (dim as usize) + (x as usize)) * 4;
        let inv = 1.0 - a;
        let sr = (rgb[0] as f32) * a;
        let sg = (rgb[1] as f32) * a;
        let sb = (rgb[2] as f32) * a;
        let db = buf[idx] as f32;
        let dg = buf[idx + 1] as f32;
        let dr = buf[idx + 2] as f32;
        let da = buf[idx + 3] as f32;
        buf[idx] = (sb + db * inv).round().clamp(0.0, 255.0) as u8;
        buf[idx + 1] = (sg + dg * inv).round().clamp(0.0, 255.0) as u8;
        buf[idx + 2] = (sr + dr * inv).round().clamp(0.0, 255.0) as u8;
        buf[idx + 3] = (a * 255.0 + da * inv).round().clamp(0.0, 255.0) as u8;
    }

    fn draw_filled_circle(
        buf: &mut [u8],
        dim: i32,
        cx: f32,
        cy: f32,
        radius: f32,
        rgb: [u8; 3],
        alpha: f32,
    ) {
        if radius <= 0.1 || alpha <= 0.002 {
            return;
        }
        let min_x = (cx - radius - 1.5).floor().max(0.0) as i32;
        let max_x = (cx + radius + 1.5).ceil().min((dim - 1) as f32) as i32;
        let min_y = (cy - radius - 1.5).floor().max(0.0) as i32;
        let max_y = (cy + radius + 1.5).ceil().min((dim - 1) as f32) as i32;

        for y in min_y..=max_y {
            let dy = (y as f32 + 0.5) - cy;
            for x in min_x..=max_x {
                let dx = (x as f32 + 0.5) - cx;
                let d = (dx * dx + dy * dy).sqrt();
                if d <= radius + 0.8 {
                    let cov = (radius + 0.8 - d).clamp(0.0, 1.0);
                    blend_premul_pixel(buf, dim, x, y, rgb, alpha * cov);
                }
            }
        }
    }

    fn draw_radial_glow(
        buf: &mut [u8],
        dim: i32,
        cx: f32,
        cy: f32,
        radius: f32,
        rgb: [u8; 3],
        center_alpha: f32,
        mid_alpha: f32,
    ) {
        if radius <= 1.0 || (center_alpha <= 0.002 && mid_alpha <= 0.002) {
            return;
        }
        let min_x = (cx - radius - 1.0).floor().max(0.0) as i32;
        let max_x = (cx + radius + 1.0).ceil().min((dim - 1) as f32) as i32;
        let min_y = (cy - radius - 1.0).floor().max(0.0) as i32;
        let max_y = (cy + radius + 1.0).ceil().min((dim - 1) as f32) as i32;

        for y in min_y..=max_y {
            let dy = (y as f32 + 0.5) - cy;
            for x in min_x..=max_x {
                let dx = (x as f32 + 0.5) - cx;
                let d = (dx * dx + dy * dy).sqrt();
                if d <= radius {
                    let t = d / radius;
                    let a = if t < 0.6 {
                        let k = t / 0.6;
                        center_alpha * (1.0 - k) + mid_alpha * k
                    } else {
                        let k = (t - 0.6) / 0.4;
                        mid_alpha * (1.0 - k)
                    };
                    blend_premul_pixel(buf, dim, x, y, rgb, a);
                }
            }
        }
    }

    fn draw_ring_band(
        buf: &mut [u8],
        dim: i32,
        cx: f32,
        cy: f32,
        radius: f32,
        stroke_w: f32,
        rgb: [u8; 3],
        alpha: f32,
    ) {
        if radius <= 0.5 || alpha <= 0.002 {
            return;
        }
        let half_w = (stroke_w * 0.5).max(0.65);
        let max_r = radius + half_w + 1.0;
        let min_x = (cx - max_r).floor().max(0.0) as i32;
        let max_x = (cx + max_r).ceil().min((dim - 1) as f32) as i32;
        let min_y = (cy - max_r).floor().max(0.0) as i32;
        let max_y = (cy + max_r).ceil().min((dim - 1) as f32) as i32;

        for y in min_y..=max_y {
            let dy = (y as f32 + 0.5) - cy;
            for x in min_x..=max_x {
                let dx = (x as f32 + 0.5) - cx;
                let d = (dx * dx + dy * dy).sqrt();
                let dist_to_ring = (d - radius).abs();
                if dist_to_ring <= half_w + 0.85 {
                    let cov = (half_w + 0.85 - dist_to_ring).clamp(0.0, 1.0);
                    blend_premul_pixel(buf, dim, x, y, rgb, alpha * cov);
                }
            }
        }
    }

    fn draw_diffusion_band(
        buf: &mut [u8],
        dim: i32,
        cx: f32,
        cy: f32,
        outer_r: f32,
        rgb: [u8; 3],
        fade: f32,
    ) {
        if outer_r <= 1.0 || fade <= 0.002 {
            return;
        }
        let min_x = (cx - outer_r - 1.0).floor().max(0.0) as i32;
        let max_x = (cx + outer_r + 1.0).ceil().min((dim - 1) as f32) as i32;
        let min_y = (cy - outer_r - 1.0).floor().max(0.0) as i32;
        let max_y = (cy + outer_r + 1.0).ceil().min((dim - 1) as f32) as i32;

        for y in min_y..=max_y {
            let dy = (y as f32 + 0.5) - cy;
            for x in min_x..=max_x {
                let dx = (x as f32 + 0.5) - cx;
                let d = (dx * dx + dy * dy).sqrt();
                if d <= outer_r && d >= outer_r * 0.15 {
                    let t = d / outer_r;
                    let a = if t < 0.6 {
                        let k = (t - 0.15) / 0.45;
                        fade * 0.42 * k
                    } else if t < 0.85 {
                        let k = (t - 0.6) / 0.25;
                        fade * (0.42 * (1.0 - k) + 0.68 * k)
                    } else {
                        let k = (t - 0.85) / 0.15;
                        fade * 0.68 * (1.0 - k)
                    };
                    blend_premul_pixel(buf, dim, x, y, rgb, a);
                }
            }
        }
    }

    fn draw_capsule_line(
        buf: &mut [u8],
        dim: i32,
        x0: f32,
        y0: f32,
        x1: f32,
        y1: f32,
        stroke_w: f32,
        rgb: [u8; 3],
        alpha: f32,
    ) {
        if alpha <= 0.002 {
            return;
        }
        let half_w = (stroke_w * 0.5).max(0.65);
        let pad = half_w + 1.2;
        let min_x = x0.min(x1) - pad;
        let max_x = x0.max(x1) + pad;
        let min_y = y0.min(y1) - pad;
        let max_y = y0.max(y1) + pad;

        let ix0 = min_x.floor().max(0.0) as i32;
        let ix1 = max_x.ceil().min((dim - 1) as f32) as i32;
        let iy0 = min_y.floor().max(0.0) as i32;
        let iy1 = max_y.ceil().min((dim - 1) as f32) as i32;

        let vx = x1 - x0;
        let vy = y1 - y0;
        let len_sq = vx * vx + vy * vy;

        for y in iy0..=iy1 {
            let py = y as f32 + 0.5;
            for x in ix0..=ix1 {
                let px = x as f32 + 0.5;
                let t = if len_sq > 1e-5 {
                    (((px - x0) * vx + (py - y0) * vy) / len_sq).clamp(0.0, 1.0)
                } else {
                    0.0
                };
                let dx = px - (x0 + t * vx);
                let dy = py - (y0 + t * vy);
                let d = (dx * dx + dy * dy).sqrt();
                if d <= half_w + 0.85 {
                    let cov = (half_w + 0.85 - d).clamp(0.0, 1.0);
                    blend_premul_pixel(buf, dim, x, y, rgb, alpha * cov);
                }
            }
        }
    }

    pub fn start(state: TrackerState) {
        let was_active = OVERLAY_ACTIVE.swap(true, Ordering::SeqCst);
        if was_active && OVERLAY_THREAD_RUNNING.load(Ordering::SeqCst) {
            return;
        }
        OVERLAY_THREAD_RUNNING.store(true, Ordering::SeqCst);
        let gen = OVERLAY_GEN.fetch_add(1, Ordering::SeqCst).wrapping_add(1);

        std::thread::spawn(move || unsafe {
            let initial_dim: i32 = 280;
            let hwnd = create_overlay_hwnd(initial_dim);
            if hwnd.is_null() {
                OVERLAY_THREAD_RUNNING.store(false, Ordering::SeqCst);
                return;
            }

            let screen_dc = GetDC(std::ptr::null_mut());
            let mem_dc = if !screen_dc.is_null() {
                CreateCompatibleDC(screen_dc)
            } else {
                std::ptr::null_mut()
            };

            if screen_dc.is_null() || mem_dc.is_null() {
                if !mem_dc.is_null() {
                    let _ = DeleteDC(mem_dc);
                }
                if !screen_dc.is_null() {
                    let _ = ReleaseDC(std::ptr::null_mut(), screen_dc);
                }
                let _ = DestroyWindow(hwnd);
                OVERLAY_THREAD_RUNNING.store(false, Ordering::SeqCst);
                return;
            }

            let dpi = GetDpiForWindow(hwnd);
            let dpi_scale = if dpi > 0 {
                (dpi as f32 / 96.0).clamp(1.0, 2.5)
            } else {
                1.0
            };
            let dim: i32 = ((240.0 * dpi_scale).round() as i32).clamp(200, 420);

            let bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: dim,
                    biHeight: -dim,
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB_COMP,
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

            let mut bits_ptr: *mut core::ffi::c_void = std::ptr::null_mut();
            let h_bmp = CreateDIBSection(
                mem_dc,
                &bmi,
                DIB_RGB_COLORS,
                &mut bits_ptr,
                std::ptr::null_mut(),
                0,
            );
            if h_bmp.is_null() || bits_ptr.is_null() {
                let _ = DeleteDC(mem_dc);
                let _ = ReleaseDC(std::ptr::null_mut(), screen_dc);
                let _ = DestroyWindow(hwnd);
                OVERLAY_THREAD_RUNNING.store(false, Ordering::SeqCst);
                return;
            }

            let old_bmp = SelectObject(mem_dc, h_bmp as HGDIOBJ);
            let buf_len = (dim as usize) * (dim as usize) * 4;

            let mut prev_left_down = false;
            let mut click_starts: Vec<Instant> = Vec::with_capacity(4);
            let mut is_visible = false;

            while OVERLAY_ACTIVE.load(Ordering::SeqCst)
                && OVERLAY_GEN.load(Ordering::SeqCst) == gen
            {
                pump_messages();

                let (active, paused, cfg_opt) = {
                    let g = state.inner.lock().unwrap_or_else(|e| e.into_inner());
                    (g.active, g.paused, g.config.clone())
                };

                if !active {
                    break;
                }

                if paused {
                    prev_left_down = false;
                    click_starts.clear();
                    if is_visible {
                        let _ = ShowWindow(hwnd, SW_HIDE);
                        is_visible = false;
                    }
                    std::thread::sleep(Duration::from_millis(24));
                    continue;
                }

                let left_down = platform_cursor::is_left_button_down();
                let just_clicked = left_down && !prev_left_down;
                prev_left_down = left_down;

                let cfg_ref = cfg_opt.as_ref();
                let mode = cfg_ref
                    .and_then(|c| c.click_effect_mode.as_deref())
                    .unwrap_or_else(|| {
                        if cfg_ref.and_then(|c| c.show_click_ripple).unwrap_or(true) {
                            "ripple"
                        } else {
                            "none"
                        }
                    });
                let variant = cfg_ref
                    .and_then(|c| c.click_effect_variant.as_deref())
                    .unwrap_or("ring");
                let show_spotlight = cfg_ref.and_then(|c| c.show_spotlight).unwrap_or(false);
                let speed = cfg_ref
                    .and_then(|c| c.click_effect_speed)
                    .unwrap_or(1.0)
                    .clamp(0.4, 2.5);
                let duration_sec = 0.46 / speed;

                if just_clicked && mode != "none" {
                    if click_starts.len() >= 4 {
                        click_starts.remove(0);
                    }
                    click_starts.push(Instant::now());
                }

                let now = Instant::now();
                click_starts.retain(|t| now.duration_since(*t).as_secs_f64() < duration_sec);

                if !show_spotlight && click_starts.is_empty() {
                    if is_visible {
                        let _ = ShowWindow(hwnd, SW_HIDE);
                        is_visible = false;
                    }
                    std::thread::sleep(Duration::from_millis(14));
                    continue;
                }

                let mut cur_pt = POINT { x: 0, y: 0 };
                if GetCursorPos(&mut cur_pt) == 0 {
                    std::thread::sleep(Duration::from_millis(14));
                    continue;
                }

                let raw_size = cfg_ref
                    .and_then(|c| c.spotlight_size)
                    .unwrap_or(28.0)
                    .clamp(12.0, 64.0) as f32;
                let base_size = (raw_size * dpi_scale).min((dim as f32) * 0.24);
                let op = cfg_ref
                    .and_then(|c| c.spotlight_opacity)
                    .unwrap_or(0.75)
                    .clamp(0.05, 1.0) as f32;
                let rgb = parse_hex_rgb(
                    cfg_ref
                        .and_then(|c| c.spotlight_color.as_deref())
                        .unwrap_or("#FACC15"),
                );

                let buf = std::slice::from_raw_parts_mut(bits_ptr as *mut u8, buf_len);
                buf.fill(0);

                let cx = (dim as f32) * 0.5;
                let cy = (dim as f32) * 0.5;

                if show_spotlight {
                    draw_radial_glow(buf, dim, cx, cy, base_size * 1.25, rgb, op * 0.45, op * 0.18);
                    draw_ring_band(
                        buf,
                        dim,
                        cx,
                        cy,
                        base_size * 0.42,
                        (1.8 * dpi_scale).max(1.4),
                        rgb,
                        (op * 0.85).min(0.92),
                    );
                }

                for started in &click_starts {
                    let p = (now.duration_since(*started).as_secs_f64() / duration_sec)
                        .clamp(0.0, 1.0) as f32;
                    let fade = (1.0 - p) * op;

                    if mode == "default" {
                        let pulse_r = base_size * (0.45 + p * 0.65);
                        draw_filled_circle(buf, dim, cx, cy, pulse_r, rgb, fade * 0.45);
                        continue;
                    }

                    match variant {
                        "diffusion" => {
                            let outer_r = base_size * (0.5 + p * 1.85);
                            draw_diffusion_band(buf, dim, cx, cy, outer_r, rgb, fade);
                        }
                        "spotlight" => {
                            let swell_r =
                                base_size * (1.2 + (p * std::f32::consts::PI).sin() * 0.75);
                            draw_radial_glow(
                                buf,
                                dim,
                                cx,
                                cy,
                                swell_r,
                                rgb,
                                fade * 0.7,
                                fade * 0.25,
                            );
                        }
                        "sparkle" => {
                            let rays = 8usize;
                            let stroke_w = (2.5 * (1.0 - p * 0.5) * dpi_scale).max(1.5);
                            for i in 0..rays {
                                let ang = (i as f32) * (std::f32::consts::TAU / rays as f32) + 0.2;
                                let inner = base_size * (0.25 + p * 0.7);
                                let outer = base_size * (0.55 + p * 1.45);
                                let x0 = cx + ang.cos() * inner;
                                let y0 = cy + ang.sin() * inner;
                                let x1 = cx + ang.cos() * outer;
                                let y1 = cy + ang.sin() * outer;
                                draw_capsule_line(buf, dim, x0, y0, x1, y1, stroke_w, rgb, fade);
                                let tip_r = (2.2 * (1.0 - p * 0.6) * dpi_scale).max(1.2);
                                draw_filled_circle(
                                    buf,
                                    dim,
                                    x1,
                                    y1,
                                    tip_r,
                                    [255, 255, 255],
                                    fade * 0.9,
                                );
                            }
                        }
                        "firework" => {
                            let palette: [[u8; 3]; 5] = [
                                rgb,
                                [56, 189, 248],
                                [251, 146, 60],
                                [168, 85, 247],
                                [74, 222, 128],
                            ];
                            let particles = 12usize;
                            for i in 0..particles {
                                let ang = (i as f32) * (std::f32::consts::TAU / particles as f32);
                                let speed_f = if i % 2 == 0 { 1.55 } else { 1.05 };
                                let dist = base_size * (0.2 + p * speed_f);
                                let px = cx + ang.cos() * dist;
                                let py = cy + ang.sin() * dist + p * p * base_size * 0.25;
                                let dot_r = ((if i % 2 == 0 { 3.5 } else { 2.5 })
                                    * (1.0 - p * 0.55)
                                    * dpi_scale)
                                    .max(1.5);
                                draw_filled_circle(
                                    buf,
                                    dim,
                                    px,
                                    py,
                                    dot_r,
                                    palette[i % palette.len()],
                                    fade,
                                );
                            }
                        }
                        "target" => {
                            let r_outer = base_size * (0.45 + p * 1.35);
                            let r_inner = base_size * (0.2 + p * 0.65);
                            draw_ring_band(
                                buf,
                                dim,
                                cx,
                                cy,
                                r_outer,
                                (2.4 * dpi_scale).max(1.4),
                                rgb,
                                fade * 0.95,
                            );
                            draw_ring_band(
                                buf,
                                dim,
                                cx,
                                cy,
                                r_inner,
                                (1.8 * dpi_scale).max(1.2),
                                rgb,
                                fade * 0.7,
                            );
                            let tick = base_size * 0.28;
                            let tick_w = (2.2 * dpi_scale).max(1.3);
                            for i in 0..4 {
                                let ang = (i as f32) * std::f32::consts::FRAC_PI_2;
                                let r0 = r_outer - tick * 0.4;
                                let r1 = r_outer + tick * 0.6;
                                draw_capsule_line(
                                    buf,
                                    dim,
                                    cx + ang.cos() * r0,
                                    cy + ang.sin() * r0,
                                    cx + ang.cos() * r1,
                                    cy + ang.sin() * r1,
                                    tick_w,
                                    rgb,
                                    fade * 0.95,
                                );
                            }
                        }
                        _ => {
                            let r1 = base_size * (0.38 + p * 1.45);
                            let w1 = (3.2 * (1.0 - p * 0.45) * dpi_scale).max(1.5);
                            draw_ring_band(buf, dim, cx, cy, r1, w1, rgb, fade * 0.95);
                            if p > 0.12 {
                                let p2 = (p - 0.12) / 0.88;
                                let r2 = base_size * (0.3 + p2 * 1.1);
                                let w2 = (1.8 * dpi_scale).max(1.0);
                                draw_ring_band(buf, dim, cx, cy, r2, w2, rgb, (1.0 - p2) * op * 0.45);
                            }
                        }
                    }
                }

                let dst_pt = POINT {
                    x: cur_pt.x - dim / 2,
                    y: cur_pt.y - dim / 2,
                };
                let win_size = SIZE { cx: dim, cy: dim };
                let src_pt = POINT { x: 0, y: 0 };
                let blend = BLENDFUNCTION {
                    BlendOp: 0,
                    BlendFlags: 0,
                    SourceConstantAlpha: 255,
                    AlphaFormat: 1,
                };

                let _ = UpdateLayeredWindow(
                    hwnd,
                    std::ptr::null_mut(),
                    &dst_pt,
                    &win_size,
                    mem_dc,
                    &src_pt,
                    0,
                    &blend,
                    ULW_ALPHA_FLAG,
                );

                if !is_visible {
                    let _ = SetWindowPos(
                        hwnd,
                        HWND_TOPMOST,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
                    );
                    let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                    is_visible = true;
                }

                std::thread::sleep(Duration::from_millis(14));
            }

            let _ = ShowWindow(hwnd, SW_HIDE);
            let _ = SelectObject(mem_dc, old_bmp);
            let _ = DeleteObject(h_bmp as HGDIOBJ);
            let _ = DeleteDC(mem_dc);
            let _ = ReleaseDC(std::ptr::null_mut(), screen_dc);
            let _ = DestroyWindow(hwnd);
            pump_messages();
            OVERLAY_THREAD_RUNNING.store(false, Ordering::SeqCst);
        });
    }

    pub fn stop() {
        OVERLAY_ACTIVE.store(false, Ordering::SeqCst);
        OVERLAY_GEN.fetch_add(1, Ordering::SeqCst);
    }
}

#[cfg(windows)]
fn ensure_overlay_window(_app: &AppHandle, state: &TrackerState) {
    // Render lightweight native click halo & spotlight popup via UpdateLayeredWindow (click-through + capture-excluded)
    windows_click_overlay::start(state.clone());
}

fn close_overlay_window(app: &AppHandle) {
    #[cfg(windows)]
    windows_click_overlay::stop();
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
    window_title_sanitizer::finish_guard(false);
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

fn lang_pref_file_path() -> Option<std::path::PathBuf> {
    #[cfg(windows)]
    {
        std::env::var_os("LOCALAPPDATA")
            .map(|d| std::path::PathBuf::from(d).join("com.zoomixstudio.app").join("zoomix-lang.txt"))
    }
    #[cfg(target_os = "macos")]
    {
        std::env::var_os("HOME").map(|h| {
            std::path::PathBuf::from(h)
                .join("Library")
                .join("Application Support")
                .join("com.zoomixstudio.app")
                .join("zoomix-lang.txt")
        })
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        std::env::var_os("HOME").map(|h| {
            std::path::PathBuf::from(h)
                .join(".config")
                .join("com.zoomixstudio.app")
                .join("zoomix-lang.txt")
        })
    }
}

static ACTIVE_WEBVIEW_LANG: OnceLock<String> = OnceLock::new();
static CURRENT_LANG_IS_EN: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

#[cfg(windows)]
fn read_persisted_lang() -> String {
    if let Some(path) = lang_pref_file_path() {
        if let Ok(raw) = std::fs::read_to_string(path) {
            let clean = raw.trim().to_ascii_lowercase();
            if clean == "en" {
                return "en".to_string();
            }
        }
    }
    "ar".to_string()
}

#[cfg(windows)]
fn windows_browser_args_for_lang(lang: &str) -> String {
    let lang_flags = if lang == "en" {
        "--lang=en-US --accept-lang=en-US,en"
    } else {
        "--lang=ar --accept-lang=ar,ar-SA,en-US"
    };
    format!(
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection {}",
        lang_flags
    )
}

#[cfg(windows)]
fn apply_webview2_env_locale(lang: &str) {
    let lang_flag = if lang == "en" { "--lang=en-US" } else { "--lang=ar" };
    let accept_flag = if lang == "en" {
        "--accept-lang=en-US,en"
    } else {
        "--accept-lang=ar,ar-SA,en-US"
    };
    let current = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").unwrap_or_default();
    let mut parts: Vec<String> = current
        .split_whitespace()
        .filter(|tok| !tok.starts_with("--lang=") && !tok.starts_with("--accept-lang="))
        .map(|s| s.to_string())
        .collect();
    parts.push(lang_flag.to_string());
    parts.push(accept_flag.to_string());
    std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", parts.join(" "));
    if lang == "en" {
        std::env::set_var("LANG", "en_US.UTF-8");
        std::env::set_var("LANGUAGE", "en_US:en");
    } else {
        std::env::set_var("LANG", "ar_SA.UTF-8");
        std::env::set_var("LANGUAGE", "ar");
    }
}

#[cfg(windows)]
fn sync_webview2_preferences_locale(lang: &str) {
    let Some(base_dir) = std::env::var_os("LOCALAPPDATA")
        .map(|d| std::path::PathBuf::from(d).join("com.zoomixstudio.app"))
    else {
        return;
    };
    let prefs_path = base_dir
        .join("EBWebView")
        .join("Default")
        .join("Preferences");
    let Ok(raw) = std::fs::read_to_string(&prefs_path) else {
        return;
    };
    let Ok(mut doc) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return;
    };
    let Some(root) = doc.as_object_mut() else {
        return;
    };

    let target_locale = if lang == "en" { "en-US" } else { "ar" };
    let target_accept = if lang == "en" {
        "en-US,en"
    } else {
        "ar,ar-SA,en-US"
    };

    let mut changed = false;
    let intl = root
        .entry("intl")
        .or_insert_with(|| serde_json::json!({}));
    if !intl.is_object() {
        *intl = serde_json::json!({});
    }
    if let Some(intl_obj) = intl.as_object_mut() {
        if intl_obj.get("app_locale").and_then(|v| v.as_str()) != Some(target_locale) {
            intl_obj.insert("app_locale".to_string(), serde_json::json!(target_locale));
            changed = true;
        }
        if intl_obj.get("selected_languages").and_then(|v| v.as_str()) != Some(target_accept) {
            intl_obj.insert(
                "selected_languages".to_string(),
                serde_json::json!(target_accept),
            );
            changed = true;
        }
        if intl_obj.get("accept_languages").and_then(|v| v.as_str()) != Some(target_accept) {
            intl_obj.insert(
                "accept_languages".to_string(),
                serde_json::json!(target_accept),
            );
            changed = true;
        }
    }

    // Clear any stale cached "ask" or "block" media permission entries for tauri.localhost
    // so WebView2 defers cleanly to our on_permission_request handler and custom modal.
    if let Some(exceptions) = root
        .get_mut("profile")
        .and_then(|p| p.as_object_mut())
        .and_then(|p| p.get_mut("content_settings"))
        .and_then(|cs| cs.as_object_mut())
        .and_then(|cs| cs.get_mut("exceptions"))
        .and_then(|ex| ex.as_object_mut())
    {
        for key in ["media_stream_camera", "media_stream_mic"] {
            if let Some(map) = exceptions.get_mut(key).and_then(|m| m.as_object_mut()) {
                let stale_keys: Vec<String> = map
                    .iter()
                    .filter_map(|(origin, entry)| {
                        let is_tauri = origin.to_ascii_lowercase().contains("tauri.localhost");
                        let setting = entry.get("setting").and_then(|v| v.as_i64()).unwrap_or(0);
                        if is_tauri && setting != 1 {
                            Some(origin.clone())
                        } else {
                            None
                        }
                    })
                    .collect();
                for k in stale_keys {
                    map.remove(&k);
                    changed = true;
                }
            }
        }
    }

    if changed {
        if let Ok(serialized) = serde_json::to_string(&doc) {
            let _ = std::fs::write(&prefs_path, serialized);
        }
    }
}

#[cfg(windows)]
fn configure_webview2_locale() {
    let lang = read_persisted_lang();
    CURRENT_LANG_IS_EN.store(lang == "en", std::sync::atomic::Ordering::SeqCst);
    let _ = ACTIVE_WEBVIEW_LANG.set(lang.clone());
    apply_webview2_env_locale(&lang);
    sync_webview2_preferences_locale(&lang);
}

#[cfg(windows)]
mod window_title_sanitizer {
    use super::CURRENT_LANG_IS_EN;
    use std::cell::RefCell;
    use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering};
    use std::sync::OnceLock;
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
    use windows_sys::Win32::Graphics::Gdi::{
        BeginPaint, ClientToScreen, CreateCompatibleDC, CreateDIBSection, CreateFontW,
        CreateSolidBrush, DeleteDC, DeleteObject, DrawTextW, EndPaint, FillRect, GetDC,
        InvalidateRect, ReleaseDC, SelectObject, SetBkMode, SetTextColor, BITMAPINFO,
        BITMAPINFOHEADER, CLEARTYPE_QUALITY, CLIP_DEFAULT_PRECIS, DEFAULT_CHARSET, DEFAULT_PITCH,
        DIB_RGB_COLORS, DT_CENTER, DT_LEFT, DT_NOPREFIX, DT_RIGHT, DT_RTLREADING, DT_SINGLELINE,
        DT_VCENTER, FF_DONTCARE, FW_BOLD, FW_SEMIBOLD, HFONT, HGDIOBJ, OUT_DEFAULT_PRECIS,
        PAINTSTRUCT, RGBQUAD, TRANSPARENT,
    };
    use windows_sys::Win32::Storage::Xps::PrintWindow;
    use windows_sys::Win32::System::LibraryLoader::{
        GetModuleHandleW, GetProcAddress, LoadLibraryW,
    };
    use windows_sys::Win32::System::Registry::{
        RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD,
    };
    use windows_sys::Win32::UI::HiDpi::GetDpiForWindow;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, EnumWindows,
        GetAncestor, GetClassNameW, GetClientRect, GetParent, GetWindow, GetWindowLongW,
        GetWindowRect, GetWindowTextLengthW, GetWindowTextW, IsIconic, IsWindow, IsWindowVisible,
        PeekMessageW, RegisterClassExW, SetLayeredWindowAttributes, SetWindowPos, SetWindowTextW,
        ShowWindow, TranslateMessage, CS_HREDRAW, CS_VREDRAW, GA_ROOT, GA_ROOTOWNER, GWL_EXSTYLE,
        GWL_STYLE, GW_HWNDPREV, GW_OWNER, HTTRANSPARENT, HWND_NOTOPMOST, HWND_TOP, HWND_TOPMOST,
        LWA_ALPHA, MSG, PM_REMOVE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SW_HIDE,
        SW_SHOWNOACTIVATE, WM_ERASEBKGND, WM_NCHITTEST, WM_PAINT, WNDCLASSEXW, WS_CAPTION,
        WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_EX_TRANSPARENT,
        WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_POPUP,
    };

    static PICKER_COVER_ACTIVE: AtomicBool = AtomicBool::new(false);
    static CAPTURE_BAR_GUARD_ACTIVE: AtomicBool = AtomicBool::new(false);
    static GUARD_GEN: AtomicU64 = AtomicU64::new(0);
    static MAIN_HWND: AtomicIsize = AtomicIsize::new(0);
    static CLASS_REGISTERED: OnceLock<bool> = OnceLock::new();
    static DWM_SET_ATTR_ADDR: OnceLock<usize> = OnceLock::new();

    const PW_CLIENTONLY_F: u32 = 1;
    const PW_RENDERFULLCONTENT_F: u32 = 2;
    const BI_RGB_F: u32 = 0;

    type DwmSetWindowAttributeFn =
        unsafe extern "system" fn(HWND, u32, *const core::ffi::c_void, u32) -> i32;

    pub fn set_main_hwnd(raw: isize) {
        MAIN_HWND.store(raw, Ordering::SeqCst);
    }

    #[derive(Clone, Copy, PartialEq, Eq)]
    struct CoverPaintConfig {
        bg_rgb: [u8; 3],
        divider_rgb: [u8; 3],
        fg_rgb: [u8; 3],
        dpi: u32,
        text_is_en: bool,
        pad_x: i32,
    }

    impl Default for CoverPaintConfig {
        fn default() -> Self {
            Self {
                bg_rgb: [18, 25, 43],
                divider_rgb: [46, 61, 97],
                fg_rgb: [243, 246, 252],
                dpi: 96,
                text_is_en: false,
                pad_x: 16,
            }
        }
    }

    thread_local! {
        static COVER_PAINT_CFG: RefCell<CoverPaintConfig> = RefCell::new(CoverPaintConfig::default());
    }

    fn rgb_to_colorref(rgb: [u8; 3]) -> u32 {
        (rgb[0] as u32) | ((rgb[1] as u32) << 8) | ((rgb[2] as u32) << 16)
    }

    fn is_light_bg(bg: [u8; 3]) -> bool {
        let luma = (bg[0] as u32 * 299 + bg[1] as u32 * 587 + bg[2] as u32 * 114) / 1000;
        luma >= 128
    }

    fn theme_palette_for_bg(measured_bg: [u8; 3]) -> ([u8; 3], [u8; 3], [u8; 3], bool) {
        let light = is_light_bg(measured_bg);
        if light {
            ([241, 245, 252], [203, 213, 225], [15, 23, 42], true)
        } else {
            ([18, 25, 43], [46, 61, 97], [243, 246, 252], false)
        }
    }

    fn get_dwm_set_attribute() -> Option<DwmSetWindowAttributeFn> {
        let addr = *DWM_SET_ATTR_ADDR.get_or_init(|| unsafe {
            let dll: Vec<u16> = "dwmapi.dll\0".encode_utf16().collect();
            let hmod = LoadLibraryW(dll.as_ptr());
            if hmod.is_null() {
                return 0;
            }
            match GetProcAddress(hmod, b"DwmSetWindowAttribute\0".as_ptr()) {
                Some(f) => f as usize,
                None => 0,
            }
        });
        if addr == 0 {
            None
        } else {
            Some(unsafe { std::mem::transmute::<usize, DwmSetWindowAttributeFn>(addr) })
        }
    }

    unsafe fn style_picker_dwm_frame(picker_hwnd: HWND, light: bool, header_bg: [u8; 3]) {
        let Some(dwm_set) = get_dwm_set_attribute() else {
            return;
        };
        const DWMWA_USE_IMMERSIVE_DARK_MODE_ATTR: u32 = 20;
        const DWMWA_WINDOW_CORNER_PREFERENCE_ATTR: u32 = 33;
        const DWMWA_BORDER_COLOR_ATTR: u32 = 34;
        const DWMWA_CAPTION_COLOR_ATTR: u32 = 35;
        const DWMWCP_ROUND_VAL: u32 = 2;

        let dark_val: BOOL = if light { 0 } else { 1 };
        let _ = dwm_set(
            picker_hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE_ATTR,
            &dark_val as *const BOOL as *const core::ffi::c_void,
            std::mem::size_of::<BOOL>() as u32,
        );

        let corner_val: u32 = DWMWCP_ROUND_VAL;
        let _ = dwm_set(
            picker_hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE_ATTR,
            &corner_val as *const u32 as *const core::ffi::c_void,
            std::mem::size_of::<u32>() as u32,
        );

        let border_color: u32 = if light {
            rgb_to_colorref([196, 208, 228])
        } else {
            rgb_to_colorref([52, 66, 99])
        };
        let _ = dwm_set(
            picker_hwnd,
            DWMWA_BORDER_COLOR_ATTR,
            &border_color as *const u32 as *const core::ffi::c_void,
            std::mem::size_of::<u32>() as u32,
        );

        let caption_color: u32 = rgb_to_colorref(header_bg);
        let _ = dwm_set(
            picker_hwnd,
            DWMWA_CAPTION_COLOR_ATTR,
            &caption_color as *const u32 as *const core::ffi::c_void,
            std::mem::size_of::<u32>() as u32,
        );
    }

    unsafe fn style_cover_dwm_corners(cover_hwnd: HWND) {
        let Some(dwm_set) = get_dwm_set_attribute() else {
            return;
        };
        const DWMWA_WINDOW_CORNER_PREFERENCE_ATTR: u32 = 33;
        const DWMWCP_ROUNDSMALL_VAL: u32 = 3;
        let corner_val: u32 = DWMWCP_ROUNDSMALL_VAL;
        let _ = dwm_set(
            cover_hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE_ATTR,
            &corner_val as *const u32 as *const core::ffi::c_void,
            std::mem::size_of::<u32>() as u32,
        );
    }

    fn is_windows_light_theme() -> bool {
        let subkey: Vec<u16> =
            "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\0"
                .encode_utf16()
                .collect();
        let value_name: Vec<u16> = "AppsUseLightTheme\0".encode_utf16().collect();
        let mut val: u32 = 0;
        let mut size: u32 = std::mem::size_of::<u32>() as u32;
        unsafe {
            let status = RegGetValueW(
                HKEY_CURRENT_USER,
                subkey.as_ptr(),
                value_name.as_ptr(),
                RRF_RT_REG_DWORD,
                std::ptr::null_mut(),
                &mut val as *mut u32 as *mut _,
                &mut size,
            );
            if status == 0 {
                return val != 0;
            }
        }
        false
    }

    unsafe extern "system" fn cover_wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_NCHITTEST => HTTRANSPARENT as LRESULT,
            WM_ERASEBKGND => 1,
            WM_PAINT => {
                let mut ps: PAINTSTRUCT = std::mem::zeroed();
                let hdc = BeginPaint(hwnd, &mut ps);
                if !hdc.is_null() {
                    let mut rc: RECT = std::mem::zeroed();
                    let _ = GetClientRect(hwnd, &mut rc);
                    let cfg = COVER_PAINT_CFG.with(|c| *c.borrow());

                    let scale = if cfg.dpi > 0 {
                        cfg.dpi as f32 / 96.0
                    } else {
                        1.0
                    };
                    let div_h = (1.0 * scale).round().clamp(1.0, 3.0) as i32;

                    let brush = CreateSolidBrush(rgb_to_colorref(cfg.bg_rgb));
                    if !brush.is_null() {
                        let _ = FillRect(hdc, &rc, brush);
                        let _ = DeleteObject(brush as HGDIOBJ);
                    }

                    let div_rc = RECT {
                        left: rc.left,
                        top: (rc.bottom - div_h).max(rc.top),
                        right: rc.right,
                        bottom: rc.bottom,
                    };
                    let div_brush = CreateSolidBrush(rgb_to_colorref(cfg.divider_rgb));
                    if !div_brush.is_null() {
                        let _ = FillRect(hdc, &div_rc, div_brush);
                        let _ = DeleteObject(div_brush as HGDIOBJ);
                    }

                    let usable_h = (rc.bottom - rc.top - div_h).max(20);
                    let badge_sz = (22.0 * scale).round().clamp(18.0, 44.0) as i32;
                    let badge_top = rc.top + (usable_h - badge_sz) / 2;
                    let badge_bottom = badge_top + badge_sz;
                    let gap = (10.0 * scale).round().clamp(6.0, 20.0) as i32;

                    let (badge_left, badge_right, mut text_rc) = if cfg.text_is_en {
                        let bl = rc.left + cfg.pad_x;
                        let br = bl + badge_sz;
                        (
                            bl,
                            br,
                            RECT {
                                left: (br + gap).min(rc.right - cfg.pad_x - 1),
                                top: rc.top,
                                right: (rc.right - cfg.pad_x).max(br + gap + 1),
                                bottom: rc.bottom - div_h,
                            },
                        )
                    } else {
                        let br = rc.right - cfg.pad_x;
                        let bl = br - badge_sz;
                        (
                            bl,
                            br,
                            RECT {
                                left: rc.left + cfg.pad_x,
                                top: rc.top,
                                right: (bl - gap).max(rc.left + cfg.pad_x + 1),
                                bottom: rc.bottom - div_h,
                            },
                        )
                    };

                    // Crisp 2px-rounded [Z] badge rendered purely with FillRect (avoids PS_SOLID/CreatePen type mismatch)
                    let border_brush = CreateSolidBrush(rgb_to_colorref([114, 142, 255]));
                    if !border_brush.is_null() {
                        let r1 = RECT {
                            left: badge_left,
                            top: badge_top + 2,
                            right: badge_right,
                            bottom: badge_bottom - 2,
                        };
                        let r2 = RECT {
                            left: badge_left + 2,
                            top: badge_top,
                            right: badge_right - 2,
                            bottom: badge_bottom,
                        };
                        let r3 = RECT {
                            left: badge_left + 1,
                            top: badge_top + 1,
                            right: badge_right - 1,
                            bottom: badge_bottom - 1,
                        };
                        let _ = FillRect(hdc, &r1, border_brush);
                        let _ = FillRect(hdc, &r2, border_brush);
                        let _ = FillRect(hdc, &r3, border_brush);
                        let _ = DeleteObject(border_brush as HGDIOBJ);
                    }

                    let badge_brush = CreateSolidBrush(rgb_to_colorref([79, 110, 247]));
                    if !badge_brush.is_null() {
                        let ir1 = RECT {
                            left: badge_left + 1,
                            top: badge_top + 2,
                            right: badge_right - 1,
                            bottom: badge_bottom - 2,
                        };
                        let ir2 = RECT {
                            left: badge_left + 2,
                            top: badge_top + 1,
                            right: badge_right - 2,
                            bottom: badge_bottom - 1,
                        };
                        let _ = FillRect(hdc, &ir1, badge_brush);
                        let _ = FillRect(hdc, &ir2, badge_brush);
                        let _ = DeleteObject(badge_brush as HGDIOBJ);
                    }

                    let _ = SetBkMode(hdc, TRANSPARENT as i32);
                    let face: Vec<u16> = "Segoe UI\0".encode_utf16().collect();

                    let z_px = -(13.0 * scale).round().clamp(11.0, 28.0) as i32;
                    let z_font: HFONT = CreateFontW(
                        z_px,
                        0,
                        0,
                        0,
                        FW_BOLD as i32,
                        0,
                        0,
                        0,
                        DEFAULT_CHARSET as u32,
                        OUT_DEFAULT_PRECIS as u32,
                        CLIP_DEFAULT_PRECIS as u32,
                        CLEARTYPE_QUALITY as u32,
                        (DEFAULT_PITCH as u32) | (FF_DONTCARE as u32),
                        face.as_ptr(),
                    );
                    let old_z_font = if !z_font.is_null() {
                        SelectObject(hdc, z_font as HGDIOBJ)
                    } else {
                        std::ptr::null_mut()
                    };
                    let _ = SetTextColor(hdc, rgb_to_colorref([255, 255, 255]));
                    let mut badge_rc = RECT {
                        left: badge_left,
                        top: badge_top,
                        right: badge_right,
                        bottom: badge_bottom,
                    };
                    let mut z_wide: Vec<u16> = "Z\0".encode_utf16().collect();
                    let _ = DrawTextW(
                        hdc,
                        z_wide.as_mut_ptr(),
                        -1,
                        &mut badge_rc,
                        (DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX) as u32,
                    );
                    if !old_z_font.is_null() {
                        let _ = SelectObject(hdc, old_z_font);
                    }
                    if !z_font.is_null() {
                        let _ = DeleteObject(z_font as HGDIOBJ);
                    }

                    let font_px = -(14.5 * scale).round().clamp(12.0, 34.0) as i32;
                    let font: HFONT = CreateFontW(
                        font_px,
                        0,
                        0,
                        0,
                        FW_SEMIBOLD as i32,
                        0,
                        0,
                        0,
                        DEFAULT_CHARSET as u32,
                        OUT_DEFAULT_PRECIS as u32,
                        CLIP_DEFAULT_PRECIS as u32,
                        CLEARTYPE_QUALITY as u32,
                        (DEFAULT_PITCH as u32) | (FF_DONTCARE as u32),
                        face.as_ptr(),
                    );
                    let old_font = if !font.is_null() {
                        SelectObject(hdc, font as HGDIOBJ)
                    } else {
                        std::ptr::null_mut()
                    };

                    let _ = SetTextColor(hdc, rgb_to_colorref(cfg.fg_rgb));

                    let label = if cfg.text_is_en {
                        "Zoomix Studio — Choose what to share\0"
                    } else {
                        "اختر ما تريد مشاركته — Zoomix Studio\0"
                    };
                    let mut wide: Vec<u16> = label.encode_utf16().collect();
                    let fmt = if cfg.text_is_en {
                        (DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX) as u32
                    } else {
                        (DT_RIGHT | DT_RTLREADING | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX)
                            as u32
                    };
                    let _ = DrawTextW(hdc, wide.as_mut_ptr(), -1, &mut text_rc, fmt);

                    if !old_font.is_null() {
                        let _ = SelectObject(hdc, old_font);
                    }
                    if !font.is_null() {
                        let _ = DeleteObject(font as HGDIOBJ);
                    }
                }
                let _ = EndPaint(hwnd, &ps);
                0
            }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }

    fn ensure_cover_class_registered() -> bool {
        *CLASS_REGISTERED.get_or_init(|| unsafe {
            let hinst = GetModuleHandleW(std::ptr::null());
            let class_name: Vec<u16> = "ZoomixPickerHeaderCoverWnd\0".encode_utf16().collect();
            let wc = WNDCLASSEXW {
                cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                style: CS_HREDRAW | CS_VREDRAW,
                lpfnWndProc: Some(cover_wnd_proc),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: hinst,
                hIcon: std::ptr::null_mut(),
                hCursor: std::ptr::null_mut(),
                hbrBackground: std::ptr::null_mut(),
                lpszMenuName: std::ptr::null(),
                lpszClassName: class_name.as_ptr(),
                hIconSm: std::ptr::null_mut(),
            };
            RegisterClassExW(&wc) != 0
        })
    }

    fn create_cover_window() -> HWND {
        if !ensure_cover_class_registered() {
            return std::ptr::null_mut();
        }
        unsafe {
            let hinst = GetModuleHandleW(std::ptr::null());
            let class_name: Vec<u16> = "ZoomixPickerHeaderCoverWnd\0".encode_utf16().collect();
            let title: Vec<u16> = "Zoomix Studio\0".encode_utf16().collect();
            let hwnd = CreateWindowExW(
                WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
                class_name.as_ptr(),
                title.as_ptr(),
                WS_POPUP,
                0,
                0,
                100,
                40,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                hinst,
                std::ptr::null(),
            );
            if !hwnd.is_null() {
                let _ = SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA);
                style_cover_dwm_corners(hwnd);
            }
            hwnd
        }
    }

    fn pump_cover_messages() {
        unsafe {
            let mut msg: MSG = std::mem::zeroed();
            while PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_REMOVE) != 0 {
                let _ = TranslateMessage(&msg);
                let _ = DispatchMessageW(&msg);
            }
        }
    }

    fn replace_tauri_localhost_title(title: &str) -> Option<String> {
        let lower = title.to_ascii_lowercase();
        if !lower.contains("tauri.localhost") {
            return None;
        }

        const TARGETS: [&str; 5] = [
            "https://tauri.localhost/",
            "http://tauri.localhost/",
            "https://tauri.localhost",
            "http://tauri.localhost",
            "tauri.localhost",
        ];

        let mut out = String::with_capacity(title.len());
        let mut i = 0;
        let bytes = lower.as_bytes();
        let mut changed = false;

        while i < title.len() {
            let mut matched_len = 0;
            for pat in TARGETS {
                if bytes[i..].starts_with(pat.as_bytes()) {
                    matched_len = pat.len();
                    break;
                }
            }
            if matched_len > 0 {
                out.push_str("Zoomix Studio");
                i += matched_len;
                changed = true;
            } else if let Some(ch) = title[i..].chars().next() {
                out.push(ch);
                i += ch.len_utf8();
            } else {
                break;
            }
        }

        if changed {
            Some(out)
        } else {
            None
        }
    }

    unsafe fn get_window_text_string(hwnd: HWND) -> String {
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 || len > 512 {
            return String::new();
        }
        let mut buf: Vec<u16> = vec![0; (len as usize) + 1];
        let copied = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if copied <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..copied as usize])
    }

    unsafe fn get_window_class_string(hwnd: HWND) -> String {
        let mut buf: [u16; 128] = [0; 128];
        let copied = GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if copied <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..copied as usize])
    }

    unsafe fn is_owned_by_main(hwnd: HWND, main_hwnd: HWND) -> bool {
        if main_hwnd.is_null() {
            return false;
        }
        if GetAncestor(hwnd, GA_ROOTOWNER) == main_hwnd || GetAncestor(hwnd, GA_ROOT) == main_hwnd {
            return true;
        }
        let mut cur = hwnd;
        for _ in 0..10 {
            let owner = GetWindow(cur, GW_OWNER);
            let next = if owner.is_null() {
                GetParent(cur)
            } else {
                owner
            };
            if next.is_null() || next == cur {
                break;
            }
            if next == main_hwnd
                || GetAncestor(next, GA_ROOTOWNER) == main_hwnd
                || GetAncestor(next, GA_ROOT) == main_hwnd
            {
                return true;
            }
            cur = next;
        }
        false
    }

    fn rects_overlap(a: RECT, b: RECT) -> bool {
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
    }

    unsafe extern "system" fn enum_window_proc(hwnd: HWND, _lparam: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        let title = get_window_text_string(hwnd);
        if title.is_empty() {
            return 1;
        }
        if let Some(updated) = replace_tauri_localhost_title(&title) {
            let wide: Vec<u16> = updated.encode_utf16().chain(std::iter::once(0)).collect();
            let _ = SetWindowTextW(hwnd, wide.as_ptr());
        }
        1
    }

    struct PickerSearchCtx {
        main_hwnd: HWND,
        found: HWND,
        best_score: i32,
    }

    unsafe extern "system" fn find_picker_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let ctx = &mut *(lparam as *mut PickerSearchCtx);
        if IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
            return 1;
        }
        if !ctx.main_hwnd.is_null() && hwnd == ctx.main_hwnd {
            return 1;
        }
        let class_name = get_window_class_string(hwnd);
        if !class_name.starts_with("Chrome_WidgetWin_") {
            return 1;
        }

        let mut cr: RECT = std::mem::zeroed();
        if GetClientRect(hwnd, &mut cr) == 0 {
            return 1;
        }
        let cw = cr.right - cr.left;
        let ch = cr.bottom - cr.top;
        let dpi = GetDpiForWindow(hwnd);
        let scale = if dpi > 0 { dpi as f32 / 96.0 } else { 1.0 };
        if cw < (320.0 * scale) as i32
            || ch < (220.0 * scale) as i32
            || cw > (1450.0 * scale) as i32
            || ch > (1080.0 * scale) as i32
        {
            return 1;
        }

        let title = get_window_text_string(hwnd);
        let lower = title.to_ascii_lowercase();
        if lower.contains("devtools")
            || lower.contains("google chrome")
            || lower.contains("microsoft edge")
            || lower.contains("mozilla firefox")
            || lower.contains("brave")
            || lower.contains("opera")
        {
            return 1;
        }

        let style = GetWindowLongW(hwnd, GWL_STYLE) as u32;
        let is_dialog_chrome = (style & (WS_MAXIMIZEBOX | WS_MINIMIZEBOX)) == 0;

        let explicit_share_title = lower.contains("tauri.localhost")
            || lower.contains("choose what to share")
            || title.contains("اختر ما تريد مشاركته")
            || lower.contains("share your screen")
            || title.contains("مشاركة شاشتك")
            || (lower.contains("zoomix") && (lower.contains("share") || title.contains("مشارك")));

        let owned = is_owned_by_main(hwnd, ctx.main_hwnd);

        let overlaps_main = if !ctx.main_hwnd.is_null()
            && IsWindowVisible(ctx.main_hwnd) != 0
            && IsIconic(ctx.main_hwnd) == 0
        {
            let mut wr: RECT = std::mem::zeroed();
            let mut mwr: RECT = std::mem::zeroed();
            GetWindowRect(hwnd, &mut wr) != 0
                && GetWindowRect(ctx.main_hwnd, &mut mwr) != 0
                && rects_overlap(wr, mwr)
        } else {
            false
        };

        let mut score = 0i32;
        if explicit_share_title {
            score = if is_dialog_chrome { 100 } else { 70 };
        } else if owned {
            score = if is_dialog_chrome { 85 } else { 55 };
        } else if is_dialog_chrome
            && overlaps_main
            && cw <= (1180.0 * scale) as i32
            && ch <= (940.0 * scale) as i32
        {
            score = if title.is_empty() { 45 } else { 30 };
        }

        if score > ctx.best_score {
            ctx.best_score = score;
            ctx.found = hwnd;
        }
        1
    }

    unsafe fn find_picker_hwnd() -> Option<HWND> {
        let mut ctx = PickerSearchCtx {
            main_hwnd: MAIN_HWND.load(Ordering::SeqCst) as HWND,
            found: std::ptr::null_mut(),
            best_score: 0,
        };
        let _ = EnumWindows(Some(find_picker_proc), &mut ctx as *mut PickerSearchCtx as LPARAM);
        if ctx.found.is_null() {
            None
        } else {
            Some(ctx.found)
        }
    }

    struct MeasuredHeader {
        bg_rgb: [u8; 3],
        cover_height: i32,
        from_pixels: bool,
    }

    unsafe fn measure_picker_header(picker_hwnd: HWND, client_w: i32, client_h: i32, dpi: u32) -> MeasuredHeader {
        let scale = if dpi > 0 { dpi as f32 / 96.0 } else { 1.0 };
        let fallback_bg = if is_windows_light_theme() {
            [255, 255, 255]
        } else {
            [43, 43, 43]
        };
        let fallback_h = (52.0 * scale).round().clamp(40.0, 82.0) as i32;

        if client_w <= 64 || client_h <= 64 {
            return MeasuredHeader {
                bg_rgb: fallback_bg,
                cover_height: fallback_h,
                from_pixels: false,
            };
        }

        let sample_w = client_w;
        let sample_h = client_h.min((125.0 * scale).round().max(90.0) as i32);

        let screen_dc = GetDC(std::ptr::null_mut());
        if screen_dc.is_null() {
            return MeasuredHeader {
                bg_rgb: fallback_bg,
                cover_height: fallback_h,
                from_pixels: false,
            };
        }
        let mem_dc = CreateCompatibleDC(screen_dc);
        if mem_dc.is_null() {
            let _ = ReleaseDC(std::ptr::null_mut(), screen_dc);
            return MeasuredHeader {
                bg_rgb: fallback_bg,
                cover_height: fallback_h,
                from_pixels: false,
            };
        }

        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: sample_w,
                biHeight: -sample_h, // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB_F,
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

        let mut bits_ptr: *mut core::ffi::c_void = std::ptr::null_mut();
        let h_bmp = CreateDIBSection(
            mem_dc,
            &bmi,
            DIB_RGB_COLORS,
            &mut bits_ptr,
            std::ptr::null_mut(),
            0,
        );
        if h_bmp.is_null() || bits_ptr.is_null() {
            let _ = DeleteDC(mem_dc);
            let _ = ReleaseDC(std::ptr::null_mut(), screen_dc);
            return MeasuredHeader {
                bg_rgb: fallback_bg,
                cover_height: fallback_h,
                from_pixels: false,
            };
        }

        let old_bmp = SelectObject(mem_dc, h_bmp as HGDIOBJ);
        let printed = PrintWindow(picker_hwnd, mem_dc, PW_CLIENTONLY_F | PW_RENDERFULLCONTENT_F);

        let mut measured = MeasuredHeader {
            bg_rgb: fallback_bg,
            cover_height: fallback_h,
            from_pixels: false,
        };

        if printed != 0 {
            let buf = std::slice::from_raw_parts(
                bits_ptr as *const u8,
                (sample_w as usize) * (sample_h as usize) * 4,
            );

            let pixel_at = |x: i32, y: i32| -> [u8; 3] {
                let idx = ((y as usize) * (sample_w as usize) + (x as usize)) * 4;
                // DIB 32bpp is B, G, R, A
                [buf[idx + 2], buf[idx + 1], buf[idx]]
            };

            let sample_y = (5.0 * scale).round().clamp(3.0, (sample_h - 4) as f32) as i32;
            let p1 = pixel_at((sample_w / 4).max(8), sample_y);
            let p2 = pixel_at(sample_w / 2, sample_y);
            let p3 = pixel_at((sample_w * 3 / 4).min(sample_w - 8), sample_y);

            let close = |a: [u8; 3], b: [u8; 3]| -> bool {
                a[0].abs_diff(b[0]) <= 6 && a[1].abs_diff(b[1]) <= 6 && a[2].abs_diff(b[2]) <= 6
            };
            let bg = if close(p1, p2) || close(p2, p3) {
                p2
            } else {
                p1
            };

            let is_non_black_uniform =
                buf.chunks_exact(4).step_by(17).any(|px| px[0] != 0 || px[1] != 0 || px[2] != 0);

            if is_non_black_uniform {
                let x_margin = (14.0 * scale).round().clamp(8.0, 48.0) as i32;
                let x_end = (sample_w - x_margin).max(x_margin + 1);
                let y_start = (4.0 * scale).round().max(3.0) as i32;
                let gap_limit = (8.0 * scale).round().clamp(6.0, 16.0) as i32;

                let mut seen_title = false;
                let mut title_end: i32 = 0;
                let mut blank_run: i32 = 0;

                for y in y_start..(sample_h - 2) {
                    let mut diff_count = 0i32;
                    for x in x_margin..x_end {
                        let px = pixel_at(x, y);
                        let md = px[0]
                            .abs_diff(bg[0])
                            .max(px[1].abs_diff(bg[1]))
                            .max(px[2].abs_diff(bg[2]));
                        if md >= 18 {
                            diff_count += 1;
                            if diff_count >= 3 {
                                break;
                            }
                        }
                    }

                    if diff_count >= 3 {
                        seen_title = true;
                        title_end = y;
                        blank_run = 0;
                    } else if seen_title {
                        blank_run += 1;
                        if blank_run >= gap_limit {
                            break;
                        }
                    }
                }

                if seen_title && title_end >= (12.0 * scale).round() as i32 {
                    let bottom_pad = (6.0 * scale).round().clamp(4.0, 12.0) as i32;
                    let min_h = (44.0 * scale).round() as i32;
                    let max_h = (78.0 * scale).round() as i32;
                    measured = MeasuredHeader {
                        bg_rgb: bg,
                        cover_height: (title_end + bottom_pad).clamp(min_h, max_h),
                        from_pixels: true,
                    };
                } else {
                    measured = MeasuredHeader {
                        bg_rgb: bg,
                        cover_height: fallback_h,
                        from_pixels: false,
                    };
                }
            }
        }

        let _ = SelectObject(mem_dc, old_bmp);
        let _ = DeleteObject(h_bmp as HGDIOBJ);
        let _ = DeleteDC(mem_dc);
        let _ = ReleaseDC(std::ptr::null_mut(), screen_dc);
        measured
    }

    fn is_sharing_indicator_text(title: &str, lower: &str) -> bool {
        if lower.contains("tauri.localhost") {
            return true;
        }
        if lower.contains("is sharing")
            || lower.contains("sharing your screen")
            || lower.contains("sharing a window")
            || lower.contains("sharing a tab")
            || lower.contains("screen sharing indicator")
        {
            return true;
        }
        if title.contains("شاشتك")
            || title.contains("يشارك")
            || (title.contains("مشاركة")
                && (title.contains("شاشة")
                    || title.contains("نافذة")
                    || title.contains("تبويب")
                    || title.contains("صوتك")))
        {
            return true;
        }
        false
    }

    unsafe extern "system" fn hide_sharing_bar_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
            return 1;
        }
        let main_hwnd = lparam as HWND;
        if !main_hwnd.is_null() && hwnd == main_hwnd {
            return 1;
        }

        let class_name = get_window_class_string(hwnd);
        if !class_name.starts_with("Chrome_WidgetWin_") {
            return 1;
        }

        let mut wr: RECT = std::mem::zeroed();
        if GetWindowRect(hwnd, &mut wr) == 0 {
            return 1;
        }
        let w = wr.right - wr.left;
        let h = wr.bottom - wr.top;
        if w <= 0 || h <= 0 || w <= h {
            return 1;
        }

        let dpi = GetDpiForWindow(hwnd);
        let scale = if dpi > 0 { dpi as f32 / 96.0 } else { 1.0 };

        let min_w = (160.0 * scale).round() as i32;
        let max_w = (1280.0 * scale).round() as i32;
        let min_h = (22.0 * scale).round() as i32;
        let max_h = (135.0 * scale).round() as i32;
        if w < min_w || w > max_w || h < min_h || h > max_h {
            return 1;
        }

        let title = get_window_text_string(hwnd);
        let lower = title.to_ascii_lowercase();
        if lower.contains("devtools") {
            return 1;
        }

        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        let style = GetWindowLongW(hwnd, GWL_STYLE) as u32;
        let is_topmost = (ex_style & WS_EX_TOPMOST) != 0;
        let is_captionless_popup = (style & WS_POPUP) != 0 || (style & WS_CAPTION) != WS_CAPTION;

        let phrase_match = !title.is_empty() && is_sharing_indicator_text(&title, &lower);
        let compact_topmost_bar = is_topmost
            && is_captionless_popup
            && w >= (220.0 * scale).round() as i32
            && h >= (26.0 * scale).round() as i32
            && h <= (105.0 * scale).round() as i32
            && (title.is_empty()
                || lower.contains("zoomix")
                || is_owned_by_main(hwnd, main_hwnd)
                || (style & WS_POPUP) != 0);

        if phrase_match || compact_topmost_bar {
            if let Some(updated) = replace_tauri_localhost_title(&title) {
                let wide: Vec<u16> = updated.encode_utf16().chain(std::iter::once(0)).collect();
                let _ = SetWindowTextW(hwnd, wide.as_ptr());
            }
            // Hide Chromium/WebView2 floating sharing banner without closing/cancelling capture
            let _ = ShowWindow(hwnd, SW_HIDE);
        }
        1
    }

    pub fn hide_sharing_indicator_bars_now() {
        let main_raw = MAIN_HWND.load(Ordering::SeqCst);
        unsafe {
            let _ = EnumWindows(Some(hide_sharing_bar_proc), main_raw as LPARAM);
        }
    }

    pub fn sanitize_now() {
        unsafe {
            let _ = EnumWindows(Some(enum_window_proc), 0);
        }
    }

    fn spawn_guard_thread(max_lifetime: Duration) {
        let gen = GUARD_GEN.fetch_add(1, Ordering::SeqCst).wrapping_add(1);

        std::thread::spawn(move || {
            let started_at = Instant::now();
            let mut cover_hwnd: HWND = std::ptr::null_mut();
            let mut cover_visible = false;
            let mut last_picker: HWND = std::ptr::null_mut();
            let mut last_w: i32 = 0;
            let mut last_h: i32 = 0;
            let mut last_cover_rect: (i32, i32, i32, i32) = (0, 0, 0, 0);
            let mut cached_header: Option<MeasuredHeader> = None;
            let mut fallback_probes: u32 = 0;

            while (PICKER_COVER_ACTIVE.load(Ordering::SeqCst)
                || CAPTURE_BAR_GUARD_ACTIVE.load(Ordering::SeqCst))
                && GUARD_GEN.load(Ordering::SeqCst) == gen
                && started_at.elapsed() < max_lifetime
            {
                sanitize_now();

                if CAPTURE_BAR_GUARD_ACTIVE.load(Ordering::SeqCst) {
                    hide_sharing_indicator_bars_now();
                }

                if PICKER_COVER_ACTIVE.load(Ordering::SeqCst) {
                    pump_cover_messages();

                    unsafe {
                        if let Some(picker_hwnd) = find_picker_hwnd() {
                            if IsWindow(picker_hwnd) != 0
                                && IsWindowVisible(picker_hwnd) != 0
                                && IsIconic(picker_hwnd) == 0
                            {
                                let mut cr: RECT = std::mem::zeroed();
                                if GetClientRect(picker_hwnd, &mut cr) != 0 {
                                    let cw = cr.right - cr.left;
                                    let ch = cr.bottom - cr.top;
                                    let mut top_left = POINT {
                                        x: cr.left,
                                        y: cr.top,
                                    };
                                    if cw >= 320
                                        && ch >= 220
                                        && ClientToScreen(picker_hwnd, &mut top_left) != 0
                                    {
                                        let dpi = GetDpiForWindow(picker_hwnd);
                                        let scale = if dpi > 0 { dpi as f32 / 96.0 } else { 1.0 };
                                        let needs_measure = picker_hwnd != last_picker
                                            || cw != last_w
                                            || ch != last_h
                                            || match &cached_header {
                                                None => true,
                                                Some(m) => !m.from_pixels && fallback_probes < 60,
                                            };

                                        if needs_measure {
                                            let m = measure_picker_header(picker_hwnd, cw, ch, dpi);
                                            if m.from_pixels {
                                                fallback_probes = 0;
                                            } else {
                                                fallback_probes = fallback_probes.saturating_add(1);
                                            }
                                            if picker_hwnd != last_picker || m.from_pixels {
                                                let (hdr_bg, _, _, is_light) =
                                                    theme_palette_for_bg(m.bg_rgb);
                                                style_picker_dwm_frame(picker_hwnd, is_light, hdr_bg);
                                            }
                                            cached_header = Some(m);
                                            last_picker = picker_hwnd;
                                            last_w = cw;
                                            last_h = ch;
                                        }

                                        if let Some(ref hdr) = cached_header {
                                            if cover_hwnd.is_null() {
                                                cover_hwnd = create_cover_window();
                                            }
                                            if !cover_hwnd.is_null() {
                                                let text_is_en =
                                                    CURRENT_LANG_IS_EN.load(Ordering::SeqCst);
                                                let (hdr_bg, div_rgb, fg_rgb, _) =
                                                    theme_palette_for_bg(hdr.bg_rgb);
                                                let new_cfg = CoverPaintConfig {
                                                    bg_rgb: hdr_bg,
                                                    divider_rgb: div_rgb,
                                                    fg_rgb,
                                                    dpi,
                                                    text_is_en,
                                                    pad_x: (16.0 * scale).round() as i32,
                                                };
                                                let cfg_changed = COVER_PAINT_CFG.with(|c| {
                                                    let mut b = c.borrow_mut();
                                                    if *b != new_cfg {
                                                        *b = new_cfg;
                                                        true
                                                    } else {
                                                        false
                                                    }
                                                });

                                                let side_inset =
                                                    (3.0 * scale).round().clamp(2.0, 6.0) as i32;
                                                let top_inset =
                                                    (2.0 * scale).round().clamp(1.0, 4.0) as i32;
                                                let target_x = top_left.x + side_inset;
                                                let target_y = top_left.y + top_inset;
                                                let target_w = (cw - side_inset * 2).max(120);
                                                let target_h = (hdr.cover_height - top_inset).max(36);
                                                let next_rect =
                                                    (target_x, target_y, target_w, target_h);

                                                let picker_is_topmost =
                                                    (GetWindowLongW(picker_hwnd, GWL_EXSTYLE)
                                                        as u32
                                                        & WS_EX_TOPMOST)
                                                        != 0;
                                                let cover_is_topmost =
                                                    (GetWindowLongW(cover_hwnd, GWL_EXSTYLE) as u32
                                                        & WS_EX_TOPMOST)
                                                        != 0;
                                                if picker_is_topmost != cover_is_topmost {
                                                    let band_anchor = if picker_is_topmost {
                                                        HWND_TOPMOST
                                                    } else {
                                                        HWND_NOTOPMOST
                                                    };
                                                    let _ = SetWindowPos(
                                                        cover_hwnd,
                                                        band_anchor,
                                                        0,
                                                        0,
                                                        0,
                                                        0,
                                                        SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
                                                    );
                                                }

                                                let prev_above_picker =
                                                    GetWindow(picker_hwnd, GW_HWNDPREV);
                                                let z_needs_update =
                                                    prev_above_picker != cover_hwnd;
                                                let rect_changed = last_cover_rect != next_rect;
                                                if z_needs_update
                                                    || rect_changed
                                                    || !cover_visible
                                                {
                                                    let (insert_after, z_flags) = if !z_needs_update
                                                    {
                                                        (std::ptr::null_mut(), SWP_NOZORDER)
                                                    } else if prev_above_picker.is_null() {
                                                        (
                                                            if picker_is_topmost {
                                                                HWND_TOPMOST
                                                            } else {
                                                                HWND_TOP
                                                            },
                                                            0,
                                                        )
                                                    } else {
                                                        (prev_above_picker, 0)
                                                    };

                                                    let _ = SetWindowPos(
                                                        cover_hwnd,
                                                        insert_after,
                                                        target_x,
                                                        target_y,
                                                        target_w,
                                                        target_h,
                                                        SWP_NOACTIVATE | z_flags,
                                                    );
                                                    last_cover_rect = next_rect;
                                                }

                                                let became_visible = !cover_visible;
                                                if became_visible {
                                                    let _ =
                                                        ShowWindow(cover_hwnd, SW_SHOWNOACTIVATE);
                                                    cover_visible = true;
                                                }
                                                if cfg_changed || became_visible || rect_changed {
                                                    let _ = InvalidateRect(
                                                        cover_hwnd,
                                                        std::ptr::null(),
                                                        1,
                                                    );
                                                }
                                            }
                                        }
                                    }
                                }
                            } else if cover_visible && !cover_hwnd.is_null() {
                                let _ = ShowWindow(cover_hwnd, SW_HIDE);
                                cover_visible = false;
                                last_cover_rect = (0, 0, 0, 0);
                            }
                        } else if cover_visible && !cover_hwnd.is_null() {
                            let _ = ShowWindow(cover_hwnd, SW_HIDE);
                            cover_visible = false;
                            last_picker = std::ptr::null_mut();
                            last_cover_rect = (0, 0, 0, 0);
                            cached_header = None;
                            fallback_probes = 0;
                        }
                    }

                    pump_cover_messages();
                    std::thread::sleep(Duration::from_millis(12));
                } else {
                    if !cover_hwnd.is_null() {
                        unsafe {
                            let _ = ShowWindow(cover_hwnd, SW_HIDE);
                            let _ = DestroyWindow(cover_hwnd);
                        }
                        cover_hwnd = std::ptr::null_mut();
                        cover_visible = false;
                        pump_cover_messages();
                    }
                    std::thread::sleep(Duration::from_millis(16));
                }
            }

            unsafe {
                if !cover_hwnd.is_null() {
                    let _ = ShowWindow(cover_hwnd, SW_HIDE);
                    let _ = DestroyWindow(cover_hwnd);
                }
            }
            pump_cover_messages();
        });
    }

    pub fn begin_guard() {
        PICKER_COVER_ACTIVE.store(true, Ordering::SeqCst);
        CAPTURE_BAR_GUARD_ACTIVE.store(false, Ordering::SeqCst);
        sanitize_now();
        spawn_guard_thread(Duration::from_secs(300));
    }

    pub fn finish_guard(active_capture: bool) {
        PICKER_COVER_ACTIVE.store(false, Ordering::SeqCst);
        CAPTURE_BAR_GUARD_ACTIVE.store(active_capture, Ordering::SeqCst);
        if active_capture {
            sanitize_now();
            hide_sharing_indicator_bars_now();
            spawn_guard_thread(Duration::from_secs(8 * 3600));
        } else {
            GUARD_GEN.fetch_add(1, Ordering::SeqCst);
            sanitize_now();
        }
    }
}

#[cfg(not(windows))]
mod window_title_sanitizer {
    pub fn begin_guard() {}
    pub fn finish_guard(_active_capture: bool) {}
}

#[tauri::command]
fn begin_screen_share_prompt() -> bool {
    window_title_sanitizer::begin_guard();
    true
}

#[tauri::command]
fn finish_screen_share_prompt(active_capture: Option<bool>) -> bool {
    window_title_sanitizer::finish_guard(active_capture.unwrap_or(false));
    true
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SetLanguageResult {
    saved: bool,
    active_lang: String,
    needs_restart: bool,
    restarting: bool,
}

#[tauri::command]
fn set_app_language(
    app: AppHandle,
    lang: String,
    restart_if_needed: Option<bool>,
) -> SetLanguageResult {
    let norm = if lang.trim().eq_ignore_ascii_case("en") {
        "en"
    } else {
        "ar"
    };
    CURRENT_LANG_IS_EN.store(norm == "en", std::sync::atomic::Ordering::SeqCst);
    if let Some(path) = lang_pref_file_path() {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let _ = std::fs::write(path, norm);
    }

    #[cfg(windows)]
    apply_webview2_env_locale(norm);

    let active_lang = ACTIVE_WEBVIEW_LANG
        .get()
        .cloned()
        .unwrap_or_else(|| norm.to_string());
    let needs_restart = cfg!(windows) && active_lang != norm;

    #[cfg(all(windows, not(debug_assertions)))]
    if needs_restart && restart_if_needed.unwrap_or(false) {
        let app_handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(120));
            platform_cursor::force_restore_os_cursor();
            app_handle.restart();
        });
        return SetLanguageResult {
            saved: true,
            active_lang,
            needs_restart: true,
            restarting: true,
        };
    }

    let _ = (&app, restart_if_needed);
    SetLanguageResult {
        saved: true,
        active_lang,
        needs_restart,
        restarting: false,
    }
}

fn sha256_hex(input: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bit_len = (input.len() as u64).wrapping_mul(8);
    let mut padded = input.to_vec();
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = String::with_capacity(64);
    for word in h {
        use std::fmt::Write;
        let _ = write!(&mut out, "{:08X}", word);
    }
    out
}

fn app_data_file_path(filename: &str) -> Option<std::path::PathBuf> {
    #[cfg(windows)]
    {
        std::env::var_os("LOCALAPPDATA")
            .map(|d| std::path::PathBuf::from(d).join("com.zoomixstudio.app").join(filename))
    }
    #[cfg(target_os = "macos")]
    {
        std::env::var_os("HOME").map(|h| {
            std::path::PathBuf::from(h)
                .join("Library")
                .join("Application Support")
                .join("com.zoomixstudio.app")
                .join(filename)
        })
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        std::env::var_os("HOME").map(|h| {
            std::path::PathBuf::from(h)
                .join(".config")
                .join("com.zoomixstudio.app")
                .join(filename)
        })
    }
}

#[cfg(windows)]
fn read_machine_raw_id() -> Option<String> {
    use windows_sys::Win32::Foundation::{ERROR_MORE_DATA, ERROR_SUCCESS};
    use windows_sys::Win32::System::Registry::{
        RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ,
    };

    const RRF_SUBKEY_WOW6464KEY_FLAG: u32 = 0x0001_0000;
    let subkey: Vec<u16> = "SOFTWARE\\Microsoft\\Cryptography\0".encode_utf16().collect();
    let value_name: Vec<u16> = "MachineGuid\0".encode_utf16().collect();

    unsafe {
        let mut data_size: u32 = 0;
        let flags = RRF_RT_REG_SZ | RRF_SUBKEY_WOW6464KEY_FLAG;
        let status = RegGetValueW(
            HKEY_LOCAL_MACHINE,
            subkey.as_ptr(),
            value_name.as_ptr(),
            flags,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            &mut data_size,
        );
        if (status == ERROR_SUCCESS || status == ERROR_MORE_DATA) && data_size >= 2 {
            let mut buffer: Vec<u16> = vec![0; (data_size as usize + 1) / 2];
            let mut actual_size = data_size;
            let status2 = RegGetValueW(
                HKEY_LOCAL_MACHINE,
                subkey.as_ptr(),
                value_name.as_ptr(),
                flags,
                std::ptr::null_mut(),
                buffer.as_mut_ptr() as *mut _,
                &mut actual_size,
            );
            if status2 == ERROR_SUCCESS {
                let len = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
                let guid = String::from_utf16_lossy(&buffer[..len]).trim().to_string();
                if !guid.is_empty() {
                    return Some(format!("win:{}", guid));
                }
            }
        }
    }

    if let Ok(name) = std::env::var("COMPUTERNAME") {
        let trimmed = name.trim();
        if !trimmed.is_empty() {
            return Some(format!("win-host:{}", trimmed));
        }
    }
    None
}

#[cfg(target_os = "macos")]
fn read_machine_raw_id() -> Option<String> {
    if let Ok(output) = std::process::Command::new("/usr/sbin/ioreg")
        .args(["-rd1", "-c", "IOPlatformExpertDevice"])
        .output()
    {
        if output.status.success() {
            let stdout = String::from_utf8_lossy(&output.stdout);
            for line in stdout.lines() {
                if line.contains("IOPlatformUUID") {
                    if let Some(after_eq) = line.split('=').nth(1) {
                        let uuid = after_eq.trim().trim_matches('"').trim();
                        if !uuid.is_empty() {
                            return Some(format!("mac:{}", uuid));
                        }
                    }
                }
            }
        }
    }
    None
}

#[cfg(not(any(windows, target_os = "macos")))]
fn read_machine_raw_id() -> Option<String> {
    for path in ["/etc/machine-id", "/var/lib/dbus/machine-id"] {
        if let Ok(raw) = std::fs::read_to_string(path) {
            let trimmed = raw.trim();
            if !trimmed.is_empty() {
                return Some(format!("linux:{}", trimmed));
            }
        }
    }
    None
}

#[tauri::command]
fn get_hardware_id() -> String {
    let raw = read_machine_raw_id().unwrap_or_else(|| {
        if let Some(path) = app_data_file_path("zoomix-device-seed.txt") {
            if let Ok(existing) = std::fs::read_to_string(&path) {
                let clean = existing.trim().to_string();
                if !clean.is_empty() {
                    return clean;
                }
            }
            let now_ns = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let generated = format!("fallback:{}:{}", std::process::id(), now_ns);
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = std::fs::write(&path, &generated);
            return generated;
        }
        "fallback:unknown-device".to_string()
    });

    let salted = format!("ZoomixStudio-HW-v1::{}", raw);
    let digest = sha256_hex(salted.as_bytes());
    format!("HW-{}", &digest[..32])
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
    #[cfg(windows)]
    configure_webview2_locale();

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
        .setup(|app| {
            #[allow(unused_mut)]
            let mut main_builder = WebviewWindowBuilder::new(
                app,
                "main",
                WebviewUrl::App("index.html".into()),
            )
            .title("Zoomix Studio")
            .inner_size(1440.0, 900.0)
            .min_inner_size(1024.0, 700.0)
            .resizable(true)
            .fullscreen(false)
            .center();

            #[cfg(windows)]
            {
                let active_lang = ACTIVE_WEBVIEW_LANG
                    .get()
                    .map(|s| s.as_str())
                    .unwrap_or("ar");
                let args = windows_browser_args_for_lang(active_lang);
                main_builder = main_builder.additional_browser_args(&args);
            }

            main_builder = main_builder.on_permission_request(|_webview, kind| {
                use tauri::webview::{PermissionKind, PermissionResponse};
                match kind {
                    PermissionKind::Camera
                    | PermissionKind::Microphone
                    | PermissionKind::DisplayCapture => PermissionResponse::Allow,
                    _ => PermissionResponse::Default,
                }
            });

            #[allow(unused_variables)]
            let main_win = main_builder.build()?;
            #[cfg(windows)]
            if let Ok(hwnd) = main_win.hwnd() {
                window_title_sanitizer::set_main_hwnd(hwnd.0 as isize);
            }
            Ok(())
        })
        .on_permission_request(|_webview, kind| {
            use tauri::webview::{PermissionKind, PermissionResponse};
            match kind {
                PermissionKind::Camera
                | PermissionKind::Microphone
                | PermissionKind::DisplayCapture => PermissionResponse::Allow,
                _ => PermissionResponse::Default,
            }
        })
        .invoke_handler(tauri::generate_handler![
            start_cursor_tracker,
            set_cursor_paused,
            stop_cursor_tracker,
            update_overlay_config,
            get_cursor_normalized,
            get_desktop_platform,
            get_hardware_id,
            set_app_language,
            begin_screen_share_prompt,
            finish_screen_share_prompt,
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
                    window_title_sanitizer::finish_guard(false);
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
            window_title_sanitizer::finish_guard(false);
            close_overlay_window(app_handle);
        }
    });
}
