import React, { useRef } from 'react';
import {
  ZoomIn,
  Frame,
  Palette,
  MousePointer,
  Crosshair,
  Copy,
  Trash2,
  Upload,
  MousePointerClick,
  Box,
  Volume2,
  Sparkles,
  Circle,
  Square,
  RectangleHorizontal,
  Play,
  Square as StopIcon,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  AspectRatioPreset,
  BackgroundConfig,
  BlurTargetMode,
  CursorConfig,
  EasingType,
  FrameConfig,
  InspectorTab,
  Language,
  OverlayEffectSegment,
  OverlayShapeType,
  WhooshSoundType,
  Zoom3DPreset,
  ZoomSegment,
} from '../types/studio';
import { CursorStudioPanel } from './CursorStudioPanel';
import { ZOOM_3D_PRESET_DEFAULTS } from '../utils/easing';
import { GRADIENT_PRESETS, SOLID_COLOR_SWATCHES } from '../utils/presets';
import { playWhooshSoundEffect } from '../utils/whooshSound';

interface InspectorSidebarProps {
  t: Translations;
  lang: Language;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  duration: number;
  currentTime: number;
  sourceWidth: number;
  sourceHeight: number;
  selectedSegment: ZoomSegment | null;
  zoomSegmentsCount: number;
  isPickingFocus: boolean;
  onTogglePickFocus: () => void;
  onSeek: (time: number) => void;
  onUpdateSegment: (id: string, patch: Partial<ZoomSegment>) => void;
  onDuplicateSegment: (id: string) => void;
  onDeleteSegment: (id: string) => void;
  onAddZoom: () => void;
  onApplyWhooshToAll: (whooshSound: WhooshSoundType, whooshVolume: number) => void;
  frame: FrameConfig;
  onUpdateFrame: (patch: Partial<FrameConfig>) => void;
  background: BackgroundConfig;
  onUpdateBackground: (patch: Partial<BackgroundConfig>) => void;
  onUploadBgImage: (file: File) => void;
  cursor: CursorConfig;
  onUpdateCursor: (patch: Partial<CursorConfig>) => void;
  cursorTrackCount: number;
  isTracingCursor: boolean;
  onStartAutoTraceCursor: (speed?: number) => void;
  onToggleTraceCursor: () => void;
  onClearCursorTrack: () => void;
  selectedOverlay: OverlayEffectSegment | null;
  onUpdateOverlay: (id: string, patch: Partial<OverlayEffectSegment>) => void;
  onDuplicateOverlay: (id: string) => void;
  onDeleteOverlay: (id: string) => void;
  onAddSpotlight: () => void;
  onAddBlur: () => void;
}

