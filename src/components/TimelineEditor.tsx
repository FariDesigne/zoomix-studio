import React, { useEffect, useRef, useState } from 'react';
import {
  Trash2,
  Copy,
  Undo2,
  Redo2,
  Save,
  Scissors,
  ZoomIn,
  ZoomOut,
  Camera,
  Image as ImageIcon,
  Video,
  Type,
  ArrowUpRight,
  Square,
  Sparkles,
  X,
  MousePointer2,
  Check,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  CalloutKind,
  CalloutLayer,
  MediaOverlayLayer,
  OverlayEffectSegment,
  VideoClipSegment,
  ZoomSegment,
  ZoomTransitionConfig,
  ZoomTransitionType,
} from '../types/studio';
import {
  buildEditedClipSpans,
  getClipTransitionBounds,
  getMediaOverlayTimeBounds,
} from '../utils/timelineClips';

export interface TransitionSlotSelection {
  clipId: string;
  edge: 'in' | 'out';
  seamIndex?: number;
}

interface TimelineEditorProps {
  t: Translations;
  duration: number;
  maxSourceDuration: number;
  currentTime: number;
  clipSegments: VideoClipSegment[];
  selectedClipId: string | null;
  selectedTransition?: TransitionSlotSelection | null;
  zoomSegments: ZoomSegment[];
  selectedSegmentId: string | null;
  overlaySegments: OverlayEffectSegment[];
  selectedOverlayId: string | null;
  calloutLayers: CalloutLayer[];
  selectedCalloutId: string | null;
  mediaOverlays: MediaOverlayLayer[];
  selectedMediaOverlayId: string | null;
  keyboardTarget?: 'clip' | 'zoom' | 'overlay' | 'media' | 'callout' | 'transition' | null;
  canSplitAtPlayhead: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenSaveProject: () => void;
  onSeek: (time: number) => void;
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
  onSelectClip: (id: string | null) => void;
  onSelectTransition?: (slot: TransitionSlotSelection | null) => void;
  onUpdateTransition?: (clipId: string, edge: 'in' | 'out', config: ZoomTransitionConfig) => void;
  onClearTransition?: (clipId: string, edge: 'in' | 'out') => void;
  onAddTransitionAtPlayhead?: () => void;
  onSplitAtPlayhead: () => void;
  onTrimClip: (clipId: string, edge: 'left' | 'right', nextSourceBoundary: number) => void;
  onDeleteClip: (clipId: string) => void;
  onSelectSegment: (id: string | null) => void;
  onUpdateSegment: (id: string, patch: Partial<ZoomSegment>) => void;
  onAddZoom: () => void;
  onDuplicateSegment: (id: string) => void;
  onDeleteSegment: (id: string) => void;
  onAddSpotlight: () => void;
  onAddBlur: () => void;
  onSelectOverlay: (id: string | null) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayEffectSegment>) => void;
  onDuplicateOverlay: (id: string) => void;
  onDeleteOverlay: (id: string) => void;
  onAddCallout: (kind: CalloutKind) => void;
  onSelectCallout: (id: string | null) => void;
  onUpdateCallout: (id: string, patch: Partial<CalloutLayer>) => void;
  onDuplicateCallout: (id: string) => void;
  onDeleteCallout: (id: string) => void;
  onSelectMediaOverlay: (id: string | null) => void;
  onUpdateMediaOverlay: (id: string, patch: Partial<MediaOverlayLayer>) => void;
  onSplitMediaOverlay: (id: string) => void;
  onDuplicateMediaOverlay: (id: string) => void;
  onDeleteMediaOverlay: (id: string) => void;
  onOpenMediaOverlaysTab?: () => void;
  defaultFollowCursor?: boolean;
  onToggleDefaultFollowCursor?: () => void;
}

type DragMode =
  | { type: 'scrub' }
  | { type: 'move-zoom'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'resize-zoom-left'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'resize-zoom-right'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'move-overlay'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'resize-overlay-left'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'resize-overlay-right'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'move-callout'; layerId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'resize-callout-left'; layerId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'resize-callout-right'; layerId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'move-media'; layerId: string; originX: number; initStart: number; initEnd: number }
  | {
      type: 'resize-media-left';
      layerId: string;
      originX: number;
      initStart: number;
      initEnd: number;
      initSourceOffset: number;
    }
  | { type: 'resize-media-right'; layerId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'trim-clip-left'; clipId: string; originX: number; initSourceStart: number }
  | { type: 'trim-clip-right'; clipId: string; originX: number; initSourceEnd: number }
  | {
      type: 'resize-transition-intro-right';
      clipId: string;
      originX: number;
      initDuration: number;
      minDuration: number;
      maxDuration: number;
      transType: ZoomTransitionType;
    }
  | {
      type: 'resize-transition-outro-left';
      clipId: string;
      originX: number;
      initDuration: number;
      minDuration: number;
      maxDuration: number;
      transType: ZoomTransitionType;
    }
  | {
      type: 'resize-transition-seam-left';
      clipId: string;
      originX: number;
      initDuration: number;
      minDuration: number;
      maxDuration: number;
      transType: ZoomTransitionType;
    }
  | {
      type: 'resize-transition-seam-right';
      clipId: string;
      originX: number;
      initDuration: number;
      minDuration: number;
      maxDuration: number;
      transType: ZoomTransitionType;
    };

const SpotlightLampIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M8 5h8l2.5 5.5H5.5L8 5z" />
    <path d="M12 3v2" />
    <path d="M7.5 14l-2 5" />
    <path d="M12 14v5" />
    <path d="M16.5 14l2 5" />
  </svg>
);

const BlurGridIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <rect x="4" y="4" width="3.5" height="3.5" rx="0.8" opacity="0.95" />
    <rect x="10.25" y="4" width="3.5" height="3.5" rx="0.8" opacity="0.45" />
    <rect x="16.5" y="4" width="3.5" height="3.5" rx="0.8" opacity="0.95" />
    <rect x="4" y="10.25" width="3.5" height="3.5" rx="0.8" opacity="0.45" />
    <rect x="10.25" y="10.25" width="3.5" height="3.5" rx="0.8" opacity="0.95" />
    <rect x="16.5" y="10.25" width="3.5" height="3.5" rx="0.8" opacity="0.45" />
    <rect x="4" y="16.5" width="3.5" height="3.5" rx="0.8" opacity="0.95" />
    <rect x="10.25" y="16.5" width="3.5" height="3.5" rx="0.8" opacity="0.45" />
    <rect x="16.5" y="16.5" width="3.5" height="3.5" rx="0.8" opacity="0.95" />
  </svg>
);

