import {
  CalloutLayer,
  MediaOverlayLayer,
  OverlayEffectSegment,
  VideoClipSegment,
  ZoomSegment,
} from '../types/studio';

export interface EditedClipSpan {
  clip: VideoClipSegment;
  index: number;
  editedStart: number;
  editedEnd: number;
  duration: number;
}

export function createInitialClipSegments(duration: number): VideoClipSegment[] {
  const safeDur = Math.max(0.5, duration);
  return [
    {
      id: `clip-${Date.now()}-init`,
      sourceStart: 0,
      sourceEnd: Number(safeDur.toFixed(3)),
    },
  ];
}

export function buildEditedClipSpans(clips: VideoClipSegment[]): EditedClipSpan[] {
  const spans: EditedClipSpan[] = [];
  let cursor = 0;
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const dur = Math.max(0.02, clip.sourceEnd - clip.sourceStart);
    spans.push({
      clip,
      index: i,
      editedStart: cursor,
      editedEnd: cursor + dur,
      duration: dur,
    });
    cursor += dur;
  }
  return spans;
}

export const MIN_TRANSITION_DURATION = 0.2;
export const MAX_TRANSITION_DURATION = 4.0;

export interface ClipTransitionBounds {
  minDuration: number;
  maxDuration: number;
  effectiveDuration: number;
  startTime: number;
  endTime: number;
  anchorTime: number;
  isSeam: boolean;
}

export function getClipTransitionBounds(
  clips: VideoClipSegment[],
  clipId: string,
  edge: 'in' | 'out',
  requestedDuration = 0.55
): ClipTransitionBounds {
  const spans = buildEditedClipSpans(clips);
  const idx = spans.findIndex((s) => s.clip.id === clipId);
  if (idx === -1) {
    const safeDur = Math.max(
      MIN_TRANSITION_DURATION,
      Math.min(MAX_TRANSITION_DURATION, requestedDuration)
    );
    return {
      minDuration: MIN_TRANSITION_DURATION,
      maxDuration: MAX_TRANSITION_DURATION,
      effectiveDuration: safeDur,
      startTime: 0,
      endTime: safeDur,
      anchorTime: 0,
      isSeam: false,
    };
  }

  const span = spans[idx];
  const isCutSeam = edge === 'in' && idx > 0;

  if (isCutSeam) {
    const prevSpan = spans[idx - 1];
    const maxByNeighbors = Math.min(prevSpan.duration * 0.85, span.duration * 0.85);
    const maxDuration = Math.max(
      MIN_TRANSITION_DURATION,
      Math.min(MAX_TRANSITION_DURATION, Number(maxByNeighbors.toFixed(2)))
    );
    const effectiveDuration = Math.max(
      MIN_TRANSITION_DURATION,
      Math.min(maxDuration, requestedDuration)
    );
    const half = effectiveDuration * 0.5;
    return {
      minDuration: MIN_TRANSITION_DURATION,
      maxDuration,
      effectiveDuration: Number(effectiveDuration.toFixed(2)),
      startTime: span.editedStart - half,
      endTime: span.editedStart + half,
      anchorTime: span.editedStart,
      isSeam: true,
    };
  }

  const maxByClip = span.duration * 0.65;
  const maxDuration = Math.max(
    MIN_TRANSITION_DURATION,
    Math.min(MAX_TRANSITION_DURATION, Number(maxByClip.toFixed(2)))
  );
  const effectiveDuration = Math.max(
    MIN_TRANSITION_DURATION,
    Math.min(maxDuration, requestedDuration)
  );

  if (edge === 'out') {
    const endTime = span.editedEnd;
    return {
      minDuration: MIN_TRANSITION_DURATION,
      maxDuration,
      effectiveDuration: Number(effectiveDuration.toFixed(2)),
      startTime: Math.max(span.editedStart, endTime - effectiveDuration),
      endTime,
      anchorTime: endTime,
      isSeam: false,
    };
  }

  return {
    minDuration: MIN_TRANSITION_DURATION,
    maxDuration,
    effectiveDuration: Number(effectiveDuration.toFixed(2)),
    startTime: span.editedStart,
    endTime: Math.min(span.editedEnd, span.editedStart + effectiveDuration),
    anchorTime: span.editedStart,
    isSeam: false,
  };
}

