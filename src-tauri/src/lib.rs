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

    let intl = root
        .entry("intl")
        .or_insert_with(|| serde_json::json!({}));
    if !intl.is_object() {
        *intl = serde_json::json!({});
    }
    if let Some(intl_obj) = intl.as_object_mut() {
        let mut changed = false;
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
        if changed {
            if let Ok(serialized) = serde_json::to_string(&doc) {
                let _ = std::fs::write(&prefs_path, serialized);
            }
        }
    }
}

#[cfg(windows)]
fn configure_webview2_locale() {
    let lang = read_persisted_lang();
    let _ = ACTIVE_WEBVIEW_LANG.set(lang.clone());
    apply_webview2_env_locale(&lang);
    sync_webview2_preferences_locale(&lang);
}

#[cfg(windows)]
mod window_title_sanitizer {
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::time::Duration;
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowTextLengthW, GetWindowTextW, IsWindowVisible, SetWindowTextW,
    };

    static GUARD_ACTIVE: AtomicBool = AtomicBool::new(false);
    static GUARD_GEN: AtomicU64 = AtomicU64::new(0);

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

    unsafe extern "system" fn enum_window_proc(hwnd: HWND, _lparam: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 || len > 512 {
            return 1;
        }
        let mut buf: Vec<u16> = vec![0; (len as usize) + 1];
        let copied = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if copied <= 0 {
            return 1;
        }
        let title = String::from_utf16_lossy(&buf[..copied as usize]);
        if let Some(updated) = replace_tauri_localhost_title(&title) {
            let wide: Vec<u16> = updated.encode_utf16().chain(std::iter::once(0)).collect();
            let _ = SetWindowTextW(hwnd, wide.as_ptr());
        }
        1
    }

    pub fn sanitize_now() {
        unsafe {
            let _ = EnumWindows(Some(enum_window_proc), 0);
        }
    }

    pub fn begin_guard() {
        let gen = GUARD_GEN.fetch_add(1, Ordering::SeqCst).wrapping_add(1);
        GUARD_ACTIVE.store(true, Ordering::SeqCst);
        sanitize_now();

        std::thread::spawn(move || {
            for _ in 0..750 {
                if !GUARD_ACTIVE.load(Ordering::SeqCst)
                    || GUARD_GEN.load(Ordering::SeqCst) != gen
                {
                    break;
                }
                sanitize_now();
                std::thread::sleep(Duration::from_millis(45));
            }
        });
    }

    pub fn finish_guard(active_capture: bool) {
        let gen = GUARD_GEN.fetch_add(1, Ordering::SeqCst).wrapping_add(1);
        if !active_capture {
            GUARD_ACTIVE.store(false, Ordering::SeqCst);
            sanitize_now();
            return;
        }
        GUARD_ACTIVE.store(true, Ordering::SeqCst);
        sanitize_now();
        std::thread::spawn(move || {
            for _ in 0..30 {
                if GUARD_GEN.load(Ordering::SeqCst) != gen {
                    return;
                }
                sanitize_now();
                std::thread::sleep(Duration::from_millis(120));
            }
            if GUARD_GEN.load(Ordering::SeqCst) == gen {
                GUARD_ACTIVE.store(false, Ordering::SeqCst);
            }
        });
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

            main_builder.build()?;
            Ok(())
        })
        .on_permission_request(|_webview, kind| {
            use tauri::webview::{PermissionKind, PermissionResponse};
            match kind {
                PermissionKind::Camera | PermissionKind::Microphone => PermissionResponse::Allow,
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