export const TimelineEditor: React.FC<TimelineEditorProps> = ({
  t,
  duration,
  maxSourceDuration,
  currentTime,
  clipSegments,
  selectedClipId,
  selectedTransition,
  zoomSegments,
  selectedSegmentId,
  overlaySegments,
  selectedOverlayId,
  calloutLayers,
  selectedCalloutId,
  mediaOverlays,
  selectedMediaOverlayId,
  keyboardTarget,
  canSplitAtPlayhead,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenSaveProject,
  onSeek,
  onScrubStart,
  onScrubEnd,
  onSelectClip,
  onSelectTransition,
  onUpdateTransition,
  onClearTransition,
  onAddTransitionAtPlayhead,
  onSplitAtPlayhead,
  onTrimClip,
  onDeleteClip,
  onSelectSegment,
  onUpdateSegment,
  onAddZoom,
  onDuplicateSegment,
  onDeleteSegment,
  onAddSpotlight,
  onAddBlur,
  onSelectOverlay,
  onUpdateOverlay,
  onDuplicateOverlay,
  onDeleteOverlay,
  onAddCallout,
  onSelectCallout,
  onUpdateCallout,
  onDuplicateCallout,
  onDeleteCallout,
  onSelectMediaOverlay,
  onUpdateMediaOverlay,
  onSplitMediaOverlay,
  onDuplicateMediaOverlay,
  onDeleteMediaOverlay,
  onOpenMediaOverlaysTab,
  defaultFollowCursor = false,
  onToggleDefaultFollowCursor,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pendingClipScrubRef = useRef<{ originX: number; fromTransition?: boolean } | null>(null);
  const suppressTransitionClickRef = useRef<boolean>(false);
  const [dragMode, setDragMode] = useState<DragMode | null>(null);
  const [timelineZoom, setTimelineZoom] = useState<number>(1);
  const [trackWidthPx, setTrackWidthPx] = useState<number>(800);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setTrackWidthPx(w);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [timelineZoom]);

  const getTransitionName = (type?: ZoomTransitionType): string => {
    switch (type) {
      case 'zoom-in-punch':
        return t.zoomTransitionInPunch;
      case 'zoom-out-reveal':
        return t.zoomTransitionOutReveal;
      case 'zoom-whip-pan':
        return t.zoomTransitionWhipPan;
      case 'zoom-tilt-spin':
        return t.zoomTransitionTiltSpin;
      case 'zoom-portal-blur':
        return t.zoomTransitionPortalBlur;
      default:
        return t.addTransitionBtn;
    }
  };

  const safeDuration = Math.max(0.5, duration);
  const clipSpans = buildEditedClipSpans(clipSegments);
  const sortedZooms = [...zoomSegments].sort((a, b) => a.startTime - b.startTime);
  const spotlights = overlaySegments
    .filter((s) => s.kind === 'spotlight')
    .sort((a, b) => a.startTime - b.startTime);
  const blurs = overlaySegments
    .filter((s) => s.kind === 'blur')
    .sort((a, b) => a.startTime - b.startTime);
  const sortedCallouts = [...calloutLayers].sort((a, b) => a.startTime - b.startTime);

  const mediaOverlayItems = mediaOverlays.map((layer) => {
    const bounds = getMediaOverlayTimeBounds(layer, safeDuration);
    return { layer, ...bounds };
  });
  const mediaOverlayLanes: typeof mediaOverlayItems[] = [];
  for (const item of [...mediaOverlayItems].sort((a, b) => a.startTime - b.startTime)) {
    const targetLane = mediaOverlayLanes.find((lane) => {
      const last = lane[lane.length - 1];
      return last.endTime <= item.startTime + 0.005;
    });
    if (targetLane) {
      targetLane.push(item);
    } else {
      mediaOverlayLanes.push([item]);
    }
  }

  const selectedMediaItem =
    mediaOverlayItems.find((m) => m.layer.id === selectedMediaOverlayId) || null;
  const isMediaSplitMode = keyboardTarget === 'media' && Boolean(selectedMediaItem);
  const canSplitSelectedMedia = Boolean(
    selectedMediaItem &&
      currentTime - selectedMediaItem.startTime >= 0.04 &&
      selectedMediaItem.endTime - currentTime >= 0.04
  );

  const handleChangeTimelineZoom = (nextVal: number) => {
    const clamped = Math.max(1, Math.min(8, Number(nextVal.toFixed(2))));
    setTimelineZoom(clamped);
    const scroller = scrollContainerRef.current;
    if (scroller) {
      requestAnimationFrame(() => {
        const playRatio = Math.max(0, Math.min(1, currentTime / safeDuration));
        const totalW = scroller.clientWidth * clamped;
        const targetScroll = Math.max(0, playRatio * totalW - scroller.clientWidth * 0.5);
        scroller.scrollLeft = targetScroll;
      });
    }
  };

  const clientXToTime = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * safeDuration;
  };

  const startScrub = (e: React.PointerEvent<HTMLElement>) => {
    pendingClipScrubRef.current = null;
    if (trackRef.current) {
      try {
        trackRef.current.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture fails on synthetic pointer
      }
    }
    setDragMode({ type: 'scrub' });
    onScrubStart?.();
    onSeek(clientXToTime(e.clientX));
  };

  const handlePointerDownTrack = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).dataset.segControl) return;
    startScrub(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragMode && pendingClipScrubRef.current && trackRef.current) {
      if (Math.abs(e.clientX - pendingClipScrubRef.current.originX) >= 4) {
        if (pendingClipScrubRef.current.fromTransition) {
          suppressTransitionClickRef.current = true;
        }
        startScrub(e);
      }
      return;
    }

    if (!dragMode || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const pxPerSec = Math.max(1, rect.width) / safeDuration;

    if (dragMode.type === 'scrub') {
      onSeek(clientXToTime(e.clientX));
      return;
    }

    const deltaSec = (e.clientX - dragMode.originX) / pxPerSec;
    const minLen = 0.4;

    if (dragMode.type === 'move-zoom') {
      const len = dragMode.initEnd - dragMode.initStart;
      const nextStart = Math.max(0, Math.min(safeDuration - len, dragMode.initStart + deltaSec));
      onUpdateSegment(dragMode.segId, {
        startTime: Number(nextStart.toFixed(2)),
        endTime: Number((nextStart + len).toFixed(2)),
      });
    } else if (dragMode.type === 'resize-zoom-left') {
      const nextStart = Math.max(
        0,
        Math.min(dragMode.initEnd - minLen, dragMode.initStart + deltaSec)
      );
      onUpdateSegment(dragMode.segId, { startTime: Number(nextStart.toFixed(2)) });
    } else if (dragMode.type === 'resize-zoom-right') {
      const nextEnd = Math.min(
        safeDuration,
        Math.max(dragMode.initStart + minLen, dragMode.initEnd + deltaSec)
      );
      onUpdateSegment(dragMode.segId, { endTime: Number(nextEnd.toFixed(2)) });
    } else if (dragMode.type === 'move-overlay') {
      const len = dragMode.initEnd - dragMode.initStart;
      const nextStart = Math.max(0, Math.min(safeDuration - len, dragMode.initStart + deltaSec));
      onUpdateOverlay(dragMode.segId, {
        startTime: Number(nextStart.toFixed(2)),
        endTime: Number((nextStart + len).toFixed(2)),
      });
    } else if (dragMode.type === 'resize-overlay-left') {
      const nextStart = Math.max(
        0,
        Math.min(dragMode.initEnd - minLen, dragMode.initStart + deltaSec)
      );
      onUpdateOverlay(dragMode.segId, { startTime: Number(nextStart.toFixed(2)) });
    } else if (dragMode.type === 'resize-overlay-right') {
      const nextEnd = Math.min(
        safeDuration,
        Math.max(dragMode.initStart + minLen, dragMode.initEnd + deltaSec)
      );
      onUpdateOverlay(dragMode.segId, { endTime: Number(nextEnd.toFixed(2)) });
    } else if (dragMode.type === 'move-callout') {
      const len = dragMode.initEnd - dragMode.initStart;
      const nextStart = Math.max(0, Math.min(safeDuration - len, dragMode.initStart + deltaSec));
      onUpdateCallout(dragMode.layerId, {
        startTime: Number(nextStart.toFixed(2)),
        endTime: Number((nextStart + len).toFixed(2)),
      });
    } else if (dragMode.type === 'resize-callout-left') {
      const nextStart = Math.max(
        0,
        Math.min(dragMode.initEnd - minLen, dragMode.initStart + deltaSec)
      );
      onUpdateCallout(dragMode.layerId, { startTime: Number(nextStart.toFixed(2)) });
    } else if (dragMode.type === 'resize-callout-right') {
      const nextEnd = Math.min(
        safeDuration,
        Math.max(dragMode.initStart + minLen, dragMode.initEnd + deltaSec)
      );
      onUpdateCallout(dragMode.layerId, { endTime: Number(nextEnd.toFixed(2)) });
    } else if (dragMode.type === 'move-media') {
      const len = dragMode.initEnd - dragMode.initStart;
      const nextStart = Math.max(0, Math.min(safeDuration - len, dragMode.initStart + deltaSec));
      onUpdateMediaOverlay(dragMode.layerId, {
        alwaysVisible: false,
        startTime: Number(nextStart.toFixed(2)),
        endTime: Number((nextStart + len).toFixed(2)),
      });
    } else if (dragMode.type === 'resize-media-left') {
      const nextStart = Math.max(
        0,
        Math.min(dragMode.initEnd - minLen, dragMode.initStart + deltaSec)
      );
      const actualDelta = nextStart - dragMode.initStart;
      onUpdateMediaOverlay(dragMode.layerId, {
        alwaysVisible: false,
        startTime: Number(nextStart.toFixed(2)),
        endTime: Number(dragMode.initEnd.toFixed(2)),
        sourceOffset: Number(Math.max(0, dragMode.initSourceOffset + actualDelta).toFixed(2)),
      });
    } else if (dragMode.type === 'resize-media-right') {
      const nextEnd = Math.min(
        safeDuration,
        Math.max(dragMode.initStart + minLen, dragMode.initEnd + deltaSec)
      );
      onUpdateMediaOverlay(dragMode.layerId, {
        alwaysVisible: false,
        startTime: Number(dragMode.initStart.toFixed(2)),
        endTime: Number(nextEnd.toFixed(2)),
      });
    } else if (dragMode.type === 'trim-clip-left') {
      onTrimClip(
        dragMode.clipId,
        'left',
        Math.max(0, dragMode.initSourceStart + deltaSec)
      );
    } else if (dragMode.type === 'trim-clip-right') {
      onTrimClip(
        dragMode.clipId,
        'right',
        Math.min(maxSourceDuration, dragMode.initSourceEnd + deltaSec)
      );
    } else if (dragMode.type === 'resize-transition-intro-right') {
      const nextDur = Math.max(
        dragMode.minDuration,
        Math.min(dragMode.maxDuration, dragMode.initDuration + deltaSec)
      );
      onUpdateTransition?.(dragMode.clipId, 'in', {
        type: dragMode.transType,
        duration: Number(nextDur.toFixed(2)),
      });
    } else if (dragMode.type === 'resize-transition-outro-left') {
      const nextDur = Math.max(
        dragMode.minDuration,
        Math.min(dragMode.maxDuration, dragMode.initDuration - deltaSec)
      );
      onUpdateTransition?.(dragMode.clipId, 'out', {
        type: dragMode.transType,
        duration: Number(nextDur.toFixed(2)),
      });
    } else if (dragMode.type === 'resize-transition-seam-left') {
      const nextDur = Math.max(
        dragMode.minDuration,
        Math.min(dragMode.maxDuration, dragMode.initDuration - deltaSec * 2)
      );
      onUpdateTransition?.(dragMode.clipId, 'in', {
        type: dragMode.transType,
        duration: Number(nextDur.toFixed(2)),
      });
    } else if (dragMode.type === 'resize-transition-seam-right') {
      const nextDur = Math.max(
        dragMode.minDuration,
        Math.min(dragMode.maxDuration, dragMode.initDuration + deltaSec * 2)
      );
      onUpdateTransition?.(dragMode.clipId, 'in', {
        type: dragMode.transType,
        duration: Number(nextDur.toFixed(2)),
      });
    }
  };

  const handlePointerUp = () => {
    pendingClipScrubRef.current = null;
    if (dragMode?.type === 'scrub') {
      onScrubEnd?.();
    }
    setDragMode(null);
  };

  const effectiveVisibleDuration = safeDuration / timelineZoom;
  const tickStep =
    effectiveVisibleDuration <= 4
      ? 0.5
      : effectiveVisibleDuration <= 10
      ? 1
      : effectiveVisibleDuration <= 30
      ? 2
      : effectiveVisibleDuration <= 90
      ? 5
      : 15;
  const ticks: number[] = [];
  for (let sec = 0; sec <= safeDuration + 0.001; sec = Number((sec + tickStep).toFixed(2))) {
    ticks.push(sec);
  }

  const playheadPct = Math.max(0, Math.min(100, (currentTime / safeDuration) * 100));

  const renderOverlayTrack = (
    items: OverlayEffectSegment[],
    kind: 'spotlight' | 'blur'
  ) => {
    const isSpotlight = kind === 'spotlight';
    return (
      <div className="relative h-8 w-full border-t border-[#DDD8CE] dark:border-[#1E263B]">
        {items.map((seg, idx) => {
          const leftPct = (seg.startTime / safeDuration) * 100;
          const widthPct = Math.max(
            1.2 / timelineZoom,
            ((seg.endTime - seg.startTime) / safeDuration) * 100
          );
          const isSelected = seg.id === selectedOverlayId;
          const label = isSpotlight
            ? t.spotlightSegmentLabel(idx + 1)
            : t.blurSegmentLabel(idx + 1);

          return (
            <div
              key={seg.id}
              data-seg-control="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectOverlay(seg.id);
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragMode({
                  type: 'move-overlay',
                  segId: seg.id,
                  originX: e.clientX,
                  initStart: seg.startTime,
                  initEnd: seg.endTime,
                });
              }}
              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
              className={`group absolute top-1 bottom-1 rounded-md border transition-colors flex items-center justify-between cursor-grab active:cursor-grabbing ${
                isSpotlight
                  ? isSelected
                    ? 'bg-[#F59E0B]/25 border-[#D97706] ring-1 ring-[#D97706]/60 dark:bg-[#F59E0B]/30 dark:border-[#F59E0B] dark:ring-[#F59E0B]/60 z-10'
                    : 'bg-[#FBEAD0] hover:bg-[#F7DFBA] border-[#D9A754] dark:bg-[#2C2415] dark:hover:bg-[#3A2E19] dark:border-[#664D1E]'
                  : isSelected
                  ? 'bg-[#06B6D4]/25 border-[#0891B2] ring-1 ring-[#0891B2]/60 dark:bg-[#06B6D4]/30 dark:border-[#06B6D4] dark:ring-[#06B6D4]/60 z-10'
                  : 'bg-[#D5EFF5] hover:bg-[#C3E7EF] border-[#66B8CB] dark:bg-[#122831] dark:hover:bg-[#17333F] dark:border-[#1F4D5E]'
              }`}
            >
              <button
                type="button"
                data-seg-control="true"
                title={t.duplicateSegment}
                aria-label={t.duplicateSegment}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onDuplicateOverlay(seg.id);
                }}
                className="absolute -top-2 left-1/2 -translate-x-1/2 w-[17px] h-[17px] rounded-[4px] bg-[#F7F5F0] hover:bg-[#EFECE6] text-[#1A1C20] border-[#D3CDC1] dark:bg-[#F1F5F9] dark:hover:bg-[#E2E8F0] dark:text-[#0F172A] border dark:border-[#0B0D12]/60 shadow-sm flex items-center justify-center opacity-0 group-hover:opacity-100 hover:scale-105 transition-all z-40 cursor-pointer"
              >
                <Copy className="w-2.5 h-2.5 pointer-events-none" />
              </button>
              <div
                data-seg-control="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectOverlay(seg.id);
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDragMode({
                    type: 'resize-overlay-left',
                    segId: seg.id,
                    originX: e.clientX,
                    initStart: seg.startTime,
                    initEnd: seg.endTime,
                  });
                }}
                className="absolute -left-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-30 flex items-center justify-center group/edge"
              >
                <span className="w-[2.5px] h-[72%] rounded-full bg-transparent group-hover/edge:bg-[#4F6EF7] dark:group-hover/edge:bg-white transition-colors pointer-events-none" />
              </div>
              <div
                data-seg-control="true"
                className="flex items-center gap-1 px-1.5 min-w-0 flex-1 justify-center pointer-events-none overflow-hidden"
              >
                {isSpotlight ? (
                  <SpotlightLampIcon className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
                ) : (
                  <BlurGridIcon className="w-3 h-3 text-[#0E7490] dark:text-[#22D3EE] shrink-0" />
                )}
                <span className="text-[10px] font-medium font-mono-tabular text-[#1A1C20] dark:text-[#F1F3F8] truncate">
                  {label}
                </span>
              </div>
              {isSelected && (
                <button
                  type="button"
                  data-seg-control="true"
                  title={t.deleteSegment}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteOverlay(seg.id);
                  }}
                  className="p-0.5 text-[#333740] hover:text-[#B91C1C] dark:text-[#CBD5E1] dark:hover:text-[#F87171] z-20 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
              <div
                data-seg-control="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectOverlay(seg.id);
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDragMode({
                    type: 'resize-overlay-right',
                    segId: seg.id,
                    originX: e.clientX,
                    initStart: seg.startTime,
                    initEnd: seg.endTime,
                  });
                }}
                className="absolute -right-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-30 flex items-center justify-center group/edge"
              >
                <span className="w-[2.5px] h-[72%] rounded-full bg-transparent group-hover/edge:bg-[#4F6EF7] dark:group-hover/edge:bg-white transition-colors pointer-events-none" />
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <section className="border-t border-[#DDD8CE] bg-[#F7F5F0] dark:border-[#2C3752] dark:bg-[#121725] px-4 py-3 shrink-0 select-none">
      {/* Timeline Header & Tool Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold text-[#1A1C20] dark:text-[#E2E8F0]">{t.timelineTitle}</h3>
            <span className="text-xs text-[#646973] dark:text-[#7E889F]">·</span>
            <span className="text-xs text-[#5F6570] dark:text-[#7E889F] font-mono-tabular">
              {sortedZooms.length} {t.zoomTrackLabel}
            </span>
            {spotlights.length > 0 && (
              <>
                <span className="text-xs text-[#646973] dark:text-[#7E889F]">·</span>
                <span className="text-xs text-[#B45309] dark:text-[#FBBF24] font-mono-tabular">
                  {spotlights.length} {t.spotlightTrackLabel}
                </span>
              </>
            )}
            {blurs.length > 0 && (
              <>
                <span className="text-xs text-[#646973] dark:text-[#7E889F]">·</span>
                <span className="text-xs text-[#0E7490] dark:text-[#22D3EE] font-mono-tabular">
                  {blurs.length} {t.blurTrackLabel}
                </span>
              </>
            )}
            {sortedCallouts.length > 0 && (
              <>
                <span className="text-xs text-[#646973] dark:text-[#7E889F]">·</span>
                <span className="text-xs text-[#6D28D9] dark:text-[#C084FC] font-mono-tabular">
                  {sortedCallouts.length} {t.calloutTrackLabel}
                </span>
              </>
            )}
            {mediaOverlays.length > 0 && (
              <>
                <span className="text-xs text-[#646973] dark:text-[#7E889F]">·</span>
                <span className="text-xs text-[#047857] dark:text-[#34D399] font-mono-tabular">
                  {mediaOverlays.length} {t.mediaOverlayTrackLabel}
                </span>
              </>
            )}
          </div>

          {/* Timeline Zoom In / Out Control */}
          <div
            title={t.timelineZoomLabel}
            className="flex items-center gap-1.5 bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg px-2 py-1"
          >
            <button
              type="button"
              onClick={() => handleChangeTimelineZoom(timelineZoom - 0.5)}
              disabled={timelineZoom <= 1}
              aria-label="Zoom out timeline"
              className="text-[#4A4F5A] hover:text-[#1A1C20] dark:text-[#98A2B8] dark:hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={1}
              max={8}
              step={0.25}
              dir="ltr"
              value={timelineZoom}
              onChange={(e) => handleChangeTimelineZoom(parseFloat(e.target.value))}
              aria-label={t.timelineZoomLabel}
              className="studio-slider w-20"
            />
            <button
              type="button"
              onClick={() => handleChangeTimelineZoom(timelineZoom + 0.5)}
              disabled={timelineZoom >= 8}
              aria-label="Zoom in timeline"
              className="text-[#4A4F5A] hover:text-[#1A1C20] dark:text-[#98A2B8] dark:hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleChangeTimelineZoom(1)}
              className="text-[10px] font-mono-tabular text-[#333740] hover:text-[#1A1C20] dark:text-[#CBD5E1] dark:hover:text-white min-w-[2.1rem] text-center cursor-pointer"
            >
              {timelineZoom.toFixed(1)}x
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* History & Save */}
          <div className="flex items-center gap-1 border-e border-[#DDD8CE] dark:border-[#2C3752] pe-2">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title={t.undoBtn}
              aria-label={t.undoBtn}
              className="p-1.5 rounded-md text-[#333740] hover:text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:hover:text-white dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title={t.redoBtn}
              aria-label={t.redoBtn}
              className="p-1.5 rounded-md text-[#333740] hover:text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:hover:text-white dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenSaveProject}
              title={t.navSaveProject}
              aria-label={t.navSaveProject}
              className="p-1.5 rounded-md text-[#333740] hover:text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:hover:text-white dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#4F6EF7]" />
            </button>
          </div>

          {/* Cut / Spotlight / Blur / Overlay Action Group */}
          <div className="flex items-center gap-1 bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => {
                if (isMediaSplitMode && selectedMediaItem) {
                  onSplitMediaOverlay(selectedMediaItem.layer.id);
                } else {
                  onSplitAtPlayhead();
                }
              }}
              disabled={isMediaSplitMode ? !canSplitSelectedMedia : !canSplitAtPlayhead}
              title={
                isMediaSplitMode
                  ? canSplitSelectedMedia
                    ? t.splitMediaOverlayBtn
                    : t.splitMediaDisabledHint
                  : canSplitAtPlayhead
                  ? t.splitClipBtn
                  : t.splitClipDisabledHint
              }
              aria-label={isMediaSplitMode ? t.splitMediaOverlayBtn : t.splitClipBtn}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#333740] hover:text-[#1A1C20] hover:bg-[#F7F5F0] dark:text-[#CBD5E1] dark:hover:text-white dark:hover:bg-[#1E263B] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-[#E11D48] dark:text-[#F43F5E]" />
              <span>{isMediaSplitMode ? t.splitMediaOverlayBtn : t.splitClipBtn}</span>
            </button>

            <button
              type="button"
              onClick={onAddSpotlight}
              title={t.addSpotlightBtn}
              aria-label={t.addSpotlightBtn}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#333740] hover:text-[#1A1C20] hover:bg-[#F7F5F0] dark:text-[#CBD5E1] dark:hover:text-white dark:hover:bg-[#1E263B] transition-colors cursor-pointer"
            >
              <SpotlightLampIcon className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24]" />
              <span>{t.addSpotlightBtn}</span>
            </button>

            <button
              type="button"
              onClick={onAddBlur}
              title={t.addBlurBtn}
              aria-label={t.addBlurBtn}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium text-[#333740] hover:text-[#1A1C20] hover:bg-[#F7F5F0] dark:text-[#CBD5E1] dark:hover:text-white dark:hover:bg-[#1E263B] transition-colors cursor-pointer"
            >
              <BlurGridIcon className="w-3.5 h-3.5 text-[#0E7490] dark:text-[#22D3EE]" />
              <span>{t.addBlurBtn}</span>
            </button>

            <span className="w-px h-4 bg-[#D3CDC1] dark:bg-[#2E3A56] mx-0.5" />

            <button
              type="button"
              onClick={() => onAddCallout('text')}
              title={t.calloutTextTag}
              aria-label={t.addCalloutTextBtn}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[#333740] hover:text-[#1A1C20] hover:bg-[#F7F5F0] dark:text-[#CBD5E1] dark:hover:text-white dark:hover:bg-[#1E263B] transition-colors cursor-pointer"
            >
              <Type className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#C084FC]" />
              <span>{t.addCalloutTextBtn}</span>
            </button>

            {onAddTransitionAtPlayhead && (
              <button
                type="button"
                onClick={onAddTransitionAtPlayhead}
                title={t.zoomTransitionTitle}
                aria-label={t.addTransitionBtn}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[#333740] hover:text-[#1A1C20] hover:bg-[#F7F5F0] dark:text-[#CBD5E1] dark:hover:text-white dark:hover:bg-[#1E263B] transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#60A5FA]" />
                <span>{t.addTransitionBtn}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onAddCallout('arrow')}
              title={t.calloutArrowTag}
              aria-label={t.addCalloutArrowBtn}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[#333740] hover:text-[#1A1C20] hover:bg-[#F7F5F0] dark:text-[#CBD5E1] dark:hover:text-white dark:hover:bg-[#1E263B] transition-colors cursor-pointer"
            >
              <ArrowUpRight className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#C084FC]" />
              <span>{t.addCalloutArrowBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => onAddCallout('box')}
              title={t.calloutBoxTag}
              aria-label={t.addCalloutBoxBtn}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[#333740] hover:text-[#1A1C20] hover:bg-[#F7F5F0] dark:text-[#CBD5E1] dark:hover:text-white dark:hover:bg-[#1E263B] transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#C084FC]" />
              <span>{t.addCalloutBoxBtn}</span>
            </button>

            {onOpenMediaOverlaysTab && (
              <button
                type="button"
                onClick={onOpenMediaOverlaysTab}
                title={t.tabOverlay}
                aria-label={t.tabOverlay}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium text-[#333740] hover:text-[#1A1C20] hover:bg-[#F7F5F0] dark:text-[#CBD5E1] dark:hover:text-white dark:hover:bg-[#1E263B] transition-colors cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399]" />
                <span>{t.tabOverlay}</span>
              </button>
            )}
          </div>

          {(() => {
            const activeZoomForFollow =
              zoomSegments.find((s) => s.id === selectedSegmentId) ||
              zoomSegments.find((s) => currentTime >= s.startTime && currentTime <= s.endTime) ||
              null;
            const isFollowCursorEnabled = activeZoomForFollow
              ? activeZoomForFollow.followCursor === true
              : defaultFollowCursor;
            const handleToggleFollowCursorToolbar = () => {
              const nextVal = !isFollowCursorEnabled;
              if (activeZoomForFollow) {
                onUpdateSegment(activeZoomForFollow.id, { followCursor: nextVal });
              } else {
                onToggleDefaultFollowCursor?.();
              }
            };
            return (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleFollowCursorToolbar}
                  title={t.followCursorInZoomLabel}
                  aria-label={t.followCursorInZoomLabel}
                  aria-pressed={isFollowCursorEnabled}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                    isFollowCursorEnabled
                      ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] text-[#3B5BDB] dark:bg-[#4F6EF7]/20 dark:border-[#60A5FA] dark:text-[#93C5FD]'
                      : 'bg-[#EAE6DD] border-[#D3CDC1] text-[#333740] hover:bg-[#DFDAD0] dark:bg-[#192032] dark:border-[#2E3A56] dark:text-[#CBD5E1] dark:hover:bg-[#232D45]'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center shrink-0 transition-colors ${
                      isFollowCursorEnabled
                        ? 'bg-[#4F6EF7] border-[#4F6EF7] text-white'
                        : 'bg-[#F7F5F0] border-[#B9B2A5] dark:bg-[#0D101A] dark:border-[#3A4666]'
                    }`}
                  >
                    {isFollowCursorEnabled && <Check className="w-2.5 h-2.5 stroke-[2.75]" />}
                  </span>
                  <MousePointer2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.followCursorToolbarBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={onAddZoom}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                  <span>{t.addZoomHere}</span>
                </button>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Horizontal NLE Track Scroller (always LTR so time progresses left-to-right) */}
      <div
        ref={scrollContainerRef}
        dir="ltr"
        className="w-full overflow-x-auto bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#080A10] dark:border-[#2C3752] rounded-lg"
      >
        <div
          ref={trackRef}
          onPointerDown={handlePointerDownTrack}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ width: `${timelineZoom * 100}%`, minWidth: '100%' }}
          className="relative pt-5 pb-1.5 px-0 cursor-pointer overflow-hidden"
        >
          {/* Time Ruler */}
          <div className="absolute top-0 inset-x-0 h-5 border-b border-[#D8D3C8] dark:border-[#222B42] pointer-events-none">
            {ticks.map((sec) => {
              const left = (sec / safeDuration) * 100;
              return (
                <div
                  key={sec}
                  style={{ left: `${left}%` }}
                  className="absolute top-0 bottom-0 flex flex-col justify-between"
                >
                  <span className="text-[10px] font-mono-tabular text-[#5F6570] dark:text-[#6B748A] pl-1 leading-none pt-1">
                    {sec}s
                  </span>
                  <span className="w-px h-1.5 bg-[#C9C3B8] dark:bg-[#2E3A56]" />
                </div>
              );
            })}
          </div>

          {/* Video Clips Track (Cut / Trim / Delete) */}
          <div className="relative h-8 w-full border-b border-[#DDD8CE] dark:border-[#1E263B]">
            {clipSpans.map((span, idx) => {
              const leftPct = (span.editedStart / safeDuration) * 100;
              const widthPct = Math.max(1.2 / timelineZoom, (span.duration / safeDuration) * 100);
              const isSelected = span.clip.id === selectedClipId;
              return (
                <div
                  key={span.clip.id}
                  data-seg-control="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectClip(span.clip.id);
                    pendingClipScrubRef.current = { originX: e.clientX };
                  }}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-1 bottom-1 rounded-md border flex items-center justify-between overflow-hidden transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#4F6EF7]/20 border-[#4F6EF7] ring-1 ring-[#4F6EF7]/50 dark:bg-[#26324B] dark:border-[#60A5FA] dark:ring-[#60A5FA]/50 z-10'
                      : 'bg-[#F7F5F0] hover:bg-[#EFECE6] border-[#C9C3B8] dark:bg-[#161E2F] dark:hover:bg-[#1E283E] dark:border-[#2E3C59]'
                  }`}
                >
                  {/* Left clip trim handle */}
                  <div
                    data-seg-control="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectClip(span.clip.id);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragMode({
                        type: 'trim-clip-left',
                        clipId: span.clip.id,
                        originX: e.clientX,
                        initSourceStart: span.clip.sourceStart,
                      });
                    }}
                    className="w-2 h-full cursor-ew-resize hover:bg-black/10 dark:hover:bg-white/25 shrink-0 z-20"
                  />
                  <div
                    data-seg-control="true"
                    className="flex items-center gap-1.5 px-1.5 min-w-0 flex-1 justify-center pointer-events-none"
                  >
                    <span className="text-[10px] font-mono-tabular text-[#1A1C20] dark:text-[#CBD5E1] truncate">
                      {t.clipTrackLabel} #{idx + 1} · {span.duration.toFixed(1)}s
                    </span>
                  </div>
                  {isSelected && clipSpans.length > 1 && (
                    <button
                      type="button"
                      data-seg-control="true"
                      title={t.deleteClipBtn}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteClip(span.clip.id);
                      }}
                      className="p-0.5 text-[#B91C1C] dark:text-[#FCA5A5] hover:text-[#DC2626] dark:hover:text-[#F87171] z-20 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                  {/* Right clip trim handle */}
                  <div
                    data-seg-control="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectClip(span.clip.id);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragMode({
                        type: 'trim-clip-right',
                        clipId: span.clip.id,
                        originX: e.clientX,
                        initSourceEnd: span.clip.sourceEnd,
                      });
                    }}
                    className="w-2 h-full cursor-ew-resize hover:bg-black/10 dark:hover:bg-white/25 shrink-0 z-20"
                  />
                </div>
              );
            })}

            {/* Clickable & Resizable Zoomix Transition Handles (Intro / Cut Seams / Outro) */}
            {onSelectTransition && clipSpans.length > 0 && (() => {
              const firstSpan = clipSpans[0];
              const lastSpan = clipSpans[clipSpans.length - 1];
              const introType = firstSpan.clip.transitionIn?.type ?? 'none';
              const introActive = introType !== 'none';
              const introBounds = getClipTransitionBounds(
                clipSegments,
                firstSpan.clip.id,
                'in',
                firstSpan.clip.transitionIn?.duration ?? 0.55
              );
              const introWidthPct = (introBounds.effectiveDuration / safeDuration) * 100;
              const introName = introActive
                ? getTransitionName(introType)
                : t.zoomTransitionIntroLabel;
              const introSelected =
                selectedTransition?.clipId === firstSpan.clip.id &&
                selectedTransition?.edge === 'in' &&
                selectedTransition?.seamIndex === undefined;

              const outroType = lastSpan.clip.transitionOut?.type ?? 'none';
              const outroActive = outroType !== 'none';
              const outroBounds = getClipTransitionBounds(
                clipSegments,
                lastSpan.clip.id,
                'out',
                lastSpan.clip.transitionOut?.duration ?? 0.55
              );
              const outroWidthPct = (outroBounds.effectiveDuration / safeDuration) * 100;
              const outroName = outroActive
                ? getTransitionName(outroType)
                : t.zoomTransitionOutroLabel;
              const outroSelected =
                selectedTransition?.clipId === lastSpan.clip.id &&
                selectedTransition?.edge === 'out';

              return (
                <>
                  {/* Video Opening Transition */}
                  {(() => {
                    const introPx = (introWidthPct / 100) * trackWidthPx;
                    const showIntroLabel = introPx >= 76;
                    const showIntroClear = introPx >= 36;
                    return (
                      <>
                        {introActive && (
                          <div
                            style={{ left: '0%', width: `${Math.max(0.35, introWidthPct)}%` }}
                            className="absolute top-1 bottom-1 rounded-l-md bg-[#4F6EF7]/30 border-r-2 border-[#60A5FA]/80 pointer-events-none z-20"
                          />
                        )}
                        <div
                          data-seg-control="true"
                          style={
                            introActive
                              ? { left: '0%', width: `${introWidthPct}%`, minWidth: '12px' }
                              : { left: '0%' }
                          }
                          className={`group/seam absolute flex items-center justify-between gap-1 transition-all z-30 ${
                            introActive
                              ? `top-1/2 -translate-y-1/2 rounded-md border h-5 ${
                                  showIntroClear ? 'px-1.5' : 'px-0.5 justify-center'
                                } ${
                                  introSelected
                                    ? 'bg-[#4F6EF7] border-white text-white shadow-md'
                                    : 'bg-[#4F6EF7]/90 border-[#3B5BDB] text-white shadow-sm'
                                }`
                              : `top-1 bottom-1 w-2.5 justify-center ${
                                  introSelected ? 'opacity-100' : 'opacity-0 hover:opacity-100'
                                }`
                          }`}
                        >
                    <button
                      type="button"
                      data-seg-control="true"
                      title={
                        introActive
                          ? `${introName} (${introBounds.effectiveDuration.toFixed(2)}s)`
                          : introName
                      }
                      aria-label={introName}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        suppressTransitionClickRef.current = false;
                        pendingClipScrubRef.current = { originX: e.clientX, fromTransition: true };
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (suppressTransitionClickRef.current) {
                          suppressTransitionClickRef.current = false;
                          return;
                        }
                        onSelectTransition({ clipId: firstSpan.clip.id, edge: 'in' });
                      }}
                      className={
                        introActive
                          ? `flex items-center gap-1 h-full cursor-pointer min-w-0 flex-1 overflow-hidden ${
                              showIntroLabel ? '' : 'justify-center'
                            }`
                          : `flex items-center justify-center w-4 h-4 shrink-0 rounded border cursor-pointer transition-colors ${
                              introSelected
                                ? 'bg-[#4F6EF7] border-white text-white shadow-md'
                                : 'bg-[#F7F5F0]/95 hover:bg-[#4F6EF7] text-[#5F6570] hover:text-white border-[#C9C3B8] hover:border-[#4F6EF7] dark:bg-[#1D263B]/95 dark:text-[#CBD5E1] dark:border-[#384666] dark:hover:bg-[#4F6EF7] dark:hover:text-white'
                            }`
                      }
                    >
                      <Sparkles className="w-2.5 h-2.5 shrink-0 pointer-events-none" />
                      {introActive && showIntroLabel && (
                        <span className="text-[9.5px] font-medium whitespace-nowrap truncate pointer-events-none">
                          {introName} · {introBounds.effectiveDuration.toFixed(1)}s
                        </span>
                      )}
                    </button>
                    {introActive && showIntroClear && onClearTransition && (
                      <button
                        type="button"
                        data-seg-control="true"
                        title={t.zoomTransitionClearBtn}
                        aria-label={t.zoomTransitionClearBtn}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearTransition(firstSpan.clip.id, 'in');
                        }}
                        className="w-3.5 h-3.5 rounded-full bg-black/25 hover:bg-[#DC2626] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      >
                        <X className="w-2.5 h-2.5 pointer-events-none" />
                      </button>
                    )}
                    {introActive && onUpdateTransition && (
                      <div
                        data-seg-control="true"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectTransition({ clipId: firstSpan.clip.id, edge: 'in' });
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDragMode({
                            type: 'resize-transition-intro-right',
                            clipId: firstSpan.clip.id,
                            originX: e.clientX,
                            initDuration: introBounds.effectiveDuration,
                            minDuration: introBounds.minDuration,
                            maxDuration: introBounds.maxDuration,
                            transType: introType,
                          });
                        }}
                        className="absolute -right-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-40 flex items-center justify-center group/edge"
                      >
                        <span className="w-[2.5px] h-[85%] rounded-full bg-white/70 group-hover/edge:bg-white transition-colors pointer-events-none" />
                      </div>
                    )}
                  </div>
                      </>
                    );
                  })()}

                  {/* Cut Seam Transitions */}
                  {clipSpans.slice(1).map((span, sIdx) => {
                    const seamPct = (span.editedStart / safeDuration) * 100;
                    const seamType = span.clip.transitionIn?.type ?? 'none';
                    const seamActive = seamType !== 'none';
                    const seamBounds = getClipTransitionBounds(
                      clipSegments,
                      span.clip.id,
                      'in',
                      span.clip.transitionIn?.duration ?? 0.55
                    );
                    const seamWidthPct = (seamBounds.effectiveDuration / safeDuration) * 100;
                    const seamStartPct = Math.max(
                      0,
                      (seamBounds.startTime / safeDuration) * 100
                    );
                    const seamName = seamActive
                      ? getTransitionName(seamType)
                      : t.zoomTransitionSeamLabel(sIdx + 1);
                    const seamSelected =
                      selectedTransition?.clipId === span.clip.id &&
                      selectedTransition?.edge === 'in' &&
                      selectedTransition?.seamIndex === sIdx + 1;
                    const seamPx = (seamWidthPct / 100) * trackWidthPx;
                    const showSeamLabel = seamPx >= 76;
                    const showSeamClear = seamPx >= 36;

                    return (
                      <React.Fragment key={`seam-${span.clip.id}`}>
                        {seamActive && (
                          <div
                            style={{
                              left: `${seamStartPct}%`,
                              width: `${Math.max(0.4, seamWidthPct)}%`,
                            }}
                            className="absolute top-1 bottom-1 bg-[#4F6EF7]/30 border-x-2 border-[#60A5FA]/80 pointer-events-none z-20"
                          />
                        )}
                        <div
                          data-seg-control="true"
                          style={
                            seamActive
                              ? {
                                  left: `${seamPct}%`,
                                  width: `${seamWidthPct}%`,
                                  minWidth: '12px',
                                }
                              : { left: `${seamPct}%` }
                          }
                          className={`group/seam absolute -translate-x-1/2 flex items-center justify-between gap-1 transition-all z-30 ${
                            seamActive
                              ? `top-1/2 -translate-y-1/2 rounded-md border h-5 ${
                                  showSeamClear ? 'px-1.5' : 'px-0.5 justify-center'
                                } ${
                                  seamSelected
                                    ? 'bg-[#4F6EF7] border-white text-white shadow-md'
                                    : 'bg-[#4F6EF7]/90 border-[#3B5BDB] text-white shadow-sm'
                                }`
                              : `top-1 bottom-1 w-2.5 justify-center ${
                                  seamSelected ? 'opacity-100' : 'opacity-0 hover:opacity-100'
                                }`
                          }`}
                        >
                          {seamActive && onUpdateTransition && (
                            <div
                              data-seg-control="true"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectTransition({
                                  clipId: span.clip.id,
                                  edge: 'in',
                                  seamIndex: sIdx + 1,
                                });
                                e.currentTarget.setPointerCapture(e.pointerId);
                                setDragMode({
                                  type: 'resize-transition-seam-left',
                                  clipId: span.clip.id,
                                  originX: e.clientX,
                                  initDuration: seamBounds.effectiveDuration,
                                  minDuration: seamBounds.minDuration,
                                  maxDuration: seamBounds.maxDuration,
                                  transType: seamType,
                                });
                              }}
                              className="absolute -left-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-40 flex items-center justify-center group/edge"
                            >
                              <span className="w-[2.5px] h-[85%] rounded-full bg-white/70 group-hover/edge:bg-white transition-colors pointer-events-none" />
                            </div>
                          )}
                          <button
                            type="button"
                            data-seg-control="true"
                            title={
                              seamActive
                                ? `${seamName} (${seamBounds.effectiveDuration.toFixed(2)}s)`
                                : seamName
                            }
                            aria-label={seamName}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              suppressTransitionClickRef.current = false;
                              pendingClipScrubRef.current = { originX: e.clientX, fromTransition: true };
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (suppressTransitionClickRef.current) {
                                suppressTransitionClickRef.current = false;
                                return;
                              }
                              onSelectTransition({
                                clipId: span.clip.id,
                                edge: 'in',
                                seamIndex: sIdx + 1,
                              });
                            }}
                            className={
                              seamActive
                                ? `flex items-center gap-1 h-full cursor-pointer min-w-0 flex-1 overflow-hidden ${
                                    showSeamLabel ? '' : 'justify-center'
                                  }`
                                : `flex items-center justify-center w-4 h-4 shrink-0 rounded border cursor-pointer transition-colors ${
                                    seamSelected
                                      ? 'bg-[#4F6EF7] border-white text-white shadow-md'
                                      : 'bg-[#F7F5F0]/95 hover:bg-[#4F6EF7] text-[#5F6570] hover:text-white border-[#C9C3B8] hover:border-[#4F6EF7] dark:bg-[#1D263B]/95 dark:text-[#CBD5E1] dark:border-[#384666] dark:hover:bg-[#4F6EF7] dark:hover:text-white'
                                  }`
                            }
                          >
                            <Sparkles className="w-2.5 h-2.5 shrink-0 pointer-events-none" />
                            {seamActive && showSeamLabel && (
                              <span className="text-[9.5px] font-medium whitespace-nowrap truncate pointer-events-none">
                                {seamName} · {seamBounds.effectiveDuration.toFixed(1)}s
                              </span>
                            )}
                          </button>
                          {seamActive && showSeamClear && onClearTransition && (
                            <button
                              type="button"
                              data-seg-control="true"
                              title={t.zoomTransitionClearBtn}
                              aria-label={t.zoomTransitionClearBtn}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onClearTransition(span.clip.id, 'in');
                              }}
                              className="w-3.5 h-3.5 rounded-full bg-black/25 hover:bg-[#DC2626] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                            >
                              <X className="w-2.5 h-2.5 pointer-events-none" />
                            </button>
                          )}
                          {seamActive && onUpdateTransition && (
                            <div
                              data-seg-control="true"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectTransition({
                                  clipId: span.clip.id,
                                  edge: 'in',
                                  seamIndex: sIdx + 1,
                                });
                                e.currentTarget.setPointerCapture(e.pointerId);
                                setDragMode({
                                  type: 'resize-transition-seam-right',
                                  clipId: span.clip.id,
                                  originX: e.clientX,
                                  initDuration: seamBounds.effectiveDuration,
                                  minDuration: seamBounds.minDuration,
                                  maxDuration: seamBounds.maxDuration,
                                  transType: seamType,
                                });
                              }}
                              className="absolute -right-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-40 flex items-center justify-center group/edge"
                            >
                              <span className="w-[2.5px] h-[85%] rounded-full bg-white/70 group-hover/edge:bg-white transition-colors pointer-events-none" />
                            </div>
                          )}
                        </div>
                      </React.Fragment>
                    );
                  })}

                  {/* Video Closing Transition */}
                  {(() => {
                    const outroPx = (outroWidthPct / 100) * trackWidthPx;
                    const showOutroLabel = outroPx >= 76;
                    const showOutroClear = outroPx >= 36;
                    return (
                      <>
                        {outroActive && (
                          <div
                            style={{
                              right: '0%',
                              width: `${Math.max(0.35, outroWidthPct)}%`,
                            }}
                            className="absolute top-1 bottom-1 rounded-r-md bg-[#4F6EF7]/30 border-l-2 border-[#60A5FA]/80 pointer-events-none z-20"
                          />
                        )}
                        <div
                          data-seg-control="true"
                          style={
                            outroActive
                              ? { right: '0%', width: `${outroWidthPct}%`, minWidth: '12px' }
                              : { right: '0%' }
                          }
                          className={`group/seam absolute flex items-center justify-between gap-1 transition-all z-30 ${
                            outroActive
                              ? `top-1/2 -translate-y-1/2 rounded-md border h-5 ${
                                  showOutroClear ? 'px-1.5' : 'px-0.5 justify-center'
                                } ${
                                  outroSelected
                                    ? 'bg-[#4F6EF7] border-white text-white shadow-md'
                                    : 'bg-[#4F6EF7]/90 border-[#3B5BDB] text-white shadow-sm'
                                }`
                              : `top-1 bottom-1 w-2.5 justify-center ${
                                  outroSelected ? 'opacity-100' : 'opacity-0 hover:opacity-100'
                                }`
                          }`}
                        >
                    {outroActive && onUpdateTransition && (
                      <div
                        data-seg-control="true"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectTransition({ clipId: lastSpan.clip.id, edge: 'out' });
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDragMode({
                            type: 'resize-transition-outro-left',
                            clipId: lastSpan.clip.id,
                            originX: e.clientX,
                            initDuration: outroBounds.effectiveDuration,
                            minDuration: outroBounds.minDuration,
                            maxDuration: outroBounds.maxDuration,
                            transType: outroType,
                          });
                        }}
                        className="absolute -left-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-40 flex items-center justify-center group/edge"
                      >
                        <span className="w-[2.5px] h-[85%] rounded-full bg-white/70 group-hover/edge:bg-white transition-colors pointer-events-none" />
                      </div>
                    )}
                    <button
                      type="button"
                      data-seg-control="true"
                      title={
                        outroActive
                          ? `${outroName} (${outroBounds.effectiveDuration.toFixed(2)}s)`
                          : outroName
                      }
                      aria-label={outroName}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        suppressTransitionClickRef.current = false;
                        pendingClipScrubRef.current = { originX: e.clientX, fromTransition: true };
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (suppressTransitionClickRef.current) {
                          suppressTransitionClickRef.current = false;
                          return;
                        }
                        onSelectTransition({ clipId: lastSpan.clip.id, edge: 'out' });
                      }}
                      className={
                        outroActive
                          ? `flex items-center gap-1 h-full cursor-pointer min-w-0 flex-1 overflow-hidden ${
                              showOutroLabel ? '' : 'justify-center'
                            }`
                          : `flex items-center justify-center w-4 h-4 shrink-0 rounded border cursor-pointer transition-colors ${
                              outroSelected
                                ? 'bg-[#4F6EF7] border-white text-white shadow-md'
                                : 'bg-[#F7F5F0]/95 hover:bg-[#4F6EF7] text-[#5F6570] hover:text-white border-[#C9C3B8] hover:border-[#4F6EF7] dark:bg-[#1D263B]/95 dark:text-[#CBD5E1] dark:border-[#384666] dark:hover:bg-[#4F6EF7] dark:hover:text-white'
                            }`
                      }
                    >
                      <Sparkles className="w-2.5 h-2.5 shrink-0 pointer-events-none" />
                      {outroActive && showOutroLabel && (
                        <span className="text-[9.5px] font-medium whitespace-nowrap truncate pointer-events-none">
                          {outroName} · {outroBounds.effectiveDuration.toFixed(1)}s
                        </span>
                      )}
                    </button>
                    {outroActive && showOutroClear && onClearTransition && (
                      <button
                        type="button"
                        data-seg-control="true"
                        title={t.zoomTransitionClearBtn}
                        aria-label={t.zoomTransitionClearBtn}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearTransition(lastSpan.clip.id, 'out');
                        }}
                        className="w-3.5 h-3.5 rounded-full bg-black/25 hover:bg-[#DC2626] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      >
                        <X className="w-2.5 h-2.5 pointer-events-none" />
                      </button>
                    )}
                  </div>
                      </>
                    );
                  })()}
                </>
              );
            })()}
          </div>

          {/* Zoom Segment Track */}
          <div className="relative h-11 w-full">
            {sortedZooms.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center px-4 text-center pointer-events-none">
                <span className="text-xs text-[#646973] dark:text-[#6B748A]">{t.noZoomSegmentsHint}</span>
              </div>
            )}

            {sortedZooms.map((seg, idx) => {
              const leftPct = (seg.startTime / safeDuration) * 100;
              const widthPct = Math.max(
                1.2 / timelineZoom,
                ((seg.endTime - seg.startTime) / safeDuration) * 100
              );
              const isSelected = seg.id === selectedSegmentId;
              const segDur = Math.max(0.1, seg.endTime - seg.startTime);
              const rampPct = Math.min(45, (Math.min(seg.transitionDuration, segDur * 0.45) / segDur) * 100);

              return (
                <div
                  key={seg.id}
                  data-seg-control="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectSegment(seg.id);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDragMode({
                      type: 'move-zoom',
                      segId: seg.id,
                      originX: e.clientX,
                      initStart: seg.startTime,
                      initEnd: seg.endTime,
                    });
                  }}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-1.5 bottom-1.5 rounded-md border transition-colors flex items-center justify-between group cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'bg-[#4F6EF7]/25 border-[#4F6EF7] ring-1 ring-[#4F6EF7]/60 dark:bg-[#4F6EF7]/30 z-10'
                      : 'bg-[#DCE3FA] hover:bg-[#CFD9F7] border-[#9FB1EE] dark:bg-[#1E2840] dark:hover:bg-[#273352] dark:border-[#39486B]'
                  }`}
                >
                  <button
                    type="button"
                    data-seg-control="true"
                    title={t.duplicateSegment}
                    aria-label={t.duplicateSegment}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicateSegment(seg.id);
                    }}
                    className="absolute -top-2 left-1/2 -translate-x-1/2 w-[18px] h-[18px] rounded-[4px] bg-[#F7F5F0] hover:bg-[#EFECE6] text-[#1A1C20] border-[#D3CDC1] dark:bg-[#F1F5F9] dark:hover:bg-[#E2E8F0] dark:text-[#0F172A] border dark:border-[#0B0D12]/60 shadow-sm flex items-center justify-center opacity-0 group-hover:opacity-100 hover:scale-105 transition-all z-40 cursor-pointer"
                  >
                    <Copy className="w-2.5 h-2.5 pointer-events-none" />
                  </button>

                  <div
                    data-seg-control="true"
                    style={{ width: `${rampPct}%` }}
                    className="absolute left-0 top-0 bottom-0 rounded-l-md bg-gradient-to-r from-[#4F6EF7]/15 to-transparent pointer-events-none border-r border-[#4F6EF7]/20 dark:border-white/10"
                  />
                  <div
                    data-seg-control="true"
                    style={{ width: `${rampPct}%` }}
                    className="absolute right-0 top-0 bottom-0 rounded-r-md bg-gradient-to-l from-[#4F6EF7]/15 to-transparent pointer-events-none border-l border-[#4F6EF7]/20 dark:border-white/10"
                  />

                  <div
                    data-seg-control="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectSegment(seg.id);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragMode({
                        type: 'resize-zoom-left',
                        segId: seg.id,
                        originX: e.clientX,
                        initStart: seg.startTime,
                        initEnd: seg.endTime,
                      });
                    }}
                    className="absolute -left-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-30 flex items-center justify-center group/edge"
                  >
                    <span className="w-[2.5px] h-[72%] rounded-full bg-transparent group-hover/edge:bg-[#4F6EF7] dark:group-hover/edge:bg-white transition-colors pointer-events-none" />
                  </div>

                  <div
                    data-seg-control="true"
                    className="flex items-center gap-1.5 px-2 min-w-0 flex-1 justify-center pointer-events-none overflow-hidden"
                  >
                    <span className="text-[11px] font-medium font-mono-tabular text-[#1A1C20] dark:text-[#F1F3F8] truncate">
                      {t.segmentLabel(idx + 1, seg.scale.toFixed(2))}
                    </span>
                  </div>

                  <div
                    data-seg-control="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectSegment(seg.id);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragMode({
                        type: 'resize-zoom-right',
                        segId: seg.id,
                        originX: e.clientX,
                        initStart: seg.startTime,
                        initEnd: seg.endTime,
                      });
                    }}
                    className="absolute -right-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-30 flex items-center justify-center group/edge"
                  >
                    <span className="w-[2.5px] h-[72%] rounded-full bg-transparent group-hover/edge:bg-[#4F6EF7] dark:group-hover/edge:bg-white transition-colors pointer-events-none" />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Spotlight Track */}
          {spotlights.length > 0 && renderOverlayTrack(spotlights, 'spotlight')}

          {/* Blur Track */}
          {blurs.length > 0 && renderOverlayTrack(blurs, 'blur')}

          {/* Callouts Track (Text / Arrow / Highlight Box) */}
          {sortedCallouts.length > 0 && (
            <div className="relative h-8 w-full border-t border-[#DDD8CE] dark:border-[#1E263B]">
              {sortedCallouts.map((layer) => {
                const leftPct = (layer.startTime / safeDuration) * 100;
                const widthPct = Math.max(
                  1.2 / timelineZoom,
                  ((layer.endTime - layer.startTime) / safeDuration) * 100
                );
                const isSelected = layer.id === selectedCalloutId;
                const tagLabel =
                  layer.kind === 'text'
                    ? layer.text?.trim() || t.calloutTextTag
                    : layer.kind === 'arrow'
                    ? t.calloutArrowTag
                    : t.calloutBoxTag;

                return (
                  <div
                    key={layer.id}
                    data-seg-control="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectCallout(layer.id);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragMode({
                        type: 'move-callout',
                        layerId: layer.id,
                        originX: e.clientX,
                        initStart: layer.startTime,
                        initEnd: layer.endTime,
                      });
                    }}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`group absolute top-1 bottom-1 rounded-md border transition-colors flex items-center justify-between cursor-grab active:cursor-grabbing ${
                      isSelected
                        ? 'bg-[#8B5CF6]/25 border-[#7C3AED] ring-1 ring-[#7C3AED]/60 dark:bg-[#8B5CF6]/30 dark:border-[#A855F7] dark:ring-[#A855F7]/60 z-10'
                        : 'bg-[#EAE2FB] hover:bg-[#DFD2F9] border-[#B497EC] dark:bg-[#231938] dark:hover:bg-[#2D2047] dark:border-[#4D367B]'
                    }`}
                  >
                    <button
                      type="button"
                      data-seg-control="true"
                      title={t.duplicateSegment}
                      aria-label={t.duplicateSegment}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateCallout(layer.id);
                      }}
                      className="absolute -top-2 left-1/2 -translate-x-1/2 w-[17px] h-[17px] rounded-[4px] bg-[#F7F5F0] hover:bg-[#EFECE6] text-[#1A1C20] border-[#D3CDC1] dark:bg-[#F1F5F9] dark:hover:bg-[#E2E8F0] dark:text-[#0F172A] border dark:border-[#0B0D12]/60 shadow-sm flex items-center justify-center opacity-0 group-hover:opacity-100 hover:scale-105 transition-all z-40 cursor-pointer"
                    >
                      <Copy className="w-2.5 h-2.5 pointer-events-none" />
                    </button>

                    <div
                      data-seg-control="true"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectCallout(layer.id);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragMode({
                          type: 'resize-callout-left',
                          layerId: layer.id,
                          originX: e.clientX,
                          initStart: layer.startTime,
                          initEnd: layer.endTime,
                        });
                      }}
                      className="absolute -left-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-30 flex items-center justify-center group/edge"
                    >
                      <span className="w-[2.5px] h-[72%] rounded-full bg-transparent group-hover/edge:bg-[#4F6EF7] dark:group-hover/edge:bg-white transition-colors pointer-events-none" />
                    </div>

                    <div
                      data-seg-control="true"
                      className="flex items-center gap-1 px-2 min-w-0 flex-1 justify-center pointer-events-none overflow-hidden"
                    >
                      {layer.kind === 'text' ? (
                        <Type className="w-3 h-3 text-[#6D28D9] dark:text-[#C084FC] shrink-0" />
                      ) : layer.kind === 'arrow' ? (
                        <ArrowUpRight className="w-3 h-3 text-[#6D28D9] dark:text-[#C084FC] shrink-0" />
                      ) : (
                        <Square className="w-3 h-3 text-[#6D28D9] dark:text-[#C084FC] shrink-0" />
                      )}
                      <span className="text-[10px] font-medium font-mono-tabular text-[#1A1C20] dark:text-[#F1F3F8] truncate">
                        {tagLabel}
                      </span>
                    </div>

                    {isSelected && (
                      <button
                        type="button"
                        data-seg-control="true"
                        title={t.deleteSegment}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCallout(layer.id);
                        }}
                        className="p-0.5 text-[#333740] hover:text-[#B91C1C] dark:text-[#CBD5E1] dark:hover:text-[#F87171] z-20 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}

                    <div
                      data-seg-control="true"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectCallout(layer.id);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragMode({
                          type: 'resize-callout-right',
                          layerId: layer.id,
                          originX: e.clientX,
                          initStart: layer.startTime,
                          initEnd: layer.endTime,
                        });
                      }}
                      className="absolute -right-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-30 flex items-center justify-center group/edge"
                    >
                      <span className="w-[2.5px] h-[72%] rounded-full bg-transparent group-hover/edge:bg-[#4F6EF7] dark:group-hover/edge:bg-white transition-colors pointer-events-none" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Media Overlays Track Lanes (Webcam / Image / Video) */}
          {mediaOverlayLanes.map((lane, laneIdx) => (
            <div
              key={`media-lane-${laneIdx}`}
              className="relative h-8 w-full border-t border-[#DDD8CE] dark:border-[#1E263B]"
            >
              {lane.map(({ layer, startTime, endTime }) => {
                const leftPct = (startTime / safeDuration) * 100;
                const widthPct = Math.max(
                  1.5 / timelineZoom,
                  ((endTime - startTime) / safeDuration) * 100
                );
                const isSelected = layer.id === selectedMediaOverlayId;
                const canSplitThis =
                  currentTime - startTime >= 0.04 && endTime - currentTime >= 0.04;

                const colorClasses =
                  layer.kind === 'webcam'
                    ? isSelected
                      ? 'bg-[#10B981]/25 border-[#059669] ring-1 ring-[#059669]/60 dark:bg-[#10B981]/30 dark:border-[#10B981] dark:ring-[#10B981]/60 z-10'
                      : 'bg-[#D7F0E6] hover:bg-[#C4E8DA] border-[#68B79B] dark:bg-[#102922] dark:hover:bg-[#15362C] dark:border-[#1F5445]'
                    : layer.kind === 'image'
                    ? isSelected
                      ? 'bg-[#EC4899]/25 border-[#DB2777] ring-1 ring-[#DB2777]/60 dark:bg-[#EC4899]/30 dark:border-[#EC4899] dark:ring-[#EC4899]/60 z-10'
                      : 'bg-[#F5D8E8] hover:bg-[#EDC6DC] border-[#D27DA9] dark:bg-[#2B1726] dark:hover:bg-[#381E31] dark:border-[#592A4C]'
                    : isSelected
                    ? 'bg-[#8B5CF6]/25 border-[#7C3AED] ring-1 ring-[#7C3AED]/60 dark:bg-[#8B5CF6]/30 dark:border-[#8B5CF6] dark:ring-[#8B5CF6]/60 z-10'
                    : 'bg-[#E6DCF9] hover:bg-[#D9CBF5] border-[#A78CE0] dark:bg-[#221A36] dark:hover:bg-[#2B2145] dark:border-[#44336B]';

                return (
                  <div
                    key={layer.id}
                    data-seg-control="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelectMediaOverlay(layer.id);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragMode({
                        type: 'move-media',
                        layerId: layer.id,
                        originX: e.clientX,
                        initStart: startTime,
                        initEnd: endTime,
                      });
                    }}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`group absolute top-1 bottom-1 rounded-md border transition-colors flex items-center justify-between cursor-grab active:cursor-grabbing ${colorClasses} ${
                      layer.visible ? '' : 'opacity-45 border-dashed'
                    }`}
                  >
                    <button
                      type="button"
                      data-seg-control="true"
                      title={t.duplicateSegment}
                      aria-label={t.duplicateSegment}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateMediaOverlay(layer.id);
                      }}
                      className="absolute -top-2 left-1/2 -translate-x-1/2 w-[17px] h-[17px] rounded-[4px] bg-[#F7F5F0] hover:bg-[#EFECE6] text-[#1A1C20] border-[#D3CDC1] dark:bg-[#F1F5F9] dark:hover:bg-[#E2E8F0] dark:text-[#0F172A] border dark:border-[#0B0D12]/60 shadow-sm flex items-center justify-center opacity-0 group-hover:opacity-100 hover:scale-105 transition-all z-40 cursor-pointer"
                    >
                      <Copy className="w-2.5 h-2.5 pointer-events-none" />
                    </button>

                    <div
                      data-seg-control="true"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectMediaOverlay(layer.id);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragMode({
                          type: 'resize-media-left',
                          layerId: layer.id,
                          originX: e.clientX,
                          initStart: startTime,
                          initEnd: endTime,
                          initSourceOffset: Math.max(0, layer.sourceOffset ?? 0),
                        });
                      }}
                      className="absolute -left-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-30 flex items-center justify-center group/edge"
                    >
                      <span className="w-[2.5px] h-[72%] rounded-full bg-transparent group-hover/edge:bg-[#4F6EF7] dark:group-hover/edge:bg-white transition-colors pointer-events-none" />
                    </div>

                    <div
                      data-seg-control="true"
                      className="flex items-center gap-1 px-1.5 min-w-0 flex-1 justify-center pointer-events-none overflow-hidden"
                    >
                      {layer.kind === 'webcam' ? (
                        <Camera className="w-3 h-3 text-[#047857] dark:text-[#34D399] shrink-0" />
                      ) : layer.kind === 'image' ? (
                        <ImageIcon className="w-3 h-3 text-[#BE185D] dark:text-[#F472B6] shrink-0" />
                      ) : (
                        <Video className="w-3 h-3 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
                      )}
                      <span className="text-[10px] font-medium font-mono-tabular text-[#1A1C20] dark:text-[#F1F3F8] truncate">
                        {layer.name} · {(endTime - startTime).toFixed(1)}s
                      </span>
                    </div>

                    {isSelected && (
                      <div className="flex items-center gap-0.5 shrink-0 z-20">
                        <button
                          type="button"
                          data-seg-control="true"
                          disabled={!canSplitThis}
                          title={canSplitThis ? t.splitMediaOverlayBtn : t.splitMediaDisabledHint}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSplitMediaOverlay(layer.id);
                          }}
                          className="p-0.5 text-[#333740] hover:text-[#E11D48] dark:text-[#CBD5E1] dark:hover:text-[#F43F5E] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Scissors className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          data-seg-control="true"
                          title={t.deleteSegment}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteMediaOverlay(layer.id);
                          }}
                          className="p-0.5 text-[#333740] hover:text-[#B91C1C] dark:text-[#CBD5E1] dark:hover:text-[#F87171] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    <div
                      data-seg-control="true"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectMediaOverlay(layer.id);
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragMode({
                          type: 'resize-media-right',
                          layerId: layer.id,
                          originX: e.clientX,
                          initStart: startTime,
                          initEnd: endTime,
                        });
                      }}
                      className="absolute -right-[6px] top-0 bottom-0 w-[12px] cursor-ew-resize z-30 flex items-center justify-center group/edge"
                    >
                      <span className="w-[2.5px] h-[72%] rounded-full bg-transparent group-hover/edge:bg-[#4F6EF7] dark:group-hover/edge:bg-white transition-colors pointer-events-none" />
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

          {/* Playhead Needle (directly grabbable across ruler & track) */}
          <div
            style={{ left: `${playheadPct}%` }}
            className="absolute top-0 bottom-0 w-0.5 bg-[#F43F5E] pointer-events-none z-30"
          >
            <div
              data-seg-control="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                startScrub(e);
              }}
              className="pointer-events-auto absolute top-0 -left-[7px] w-4 h-5 flex justify-center cursor-ew-resize z-40"
            >
              <div className="w-2.5 h-2.5 bg-[#F43F5E] rounded-b-sm shadow-sm" />
            </div>
            <div
              data-seg-control="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                startScrub(e);
              }}
              className="pointer-events-auto absolute top-5 bottom-0 -left-[5px] w-3 cursor-ew-resize"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
