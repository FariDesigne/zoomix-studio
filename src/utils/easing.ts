import { CursorPoint, EasingType, Zoom3DPreset, ZoomSegment } from '../types/studio';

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
}

function sampleCursorTrack(
  time: number,
  cursorTrack?: CursorPoint[],
  clickSpeed = 1
): {
  x: number;
  y: number;
  hasTrack: boolean;
  rippleProgress: number | null;
  idleSeconds: number;
} {
  if (!cursorTrack || cursorTrack.length === 0) {
    return { x: 0.5, y: 0.5, hasTrack: false, rippleProgress: null, idleSeconds: 0 };
  }

  const sorted =
    cursorTrack.length > 1 && cursorTrack[0].time > cursorTrack[cursorTrack.length - 1].time
      ? [...cursorTrack].sort((a, b) => a.time - b.time)
      : cursorTrack;

  let x = sorted[0].x;
  let y = sorted[0].y;
  let lastActiveTime = sorted[0].time;

  if (time <= sorted[0].time) {
    x = sorted[0].x;
    y = sorted[0].y;
    lastActiveTime = sorted[0].time;
  } else {
    for (let i = 0; i < sorted.length; i++) {
      const pt = sorted[i];
      if (pt.time > time) break;
      if (i > 0) {
        const prev = sorted[i - 1];
        const moved = Math.hypot(pt.x - prev.x, pt.y - prev.y);
        if (moved > 0.004 || pt.isClick) {
          lastActiveTime = pt.time;
        }
      }
    }

    if (time >= sorted[sorted.length - 1].time) {
      x = sorted[sorted.length - 1].x;
      y = sorted[sorted.length - 1].y;
    } else {
      for (let i = 0; i < sorted.length - 1; i++) {
        if (time >= sorted[i].time && time <= sorted[i + 1].time) {
          const span = Math.max(0.001, sorted[i + 1].time - sorted[i].time);
          const alpha = Math.max(0, Math.min(1, (time - sorted[i].time) / span));
          const smoothAlpha = span <= 0.12 ? alpha : applyEasing(alpha, 'cubic');
          x = sorted[i].x + (sorted[i + 1].x - sorted[i].x) * smoothAlpha;
          y = sorted[i].y + (sorted[i + 1].y - sorted[i].y) * smoothAlpha;
          break;
        }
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
    x,
    y,
    hasTrack: true,
    rippleProgress,
    idleSeconds: Math.max(0, time - lastActiveTime),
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
  const tracked = sampleCursorTrack(cursorTime ?? time, cursorTrack, safeClickSpeed);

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

      // If segment follows cursor and a cursorTrack exists, blend live cursor smoothly with segment anchor
      const shouldFollowCursor = seg.followCursor !== false && tracked.hasTrack;
      const targetX = shouldFollowCursor ? tracked.x : seg.focusX;
      const targetY = shouldFollowCursor ? tracked.y : seg.focusY;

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

      if (rippleProgress === null) {
        const sinceStart = time - seg.startTime;
        const fallbackDur = 0.65 / safeClickSpeed;
        if (sinceStart >= 0 && sinceStart <= fallbackDur) {
          rippleProgress = sinceStart / fallbackDur;
        }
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
  };
}

export function getCursorPositionAtTime(
  time: number,
  camera: CameraState,
  cursorTrack?: CursorPoint[]
): { x: number; y: number; visible: boolean; idleSeconds: number } {
  const tracked = sampleCursorTrack(time, cursorTrack);
  if (tracked.hasTrack) {
    return { x: tracked.x, y: tracked.y, visible: true, idleSeconds: tracked.idleSeconds };
  }

  if (camera.activeSegment) {
    return {
      x: camera.activeSegment.focusX,
      y: camera.activeSegment.focusY,
      visible: camera.zoomBlend > 0.08,
      idleSeconds: 0,
    };
  }

  return { x: 0.5, y: 0.5, visible: false, idleSeconds: 0 };
}