export function getEditedDuration(
  clips: VideoClipSegment[],
  fallbackDuration: number
): number {
  if (!clips || clips.length === 0) return Math.max(0.5, fallbackDuration);
  const total = clips.reduce(
    (sum, c) => sum + Math.max(0.02, c.sourceEnd - c.sourceStart),
    0
  );
  return Math.max(0.5, Number(total.toFixed(3)));
}

export function editedTimeToSourceTime(
  editedTime: number,
  clips: VideoClipSegment[],
  fallbackDuration = 5
): {
  sourceTime: number;
  span: EditedClipSpan;
} {
  if (!clips || clips.length === 0) {
    const t = Math.max(0, Math.min(fallbackDuration, editedTime));
    return {
      sourceTime: t,
      span: {
        clip: { id: 'fallback', sourceStart: 0, sourceEnd: fallbackDuration },
        index: 0,
        editedStart: 0,
        editedEnd: fallbackDuration,
        duration: fallbackDuration,
      },
    };
  }

  const spans = buildEditedClipSpans(clips);
  const clamped = Math.max(0, editedTime);

  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    if (clamped <= span.editedEnd + 0.0005 || i === spans.length - 1) {
      const localOffset = Math.max(0, Math.min(span.duration, clamped - span.editedStart));
      return {
        sourceTime: span.clip.sourceStart + localOffset,
        span,
      };
    }
  }

  const last = spans[spans.length - 1];
  return { sourceTime: last.clip.sourceEnd, span: last };
}

export function createCenteredTimeRange(
  playhead: number,
  totalDuration: number,
  desiredLength: number,
  minLength = 0.8
): { startTime: number; endTime: number } {
  const dur = Math.max(0.5, totalDuration);
  const len = Math.min(dur, Math.max(minLength, desiredLength));
  const half = len / 2;

  let start = playhead - half;
  let end = playhead + half;

  if (start < 0) {
    end = Math.min(dur, end - start);
    start = 0;
  }
  if (end > dur) {
    start = Math.max(0, start - (end - dur));
    end = dur;
  }

  return {
    startTime: Number(start.toFixed(2)),
    endTime: Number(end.toFixed(2)),
  };
}

export function splitClipAtEditedTime(
  clips: VideoClipSegment[],
  editedTime: number
): VideoClipSegment[] | null {
  const spans = buildEditedClipSpans(clips);
  const minPiece = 0.04;

  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    const offset = editedTime - span.editedStart;
    if (offset >= minPiece && span.duration - offset >= minPiece) {
      const splitSource = Number((span.clip.sourceStart + offset).toFixed(3));
      const left: VideoClipSegment = {
        id: span.clip.id,
        sourceStart: span.clip.sourceStart,
        sourceEnd: splitSource,
        transitionIn: span.clip.transitionIn,
      };
      const right: VideoClipSegment = {
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sourceStart: splitSource,
        sourceEnd: span.clip.sourceEnd,
        transitionOut: span.clip.transitionOut,
      };
      const next = [...clips];
      next.splice(i, 1, left, right);
      return next;
    }
  }

  return null;
}

