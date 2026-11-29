import React, { useRef, useState } from 'react';
import {
  Trash2,
  Undo2,
  Redo2,
  Save,
  Scissors,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  OverlayEffectSegment,
  VideoClipSegment,
  ZoomSegment,
} from '../types/studio';
import { buildEditedClipSpans } from '../utils/timelineClips';

interface TimelineEditorProps {
  t: Translations;
  duration: number;
  maxSourceDuration: number;
  currentTime: number;
  clipSegments: VideoClipSegment[];
  selectedClipId: string | null;
  zoomSegments: ZoomSegment[];
  selectedSegmentId: string | null;
  overlaySegments: OverlayEffectSegment[];
  selectedOverlayId: string | null;
  canSplitAtPlayhead: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenSaveProject: () => void;
  onSeek: (time: number) => void;
  onSelectClip: (id: string | null) => void;
  onSplitAtPlayhead: () => void;
  onTrimClip: (clipId: string, edge: 'left' | 'right', nextSourceBoundary: number) => void;
  onDeleteClip: (clipId: string) => void;
  onSelectSegment: (id: string | null) => void;
  onUpdateSegment: (id: string, patch: Partial<ZoomSegment>) => void;
  onAddZoom: () => void;
  onDeleteSegment: (id: string) => void;
  onAddSpotlight: () => void;
  onAddBlur: () => void;
  onSelectOverlay: (id: string | null) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayEffectSegment>) => void;
  onDeleteOverlay: (id: string) => void;
}

