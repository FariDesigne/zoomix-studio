import {
  ClickEffectMode,
  ClickEffectVariant,
  CursorCategory,
  CursorConfig,
  CursorShape,
  CursorStyleId,
} from '../types/studio';

export interface CursorStylePresetMeta {
  id: CursorStyleId;
  category: CursorCategory;
  fill: string;
  stroke: string;
  accent?: string;
  kind: 'arrow' | 'modern' | 'hand' | 'dot' | 'system';
  hollow?: boolean;
  shaded?: boolean;
}

export const CURSOR_STYLE_PRESETS: CursorStylePresetMeta[] = [
  // Classic Arrow (8 items in grid matching reference)
  { id: 'arrow-black', category: 'classic', fill: '#0F172A', stroke: '#FFFFFF', kind: 'arrow' },
  { id: 'arrow-dark-outline', category: 'classic', fill: '#181C26', stroke: '#FFFFFF', kind: 'arrow' },
  { id: 'arrow-white', category: 'classic', fill: '#FFFFFF', stroke: '#0F172A', kind: 'arrow' },
  { id: 'arrow-hollow', category: 'classic', fill: 'transparent', stroke: '#FFFFFF', kind: 'arrow', hollow: true },
  { id: 'arrow-3d', category: 'classic', fill: '#F8FAFC', stroke: '#1E293B', accent: '#94A3B8', kind: 'arrow', shaded: true },
  { id: 'arrow-orange', category: 'classic', fill: '#F97316', stroke: '#FFFFFF', kind: 'arrow' },
  { id: 'arrow-purple', category: 'classic', fill: '#A855F7', stroke: '#FFFFFF', kind: 'arrow' },
  { id: 'arrow-cyan', category: 'classic', fill: '#38BDF8', stroke: '#FFFFFF', kind: 'arrow' },

  // Modern Sleek Arrows
  { id: 'modern-rounded', category: 'modern', fill: '#FFFFFF', stroke: '#0F172A', kind: 'modern' },
  { id: 'modern-minimal', category: 'modern', fill: '#111827', stroke: '#FFFFFF', kind: 'modern' },
  { id: 'modern-neon', category: 'modern', fill: '#4F6EF7', stroke: '#FFFFFF', kind: 'modern' },
  { id: 'modern-gold', category: 'modern', fill: '#FACC15', stroke: '#0F172A', kind: 'modern' },

  // Hand Pointers
  { id: 'hand-white', category: 'hand', fill: '#FFFFFF', stroke: '#0F172A', kind: 'hand' },
  { id: 'hand-black', category: 'hand', fill: '#181C26', stroke: '#FFFFFF', kind: 'hand' },
  { id: 'hand-blue', category: 'hand', fill: '#3B82F6', stroke: '#FFFFFF', kind: 'hand' },
  { id: 'hand-amber', category: 'hand', fill: '#FB923C', stroke: '#0F172A', kind: 'hand' },

  // Dot / Reticle / System
  { id: 'dot-ring', category: 'colored', fill: '#4F6EF7', stroke: '#FFFFFF', kind: 'dot' },
  { id: 'dot-solid', category: 'colored', fill: '#FACC15', stroke: '#0F172A', kind: 'dot' },
  { id: 'dot-cross', category: 'colored', fill: '#F43F5E', stroke: '#FFFFFF', kind: 'dot', hollow: true },
  { id: 'system', category: 'colored', fill: '#FFFFFF', stroke: '#0F172A', kind: 'system' },
];

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const bigint = parseInt(
    clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean,
    16
  );
  if (Number.isNaN(bigint)) return `rgba(250, 204, 21, ${alpha})`;
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function drawDoubleArrowShape(
  ctx: CanvasRenderingContext2D,
  unit: number,
  angleRad: number,
  fill: string,
  stroke: string
): void {
  const s = 0.92 * unit;
  ctx.save();
  ctx.rotate(angleRad);
  ctx.beginPath();
  ctx.moveTo(-10.5 * s, 0);
  ctx.lineTo(-5.8 * s, -4.4 * s);
  ctx.lineTo(-5.8 * s, -1.6 * s);
  ctx.lineTo(5.8 * s, -1.6 * s);
  ctx.lineTo(5.8 * s, -4.4 * s);
  ctx.lineTo(10.5 * s, 0);
  ctx.lineTo(5.8 * s, 4.4 * s);
  ctx.lineTo(5.8 * s, 1.6 * s);
  ctx.lineTo(-5.8 * s, 1.6 * s);
  ctx.lineTo(-5.8 * s, 4.4 * s);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = Math.max(1.1, 1.3 * s);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

export function drawCustomCursorOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  styleId: CursorStyleId,
  sizeMultiplier: number,
  scaleToRef: number,
  alpha = 1,
  shapeOverride?: CursorShape
): void {
  if (styleId === 'system' || alpha <= 0.01) return;

  const meta =
    CURSOR_STYLE_PRESETS.find((p) => p.id === styleId) || CURSOR_STYLE_PRESETS[1];

  const unit = Math.max(0.5, sizeMultiplier * scaleToRef);
  const solidFill = meta.hollow ? '#0F172A' : meta.fill;
  const effectiveKind =
    shapeOverride && shapeOverride !== 'arrow' ? shapeOverride : meta.kind;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 4 * scaleToRef;
  ctx.shadowOffsetX = 1 * scaleToRef;
  ctx.shadowOffsetY = 2 * scaleToRef;

  if (effectiveKind === 'arrow') {
    const s = 1.05 * unit;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 17 * s);
    ctx.lineTo(4.2 * s, 13.1 * s);
    ctx.lineTo(7.4 * s, 19.6 * s);
    ctx.lineTo(9.8 * s, 18.4 * s);
    ctx.lineTo(6.6 * s, 11.9 * s);
    ctx.lineTo(12.2 * s, 11.9 * s);
    ctx.closePath();

    if (!meta.hollow) {
      ctx.fillStyle = meta.fill;
      ctx.fill();
    }

    if (meta.shaded && meta.accent) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = meta.accent;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(6.6 * s, 11.9 * s);
      ctx.lineTo(12.2 * s, 11.9 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.lineWidth = Math.max(1.2, 1.5 * s);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = meta.stroke;
    ctx.stroke();
  } else if (effectiveKind === 'modern') {
    const s = 1.05 * unit;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(1.2 * s, 10 * s, 3.6 * s, 15.8 * s);
    ctx.quadraticCurveTo(6.8 * s, 11.5 * s, 8.2 * s, 10.6 * s);
    ctx.quadraticCurveTo(11.6 * s, 9.6 * s, 15.5 * s, 8.2 * s);
    ctx.closePath();

    ctx.fillStyle = meta.fill;
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, 1.5 * s);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = meta.stroke;
    ctx.stroke();
  } else if (effectiveKind === 'hand') {
    const s = 0.92 * unit;
    // Windows-style smooth pointing hand anchored at index fingertip (0, 0)
    ctx.beginPath();
    ctx.moveTo(-1.35 * s, 1.45 * s);
    ctx.bezierCurveTo(-1.35 * s, 0.35 * s, -0.75 * s, 0, 0, 0);
    ctx.bezierCurveTo(0.75 * s, 0, 1.35 * s, 0.35 * s, 1.35 * s, 1.45 * s);
    ctx.lineTo(1.35 * s, 7.15 * s);
    ctx.bezierCurveTo(1.35 * s, 5.95 * s, 2.05 * s, 5.45 * s, 2.65 * s, 5.45 * s);
    ctx.bezierCurveTo(3.30 * s, 5.45 * s, 3.85 * s, 5.95 * s, 3.85 * s, 7.25 * s);
    ctx.lineTo(3.85 * s, 7.80 * s);
    ctx.bezierCurveTo(3.85 * s, 6.60 * s, 4.50 * s, 6.15 * s, 5.10 * s, 6.15 * s);
    ctx.bezierCurveTo(5.75 * s, 6.15 * s, 6.30 * s, 6.65 * s, 6.30 * s, 7.90 * s);
    ctx.lineTo(6.30 * s, 8.55 * s);
    ctx.bezierCurveTo(6.30 * s, 7.45 * s, 6.90 * s, 7.05 * s, 7.50 * s, 7.05 * s);
    ctx.bezierCurveTo(8.15 * s, 7.05 * s, 8.65 * s, 7.55 * s, 8.65 * s, 8.75 * s);
    ctx.lineTo(8.65 * s, 12.60 * s);
    ctx.bezierCurveTo(8.65 * s, 14.70 * s, 7.45 * s, 16.40 * s, 6.55 * s, 17.50 * s);
    ctx.lineTo(6.55 * s, 18.60 * s);
    ctx.bezierCurveTo(6.55 * s, 19.15 * s, 6.15 * s, 19.45 * s, 5.55 * s, 19.45 * s);
    ctx.lineTo(-0.95 * s, 19.45 * s);
    ctx.bezierCurveTo(-1.55 * s, 19.45 * s, -1.90 * s, 19.10 * s, -1.90 * s, 18.55 * s);
    ctx.lineTo(-1.90 * s, 17.10 * s);
    ctx.bezierCurveTo(-2.45 * s, 15.85 * s, -4.05 * s, 13.75 * s, -5.55 * s, 11.45 * s);
    ctx.bezierCurveTo(-6.20 * s, 10.45 * s, -6.15 * s, 9.20 * s, -5.35 * s, 8.55 * s);
    ctx.bezierCurveTo(-4.55 * s, 7.90 * s, -3.35 * s, 8.20 * s, -2.30 * s, 9.45 * s);
    ctx.lineTo(-1.35 * s, 10.65 * s);
    ctx.closePath();

    ctx.fillStyle = solidFill;
    ctx.fill();
    ctx.lineWidth = Math.max(1.15, 1.35 * s);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = meta.stroke;
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.moveTo(1.35 * s, 7.15 * s);
    ctx.lineTo(1.35 * s, 10.35 * s);
    ctx.moveTo(3.85 * s, 7.80 * s);
    ctx.lineTo(3.85 * s, 10.55 * s);
    ctx.moveTo(6.30 * s, 8.55 * s);
    ctx.lineTo(6.30 * s, 10.85 * s);
    ctx.lineWidth = Math.max(0.95, 1.0 * s);
    ctx.lineCap = 'round';
    ctx.globalAlpha = alpha * 0.72;
    ctx.strokeStyle = meta.stroke;
    ctx.stroke();
    ctx.restore();
  } else if (effectiveKind === 'ibeam') {
    const halfH = 9.5 * unit;
    const stemHalfW = Math.max(1.0, 1.15 * unit);
    const serifHalfW = 4.6 * unit;
    const serifH = 2.0 * unit;
    ctx.beginPath();
    ctx.moveTo(-serifHalfW, -halfH);
    ctx.lineTo(serifHalfW, -halfH);
    ctx.lineTo(serifHalfW, -halfH + serifH);
    ctx.lineTo(stemHalfW, -halfH + serifH);
    ctx.lineTo(stemHalfW, halfH - serifH);
    ctx.lineTo(serifHalfW, halfH - serifH);
    ctx.lineTo(serifHalfW, halfH);
    ctx.lineTo(-serifHalfW, halfH);
    ctx.lineTo(-serifHalfW, halfH - serifH);
    ctx.lineTo(-stemHalfW, halfH - serifH);
    ctx.lineTo(-stemHalfW, -halfH + serifH);
    ctx.lineTo(-serifHalfW, -halfH + serifH);
    ctx.closePath();

    ctx.fillStyle = solidFill;
    ctx.fill();
    ctx.lineWidth = Math.max(1.05, 1.25 * unit);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = meta.stroke;
    ctx.stroke();
  } else if (effectiveKind === 'crosshair') {
    const arm = 9.5 * unit;
    const gap = 2.2 * unit;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-arm, 0);
    ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0);
    ctx.lineTo(arm, 0);
    ctx.moveTo(0, -arm);
    ctx.lineTo(0, -gap);
    ctx.moveTo(0, gap);
    ctx.lineTo(0, arm);
    ctx.lineWidth = Math.max(2.6, 3.2 * unit);
    ctx.strokeStyle = meta.stroke;
    ctx.stroke();
    ctx.lineWidth = Math.max(1.2, 1.5 * unit);
    ctx.strokeStyle = solidFill;
    ctx.stroke();
  } else if (effectiveKind === 'ew-resize') {
    drawDoubleArrowShape(ctx, unit, 0, solidFill, meta.stroke);
  } else if (effectiveKind === 'ns-resize') {
    drawDoubleArrowShape(ctx, unit, Math.PI / 2, solidFill, meta.stroke);
  } else if (effectiveKind === 'nwse-resize') {
    drawDoubleArrowShape(ctx, unit, Math.PI / 4, solidFill, meta.stroke);
  } else if (effectiveKind === 'nesw-resize') {
    drawDoubleArrowShape(ctx, unit, -Math.PI / 4, solidFill, meta.stroke);
  } else if (effectiveKind === 'move') {
    const s = 0.88 * unit;
    const tip = 10.2 * s;
    const headBase = 6.0 * s;
    const headHalf = 4.1 * s;
    const shaft = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(0, -tip);
    ctx.lineTo(headHalf, -headBase);
    ctx.lineTo(shaft, -headBase);
    ctx.lineTo(shaft, -shaft);
    ctx.lineTo(headBase, -shaft);
    ctx.lineTo(headBase, -headHalf);
    ctx.lineTo(tip, 0);
    ctx.lineTo(headBase, headHalf);
    ctx.lineTo(headBase, shaft);
    ctx.lineTo(shaft, shaft);
    ctx.lineTo(shaft, headBase);
    ctx.lineTo(headHalf, headBase);
    ctx.lineTo(0, tip);
    ctx.lineTo(-headHalf, headBase);
    ctx.lineTo(-shaft, headBase);
    ctx.lineTo(-shaft, shaft);
    ctx.lineTo(-headBase, shaft);
    ctx.lineTo(-headBase, headHalf);
    ctx.lineTo(-tip, 0);
    ctx.lineTo(-headBase, -headHalf);
    ctx.lineTo(-headBase, -shaft);
    ctx.lineTo(-shaft, -shaft);
    ctx.lineTo(-shaft, -headBase);
    ctx.lineTo(-headHalf, -headBase);
    ctx.closePath();
    ctx.fillStyle = solidFill;
    ctx.fill();
    ctx.lineWidth = Math.max(1.1, 1.3 * s);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = meta.stroke;
    ctx.stroke();
  } else if (effectiveKind === 'wait') {
    const w = 5.6 * unit;
    const h = 8.4 * unit;
    const neck = 1.1 * unit;
    ctx.beginPath();
    ctx.moveTo(-w, -h);
    ctx.lineTo(w, -h);
    ctx.lineTo(w, -h + 2.0 * unit);
    ctx.lineTo(neck, 0);
    ctx.lineTo(w, h - 2.0 * unit);
    ctx.lineTo(w, h);
    ctx.lineTo(-w, h);
    ctx.lineTo(-w, h - 2.0 * unit);
    ctx.lineTo(-neck, 0);
    ctx.lineTo(-w, -h + 2.0 * unit);
    ctx.closePath();
    ctx.fillStyle = solidFill;
    ctx.fill();
    ctx.lineWidth = Math.max(1.1, 1.3 * unit);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = meta.stroke;
    ctx.stroke();
  } else if (effectiveKind === 'not-allowed') {
    const r = 7.4 * unit;
    const d = r * 0.68;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.moveTo(-d, -d);
    ctx.lineTo(d, d);
    ctx.lineWidth = Math.max(2.6, 3.2 * unit);
    ctx.strokeStyle = meta.stroke;
    ctx.stroke();
    ctx.lineWidth = Math.max(1.4, 1.8 * unit);
    ctx.strokeStyle = '#EF4444';
    ctx.stroke();
  } else if (effectiveKind === 'dot') {
    const r = 6.5 * unit;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    if (!meta.hollow) {
      ctx.fillStyle = meta.fill;
      ctx.fill();
    } else {
      ctx.fillStyle = hexToRgba(meta.fill, 0.25);
      ctx.fill();
    }
    ctx.lineWidth = Math.max(1.5, 1.8 * unit);
    ctx.strokeStyle = meta.hollow ? meta.fill : meta.stroke;
    ctx.stroke();

    if (meta.id === 'dot-cross') {
      ctx.beginPath();
      ctx.moveTo(-r * 1.45, 0);
      ctx.lineTo(r * 1.45, 0);
      ctx.moveTo(0, -r * 1.45);
      ctx.lineTo(0, r * 1.45);
      ctx.strokeStyle = meta.stroke;
      ctx.lineWidth = Math.max(1.2, 1.3 * unit);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawCursorEffectsOnCanvas(params: {
  ctx: CanvasRenderingContext2D;
  cx: number;
  cy: number;
  scaleToRef: number;
  cursor: CursorConfig;
  rippleProgress: number | null;
  alpha?: number;
  zoomScale?: number;
}): void {
  const { ctx, cx, cy, scaleToRef, cursor, rippleProgress, alpha = 1, zoomScale = 1 } = params;
  if (alpha <= 0.01) return;

  const zoomFactor = 1 + Math.max(0, zoomScale - 1) * 0.45;
  const effectScale = scaleToRef * zoomFactor;
  const mode: ClickEffectMode = cursor.clickEffectMode || (cursor.showClickRipple ? 'ripple' : 'none');
  const variant: ClickEffectVariant = cursor.clickEffectVariant || 'ring';
  const baseSize = Math.max(12, cursor.spotlightSize) * effectScale;
  const op = Math.max(0.05, Math.min(1, cursor.spotlightOpacity)) * alpha;
  const color = cursor.spotlightColor || '#FACC15';

  // Persistent spotlight / aura strictly controlled by cursor.showSpotlight
  if (cursor.showSpotlight) {
    ctx.save();
    const auraR = baseSize * 1.25;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, auraR);
    grad.addColorStop(0, hexToRgba(color, op * 0.48));
    grad.addColorStop(0.6, hexToRgba(color, op * 0.2));
    grad.addColorStop(1, hexToRgba(color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = hexToRgba(color, Math.min(0.92, op * 0.85));
    ctx.lineWidth = Math.max(1.3, 1.8 * scaleToRef);
    ctx.beginPath();
    ctx.arc(cx, cy, baseSize * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Click animation
  if (mode === 'none' || rippleProgress === null) return;
  const p = Math.max(0, Math.min(1, rippleProgress));
  const fade = (1 - p) * op;

  if (mode === 'default') {
    ctx.save();
    const pulseR = baseSize * (0.45 + p * 0.65);
    ctx.fillStyle = hexToRgba(color, fade * 0.45);
    ctx.beginPath();
    ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.save();
  switch (variant) {
    case 'ring': {
      const r1 = baseSize * (0.38 + p * 1.45);
      ctx.strokeStyle = hexToRgba(color, fade * 0.95);
      ctx.lineWidth = Math.max(1.5, 3.2 * (1 - p * 0.45) * scaleToRef);
      ctx.beginPath();
      ctx.arc(cx, cy, r1, 0, Math.PI * 2);
      ctx.stroke();

      if (p > 0.12) {
        const p2 = (p - 0.12) / 0.88;
        ctx.strokeStyle = hexToRgba(color, (1 - p2) * op * 0.45);
        ctx.lineWidth = Math.max(1, 1.8 * scaleToRef);
        ctx.beginPath();
        ctx.arc(cx, cy, baseSize * (0.3 + p2 * 1.1), 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case 'diffusion': {
      const outerR = baseSize * (0.5 + p * 1.85);
      const grad = ctx.createRadialGradient(cx, cy, outerR * 0.15, cx, cy, outerR);
      grad.addColorStop(0, hexToRgba(color, 0));
      grad.addColorStop(0.6, hexToRgba(color, fade * 0.42));
      grad.addColorStop(0.85, hexToRgba(color, fade * 0.65));
      grad.addColorStop(1, hexToRgba(color, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'spotlight': {
      const swellR = baseSize * (1.2 + Math.sin(p * Math.PI) * 0.75);
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, swellR);
      grad.addColorStop(0, hexToRgba(color, fade * 0.7));
      grad.addColorStop(0.7, hexToRgba(color, fade * 0.3));
      grad.addColorStop(1, hexToRgba(color, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, swellR, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'sparkle': {
      const rays = 8;
      for (let i = 0; i < rays; i++) {
        const ang = (i * Math.PI * 2) / rays + 0.2;
        const inner = baseSize * (0.25 + p * 0.7);
        const outer = baseSize * (0.55 + p * 1.45);
        ctx.strokeStyle = hexToRgba(color, fade);
        ctx.lineWidth = Math.max(1.5, 2.5 * (1 - p * 0.5) * scaleToRef);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
        ctx.lineTo(cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
        ctx.stroke();

        // Tiny star tip dot
        ctx.fillStyle = hexToRgba('#FFFFFF', fade * 0.9);
        ctx.beginPath();
        ctx.arc(
          cx + Math.cos(ang) * outer,
          cy + Math.sin(ang) * outer,
          Math.max(1.2, 2.2 * (1 - p * 0.6) * scaleToRef),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      break;
    }

    case 'firework': {
      const particles = 12;
      const palette = [color, '#38BDF8', '#FB923C', '#A855F7', '#4ADE80'];
      for (let i = 0; i < particles; i++) {
        const ang = (i * Math.PI * 2) / particles;
        const speedFactor = i % 2 === 0 ? 1.55 : 1.05;
        const dist = baseSize * (0.2 + p * speedFactor);
        const px = cx + Math.cos(ang) * dist;
        const py = cy + Math.sin(ang) * dist + p * p * baseSize * 0.25;
        const dotR = Math.max(1.5, (i % 2 === 0 ? 3.5 : 2.5) * (1 - p * 0.55) * scaleToRef);
        ctx.fillStyle = hexToRgba(palette[i % palette.length], fade);
        ctx.beginPath();
        ctx.arc(px, py, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'target': {
      const rOuter = baseSize * (0.45 + p * 1.35);
      const rInner = baseSize * (0.2 + p * 0.65);
      ctx.strokeStyle = hexToRgba(color, fade * 0.95);
      ctx.lineWidth = Math.max(1.4, 2.4 * scaleToRef);
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = hexToRgba(color, fade * 0.7);
      ctx.lineWidth = Math.max(1.2, 1.8 * scaleToRef);
      ctx.beginPath();
      ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
      ctx.stroke();

      const tick = baseSize * 0.28;
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * (rOuter - tick * 0.4), cy + Math.sin(ang) * (rOuter - tick * 0.4));
        ctx.lineTo(cx + Math.cos(ang) * (rOuter + tick * 0.6), cy + Math.sin(ang) * (rOuter + tick * 0.6));
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();
}