function shiftSegmentsAfterRemoval<T extends { startTime: number; endTime: number }>(
  segments: T[],
  removedStart: number,
  removedEnd: number,
  newTotalDuration: number
): T[] {
  const delta = removedEnd - removedStart;
  const result: T[] = [];

  for (const seg of segments) {
    if (seg.endTime <= removedStart) {
      result.push(seg);
      continue;
    }
    if (seg.startTime >= removedEnd) {
      const nextStart = Math.max(0, seg.startTime - delta);
      const nextEnd = Math.min(newTotalDuration, Math.max(nextStart + 0.3, seg.endTime - delta));
      if (nextEnd - nextStart >= 0.3) {
        result.push({
          ...seg,
          startTime: Number(nextStart.toFixed(2)),
          endTime: Number(nextEnd.toFixed(2)),
        });
      }
      continue;
    }
    // Overlaps removed range
    if (seg.startTime < removedStart && seg.endTime > removedEnd) {
      const nextEnd = Math.min(newTotalDuration, seg.endTime - delta);
      if (nextEnd - seg.startTime >= 0.3) {
        result.push({ ...seg, endTime: Number(nextEnd.toFixed(2)) });
      }
    } else if (seg.startTime < removedStart) {
      const nextEnd = Math.min(newTotalDuration, removedStart);
      if (nextEnd - seg.startTime >= 0.3) {
        result.push({ ...seg, endTime: Number(nextEnd.toFixed(2)) });
      }
    } else if (seg.endTime > removedEnd) {
      const nextStart = Math.max(0, removedStart);
      const nextEnd = Math.min(newTotalDuration, seg.endTime - delta);
      if (nextEnd - nextStart >= 0.3) {
        result.push({
          ...seg,
          startTime: Number(nextStart.toFixed(2)),
          endTime: Number(nextEnd.toFixed(2)),
        });
      }
    }
  }

  return result;
}

export function getMediaOverlayTimeBounds(
  layer: MediaOverlayLayer,
  totalDuration: number
): { startTime: number; endTime: number } {
  const safeTotal = Math.max(0.4, totalDuration);
  if (layer.alwaysVisible !== false) {
    return { startTime: 0, endTime: safeTotal };
  }
  const start = Math.max(0, Math.min(safeTotal - 0.3, layer.startTime ?? 0));
  const end = Math.max(start + 0.3, Math.min(safeTotal, layer.endTime ?? safeTotal));
  return {
    startTime: Number(start.toFixed(2)),
    endTime: Number(end.toFixed(2)),
  };
}

