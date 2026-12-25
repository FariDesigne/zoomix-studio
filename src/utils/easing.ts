import { CursorPoint, CursorShape, EasingType, Zoom3DPreset, ZoomSegment } from '../types/studio';

export const ZOOM_3D_PRESET_DEFAULTS: Record<
  Zoom3DPreset,
  { rotateX: number; rotateY: number; rotateZ: number; perspective: number }
> = {
  flat: { rotateX: 0, rotateY: 0, rotateZ: 0, perspective: 0.6 },
  'dynamic-mouse': { rotateX: 12, rotateY: 18, rotateZ: 2.5, perspective: 0.68 },
  'tilt-left': { rotateX: 6, rotateY: -18, rotateZ: -2, perspective: 0.65 },
  'tilt-right': { rotateX: 6, rotateY: 18, rotateZ: 2, perspective: 0.65 },
  'tilt-up': { rotateX: 16, rotateY: 0, rotateZ: 0, perspective: 0.65 },
  'tilt-down': { rotateX: -16, rotateY: 0, rotateZ: 0, perspective: 0.65 },
  'cinematic-sweep': { rotateX: 8, rotateY: 18, rotateZ: 2.5, perspective: 0.72 },
  custom: { rotateX: 8, rotateY: -14, rotateZ: 0, perspective: 0.65 },
};

export function applyEasing(t: number, easing: EasingType): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return x;
    case 'cubic':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'expo':
      if (x === 0) return 0;
      if (x === 1) return 1;
      return x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2;
    case 'spring': {
      if (x === 0 || x === 1) return x;
      return x < 0.5
        ? 8 * x * x * x * x
        : 1 - Math.pow(-2 * x + 2, 4) / 2;
    }
  }
}

export interface CameraState {
  scale: number;
  focusX: number;
  focusY: number;
  activeSegment: ZoomSegment | null;
  zoomBlend: number; // 0..1 intensity of zoom
  rippleProgress: number | null; // 0..1 when click ripple is active
  rotateX: number; // pitch degrees
  rotateY: number; // yaw degrees
  rotateZ: number; // roll degrees
  perspective: number; // 0.1..1.0 depth intensity
  cardScale: number; // independent card pop scale (default 1)
  cardOffsetX: number; // -1..1 horizontal pan offset during zoom
  cardOffsetY: number; // -1..1 vertical pan offset during zoom
  followCursorX: number; // smoothed 0..1 cursor X when followCursor is active
  followCursorY: number; // smoothed 0..1 cursor Y when followCursor is active
  followCardBlend: number; // 0..1 blend for revealing overflowing card edges while tracking cursor
}

function getSortedCursorTrack(cursorTrack?: CursorPoint[]): CursorPoint[] {
  if (!cursorTrack || cursorTrack.length === 0) return [];
  if (cursorTrack.length > 1 && cursorTrack[0].time > cursorTrack[cursorTrack.length - 1].time) {
    return [...cursorTrack].sort((a, b) => a.time - b.time);
  }
  return cursorTrack;
}

function interpolateSortedTrackAt(
  sorted: CursorPoint[],
  time: number
): { x: number; y: number } {
  const n = sorted.length;
  if (n === 0) return { x: 0.5, y: 0.5 };
  if (time <= sorted[0].time) return { x: sorted[0].x, y: sorted[0].y };
  if (time >= sorted[n - 1].time) return { x: sorted[n - 1].x, y: sorted[n - 1].y };

  let lo = 0;
  let hi = n - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid].time <= time && time <= sorted[mid + 1].time) {
      const span = Math.max(0.001, sorted[mid + 1].time - sorted[mid].time);
      const alpha = Math.max(0, Math.min(1, (time - sorted[mid].time) / span));
      const smoothAlpha = span <= 0.12 ? alpha : applyEasing(alpha, 'cubic');
      return {
        x: sorted[mid].x + (sorted[mid + 1].x - sorted[mid].x) * smoothAlpha,
        y: sorted[mid].y + (sorted[mid + 1].y - sorted[mid].y) * smoothAlpha,
      };
    }
    if (sorted[mid].time > time) {
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return { x: sorted[n - 1].x, y: sorted[n - 1].y };
}

function sampleSmoothedFollowTarget(
  time: number,
  sorted: CursorPoint[]
): { x: number; y: number } {
  if (sorted.length === 0) return { x: 0.5, y: 0.5 };
  if (sorted.length === 1) return { x: sorted[0].x, y: sorted[0].y };

  // Symmetric-leaning Gaussian temporal filter over [t - 0.48s, t + 0.32s]
  // Removes raw mouse micro-jitter while keeping camera panning fluid and responsive.
  const winStart = -0.48;
  const winEnd = 0.32;
  const steps = 20;
  const sigma = 0.21;
  const invTwoSigmaSq = 1 / (2 * sigma * sigma);

  let sumX = 0;
  let sumY = 0;
  let sumW = 0;

  for (let s = 0; s <= steps; s++) {
    const dt = winStart + ((winEnd - winStart) * s) / steps;
    const w = Math.exp(-(dt * dt) * invTwoSigmaSq);
    const pt = interpolateSortedTrackAt(sorted, time + dt);
    sumX += pt.x * w;
    sumY += pt.y * w;
    sumW += w;
  }

  if (sumW <= 0) return interpolateSortedTrackAt(sorted, time);
  return {
    x: sumX / sumW,
    y: sumY / sumW,
  };
}