const NumericTimeInput: React.FC<{
  value: number;
  min: number;
  max: number;
  onChange: (val: number) => void;
}> = ({ value, min, max, onChange }) => {
  const [draft, setDraft] = React.useState(value.toFixed(2));
  const [focused, setFocused] = React.useState(false);

  React.useEffect(() => {
    if (!focused) {
      setDraft(value.toFixed(2));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const parsed = parseFloat(raw.replace(',', '.'));
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      const fixed = Number(clamped.toFixed(2));
      onChange(fixed);
      setDraft(fixed.toFixed(2));
    } else {
      setDraft(value.toFixed(2));
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      dir="ltr"
      lang="en"
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        const parsed = parseFloat(next.replace(',', '.'));
        if (Number.isFinite(parsed)) {
          const clamped = Math.max(min, Math.min(max, parsed));
          onChange(Number(clamped.toFixed(2)));
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const delta = e.key === 'ArrowUp' ? 0.1 : -0.1;
          const clamped = Math.max(min, Math.min(max, value + delta));
          const fixed = Number(clamped.toFixed(2));
          onChange(fixed);
          setDraft(fixed.toFixed(2));
        } else if (e.key === 'Enter') {
          commit(draft);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-[#141822] border border-[#252B3B] rounded-lg text-[#F1F3F8] focus:outline-none focus:border-[#4F6EF7]"
    />
  );
};

export const InspectorSidebar: React.FC<InspectorSidebarProps> = ({
  t,
  lang,
  activeTab,
  onChangeTab,
  duration,
  currentTime,
  sourceWidth,
  sourceHeight,
  selectedSegment,
  zoomSegmentsCount,
  isPickingFocus,
  onTogglePickFocus,
  onSeek,
  onUpdateSegment,
  onDuplicateSegment,
  onDeleteSegment,
  onAddZoom,
  onApplyWhooshToAll,
  frame,
  onUpdateFrame,
  background,
  onUpdateBackground,
  onUploadBgImage,
  cursor,
  onUpdateCursor,
  cursorTrackCount,
  isTracingCursor,
  onStartAutoTraceCursor,
  onToggleTraceCursor,
  onClearCursorTrack,
  selectedOverlay,
  onUpdateOverlay,
  onDuplicateOverlay,
  onDeleteOverlay,
  onAddSpotlight,
  onAddBlur,
}) => {
  const bgFileRef = useRef<HTMLInputElement | null>(null);

  const ensureSegmentPreviewVisible = (seg: { startTime: number; endTime: number }) => {
    if (currentTime < seg.startTime || currentTime > seg.endTime) {
      const mid = seg.startTime + (seg.endTime - seg.startTime) * 0.5;
      onSeek(Number(mid.toFixed(2)));
    }
  };

  const handleSwitchOverlayShape = (seg: OverlayEffectSegment, nextShape: OverlayShapeType) => {
    ensureSegmentPreviewVisible(seg);
    if (seg.shape === nextShape) return;
    const minSide = Math.min(sourceWidth, sourceHeight);
    if (seg.shape !== 'rectangle' && nextShape === 'rectangle') {
      const nextW = Math.max(0.015, Math.min(0.95, (seg.width * minSide) / Math.max(1, sourceWidth)));
      const nextH = Math.max(0.015, Math.min(0.95, (seg.width * minSide) / Math.max(1, sourceHeight)));
      onUpdateOverlay(seg.id, {
        shape: nextShape,
        width: Number(nextW.toFixed(4)),
        height: Number(nextH.toFixed(4)),
      });
    } else if (seg.shape === 'rectangle' && nextShape !== 'rectangle') {
      const curPxW = seg.width * sourceWidth;
      const curPxH = seg.height * sourceHeight;
      const avgNorm = Math.max(0.015, Math.min(0.95, ((curPxW + curPxH) * 0.5) / Math.max(1, minSide)));
      onUpdateOverlay(seg.id, {
        shape: nextShape,
        width: Number(avgNorm.toFixed(4)),
        height: Number(avgNorm.toFixed(4)),
      });
    } else {
      onUpdateOverlay(seg.id, { shape: nextShape });
    }
  };

  const tabs: { id: InspectorTab; label: string; icon: React.ReactNode }[] = [
    { id: 'zoom', label: t.tabZoom, icon: <ZoomIn className="w-3.5 h-3.5" /> },
    { id: 'effects', label: t.tabEffects, icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'frame', label: t.tabFrame, icon: <Frame className="w-3.5 h-3.5" /> },
    { id: 'background', label: t.tabBackground, icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'cursor', label: t.tabCursor, icon: <MousePointer className="w-3.5 h-3.5" /> },
  ];

  const aspectRatios: { id: AspectRatioPreset; label: string }[] = [
    { id: '16:9', label: '16:9' },
    { id: '9:16', label: '9:16' },
    { id: '1:1', label: '1:1' },
    { id: '4:3', label: '4:3' },
    { id: 'auto', label: t.aspectAuto },
  ];

  const easings: { id: EasingType; label: string }[] = [
    { id: 'cubic', label: t.easingCubic },
    { id: 'expo', label: t.easingExpo },
    { id: 'spring', label: t.easingSpring },
    { id: 'linear', label: t.easingLinear },
  ];

  return (
    <aside className="w-full lg:w-[340px] border-t lg:border-t-0 lg:border-s border-[#222733] bg-[#0E1118] flex flex-col shrink-0 min-h-0">
      {/* Tab Bar */}
      <div className="grid grid-cols-5 border-b border-[#222733] p-1.5 gap-1 bg-[#0B0D12] shrink-0">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#1B202C] text-[#F1F3F8]'
                  : 'text-[#7E889F] hover:text-[#CBD5E1] hover:bg-[#131720]'
              }`}
            >
              {tab.icon}
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {activeTab === 'zoom' && (
          <>
            {!selectedSegment ? (
              <div className="py-6 text-center space-y-4">
                <div className="w-10 h-10 rounded-lg bg-[#161B26] border border-[#252B3B] flex items-center justify-center mx-auto text-[#7E889F]">
                  <ZoomIn className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-sm font-semibold text-[#F1F3F8]">
                    {t.noSegmentSelectedTitle}
                  </h4>
                  <p className="text-xs text-[#7E889F] leading-relaxed">
                    {t.noSegmentSelectedBody}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAddZoom}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-lg transition-colors cursor-pointer"
                >
                  {t.addZoomHere}
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Zoom Scale */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#CBD5E1]">{t.zoomScaleLabel}</span>
                    <span className="font-mono-tabular text-[#4F6EF7] font-semibold">
                      {selectedSegment.scale.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.15}
                    max={3.5}
                    step={0.05}
                    dir="ltr"
                    value={selectedSegment.scale}
                    onChange={(e) =>
                      onUpdateSegment(selectedSegment.id, { scale: parseFloat(e.target.value) })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                {/* Timing Start / End */}
                <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#1D2230]">
                  <label className="space-y-1.5">
                    <span className="block text-xs text-[#98A2B8]">{t.startTimeLabel}</span>
                    <NumericTimeInput
                      min={0}
                      max={Math.max(0, selectedSegment.endTime - 0.4)}
                      value={selectedSegment.startTime}
                      onChange={(val) =>
                        onUpdateSegment(selectedSegment.id, { startTime: val })
                      }
                    />
                  </label>

                  <label className="space-y-1.5">
                    <span className="block text-xs text-[#98A2B8]">{t.endTimeLabel}</span>
                    <NumericTimeInput
                      min={selectedSegment.startTime + 0.4}
                      max={duration}
                      value={selectedSegment.endTime}
                      onChange={(val) =>
                        onUpdateSegment(selectedSegment.id, { endTime: val })
                      }
                    />
                  </label>
                </div>

                {/* Transition Smoothness */}
                <div className="space-y-2 pt-4 border-t border-[#1D2230]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#CBD5E1]">{t.transitionLabel}</span>
                    <span className="font-mono-tabular text-[#98A2B8]">
                      {selectedSegment.transitionDuration.toFixed(2)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={1.5}
                    step={0.05}
                    dir="ltr"
                    value={selectedSegment.transitionDuration}
                    onChange={(e) =>
                      onUpdateSegment(selectedSegment.id, {
                        transitionDuration: parseFloat(e.target.value),
                      })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                {/* Easing Curve */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[#CBD5E1]">
                    {t.easingLabel}
                  </label>
                  <select
                    value={selectedSegment.easing}
                    onChange={(e) =>
                      onUpdateSegment(selectedSegment.id, { easing: e.target.value as EasingType })
                    }
                    className="w-full px-3 py-2 text-xs bg-[#141822] border border-[#252B3B] rounded-lg text-[#F1F3F8] focus:outline-none focus:border-[#4F6EF7] cursor-pointer"
                  >
                    {easings.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Zoom Whoosh Transition Sound */}
                {(() => {
                  const activeWhoosh: WhooshSoundType = selectedSegment.whooshSound || 'none';
                  const activeVolume = selectedSegment.whooshVolume ?? 0.65;
                  const segLen = Math.max(0.1, selectedSegment.endTime - selectedSegment.startTime);
                  const effectiveRamp = Math.min(selectedSegment.transitionDuration, segLen * 0.45);
                  const whooshOptions: { id: WhooshSoundType; label: string }[] = [
                    { id: 'none', label: t.whooshNone },
                    { id: 'soft', label: t.whooshSoft },
                    { id: 'cinematic', label: t.whooshCinematic },
                    { id: 'modern', label: t.whooshModern },
                  ];

                  return (
                    <div className="space-y-2.5 pt-4 border-t border-[#1D2230]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1]">
                          <Volume2 className="w-3.5 h-3.5 text-[#4F6EF7]" />
                          <span>{t.whooshSoundLabel}</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          {activeWhoosh !== 'none' && (
                            <button
                              type="button"
                              onClick={() =>
                                playWhooshSoundEffect({
                                  type: activeWhoosh,
                                  direction: 'in',
                                  durationSec: effectiveRamp,
                                  volume: activeVolume,
                                })
                              }
                              className="text-[11px] text-[#4F6EF7] hover:text-[#7A93FA] transition-colors cursor-pointer"
                            >
                              {t.whooshPreviewBtn}
                            </button>
                          )}
                          {zoomSegmentsCount > 1 && (
                            <button
                              type="button"
                              onClick={() => onApplyWhooshToAll(activeWhoosh, activeVolume)}
                              className="text-[11px] text-[#7E889F] hover:text-[#F1F3F8] transition-colors cursor-pointer"
                            >
                              {t.whooshApplyAllBtn}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1 p-1 bg-[#0B0D12] border border-[#222733] rounded-lg">
                        {whooshOptions.map((opt) => {
                          const selected = activeWhoosh === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                onUpdateSegment(selectedSegment.id, {
                                  whooshSound: opt.id,
                                  whooshVolume: activeVolume,
                                });
                                if (opt.id !== 'none') {
                                  playWhooshSoundEffect({
                                    type: opt.id,
                                    direction: 'in',
                                    durationSec: effectiveRamp,
                                    volume: activeVolume,
                                  });
                                }
                              }}
                              className={`py-1.5 px-1 text-[11px] rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                                selected
                                  ? opt.id === 'none'
                                    ? 'bg-[#1B202C] text-[#F1F3F8] font-medium'
                                    : 'bg-[#4F6EF7] text-white font-semibold'
                                  : 'text-[#7E889F] hover:text-[#CBD5E1]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {activeWhoosh !== 'none' && (
                        <div className="space-y-1 pt-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#98A2B8]">{t.whooshVolumeLabel}</span>
                            <span className="font-mono-tabular text-[#CBD5E1]">
                              {Math.round(activeVolume * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.15}
                            max={1.0}
                            step={0.05}
                            dir="ltr"
                            value={activeVolume}
                            onChange={(e) =>
                              onUpdateSegment(selectedSegment.id, {
                                whooshVolume: parseFloat(e.target.value),
                              })
                            }
                            className="studio-slider w-full"
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Focal Coordinates */}
                <div className="space-y-3 pt-4 border-t border-[#1D2230]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#CBD5E1]">
                      {t.focusPositionLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSegment(selectedSegment.id, {
                          focusX: 0.5,
                          focusY: 0.5,
                          followCursor: false,
                        })
                      }
                      className="text-[11px] text-[#7E889F] hover:text-[#F1F3F8] transition-colors cursor-pointer"
                    >
                      {t.focusResetCenter}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={onTogglePickFocus}
                    className={`w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      isPickingFocus
                        ? 'bg-[#4F6EF7] text-white border-[#4F6EF7]'
                        : 'bg-[#161B26] hover:bg-[#1E2534] text-[#E2E8F0] border-[#262E40]'
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>{t.pickOnCanvasBtn}</span>
                  </button>

                  {/* Interactive 2D Focus Pad */}
                  <div
                    dir="ltr"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      const rect = e.currentTarget.getBoundingClientRect();
                      const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / Math.max(1, rect.width)));
                      const ny = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / Math.max(1, rect.height)));
                      onUpdateSegment(selectedSegment.id, {
                        focusX: Number(nx.toFixed(3)),
                        focusY: Number(ny.toFixed(3)),
                        followCursor: false,
                      });
                    }}
                    onPointerMove={(e) => {
                      if (e.buttons !== 1) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / Math.max(1, rect.width)));
                      const ny = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / Math.max(1, rect.height)));
                      onUpdateSegment(selectedSegment.id, {
                        focusX: Number(nx.toFixed(3)),
                        focusY: Number(ny.toFixed(3)),
                        followCursor: false,
                      });
                    }}
                    className="relative aspect-video w-full rounded-lg bg-[#090B10] border border-[#252B3B] overflow-hidden cursor-crosshair select-none touch-none"
                  >
                    {/* Subtle alignment grid */}
                    <div className="absolute inset-0 pointer-events-none">
                      <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#1E2432]" />
                      <div className="absolute top-1/2 left-0 right-0 h-px bg-[#1E2432]" />
                    </div>

                    {/* Zoom viewport preview box */}
                    {(() => {
                      const isAutoFollowing =
                        cursorTrackCount > 0 && selectedSegment.followCursor !== false;
                      const boxW = 100 / selectedSegment.scale;
                      const boxH = 100 / selectedSegment.scale;
                      const boxLeft = Math.max(0, Math.min(100 - boxW, selectedSegment.focusX * 100 - boxW / 2));
                      const boxTop = Math.max(0, Math.min(100 - boxH, selectedSegment.focusY * 100 - boxH / 2));
                      return (
                        <>
                          <div
                            style={{
                              left: `${boxLeft}%`,
                              top: `${boxTop}%`,
                              width: `${boxW}%`,
                              height: `${boxH}%`,
                            }}
                            className={`absolute border border-[#4F6EF7]/60 bg-[#4F6EF7]/12 rounded-sm pointer-events-none transition-opacity ${
                              isAutoFollowing ? 'opacity-35' : 'opacity-100'
                            }`}
                          />
                          {isAutoFollowing && (
                            <div className="absolute inset-0 flex items-center justify-center bg-[#090B10]/45 pointer-events-none px-2">
                              <span className="text-[10px] font-medium text-[#CBD5E1] bg-[#141822]/90 border border-[#2A3142] rounded px-2 py-0.5 text-center">
                                {t.focusFollowingCursorHint}
                              </span>
                            </div>
                          )}
                        </>
                      );
                    })()}

                    {/* Draggable focal marker */}
                    <div
                      style={{
                        left: `${selectedSegment.focusX * 100}%`,
                        top: `${selectedSegment.focusY * 100}%`,
                      }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-[#4F6EF7] border-2 border-white shadow-md pointer-events-none transition-opacity ${
                        cursorTrackCount > 0 && selectedSegment.followCursor !== false
                          ? 'opacity-35'
                          : 'opacity-100'
                      }`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-mono-tabular text-[#98A2B8]">
                        <span>X</span>
                        <span>{Math.round(selectedSegment.focusX * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.02}
                        max={0.98}
                        step={0.01}
                        dir="ltr"
                        value={selectedSegment.focusX}
                        onChange={(e) =>
                          onUpdateSegment(selectedSegment.id, {
                            focusX: parseFloat(e.target.value),
                            followCursor: false,
                          })
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-mono-tabular text-[#98A2B8]">
                        <span>Y</span>
                        <span>{Math.round(selectedSegment.focusY * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.02}
                        max={0.98}
                        step={0.01}
                        dir="ltr"
                        value={selectedSegment.focusY}
                        onChange={(e) =>
                          onUpdateSegment(selectedSegment.id, {
                            focusY: parseFloat(e.target.value),
                            followCursor: false,
                          })
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                  </div>

                  <label className="flex items-center justify-between pt-2 cursor-pointer">
                    <span className="text-xs text-[#CBD5E1]">{t.followCursorInZoomLabel}</span>
                    <input
                      type="checkbox"
                      checked={selectedSegment.followCursor !== false}
                      onChange={(e) =>
                        onUpdateSegment(selectedSegment.id, { followCursor: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-[#363E52] bg-[#0B0D12] text-[#4F6EF7]"
                    />
                  </label>
                </div>

                {/* 3D Perspective Motion Controls */}
                {(() => {
                  const activePreset: Zoom3DPreset = selectedSegment.threeDPreset || 'flat';
                  const presetDefaults = ZOOM_3D_PRESET_DEFAULTS[activePreset];
                  const valRx = selectedSegment.rotateX ?? presetDefaults.rotateX;
                  const valRy = selectedSegment.rotateY ?? presetDefaults.rotateY;
                  const valRz = selectedSegment.rotateZ ?? presetDefaults.rotateZ;
                  const valDepth = selectedSegment.perspective ?? presetDefaults.perspective;

                  const presetItems: { id: Zoom3DPreset; label: string }[] = [
                    { id: 'flat', label: t.threeDPresetFlat },
                    { id: 'dynamic-mouse', label: t.threeDPresetDynamic },
                    { id: 'tilt-left', label: t.threeDPresetTiltLeft },
                    { id: 'tilt-right', label: t.threeDPresetTiltRight },
                    { id: 'tilt-up', label: t.threeDPresetTiltUp },
                    { id: 'tilt-down', label: t.threeDPresetTiltDown },
                    { id: 'cinematic-sweep', label: t.threeDPresetSweep },
                    { id: 'custom', label: t.threeDPresetCustom },
                  ];

                  return (
                    <div className="space-y-3 pt-4 border-t border-[#1D2230]">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1]">
                          <Box className="w-3.5 h-3.5 text-[#4F6EF7]" />
                          <span>{t.threeDMotionLabel}</span>
                        </div>
                        {activePreset !== 'flat' && (
                          <button
                            type="button"
                            onClick={() => {
                              ensureSegmentPreviewVisible(selectedSegment);
                              onUpdateSegment(selectedSegment.id, {
                                threeDPreset: 'flat',
                                rotateX: 0,
                                rotateY: 0,
                                rotateZ: 0,
                                perspective: 0.6,
                                cardScale: 1,
                                cardOffsetX: 0,
                                cardOffsetY: 0,
                              });
                            }}
                            className="text-[11px] text-[#7E889F] hover:text-[#F1F3F8] transition-colors cursor-pointer"
                          >
                            {t.threeDResetFlat}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        {presetItems.map((item) => {
                          const isSelected = activePreset === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                const def = ZOOM_3D_PRESET_DEFAULTS[item.id];
                                ensureSegmentPreviewVisible(selectedSegment);
                                onUpdateSegment(selectedSegment.id, {
                                  threeDPreset: item.id,
                                  rotateX: def.rotateX,
                                  rotateY: def.rotateY,
                                  rotateZ: def.rotateZ,
                                  perspective: def.perspective,
                                });
                              }}
                              className={`px-2.5 py-2 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap truncate ${
                                isSelected
                                  ? 'bg-[#4F6EF7]/18 border-[#4F6EF7] text-[#F1F3F8]'
                                  : 'bg-[#141822] border-[#252B3B] text-[#98A2B8] hover:text-[#E2E8F0] hover:border-[#353E54]'
                              }`}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>

                      {activePreset !== 'flat' && (
                        <div className="space-y-3 pt-2 bg-[#0B0D12] border border-[#1E2330] rounded-lg p-3">
                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] text-[#98A2B8]">
                                <span>{t.threeDRotateXLabel}</span>
                                <span className="font-mono-tabular text-[#CBD5E1]">
                                  {Math.round(valRx)}°
                                </span>
                              </div>
                              <input
                                type="range"
                                min={-28}
                                max={28}
                                step={1}
                                dir="ltr"
                                value={valRx}
                                onChange={(e) => {
                                  ensureSegmentPreviewVisible(selectedSegment);
                                  const nextPreset =
                                    activePreset === 'dynamic-mouse' ||
                                    activePreset === 'cinematic-sweep'
                                      ? activePreset
                                      : 'custom';
                                  onUpdateSegment(selectedSegment.id, {
                                    threeDPreset: nextPreset,
                                    rotateX: parseFloat(e.target.value),
                                  });
                                }}
                                className="studio-slider w-full"
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] text-[#98A2B8]">
                                <span>{t.threeDRotateYLabel}</span>
                                <span className="font-mono-tabular text-[#CBD5E1]">
                                  {Math.round(valRy)}°
                                </span>
                              </div>
                              <input
                                type="range"
                                min={-32}
                                max={32}
                                step={1}
                                dir="ltr"
                                value={valRy}
                                onChange={(e) => {
                                  ensureSegmentPreviewVisible(selectedSegment);
                                  const nextPreset =
                                    activePreset === 'dynamic-mouse' ||
                                    activePreset === 'cinematic-sweep'
                                      ? activePreset
                                      : 'custom';
                                  onUpdateSegment(selectedSegment.id, {
                                    threeDPreset: nextPreset,
                                    rotateY: parseFloat(e.target.value),
                                  });
                                }}
                                className="studio-slider w-full"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] text-[#98A2B8]">
                                <span>{t.threeDRotateZLabel}</span>
                                <span className="font-mono-tabular text-[#CBD5E1]">
                                  {Math.round(valRz)}°
                                </span>
                              </div>
                              <input
                                type="range"
                                min={-15}
                                max={15}
                                step={0.5}
                                dir="ltr"
                                value={valRz}
                                onChange={(e) => {
                                  ensureSegmentPreviewVisible(selectedSegment);
                                  const nextPreset =
                                    activePreset === 'dynamic-mouse' ||
                                    activePreset === 'cinematic-sweep'
                                      ? activePreset
                                      : 'custom';
                                  onUpdateSegment(selectedSegment.id, {
                                    threeDPreset: nextPreset,
                                    rotateZ: parseFloat(e.target.value),
                                  });
                                }}
                                className="studio-slider w-full"
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] text-[#98A2B8]">
                                <span>{t.threeDPerspectiveLabel}</span>
                                <span className="font-mono-tabular text-[#CBD5E1]">
                                  {Math.round(valDepth * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.2}
                                max={1.0}
                                step={0.05}
                                dir="ltr"
                                value={valDepth}
                                onChange={(e) => {
                                  ensureSegmentPreviewVisible(selectedSegment);
                                  onUpdateSegment(selectedSegment.id, {
                                    perspective: parseFloat(e.target.value),
                                  });
                                }}
                                className="studio-slider w-full"
                              />
                            </div>
                          </div>

                          <div className="space-y-2.5 pt-2 border-t border-[#1A1F2D]">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] text-[#98A2B8]">
                                <span>{t.zoomCardScaleLabel}</span>
                                <span className="font-mono-tabular text-[#4F6EF7] font-semibold">
                                  {(selectedSegment.cardScale ?? 1).toFixed(2)}×
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.8}
                                max={2.5}
                                step={0.05}
                                dir="ltr"
                                value={selectedSegment.cardScale ?? 1}
                                onChange={(e) => {
                                  ensureSegmentPreviewVisible(selectedSegment);
                                  onUpdateSegment(selectedSegment.id, {
                                    cardScale: parseFloat(e.target.value),
                                  });
                                }}
                                className="studio-slider w-full"
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px] text-[#98A2B8]">
                                <span>{t.zoomCardOffsetXLabel}</span>
                                <div className="flex items-center gap-2">
                                  {(Math.abs(selectedSegment.cardOffsetX ?? 0) > 0.005 ||
                                    Math.abs(selectedSegment.cardOffsetY ?? 0) > 0.005) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        ensureSegmentPreviewVisible(selectedSegment);
                                        onUpdateSegment(selectedSegment.id, {
                                          cardOffsetX: 0,
                                          cardOffsetY: 0,
                                        });
                                      }}
                                      className="text-[10px] text-[#7E889F] hover:text-[#F1F3F8] transition-colors cursor-pointer"
                                    >
                                      {t.zoomCardOffsetReset}
                                    </button>
                                  )}
                                  <span className="font-mono-tabular text-[#CBD5E1]">
                                    {Math.round((selectedSegment.cardOffsetX ?? 0) * 100)}%
                                  </span>
                                </div>
                              </div>
                              <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.02}
                                dir="ltr"
                                value={selectedSegment.cardOffsetX ?? 0}
                                onChange={(e) => {
                                  ensureSegmentPreviewVisible(selectedSegment);
                                  onUpdateSegment(selectedSegment.id, {
                                    cardOffsetX: parseFloat(e.target.value),
                                  });
                                }}
                                className="studio-slider w-full"
                              />
                            </div>

                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] text-[#98A2B8]">
                                <span>{t.zoomCardOffsetYLabel}</span>
                                <span className="font-mono-tabular text-[#CBD5E1]">
                                  {Math.round((selectedSegment.cardOffsetY ?? 0) * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.02}
                                dir="ltr"
                                value={selectedSegment.cardOffsetY ?? 0}
                                onChange={(e) => {
                                  ensureSegmentPreviewVisible(selectedSegment);
                                  onUpdateSegment(selectedSegment.id, {
                                    cardOffsetY: parseFloat(e.target.value),
                                  });
                                }}
                                className="studio-slider w-full"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Actions */}
                <div className="flex items-center gap-2 pt-4 border-t border-[#1D2230]">
                  <button
                    type="button"
                    onClick={() => onDuplicateSegment(selectedSegment.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#CBD5E1] bg-[#161B26] hover:bg-[#1E2534] border border-[#252B3B] rounded-lg transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t.duplicateSegment}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSegment(selectedSegment.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#FCA5A5] bg-[#1D151A] hover:bg-[#2A1B22] border border-[#3F2028] rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.deleteSegment}</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'effects' && (
          <>
            {!selectedOverlay ? (
              <div className="py-6 text-center space-y-4">
                <div className="w-10 h-10 rounded-lg bg-[#161B26] border border-[#252B3B] flex items-center justify-center mx-auto text-[#7E889F]">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-sm font-semibold text-[#F1F3F8]">
                    {t.noEffectSelectedTitle}
                  </h4>
                  <p className="text-xs text-[#7E889F] leading-relaxed">
                    {t.noEffectSelectedBody}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={onAddSpotlight}
                    className="px-3 py-2 text-xs font-semibold text-[#0B0D12] bg-[#FBBF24] hover:bg-[#F59E0B] rounded-lg transition-colors cursor-pointer"
                  >
                    {t.addSpotlightBtn}
                  </button>
                  <button
                    type="button"
                    onClick={onAddBlur}
                    className="px-3 py-2 text-xs font-semibold text-[#0B0D12] bg-[#22D3EE] hover:bg-[#06B6D4] rounded-lg transition-colors cursor-pointer"
                  >
                    {t.addBlurBtn}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Effect Type & Canvas Drag Tip */}
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#141822] border border-[#252B3B]">
                  <span className="text-xs font-semibold text-[#F1F3F8]">
                    {selectedOverlay.kind === 'spotlight'
                      ? t.spotlightTrackLabel
                      : t.blurTrackLabel}
                  </span>
                  <span className="text-[11px] text-[#98A2B8]">{t.onCanvasDragHint}</span>
                </div>

                {/* Shape Switcher */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#CBD5E1]">
                    {t.effectShapeLabel}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0B0D12] border border-[#222733] rounded-lg">
                    {(
                      [
                        { id: 'circle', label: t.shapeCircle, icon: <Circle className="w-3.5 h-3.5" /> },
                        { id: 'square', label: t.shapeSquare, icon: <Square className="w-3.5 h-3.5" /> },
                        {
                          id: 'rectangle',
                          label: t.shapeRectangle,
                          icon: <RectangleHorizontal className="w-3.5 h-3.5" />,
                        },
                      ] as { id: OverlayShapeType; label: string; icon: React.ReactNode }[]
                    ).map((opt) => {
                      const active = selectedOverlay.shape === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSwitchOverlayShape(selectedOverlay, opt.id)}
                          className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-[11px] rounded-md transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#4F6EF7] text-white font-semibold'
                              : 'text-[#8E98B0] hover:text-[#F1F3F8]'
                          }`}
                        >
                          {opt.icon}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Blur Target Mode (Inside vs Outside) */}
                {selectedOverlay.kind === 'blur' && (
                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-[#CBD5E1]">
                      {t.blurTargetLabel}
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0B0D12] border border-[#222733] rounded-lg">
                      {(
                        [
                          { id: 'inside', label: t.blurTargetInside },
                          { id: 'outside', label: t.blurTargetOutside },
                        ] as { id: BlurTargetMode; label: string }[]
                      ).map((mode) => {
                        const active = (selectedOverlay.blurTarget || 'inside') === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => {
                              ensureSegmentPreviewVisible(selectedOverlay);
                              onUpdateOverlay(selectedOverlay.id, { blurTarget: mode.id });
                            }}
                            className={`py-1.5 px-2 text-[11px] rounded-md transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#06B6D4] text-[#0B0D12] font-semibold'
                                : 'text-[#8E98B0] hover:text-[#F1F3F8]'
                            }`}
                          >
                            {mode.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Timing Start / End */}
                <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#1D2230]">
                  <label className="space-y-1.5">
                    <span className="block text-xs text-[#98A2B8]">{t.startTimeLabel}</span>
                    <NumericTimeInput
                      min={0}
                      max={Math.max(0, selectedOverlay.endTime - 0.4)}
                      value={selectedOverlay.startTime}
                      onChange={(val) =>
                        onUpdateOverlay(selectedOverlay.id, { startTime: val })
                      }
                    />
                  </label>

                  <label className="space-y-1.5">
                    <span className="block text-xs text-[#98A2B8]">{t.endTimeLabel}</span>
                    <NumericTimeInput
                      min={selectedOverlay.startTime + 0.4}
                      max={duration}
                      value={selectedOverlay.endTime}
                      onChange={(val) =>
                        onUpdateOverlay(selectedOverlay.id, { endTime: val })
                      }
                    />
                  </label>
                </div>

                {/* Intensity Slider (Dimming for Spotlight / Blur radius for Blur) */}
                <div className="space-y-2 pt-4 border-t border-[#1D2230]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#CBD5E1]">
                      {selectedOverlay.kind === 'spotlight'
                        ? t.spotlightIntensityLabel
                        : t.blurIntensityLabel}
                    </span>
                    <span className="font-mono-tabular text-[#4F6EF7] font-semibold">
                      {selectedOverlay.kind === 'spotlight'
                        ? `${Math.round(selectedOverlay.intensity * 100)}%`
                        : `${Math.round(selectedOverlay.intensity)}px`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={selectedOverlay.kind === 'spotlight' ? 0.15 : 4}
                    max={selectedOverlay.kind === 'spotlight' ? 0.92 : 40}
                    step={selectedOverlay.kind === 'spotlight' ? 0.05 : 1}
                    dir="ltr"
                    value={selectedOverlay.intensity}
                    onChange={(e) => {
                      ensureSegmentPreviewVisible(selectedOverlay);
                      onUpdateOverlay(selectedOverlay.id, {
                        intensity: parseFloat(e.target.value),
                      });
                    }}
                    className="studio-slider w-full"
                  />
                </div>

                {/* Soft Feather Edge */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#CBD5E1]">{t.effectFeatherLabel}</span>
                    <span className="font-mono-tabular text-[#98A2B8]">
                      {selectedOverlay.feather}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={48}
                    step={1}
                    dir="ltr"
                    value={selectedOverlay.feather}
                    onChange={(e) => {
                      ensureSegmentPreviewVisible(selectedOverlay);
                      onUpdateOverlay(selectedOverlay.id, {
                        feather: parseInt(e.target.value, 10),
                      });
                    }}
                    className="studio-slider w-full"
                  />
                </div>

                {/* Corner Radius (for square / rectangle) */}
                {selectedOverlay.shape !== 'circle' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#CBD5E1]">{t.effectRadiusLabel}</span>
                      <span className="font-mono-tabular text-[#98A2B8]">
                        {selectedOverlay.borderRadius}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={120}
                      step={2}
                      dir="ltr"
                      value={selectedOverlay.borderRadius}
                      onChange={(e) => {
                        ensureSegmentPreviewVisible(selectedOverlay);
                        onUpdateOverlay(selectedOverlay.id, {
                          borderRadius: parseInt(e.target.value, 10),
                        });
                      }}
                      className="studio-slider w-full"
                    />
                  </div>
                )}

                {/* Fade Duration */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#CBD5E1]">{t.effectFadeLabel}</span>
                    <span className="font-mono-tabular text-[#98A2B8]">
                      {selectedOverlay.transitionDuration.toFixed(2)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    dir="ltr"
                    value={selectedOverlay.transitionDuration}
                    onChange={(e) =>
                      onUpdateOverlay(selectedOverlay.id, {
                        transitionDuration: parseFloat(e.target.value),
                      })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-4 border-t border-[#1D2230]">
                  <button
                    type="button"
                    onClick={() => onDuplicateOverlay(selectedOverlay.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#CBD5E1] bg-[#161B26] hover:bg-[#1E2534] border border-[#252B3B] rounded-lg transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t.duplicateSegment}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteOverlay(selectedOverlay.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#FCA5A5] bg-[#1D151A] hover:bg-[#2A1B22] border border-[#3F2028] rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.deleteSegment}</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'frame' && (
          <div className="space-y-5">
            {/* Aspect Ratio Selector */}
            <div className="space-y-2.5">
              <span className="block text-xs font-medium text-[#CBD5E1]">
                {t.aspectRatioLabel}
              </span>
              <div className="grid grid-cols-5 gap-1.5 p-1 bg-[#0B0D12] border border-[#222733] rounded-lg">
                {aspectRatios.map((r) => {
                  const active = frame.aspectRatio === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onUpdateFrame({ aspectRatio: r.id })}
                      className={`py-1.5 text-[11px] font-mono-tabular rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#4F6EF7] text-white font-semibold'
                          : 'text-[#8E98B0] hover:text-[#F1F3F8]'
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Video Zoom & Pan strictly inside Frame */}
            {(() => {
              const freeScale = Math.max(0.3, Math.min(4.0, frame.freeScale ?? 1));
              const freeOffsetX = frame.freeOffsetX ?? 0;
              const freeOffsetY = frame.freeOffsetY ?? 0;
              const hasModifiedFreeZoom =
                Math.abs(freeScale - 1) > 0.005 ||
                Math.abs(freeOffsetX) > 0.005 ||
                Math.abs(freeOffsetY) > 0.005;

              const scaleSliderPos =
                freeScale >= 1
                  ? Math.round(Math.min(300, (freeScale - 1) * 100))
                  : Math.round(Math.max(-300, ((freeScale - 1) / 0.7) * 300));

              const sliderToFreeScale = (pos: number): number => {
                if (pos >= 0) {
                  return Number((1 + pos * 0.01).toFixed(2));
                }
                return Number(Math.max(0.3, 1 + (pos / 300) * 0.7).toFixed(2));
              };

              return (
                <div className="space-y-3 pt-4 border-t border-[#1D2230]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#CBD5E1]">
                      {t.freeZoomSectionLabel}
                    </span>
                    {hasModifiedFreeZoom && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateFrame({
                            freeScale: 1,
                            freeOffsetX: 0,
                            freeOffsetY: 0,
                          })
                        }
                        className="text-[11px] text-[#7E889F] hover:text-[#F1F3F8] transition-colors cursor-pointer"
                      >
                        {t.freeResetBtn}
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#98A2B8]">{t.freeScaleLabel}</span>
                      <span className="font-mono-tabular text-[#4F6EF7] font-semibold">
                        {freeScale.toFixed(2)}×
                      </span>
                    </div>
                    <div className="relative flex items-center">
                      <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 w-0.5 h-2.5 bg-[#475569]/70 rounded-full" />
                      <input
                        type="range"
                        min={-300}
                        max={300}
                        step={1}
                        dir="ltr"
                        value={scaleSliderPos}
                        onChange={(e) =>
                          onUpdateFrame({
                            freeScale: sliderToFreeScale(parseInt(e.target.value, 10)),
                          })
                        }
                        className="studio-slider w-full relative z-10"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[#98A2B8]">
                        <span>{t.freeOffsetXLabel}</span>
                        <span className="font-mono-tabular text-[#CBD5E1]">
                          {Math.round(freeOffsetX * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        dir="ltr"
                        value={freeOffsetX}
                        onChange={(e) =>
                          onUpdateFrame({ freeOffsetX: parseFloat(e.target.value) })
                        }
                        className="studio-slider w-full"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[#98A2B8]">
                        <span>{t.freeOffsetYLabel}</span>
                        <span className="font-mono-tabular text-[#CBD5E1]">
                          {Math.round(freeOffsetY * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        dir="ltr"
                        value={freeOffsetY}
                        onChange={(e) =>
                          onUpdateFrame({ freeOffsetY: parseFloat(e.target.value) })
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Outer Margin / Padding */}
            <div className="space-y-2 pt-4 border-t border-[#1D2230]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#CBD5E1]">{t.paddingLabel}</span>
                <span className="font-mono-tabular text-[#98A2B8]">
                  {Math.round(frame.padding * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.22}
                step={0.01}
                dir="ltr"
                value={frame.padding}
                onChange={(e) => onUpdateFrame({ padding: parseFloat(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            {/* Corner Radius */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#CBD5E1]">{t.radiusLabel}</span>
                <span className="font-mono-tabular text-[#98A2B8]">{frame.borderRadius}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                step={1}
                dir="ltr"
                value={frame.borderRadius}
                onChange={(e) => onUpdateFrame({ borderRadius: parseInt(e.target.value, 10) })}
                className="studio-slider w-full"
              />
            </div>

            {/* Shadow Intensity */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#CBD5E1]">{t.shadowLabel}</span>
                <span className="font-mono-tabular text-[#98A2B8]">
                  {Math.round(frame.shadowIntensity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                dir="ltr"
                value={frame.shadowIntensity}
                onChange={(e) => onUpdateFrame({ shadowIntensity: parseFloat(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>

            {/* Minimal Window Header */}
            <div className="space-y-3 pt-4 border-t border-[#1D2230]">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-medium text-[#CBD5E1]">{t.windowBarLabel}</span>
                <input
                  type="checkbox"
                  checked={frame.showWindowBar}
                  onChange={(e) => onUpdateFrame({ showWindowBar: e.target.checked })}
                  className="h-4 w-4 rounded border-[#363E52] bg-[#0B0D12] text-[#4F6EF7]"
                />
              </label>

              {frame.showWindowBar && (
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0B0D12] border border-[#222733] rounded-lg">
                  {(['dark', 'light'] as const).map((theme) => (
                    <button
                      key={theme}
                      type="button"
                      onClick={() => onUpdateFrame({ windowBarTheme: theme })}
                      className={`py-1.5 text-xs rounded-md transition-colors cursor-pointer ${
                        frame.windowBarTheme === theme
                          ? 'bg-[#1B202C] text-[#F1F3F8] font-medium'
                          : 'text-[#7E889F] hover:text-[#CBD5E1]'
                      }`}
                    >
                      {theme === 'dark' ? t.windowBarThemeDark : t.windowBarThemeLight}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'background' && (
          <div className="space-y-5">
            {/* Background Type */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#CBD5E1]">{t.bgTypeLabel}</span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0D12] border border-[#222733] rounded-lg">
                {(
                  [
                    { id: 'gradient', label: t.bgGradient },
                    { id: 'solid', label: t.bgSolid },
                    { id: 'image', label: t.bgImage },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onUpdateBackground({ type: item.id })}
                    className={`py-1.5 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      background.type === item.id
                        ? 'bg-[#1B202C] text-[#F1F3F8] font-medium'
                        : 'text-[#7E889F] hover:text-[#CBD5E1]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {background.type === 'gradient' && (
              <div className="grid grid-cols-2 gap-2.5">
                {GRADIENT_PRESETS.map((preset) => {
                  const active = background.gradientId === preset.id;
                  const cssGrad = `linear-gradient(${preset.angle}deg, ${preset.stops
                    .map((s) => `${s.color} ${Math.round(s.offset * 100)}%`)
                    .join(', ')})`;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onUpdateBackground({ gradientId: preset.id })}
                      className={`group rounded-lg p-1.5 border text-start transition-colors cursor-pointer ${
                        active
                          ? 'border-[#4F6EF7] bg-[#161B26]'
                          : 'border-[#222733] hover:border-[#363E52] bg-[#12151E]'
                      }`}
                    >
                      <div
                        className="h-11 w-full rounded-md mb-1.5"
                        style={{ background: cssGrad }}
                      />
                      <span className="block text-[11px] text-[#CBD5E1] truncate px-0.5">
                        {lang === 'ar' ? preset.nameAr : preset.nameEn}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {background.type === 'solid' && (
              <div className="space-y-4">
                <div className="grid grid-cols-4 gap-2">
                  {SOLID_COLOR_SWATCHES.map((hex) => {
                    const active = background.solidColor.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onUpdateBackground({ solidColor: hex })}
                        aria-label={hex}
                        className={`h-10 rounded-lg border transition-transform cursor-pointer ${
                          active
                            ? 'border-[#4F6EF7] ring-2 ring-[#4F6EF7]/40 scale-[1.03]'
                            : 'border-[#2D3446]'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>

                <label className="flex items-center justify-between pt-3 border-t border-[#1D2230] cursor-pointer">
                  <span className="text-xs font-medium text-[#CBD5E1]">{t.solidColorLabel}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono-tabular text-[#98A2B8]">
                      {background.solidColor.toUpperCase()}
                    </span>
                    <input
                      type="color"
                      value={background.solidColor}
                      onChange={(e) => onUpdateBackground({ solidColor: e.target.value })}
                      className="w-8 h-8 rounded border border-[#2D3446] bg-transparent cursor-pointer"
                    />
                  </div>
                </label>
              </div>
            )}

            {background.type === 'image' && (
              <div className="space-y-4">
                <input
                  ref={bgFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadBgImage(file);
                  }}
                />

                {background.imageUrl ? (
                  <div className="space-y-3">
                    <div className="relative h-28 rounded-lg overflow-hidden border border-[#252B3B]">
                      <img
                        src={background.imageUrl}
                        alt="Background preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => bgFileRef.current?.click()}
                        className="flex-1 py-2 px-3 text-xs font-medium text-[#E2E8F0] bg-[#161B26] hover:bg-[#1E2534] border border-[#252B3B] rounded-lg transition-colors cursor-pointer"
                      >
                        {t.uploadBgImage}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateBackground({ imageUrl: null })}
                        className="py-2 px-3 text-xs font-medium text-[#FCA5A5] bg-[#1D151A] hover:bg-[#2A1B22] border border-[#3F2028] rounded-lg transition-colors cursor-pointer"
                      >
                        {t.removeBgImage}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => bgFileRef.current?.click()}
                    className="w-full py-6 px-4 border border-dashed border-[#2F3648] hover:border-[#4F6EF7] rounded-lg flex flex-col items-center gap-2 text-xs text-[#CBD5E1] bg-[#0B0D12] transition-colors cursor-pointer"
                  >
                    <Upload className="w-5 h-5 text-[#7E889F]" />
                    <span>{t.uploadBgImage}</span>
                  </button>
                )}

                <div className="space-y-2 pt-3 border-t border-[#1D2230]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#CBD5E1]">{t.bgBlurLabel}</span>
                    <span className="font-mono-tabular text-[#98A2B8]">{background.imageBlur}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={28}
                    step={1}
                    dir="ltr"
                    value={background.imageBlur}
                    onChange={(e) =>
                      onUpdateBackground({ imageBlur: parseInt(e.target.value, 10) })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#CBD5E1]">{t.bgDimLabel}</span>
                    <span className="font-mono-tabular text-[#98A2B8]">
                      {Math.round(background.imageDim * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.7}
                    step={0.05}
                    dir="ltr"
                    value={background.imageDim}
                    onChange={(e) =>
                      onUpdateBackground({ imageDim: parseFloat(e.target.value) })
                    }
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'cursor' && (
          <div className="space-y-5">
            <CursorStudioPanel t={t} cursor={cursor} onUpdateCursor={onUpdateCursor} />

            <div className="pt-4 border-t border-[#1D2230] space-y-2.5">
              {cursorTrackCount > 0 && !isTracingCursor ? (
                <div className="rounded-lg bg-[#0B0D12] border border-[#1E2433] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular text-[#A7F3D0]">
                      {t.cursorTrackPointsCount(cursorTrackCount)}
                    </span>
                    <button
                      type="button"
                      onClick={onClearCursorTrack}
                      className="text-[11px] text-[#FCA5A5] hover:underline cursor-pointer"
                    >
                      {t.clearCursorTrackBtn}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#8E98B0] leading-relaxed">
                    {t.cursorAutoTrackedSummary(cursorTrackCount)}
                  </p>
                </div>
              ) : (
                <>
                  {isTracingCursor ? (
                    <button
                      type="button"
                      onClick={() => onStartAutoTraceCursor()}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold rounded-lg bg-[#E5484D] hover:bg-[#D1383D] text-white transition-colors cursor-pointer"
                    >
                      <StopIcon className="w-3.5 h-3.5 fill-current" />
                      <span>{t.cursorAutoTraceStopBtn}</span>
                    </button>
                  ) : (
                    <div className="grid grid-cols-5 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onStartAutoTraceCursor(1)}
                        className="col-span-3 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-semibold rounded-lg bg-[#4F6EF7] hover:bg-[#3F5EE6] text-white transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span className="truncate">{t.cursorAutoTraceBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartAutoTraceCursor(0.5)}
                        className="col-span-2 inline-flex items-center justify-center gap-1 py-2 px-2 text-[11px] font-medium rounded-lg bg-[#161B26] hover:bg-[#1E2534] text-[#E2E8F0] border border-[#262E40] transition-colors cursor-pointer"
                      >
                        <span className="truncate">{t.cursorAutoTraceSlowBtn}</span>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={onToggleTraceCursor}
                    className={`w-full inline-flex items-center justify-center gap-2 py-1.5 px-3 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                      isTracingCursor
                        ? 'bg-[#17213A] text-[#93C5FD] border-[#4F6EF7]/60'
                        : 'bg-[#12151E] hover:bg-[#181D29] text-[#98A2B8] hover:text-[#E2E8F0] border-[#222733]'
                    }`}
                  >
                    <MousePointerClick className="w-3.5 h-3.5" />
                    <span>{t.cursorManualTraceBtn}</span>
                  </button>

                  <div className="rounded-lg bg-[#0B0D12] border border-[#1E2433] p-3 space-y-1">
                    <div className="text-[11px] font-semibold text-[#CBD5E1]">
                      {t.cursorHowToTitle}
                    </div>
                    <p className="text-[11px] text-[#8E98B0] leading-relaxed">
                      {t.cursorHowToBody}
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