export function splitMediaOverlayAtTime(
  layer: MediaOverlayLayer,
  splitTime: number,
  totalDuration: number
): [MediaOverlayLayer, MediaOverlayLayer] | null {
  const { startTime, endTime } = getMediaOverlayTimeBounds(layer, totalDuration);
  const minPiece = 0.04;
  if (splitTime - startTime < minPiece || endTime - splitTime < minPiece) {
    return null;
  }

  const splitPoint = Number(splitTime.toFixed(2));
  const baseOffset = Math.max(0, layer.sourceOffset ?? 0);

  const left: MediaOverlayLayer = {
    ...layer,
    alwaysVisible: false,
    startTime: Number(startTime.toFixed(2)),
    endTime: splitPoint,
    sourceOffset: baseOffset,
  };

  const right: MediaOverlayLayer = {
    ...layer,
    id: `${layer.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    alwaysVisible: false,
    startTime: splitPoint,
    endTime: Number(endTime.toFixed(2)),
    sourceOffset: Number((baseOffset + (splitPoint - startTime)).toFixed(2)),
  };

  return [left, right];
}

function shiftMediaOverlaysAfterRemoval(
  layers: MediaOverlayLayer[],
  removedStart: number,
  removedEnd: number,
  newTotalDuration: number
): MediaOverlayLayer[] {
  const result: MediaOverlayLayer[] = [];
  for (const layer of layers) {
    if (layer.alwaysVisible !== false) {
      result.push(layer);
      continue;
    }
    const startTime = layer.startTime ?? 0;
    const endTime = layer.endTime ?? newTotalDuration;
    const shifted = shiftSegmentsAfterRemoval(
      [{ startTime, endTime }],
      removedStart,
      removedEnd,
      newTotalDuration
    );
    if (shifted.length > 0) {
      const next = shifted[0];
      const trimStartDelta = Math.max(0, next.startTime - startTime);
      result.push({
        ...layer,
        startTime: next.startTime,
        endTime: next.endTime,
        sourceOffset: Number(((layer.sourceOffset ?? 0) + (startTime < removedEnd && endTime > removedStart && startTime >= removedStart ? 0 : trimStartDelta)).toFixed(2)),
      });
    }
  }
  return result;
}

export function deleteClipAndShiftEffects(
  clips: VideoClipSegment[],
  clipId: string,
  zoomSegments: ZoomSegment[],
  overlaySegments: OverlayEffectSegment[],
  mediaOverlays: MediaOverlayLayer[] = [],
  calloutLayers: CalloutLayer[] = []
): {
  clips: VideoClipSegment[];
  zoomSegments: ZoomSegment[];
  overlaySegments: OverlayEffectSegment[];
  mediaOverlays: MediaOverlayLayer[];
  calloutLayers: CalloutLayer[];
  newPlayhead: number;
} | null {
  if (clips.length <= 1) return null;
  const spans = buildEditedClipSpans(clips);
  const targetSpan = spans.find((s) => s.clip.id === clipId);
  if (!targetSpan) return null;

  const nextClips = clips.filter((c) => c.id !== clipId);
  const nextTotalDur = getEditedDuration(nextClips, 1);

  return {
    clips: nextClips,
    zoomSegments: shiftSegmentsAfterRemoval(
      zoomSegments,
      targetSpan.editedStart,
      targetSpan.editedEnd,
      nextTotalDur
    ),
    overlaySegments: shiftSegmentsAfterRemoval(
      overlaySegments,
      targetSpan.editedStart,
      targetSpan.editedEnd,
      nextTotalDur
    ),
    mediaOverlays: shiftMediaOverlaysAfterRemoval(
      mediaOverlays,
      targetSpan.editedStart,
      targetSpan.editedEnd,
      nextTotalDur
    ),
    calloutLayers: shiftSegmentsAfterRemoval(
      calloutLayers,
      targetSpan.editedStart,
      targetSpan.editedEnd,
      nextTotalDur
    ),
    newPlayhead: Math.min(nextTotalDur, targetSpan.editedStart),
  };
}

export function applyClipTrimAndShiftEffects(
  clips: VideoClipSegment[],
  clipId: string,
  edge: 'left' | 'right',
  nextSourceBoundary: number,
  maxSourceDuration: number,
  zoomSegments: ZoomSegment[],
  overlaySegments: OverlayEffectSegment[],
  mediaOverlays: MediaOverlayLayer[] = [],
  calloutLayers: CalloutLayer[] = []
): {
  clips: VideoClipSegment[];
  zoomSegments: ZoomSegment[];
  overlaySegments: OverlayEffectSegment[];
  mediaOverlays: MediaOverlayLayer[];
  calloutLayers: CalloutLayer[];
} | null {
  const spans = buildEditedClipSpans(clips);
  const targetIdx = spans.findIndex((s) => s.clip.id === clipId);
  if (targetIdx === -1) return null;
  const targetSpan = spans[targetIdx];
  const minClipLen = 0.1;

  let removedStart = 0;
  let removedEnd = 0;
  const nextClips = [...clips];

  if (edge === 'left') {
    const clamped = Math.max(
      0,
      Math.min(targetSpan.clip.sourceEnd - minClipLen, nextSourceBoundary)
    );
    const diff = clamped - targetSpan.clip.sourceStart;
    if (Math.abs(diff) < 0.005) return null;
    nextClips[targetIdx] = {
      ...targetSpan.clip,
      sourceStart: Number(clamped.toFixed(3)),
    };
    if (diff > 0) {
      removedStart = targetSpan.editedStart;
      removedEnd = targetSpan.editedStart + diff;
    } else {
      // Extended left: shift effects after editedStart forward by |diff|
      const expand = -diff;
      const nextTotal = getEditedDuration(nextClips, maxSourceDuration);
      return {
        clips: nextClips,
        zoomSegments: zoomSegments.map((s) =>
          s.startTime >= targetSpan.editedStart
            ? {
                ...s,
                startTime: Number(Math.min(nextTotal, s.startTime + expand).toFixed(2)),
                endTime: Number(Math.min(nextTotal, s.endTime + expand).toFixed(2)),
              }
            : s
        ),
        overlaySegments: overlaySegments.map((s) =>
          s.startTime >= targetSpan.editedStart
            ? {
                ...s,
                startTime: Number(Math.min(nextTotal, s.startTime + expand).toFixed(2)),
                endTime: Number(Math.min(nextTotal, s.endTime + expand).toFixed(2)),
              }
            : s
        ),
        mediaOverlays: mediaOverlays.map((m) => {
          if (m.alwaysVisible !== false) return m;
          const st = m.startTime ?? 0;
          const en = m.endTime ?? nextTotal;
          return st >= targetSpan.editedStart
            ? {
                ...m,
                startTime: Number(Math.min(nextTotal, st + expand).toFixed(2)),
                endTime: Number(Math.min(nextTotal, en + expand).toFixed(2)),
              }
            : m;
        }),
        calloutLayers: calloutLayers.map((c) =>
          c.startTime >= targetSpan.editedStart
            ? {
                ...c,
                startTime: Number(Math.min(nextTotal, c.startTime + expand).toFixed(2)),
                endTime: Number(Math.min(nextTotal, c.endTime + expand).toFixed(2)),
              }
            : c
        ),
      };
    }
  } else {
    const clamped = Math.min(
      maxSourceDuration,
      Math.max(targetSpan.clip.sourceStart + minClipLen, nextSourceBoundary)
    );
    const diff = targetSpan.clip.sourceEnd - clamped;
    if (Math.abs(diff) < 0.005) return null;
    nextClips[targetIdx] = {
      ...targetSpan.clip,
      sourceEnd: Number(clamped.toFixed(3)),
    };
    if (diff > 0) {
      removedStart = targetSpan.editedEnd - diff;
      removedEnd = targetSpan.editedEnd;
    } else {
      const expand = -diff;
      const nextTotal = getEditedDuration(nextClips, maxSourceDuration);
      return {
        clips: nextClips,
        zoomSegments: zoomSegments.map((s) =>
          s.startTime >= targetSpan.editedEnd - 0.01
            ? {
                ...s,
                startTime: Number(Math.min(nextTotal, s.startTime + expand).toFixed(2)),
                endTime: Number(Math.min(nextTotal, s.endTime + expand).toFixed(2)),
              }
            : s
        ),
        overlaySegments: overlaySegments.map((s) =>
          s.startTime >= targetSpan.editedEnd - 0.01
            ? {
                ...s,
                startTime: Number(Math.min(nextTotal, s.startTime + expand).toFixed(2)),
                endTime: Number(Math.min(nextTotal, s.endTime + expand).toFixed(2)),
              }
            : s
        ),
        mediaOverlays: mediaOverlays.map((m) => {
          if (m.alwaysVisible !== false) return m;
          const st = m.startTime ?? 0;
          const en = m.endTime ?? nextTotal;
          return st >= targetSpan.editedEnd - 0.01
            ? {
                ...m,
                startTime: Number(Math.min(nextTotal, st + expand).toFixed(2)),
                endTime: Number(Math.min(nextTotal, en + expand).toFixed(2)),
              }
            : m;
        }),
        calloutLayers: calloutLayers.map((c) =>
          c.startTime >= targetSpan.editedEnd - 0.01
            ? {
                ...c,
                startTime: Number(Math.min(nextTotal, c.startTime + expand).toFixed(2)),
                endTime: Number(Math.min(nextTotal, c.endTime + expand).toFixed(2)),
              }
            : c
        ),
      };
    }
  }

  const nextTotal = getEditedDuration(nextClips, maxSourceDuration);
  return {
    clips: nextClips,
    zoomSegments: shiftSegmentsAfterRemoval(zoomSegments, removedStart, removedEnd, nextTotal),
    overlaySegments: shiftSegmentsAfterRemoval(overlaySegments, removedStart, removedEnd, nextTotal),
    mediaOverlays: shiftMediaOverlaysAfterRemoval(mediaOverlays, removedStart, removedEnd, nextTotal),
    calloutLayers: shiftSegmentsAfterRemoval(calloutLayers, removedStart, removedEnd, nextTotal),
  };
}