function sampleShapeAtSortedTrack(sorted: CursorPoint[], time: number): CursorShape {
  const n = sorted.length;
  if (n === 0) return 'arrow';
  if (time <= sorted[0].time) return sorted[0].shape || 'arrow';
  if (time >= sorted[n - 1].time) return sorted[n - 1].shape || 'arrow';

  let lo = 0;
  let hi = n - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid].time <= time && time <= sorted[mid + 1].time) {
      return sorted[mid].shape || 'arrow';
    }
    if (sorted[mid].time > time) {
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return sorted[n - 1].shape || 'arrow';
}

function sampleCursorTrack(
  time: number,
  cursorTrack?: CursorPoint[],
  clickSpeed = 1
): {
  x: number;
  y: number;
  shape: CursorShape;
  hasTrack: boolean;
  rippleProgress: number | null;
  idleSeconds: number;
  sorted: CursorPoint[];
} {
  const sorted = getSortedCursorTrack(cursorTrack);
  if (sorted.length === 0) {
    return {
      x: 0.5,
      y: 0.5,
      shape: 'arrow',
      hasTrack: false,
      rippleProgress: null,
      idleSeconds: 0,
      sorted,
    };
  }

  const pos = interpolateSortedTrackAt(sorted, time);
  const shape = sampleShapeAtSortedTrack(sorted, time);
  let lastActiveTime = sorted[0].time;

  if (time > sorted[0].time) {
    for (let i = 1; i < sorted.length; i++) {
      const pt = sorted[i];
      if (pt.time > time) break;
      const prev = sorted[i - 1];
      const moved = Math.hypot(pt.x - prev.x, pt.y - prev.y);
      if (moved > 0.004 || pt.isClick || pt.shape !== prev.shape) {
        lastActiveTime = pt.time;
      }
    }
  }

  const safeClickSpeed = Math.max(0.4, Math.min(2.5, Number.isFinite(clickSpeed) ? clickSpeed : 1));
  const rippleDuration = 0.6 / safeClickSpeed;
  let rippleProgress: number | null = null;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const pt = sorted[i];
    if (pt.isClick && time >= pt.time && time - pt.time <= rippleDuration) {
      rippleProgress = (time - pt.time) / rippleDuration;
      break;
    }
  }

  return {
    x: pos.x,
    y: pos.y,
    shape,
    hasTrack: true,
    rippleProgress,
    idleSeconds: Math.max(0, time - lastActiveTime),
    sorted,
  };
}