type DragMode =
  | { type: 'scrub' }
  | { type: 'move-zoom'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'resize-zoom-left'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'resize-zoom-right'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'move-overlay'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'resize-overlay-left'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'resize-overlay-right'; segId: string; originX: number; initStart: number; initEnd: number }
  | { type: 'trim-clip-left'; clipId: string; originX: number; initSourceStart: number }
  | { type: 'trim-clip-right'; clipId: string; originX: number; initSourceEnd: number };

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
  zoomSegments,
  selectedSegmentId,
  overlaySegments,
  selectedOverlayId,
  canSplitAtPlayhead,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenSaveProject,
  onSeek,
  onSelectClip,
  onSplitAtPlayhead,
  onTrimClip,
  onDeleteClip,
  onSelectSegment,
  onUpdateSegment,
  onAddZoom,
  onDeleteSegment,
  onAddSpotlight,
  onAddBlur,
  onSelectOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragMode, setDragMode] = useState<DragMode | null>(null);
  const [timelineZoom, setTimelineZoom] = useState<number>(1);

  const safeDuration = Math.max(0.5, duration);
  const clipSpans = buildEditedClipSpans(clipSegments);
  const sortedZooms = [...zoomSegments].sort((a, b) => a.startTime - b.startTime);
  const spotlights = overlaySegments
    .filter((s) => s.kind === 'spotlight')
    .sort((a, b) => a.startTime - b.startTime);
  const blurs = overlaySegments
    .filter((s) => s.kind === 'blur')
    .sort((a, b) => a.startTime - b.startTime);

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

  const handlePointerDownTrack = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).dataset.segControl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragMode({ type: 'scrub' });
    onSeek(clientXToTime(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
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
    }
  };

  const handlePointerUp = () => {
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
      <div className="relative h-8 w-full border-t border-[#141923]">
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
              className={`absolute top-1 bottom-1 rounded-md border transition-colors flex items-center justify-between overflow-hidden cursor-grab active:cursor-grabbing ${
                isSpotlight
                  ? isSelected
                    ? 'bg-[#F59E0B]/30 border-[#F59E0B] ring-1 ring-[#F59E0B]/60 z-10'
                    : 'bg-[#2C2415] hover:bg-[#3A2E19] border-[#664D1E]'
                  : isSelected
                  ? 'bg-[#06B6D4]/30 border-[#06B6D4] ring-1 ring-[#06B6D4]/60 z-10'
                  : 'bg-[#122831] hover:bg-[#17333F] border-[#1F4D5E]'
              }`}
            >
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
                className="w-2 h-full cursor-ew-resize hover:bg-white/25 shrink-0 z-20"
              />
              <div
                data-seg-control="true"
                className="flex items-center gap-1 px-1.5 min-w-0 flex-1 justify-center pointer-events-none"
              >
                {isSpotlight ? (
                  <SpotlightLampIcon className="w-3 h-3 text-[#FBBF24] shrink-0" />
                ) : (
                  <BlurGridIcon className="w-3 h-3 text-[#22D3EE] shrink-0" />
                )}
                <span className="text-[10px] font-medium font-mono-tabular text-[#F1F3F8] truncate">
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
                  className="p-0.5 text-[#CBD5E1] hover:text-[#F87171] z-20 shrink-0 cursor-pointer"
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
                className="w-2 h-full cursor-ew-resize hover:bg-white/25 shrink-0 z-20"
              />
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <section className="border-t border-[#222733] bg-[#0E1118] px-4 py-3 shrink-0 select-none">
      {/* Timeline Header & Tool Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold text-[#E2E8F0]">{t.timelineTitle}</h3>
            <span className="text-xs text-[#7E889F]">·</span>
            <span className="text-xs text-[#7E889F] font-mono-tabular">
              {sortedZooms.length} {t.zoomTrackLabel}
            </span>
            {spotlights.length > 0 && (
              <>
                <span className="text-xs text-[#7E889F]">·</span>
                <span className="text-xs text-[#FBBF24] font-mono-tabular">
                  {spotlights.length} {t.spotlightTrackLabel}
                </span>
              </>
            )}
            {blurs.length > 0 && (
              <>
                <span className="text-xs text-[#7E889F]">·</span>
                <span className="text-xs text-[#22D3EE] font-mono-tabular">
                  {blurs.length} {t.blurTrackLabel}
                </span>
              </>
            )}
          </div>

          {/* Timeline Zoom In / Out Control */}
          <div
            title={t.timelineZoomLabel}
            className="flex items-center gap-1.5 bg-[#141822] border border-[#252C3D] rounded-lg px-2 py-1"
          >
            <button
              type="button"
              onClick={() => handleChangeTimelineZoom(timelineZoom - 0.5)}
              disabled={timelineZoom <= 1}
              aria-label="Zoom out timeline"
              className="text-[#98A2B8] hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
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
              className="text-[#98A2B8] hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleChangeTimelineZoom(1)}
              className="text-[10px] font-mono-tabular text-[#CBD5E1] hover:text-white min-w-[2.1rem] text-center cursor-pointer"
            >
              {timelineZoom.toFixed(1)}x
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* History & Save */}
          <div className="flex items-center gap-1 border-e border-[#222733] pe-2">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title={t.undoBtn}
              aria-label={t.undoBtn}
              className="p-1.5 rounded-md text-[#CBD5E1] hover:text-white bg-[#161B26] hover:bg-[#1F2636] border border-[#252C3D] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title={t.redoBtn}
              aria-label={t.redoBtn}
              className="p-1.5 rounded-md text-[#CBD5E1] hover:text-white bg-[#161B26] hover:bg-[#1F2636] border border-[#252C3D] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenSaveProject}
              title={t.navSaveProject}
              aria-label={t.navSaveProject}
              className="p-1.5 rounded-md text-[#CBD5E1] hover:text-white bg-[#161B26] hover:bg-[#1F2636] border border-[#252C3D] transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[#4F6EF7]" />
            </button>
          </div>

          {/* Cut / Spotlight / Blur Action Group */}
          <div className="flex items-center gap-1 bg-[#141822] border border-[#252C3D] rounded-lg p-0.5">
            <button
              type="button"
              onClick={onSplitAtPlayhead}
              disabled={!canSplitAtPlayhead}
              title={canSplitAtPlayhead ? t.splitClipBtn : t.splitClipDisabledHint}
              aria-label={t.splitClipBtn}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#CBD5E1] hover:text-white hover:bg-[#1F2636] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 text-[#F43F5E]" />
              <span>{t.splitClipBtn}</span>
            </button>

            <button
              type="button"
              onClick={onAddSpotlight}
              title={t.addSpotlightBtn}
              aria-label={t.addSpotlightBtn}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#CBD5E1] hover:text-white hover:bg-[#1F2636] transition-colors cursor-pointer"
            >
              <SpotlightLampIcon className="w-3.5 h-3.5 text-[#FBBF24]" />
              <span>{t.addSpotlightBtn}</span>
            </button>

            <button
              type="button"
              onClick={onAddBlur}
              title={t.addBlurBtn}
              aria-label={t.addBlurBtn}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#CBD5E1] hover:text-white hover:bg-[#1F2636] transition-colors cursor-pointer"
            >
              <BlurGridIcon className="w-3.5 h-3.5 text-[#22D3EE]" />
              <span>{t.addBlurBtn}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onAddZoom}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-md transition-colors cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
            <span>{t.addZoomHere}</span>
          </button>
        </div>
      </div>

      {/* Horizontal NLE Track Scroller (always LTR so time progresses left-to-right) */}
      <div
        ref={scrollContainerRef}
        dir="ltr"
        className="w-full overflow-x-auto bg-[#090B10] border border-[#222733] rounded-lg"
      >
        <div
          ref={trackRef}
          onPointerDown={handlePointerDownTrack}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{ width: `${timelineZoom * 100}%`, minWidth: '100%' }}
          className="relative pt-5 pb-1.5 px-0 cursor-pointer overflow-hidden"
        >
          {/* Time Ruler */}
          <div className="absolute top-0 inset-x-0 h-5 border-b border-[#1A1F2B] pointer-events-none">
            {ticks.map((sec) => {
              const left = (sec / safeDuration) * 100;
              return (
                <div
                  key={sec}
                  style={{ left: `${left}%` }}
                  className="absolute top-0 bottom-0 flex flex-col justify-between"
                >
                  <span className="text-[10px] font-mono-tabular text-[#6B748A] pl-1 leading-none pt-1">
                    {sec}s
                  </span>
                  <span className="w-px h-1.5 bg-[#252B3B]" />
                </div>
              );
            })}
          </div>

          {/* Video Clips Track (Cut / Trim / Delete) */}
          <div className="relative h-8 w-full border-b border-[#141923]">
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
                  }}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-1 bottom-1 rounded-md border flex items-center justify-between overflow-hidden transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#26324B] border-[#60A5FA] ring-1 ring-[#60A5FA]/50 z-10'
                      : 'bg-[#151B28] hover:bg-[#1B2233] border-[#263044]'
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
                    className="w-2 h-full cursor-ew-resize hover:bg-white/25 shrink-0 z-20"
                  />
                  <div
                    data-seg-control="true"
                    className="flex items-center gap-1.5 px-1.5 min-w-0 flex-1 justify-center pointer-events-none"
                  >
                    <span className="text-[10px] font-mono-tabular text-[#CBD5E1] truncate">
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
                      className="p-0.5 text-[#FCA5A5] hover:text-[#F87171] z-20 shrink-0 cursor-pointer"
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
                    className="w-2 h-full cursor-ew-resize hover:bg-white/25 shrink-0 z-20"
                  />
                </div>
              );
            })}
          </div>

          {/* Zoom Segment Track */}
          <div className="relative h-11 w-full">
            {sortedZooms.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center px-4 text-center pointer-events-none">
                <span className="text-xs text-[#6B748A]">{t.noZoomSegmentsHint}</span>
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
                  className={`absolute top-1.5 bottom-1.5 rounded-md border transition-colors flex items-center justify-between overflow-hidden group cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'bg-[#4F6EF7]/30 border-[#4F6EF7] ring-1 ring-[#4F6EF7]/60 z-10'
                      : 'bg-[#1D2538] hover:bg-[#242E45] border-[#313D59]'
                  }`}
                >
                  <div
                    data-seg-control="true"
                    style={{ width: `${rampPct}%` }}
                    className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-[#4F6EF7]/10 to-transparent pointer-events-none border-r border-white/10"
                  />
                  <div
                    data-seg-control="true"
                    style={{ width: `${rampPct}%` }}
                    className="absolute right-0 top-0 bottom-0 bg-gradient-to-l from-[#4F6EF7]/10 to-transparent pointer-events-none border-l border-white/10"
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
                    className="w-2 h-full cursor-ew-resize hover:bg-white/25 shrink-0 z-20"
                  />

                  <div
                    data-seg-control="true"
                    className="flex items-center gap-1.5 px-1.5 min-w-0 flex-1 justify-center pointer-events-none"
                  >
                    <span className="text-[11px] font-medium font-mono-tabular text-[#F1F3F8] truncate">
                      {t.segmentLabel(idx + 1, seg.scale.toFixed(2))}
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
                        onDeleteSegment(seg.id);
                      }}
                      className="p-1 text-[#CBD5E1] hover:text-[#F87171] z-20 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}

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
                    className="w-2 h-full cursor-ew-resize hover:bg-white/25 shrink-0 z-20"
                  />
                </div>
              );
            })}
          </div>

          {/* Spotlight Track */}
          {spotlights.length > 0 && renderOverlayTrack(spotlights, 'spotlight')}

          {/* Blur Track */}
          {blurs.length > 0 && renderOverlayTrack(blurs, 'blur')}

          {/* Playhead Needle */}
          <div
            style={{ left: `${playheadPct}%` }}
            className="absolute top-0 bottom-0 w-0.5 bg-[#F43F5E] pointer-events-none z-30"
          >
            <div className="w-2.5 h-2.5 -ml-[4px] bg-[#F43F5E] rounded-b-sm" />
          </div>
        </div>
      </div>
    </section>
  );
};