export function computeCameraStateAtTime(
  time: number,
  segments: ZoomSegment[],
  cursorTrack?: CursorPoint[],
  cursorTime?: number,
  clickSpeed = 1
): CameraState {
  const safeClickSpeed = Math.max(0.4, Math.min(2.5, Number.isFinite(clickSpeed) ? clickSpeed : 1));
  const effectiveCursorTime = cursorTime ?? time;
  const tracked = sampleCursorTrack(effectiveCursorTime, cursorTrack, safeClickSpeed);

  let scale = 1;
  let focusX = 0.5;
  let focusY = 0.5;
  let activeSegment: ZoomSegment | null = null;
  let zoomBlend = 0;
  let rippleProgress = tracked.rippleProgress;
  let rotateX = 0;
  let rotateY = 0;
  let rotateZ = 0;
  let perspective = 0.65;
  let cardScale = 1;
  let cardOffsetX = 0;
  let cardOffsetY = 0;
  let followCursorX = 0.5;
  let followCursorY = 0.5;
  let followCardBlend = 0;

  const sorted = [...segments].sort((a, b) => a.startTime - b.startTime);

  for (const seg of sorted) {
    const dur = Math.max(0.1, seg.endTime - seg.startTime);
    const trans = Math.min(seg.transitionDuration, dur * 0.45);
    const inEnd = seg.startTime + trans;
    const outStart = seg.endTime - trans;

    if (time >= seg.startTime && time <= seg.endTime) {
      activeSegment = seg;
      let rawProgress = 1;
      if (time < inEnd && trans > 0) {
        rawProgress = (time - seg.startTime) / trans;
      } else if (time > outStart && trans > 0) {
        rawProgress = (seg.endTime - time) / trans;
      }

      const targetScale = Math.max(1, seg.scale);
      const eased = Math.max(0, Math.min(1, applyEasing(rawProgress, seg.easing)));
      zoomBlend = eased;
      scale = 1 + (targetScale - 1) * eased;

      // Follow cursor only when explicitly enabled, using temporal smoothing so panning glides smoothly
      const shouldFollowCursor = seg.followCursor === true && tracked.hasTrack;
      const smoothedTarget = shouldFollowCursor
        ? sampleSmoothedFollowTarget(effectiveCursorTime, tracked.sorted)
        : null;
      const targetX = smoothedTarget ? smoothedTarget.x : seg.focusX;
      const targetY = smoothedTarget ? smoothedTarget.y : seg.focusY;
      if (smoothedTarget) {
        followCursorX = Math.max(0, Math.min(1, smoothedTarget.x));
        followCursorY = Math.max(0, Math.min(1, smoothedTarget.y));
        followCardBlend = zoomBlend;
      }

      // Direct linear interpolation of the clamped final viewport offset keeps Zoom In/Out
      // moving in a strict straight line toward the target without edge-bounce or S-curves.
      if (scale > 1.0001 && targetScale > 1.0001) {
        const finalOffsetX = Math.max(
          -(targetScale - 1),
          Math.min(0, 0.5 - targetX * targetScale)
        );
        const finalOffsetY = Math.max(
          -(targetScale - 1),
          Math.min(0, 0.5 - targetY * targetScale)
        );
        const curOffsetX = finalOffsetX * zoomBlend;
        const curOffsetY = finalOffsetY * zoomBlend;
        focusX = (0.5 - curOffsetX) / scale;
        focusY = (0.5 - curOffsetY) / scale;
      } else {
        focusX = 0.5;
        focusY = 0.5;
      }

      // 3D Perspective Camera Pose & Independent Card Scale
      const preset: Zoom3DPreset = seg.threeDPreset || 'flat';
      const defaults = ZOOM_3D_PRESET_DEFAULTS[preset];
      perspective = seg.perspective ?? defaults.perspective;
      if (seg.cardScale !== undefined && Math.abs(seg.cardScale - 1) > 0.005) {
        cardScale = 1 + (seg.cardScale - 1) * zoomBlend;
      }
      if (seg.cardOffsetX) {
        cardOffsetX = seg.cardOffsetX * zoomBlend;
      }
      if (seg.cardOffsetY) {
        cardOffsetY = seg.cardOffsetY * zoomBlend;
      }

      if (preset === 'dynamic-mouse') {
        const dx = targetX - 0.5;
        const dy = targetY - 0.5;
        const maxYaw = Math.abs(seg.rotateY ?? defaults.rotateY) * 1.65;
        const maxPitch = Math.abs(seg.rotateX ?? defaults.rotateX) * 1.65;
        const maxRoll = Math.abs(seg.rotateZ ?? defaults.rotateZ);
        rotateY = dx * maxYaw * zoomBlend;
        rotateX = -dy * maxPitch * zoomBlend;
        rotateZ = dx * maxRoll * zoomBlend;
      } else if (preset === 'cinematic-sweep') {
        const segNorm = Math.max(0, Math.min(1, (time - seg.startTime) / dur));
        const sweep = Math.sin((segNorm - 0.5) * Math.PI);
        const yawAmp = Math.abs(seg.rotateY ?? defaults.rotateY);
        const pitchBase = seg.rotateX ?? defaults.rotateX;
        const rollAmp = Math.abs(seg.rotateZ ?? defaults.rotateZ);
        rotateY = sweep * yawAmp * zoomBlend;
        rotateX = (pitchBase + Math.cos(segNorm * Math.PI * 2) * 3) * zoomBlend;
        rotateZ = sweep * rollAmp * zoomBlend;
      } else if (preset !== 'flat') {
        rotateX = (seg.rotateX ?? defaults.rotateX) * zoomBlend;
        rotateY = (seg.rotateY ?? defaults.rotateY) * zoomBlend;
        rotateZ = (seg.rotateZ ?? defaults.rotateZ) * zoomBlend;
      } else if (
        Math.abs(seg.rotateX || 0) > 0.05 ||
        Math.abs(seg.rotateY || 0) > 0.05 ||
        Math.abs(seg.rotateZ || 0) > 0.05
      ) {
        rotateX = (seg.rotateX || 0) * zoomBlend;
        rotateY = (seg.rotateY || 0) * zoomBlend;
        rotateZ = (seg.rotateZ || 0) * zoomBlend;
      }

      break;
    }
  }

  return {
    scale,
    focusX,
    focusY,
    activeSegment,
    zoomBlend,
    rippleProgress,
    rotateX,
    rotateY,
    rotateZ,
    perspective,
    cardScale,
    cardOffsetX,
    cardOffsetY,
    followCursorX,
    followCursorY,
    followCardBlend,
  };
}

export function getCursorPositionAtTime(
  time: number,
  _camera: CameraState,
  cursorTrack?: CursorPoint[]
): { x: number; y: number; shape: CursorShape; visible: boolean; idleSeconds: number } {
  const tracked = sampleCursorTrack(time, cursorTrack);
  if (tracked.hasTrack) {
    return {
      x: tracked.x,
      y: tracked.y,
      shape: tracked.shape,
      visible: true,
      idleSeconds: tracked.idleSeconds,
    };
  }

  return { x: 0.5, y: 0.5, shape: 'arrow', visible: false, idleSeconds: 0 };
}
