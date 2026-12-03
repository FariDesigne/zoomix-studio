import React, { useRef } from 'react';
import {
  ZoomIn,
  Frame,
  Palette,
  Crosshair,
  Copy,
  Trash2,
  Upload,
  Box,
  Volume2,
  Sparkles,
  Circle,
  Square,
  RectangleHorizontal,
  Camera,
  CameraOff,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Image as ImageIcon,
  Video,
  Scissors,
  Music,
  X,
  Type,
  ArrowUpRight,
} from 'lucide-react';
import { CameraDeviceInfo, WebcamStatus } from '../hooks/useMediaOverlays';
import { Translations } from '../i18n/translations';
import {
  AspectRatioPreset,
  AudioConfig,
  BackgroundConfig,
  BlurTargetMode,
  CalloutKind,
  CalloutLayer,
  EasingType,
  FrameConfig,
  InspectorTab,
  Language,
  MediaOverlayLayer,
  OverlayEffectSegment,
  OverlayShapeType,
  VideoClipSegment,
  WhooshSoundType,
  Zoom3DPreset,
  ZoomSegment,
  ZoomTransitionConfig,
  ZoomTransitionType,
} from '../types/studio';
import { TransitionSlotSelection } from './TimelineEditor';
import { ZOOM_3D_PRESET_DEFAULTS } from '../utils/easing';
import { GRADIENT_PRESETS, SOLID_COLOR_SWATCHES } from '../utils/presets';
import { getClipTransitionBounds } from '../utils/timelineClips';
import { playWhooshSoundEffect, preloadCustomWhoosh } from '../utils/whooshSound';

interface InspectorSidebarProps {
  t: Translations;
  lang: Language;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  duration: number;
  currentTime: number;
  isPlaying?: boolean;
  sourceWidth: number;
  sourceHeight: number;
  clipSegments: VideoClipSegment[];
  selectedTransition: TransitionSlotSelection | null;
  onSelectTransition: (slot: TransitionSlotSelection | null) => void;
  onUpdateTransition: (clipId: string, edge: 'in' | 'out', config: ZoomTransitionConfig) => void;
  selectedSegment: ZoomSegment | null;
  zoomSegmentsCount: number;
  isPickingFocus: boolean;
  onTogglePickFocus: () => void;
  onSeek: (time: number) => void;
  onUpdateSegment: (id: string, patch: Partial<ZoomSegment>) => void;
  onDuplicateSegment: (id: string) => void;
  onDeleteSegment: (id: string) => void;
  onAddZoom: () => void;
  onApplyWhooshToAll: (
    whooshSound: WhooshSoundType,
    whooshVolume: number,
    whooshCustomUrl?: string | null,
    whooshCustomName?: string | null
  ) => void;
  frame: FrameConfig;
  onUpdateFrame: (patch: Partial<FrameConfig>) => void;
  background: BackgroundConfig;
  onUpdateBackground: (patch: Partial<BackgroundConfig>) => void;
  onUploadBgImage: (file: File) => void;
  cursorTrackCount: number;
  selectedOverlay: OverlayEffectSegment | null;
  onUpdateOverlay: (id: string, patch: Partial<OverlayEffectSegment>) => void;
  onDuplicateOverlay: (id: string) => void;
  onDeleteOverlay: (id: string) => void;
  onAddSpotlight: () => void;
  onAddBlur: () => void;
  selectedCallout: CalloutLayer | null;
  onAddCallout: (kind: CalloutKind) => void;
  onUpdateCallout: (id: string, patch: Partial<CalloutLayer>) => void;
  onDuplicateCallout: (id: string) => void;
  onDeleteCallout: (id: string) => void;
  audioConfig: AudioConfig;
  sourceHasAudio: boolean;
  onUpdateAudio: (patch: Partial<AudioConfig>) => void;
  onUploadBgm: (file: File) => void;
  onRemoveBgm: () => void;
  mediaOverlays: MediaOverlayLayer[];
  selectedMediaOverlay: MediaOverlayLayer | null;
  webcamStatus: WebcamStatus;
  webcamError: string | null;
  cameraDevices: CameraDeviceInfo[];
  activeDeviceId: string;
  onSelectMediaOverlay: (id: string | null) => void;
  onAddWebcamOverlay: () => void;
  onStopWebcamOverlay: () => void;
  onSwitchCamera: (deviceId: string) => void;
  onUploadMediaOverlayImage: (file: File) => void;
  onUploadMediaOverlayVideo: (file: File) => void;
  onUpdateMediaOverlay: (id: string, patch: Partial<MediaOverlayLayer>) => void;
  onSplitMediaOverlay?: (id: string) => void;
  onDuplicateMediaOverlay?: (id: string) => void;
  onDeleteMediaOverlay: (id: string) => void;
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
      className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-[#EAE6DD] border border-[#D3CDC1] text-[#1A1C20] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg dark:text-[#F1F3F8] focus:outline-none focus:border-[#4F6EF7]"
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
  isPlaying = false,
  sourceWidth,
  sourceHeight,
  clipSegments,
  selectedTransition,
  onSelectTransition,
  onUpdateTransition,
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
  cursorTrackCount,
  selectedOverlay,
  onUpdateOverlay,
  onDuplicateOverlay,
  onDeleteOverlay,
  onAddSpotlight,
  onAddBlur,
  selectedCallout,
  onAddCallout,
  onUpdateCallout,
  onDuplicateCallout,
  onDeleteCallout,
  audioConfig,
  sourceHasAudio,
  onUpdateAudio,
  onUploadBgm,
  onRemoveBgm,
  mediaOverlays,
  selectedMediaOverlay,
  webcamStatus,
  webcamError,
  cameraDevices,
  activeDeviceId,
  onSelectMediaOverlay,
  onAddWebcamOverlay,
  onStopWebcamOverlay,
  onSwitchCamera,
  onUploadMediaOverlayImage,
  onUploadMediaOverlayVideo,
  onUpdateMediaOverlay,
  onSplitMediaOverlay,
  onDuplicateMediaOverlay,
  onDeleteMediaOverlay,
}) => {
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const mediaImageInputRef = useRef<HTMLInputElement | null>(null);
  const mediaVideoInputRef = useRef<HTMLInputElement | null>(null);
  const whooshFileRef = useRef<HTMLInputElement | null>(null);
  const bgmFileRef = useRef<HTMLInputElement | null>(null);

  const ensureSegmentPreviewVisible = (seg: { startTime: number; endTime: number }) => {
    if (currentTime < seg.startTime || currentTime > seg.endTime) {
      const mid = seg.startTime + (seg.endTime - seg.startTime) * 0.5;
      onSeek(Number(mid.toFixed(2)));
    }
  };

  const ensureTransitionPreviewVisible = (
    clipId: string,
    edge: 'in' | 'out',
    nextDuration: number
  ) => {
    if (isPlaying) return;
    const bounds = getClipTransitionBounds(clipSegments, clipId, edge, nextDuration);
    const nearAnchor = Math.abs(currentTime - bounds.anchorTime) < 0.03;
    const outsideActiveWindow =
      currentTime < bounds.startTime + 0.02 || currentTime > bounds.endTime - 0.02;
    if (nearAnchor || outsideActiveWindow) {
      const previewTime = bounds.isSeam
        ? Math.max(0, Math.min(duration, bounds.anchorTime - bounds.effectiveDuration * 0.18))
        : edge === 'out'
        ? Math.max(0, Math.min(duration, bounds.endTime - bounds.effectiveDuration * 0.35))
        : Math.max(0, Math.min(duration, bounds.startTime + bounds.effectiveDuration * 0.35));
      onSeek(Number(previewTime.toFixed(2)));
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
    { id: 'overlay', label: t.tabOverlay, icon: <Camera className="w-3.5 h-3.5" /> },
    { id: 'audio', label: t.tabAudio, icon: <Music className="w-3.5 h-3.5" /> },
    { id: 'frame', label: t.tabFrame, icon: <Frame className="w-3.5 h-3.5" /> },
    { id: 'background', label: t.tabBackground, icon: <Palette className="w-3.5 h-3.5" /> },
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

  const transitionTypes: { id: ZoomTransitionType; label: string }[] = [
    { id: 'none', label: t.zoomTransitionNone },
    { id: 'zoom-in-punch', label: t.zoomTransitionInPunch },
    { id: 'zoom-out-reveal', label: t.zoomTransitionOutReveal },
    { id: 'zoom-whip-pan', label: t.zoomTransitionWhipPan },
    { id: 'zoom-tilt-spin', label: t.zoomTransitionTiltSpin },
    { id: 'zoom-portal-blur', label: t.zoomTransitionPortalBlur },
  ];

  const selectedTransitionClip = selectedTransition
    ? clipSegments.find((c) => c.id === selectedTransition.clipId) || null
    : null;
  const activeTransitionConfig: ZoomTransitionConfig = selectedTransitionClip
    ? (selectedTransition?.edge === 'out'
        ? selectedTransitionClip.transitionOut
        : selectedTransitionClip.transitionIn) || { type: 'none', duration: 0.55 }
    : { type: 'none', duration: 0.55 };
  const activeTransitionBounds =
    selectedTransition && selectedTransitionClip
      ? getClipTransitionBounds(
          clipSegments,
          selectedTransition.clipId,
          selectedTransition.edge,
          activeTransitionConfig.duration ?? 0.55
        )
      : null;

  return (
    <aside className="w-full lg:w-[340px] border-t lg:border-t-0 lg:border-s border-[#DDD8CE] bg-[#F7F5F0] dark:border-[#2C3752] dark:bg-[#121725] flex flex-col shrink-0 min-h-0">
      {/* Tab Bar */}
      <div className="grid grid-cols-6 border-b border-[#DDD8CE] p-1.5 gap-0.5 bg-[#EAE6DD] dark:border-[#2C3752] dark:bg-[#0D101A] shrink-0">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 py-2 px-0.5 rounded-md text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#F7F5F0] text-[#1A1C20] shadow-xs dark:bg-[#1D263B] dark:text-[#F1F3F8]'
                  : 'text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EFECE6]/70 dark:text-[#7E889F] dark:hover:text-[#CBD5E1] dark:hover:bg-[#161D2E]'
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
              <div className="py-5 text-center space-y-4">
                <div className="w-10 h-10 rounded-lg bg-[#EAE6DD] border border-[#D3CDC1] text-[#5F6570] dark:bg-[#161D2E] dark:border-[#2E3A56] flex items-center justify-center mx-auto dark:text-[#7E889F]">
                  <ZoomIn className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-sm font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">
                    {t.noSegmentSelectedTitle}
                  </h4>
                  <p className="text-xs text-[#5F6570] dark:text-[#7E889F] leading-relaxed">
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
                    <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.zoomScaleLabel}</span>
                    <span className="font-mono-tabular text-[#3B5BDB] dark:text-[#4F6EF7] font-semibold">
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
                <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <label className="space-y-1.5">
                    <span className="block text-xs text-[#5F6570] dark:text-[#98A2B8]">{t.startTimeLabel}</span>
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
                    <span className="block text-xs text-[#5F6570] dark:text-[#98A2B8]">{t.endTimeLabel}</span>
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
                <div className="space-y-2 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.transitionLabel}</span>
                    <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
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
                  <label className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                    {t.easingLabel}
                  </label>
                  <select
                    value={selectedSegment.easing}
                    onChange={(e) =>
                      onUpdateSegment(selectedSegment.id, { easing: e.target.value as EasingType })
                    }
                    className="w-full px-3 py-2 text-xs bg-[#EAE6DD] border border-[#D3CDC1] text-[#1A1C20] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg dark:text-[#F1F3F8] focus:outline-none focus:border-[#4F6EF7] cursor-pointer"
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
                  const activeCustomUrl = selectedSegment.whooshCustomUrl || null;
                  const activeCustomName = selectedSegment.whooshCustomName || null;
                  const segLen = Math.max(0.1, selectedSegment.endTime - selectedSegment.startTime);
                  const effectiveRamp = Math.min(selectedSegment.transitionDuration, segLen * 0.45);
                  const whooshOptions: { id: WhooshSoundType; label: string }[] = [
                    { id: 'none', label: t.whooshNone },
                    { id: 'soft', label: t.whooshSoft },
                    { id: 'cinematic', label: t.whooshCinematic },
                    { id: 'modern', label: t.whooshModern },
                  ];

                  const handleCustomAudioSelected = (file: File) => {
                    const reader = new FileReader();
                    reader.onload = () => {
                      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
                      if (!dataUrl) return;
                      onUpdateSegment(selectedSegment.id, {
                        whooshSound: 'custom',
                        whooshVolume: activeVolume,
                        whooshCustomUrl: dataUrl,
                        whooshCustomName: file.name,
                      });
                      void preloadCustomWhoosh(dataUrl).then(() => {
                        playWhooshSoundEffect({
                          type: 'custom',
                          customUrl: dataUrl,
                          direction: 'in',
                          durationSec: effectiveRamp,
                          volume: activeVolume,
                        });
                      });
                    };
                    reader.readAsDataURL(file);
                  };

                  return (
                    <div className="space-y-2.5 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                          <Volume2 className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#4F6EF7]" />
                          <span>{t.whooshSoundLabel}</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          {activeWhoosh !== 'none' && (
                            <button
                              type="button"
                              onClick={() =>
                                playWhooshSoundEffect({
                                  type: activeWhoosh,
                                  customUrl: activeCustomUrl,
                                  direction: 'in',
                                  durationSec: effectiveRamp,
                                  volume: activeVolume,
                                })
                              }
                              className="text-[11px] text-[#3B5BDB] hover:text-[#2F4BC4] dark:text-[#4F6EF7] dark:hover:text-[#7A93FA] transition-colors cursor-pointer"
                            >
                              {t.whooshPreviewBtn}
                            </button>
                          )}
                          {zoomSegmentsCount > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                onApplyWhooshToAll(
                                  activeWhoosh,
                                  activeVolume,
                                  activeCustomUrl,
                                  activeCustomName
                                )
                              }
                              className="text-[11px] text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#F1F3F8] transition-colors cursor-pointer"
                            >
                              {t.whooshApplyAllBtn}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1 p-1 bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg">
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
                                    ? 'bg-[#F7F5F0] text-[#1A1C20] shadow-xs dark:bg-[#1D263B] dark:text-[#F1F3F8] font-medium'
                                    : 'bg-[#4F6EF7] text-white font-semibold'
                                  : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#CBD5E1]'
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
                            <span className="text-[#5F6570] dark:text-[#98A2B8]">{t.whooshVolumeLabel}</span>
                            <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
                              {Math.round(activeVolume * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.01}
                            max={1.0}
                            step={0.01}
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

                      {/* Compact Custom Sound Upload / Selector Box under Volume */}
                      <input
                        ref={whooshFileRef}
                        type="file"
                        accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleCustomAudioSelected(file);
                          e.target.value = '';
                        }}
                      />

                      {activeCustomUrl ? (
                        <div
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors ${
                            activeWhoosh === 'custom'
                              ? 'bg-[#4F6EF7]/12 border-[#4F6EF7] text-[#1A1C20] dark:bg-[#17213A] dark:text-[#F1F3F8]'
                              : 'bg-[#EAE6DD]/75 border-[#D3CDC1] text-[#333740] dark:bg-[#0D101A] dark:border-[#2B354E] dark:text-[#CBD5E1]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateSegment(selectedSegment.id, {
                                whooshSound: 'custom',
                                whooshVolume: activeVolume,
                              });
                              playWhooshSoundEffect({
                                type: 'custom',
                                customUrl: activeCustomUrl,
                                direction: 'in',
                                durationSec: effectiveRamp,
                                volume: activeVolume,
                              });
                            }}
                            className="flex-1 min-w-0 flex items-center gap-1.5 text-start cursor-pointer"
                          >
                            <Music className="w-3.5 h-3.5 shrink-0 text-[#4F6EF7]" />
                            <span className="font-semibold shrink-0">{t.whooshCustomActiveLabel}:</span>
                            <span className="truncate text-[#5F6570] dark:text-[#98A2B8]">
                              {activeCustomName || 'audio'}
                            </span>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => whooshFileRef.current?.click()}
                              className="px-1.5 py-0.5 rounded bg-[#F7F5F0] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] text-[10px] font-medium cursor-pointer"
                            >
                              {t.whooshReplaceCustomBtn}
                            </button>
                            <button
                              type="button"
                              title={t.whooshRemoveCustomTitle}
                              aria-label={t.whooshRemoveCustomTitle}
                              onClick={() =>
                                onUpdateSegment(selectedSegment.id, {
                                  whooshCustomUrl: null,
                                  whooshCustomName: null,
                                  whooshSound: activeWhoosh === 'custom' ? 'none' : activeWhoosh,
                                })
                              }
                              className="p-0.5 rounded text-[#5F6570] hover:text-[#B91C1C] dark:text-[#98A2B8] dark:hover:text-[#F87171] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => whooshFileRef.current?.click()}
                          className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border border-dashed border-[#C9C3B6] hover:border-[#4F6EF7] bg-[#EFECE6]/70 hover:bg-[#EAE6DD] dark:border-[#2E3A56] dark:hover:border-[#4F6EF7] dark:bg-[#0D101A] dark:hover:bg-[#161D2E] text-[11px] font-medium text-[#333740] dark:text-[#CBD5E1] transition-colors cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5 text-[#4F6EF7]" />
                          <span>{t.whooshAddCustomBtn}</span>
                        </button>
                      )}
                    </div>
                  );
                })()}

                {/* Focal Coordinates */}
                <div className="space-y-3 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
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
                      className="text-[11px] text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#F1F3F8] transition-colors cursor-pointer"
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
                        : 'bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] border-[#D3CDC1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:text-[#E2E8F0] dark:border-[#2E3A56]'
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
                    className="relative aspect-video w-full rounded-lg bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#080A10] dark:border-[#2B354E] overflow-hidden cursor-crosshair select-none touch-none"
                  >
                    {/* Subtle alignment grid */}
                    <div className="absolute inset-0 pointer-events-none">
                      <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#D3CDC1] dark:bg-[#232D45]" />
                      <div className="absolute top-1/2 left-0 right-0 h-px bg-[#D3CDC1] dark:bg-[#232D45]" />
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
                            <div className="absolute inset-0 flex items-center justify-center bg-[#EFECE6]/55 dark:bg-[#080A10]/55 pointer-events-none px-2">
                              <span className="text-[10px] font-medium text-[#1A1C20] bg-[#F7F5F0]/95 border border-[#D3CDC1] dark:text-[#CBD5E1] dark:bg-[#161D2E]/95 dark:border-[#344263] rounded px-2 py-0.5 text-center">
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
                      <div className="flex justify-between text-[11px] font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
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
                      <div className="flex justify-between text-[11px] font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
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
                    <span className="text-xs text-[#333740] dark:text-[#CBD5E1]">{t.followCursorInZoomLabel}</span>
                    <input
                      type="checkbox"
                      checked={selectedSegment.followCursor !== false}
                      onChange={(e) =>
                        onUpdateSegment(selectedSegment.id, { followCursor: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-[#C9C3B8] bg-[#EAE6DD] dark:border-[#363E52] dark:bg-[#0B0D12] text-[#4F6EF7]"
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
                    <div className="space-y-3 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                          <Box className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#4F6EF7]" />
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
                            className="text-[11px] text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#F1F3F8] transition-colors cursor-pointer"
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
                                  ? 'bg-[#4F6EF7]/18 border-[#4F6EF7] text-[#1A1C20] dark:text-[#F1F3F8]'
                                  : 'bg-[#EAE6DD] border-[#D3CDC1] text-[#4A4F5A] hover:text-[#1A1C20] hover:border-[#9CA3AF] dark:bg-[#161D2E] dark:border-[#2E3A56] dark:text-[#98A2B8] dark:hover:text-[#E2E8F0] dark:hover:border-[#3D4C6E]'
                              }`}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>

                      {activePreset !== 'flat' && (
                        <div className="space-y-3 pt-2 bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg p-3">
                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                                <span>{t.threeDRotateXLabel}</span>
                                <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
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
                              <div className="flex justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                                <span>{t.threeDRotateYLabel}</span>
                                <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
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
                              <div className="flex justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                                <span>{t.threeDRotateZLabel}</span>
                                <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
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
                              <div className="flex justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                                <span>{t.threeDPerspectiveLabel}</span>
                                <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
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

                          <div className="space-y-2.5 pt-2 border-t border-[#D3CDC1] dark:border-[#27314A]">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                                <span>{t.zoomCardScaleLabel}</span>
                                <span className="font-mono-tabular text-[#3B5BDB] dark:text-[#4F6EF7] font-semibold">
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
                              <div className="flex items-center justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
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
                                      className="text-[10px] text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#F1F3F8] transition-colors cursor-pointer"
                                    >
                                      {t.zoomCardOffsetReset}
                                    </button>
                                  )}
                                  <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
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
                              <div className="flex justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                                <span>{t.zoomCardOffsetYLabel}</span>
                                <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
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
                <div className="flex items-center gap-2 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <button
                    type="button"
                    onClick={() => onDuplicateSegment(selectedSegment.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] rounded-lg transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t.duplicateSegment}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSegment(selectedSegment.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#B91C1C] bg-[#FEE2E2] hover:bg-[#FECACA] border border-[#FCA5A5] dark:text-[#FCA5A5] dark:bg-[#1D151A] dark:hover:bg-[#2A1B22] dark:border-[#3F2028] rounded-lg transition-colors cursor-pointer"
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
            {selectedTransition && selectedTransitionClip && (
              <div className="p-3.5 rounded-xl bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#161D2E] dark:border-[#2E3A56] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Sparkles className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#4F6EF7] shrink-0" />
                    <span className="text-xs font-semibold text-[#1A1C20] dark:text-[#F1F3F8] truncate">
                      {selectedTransition.seamIndex !== undefined
                        ? t.zoomTransitionSeamLabel(selectedTransition.seamIndex)
                        : selectedTransition.edge === 'out'
                        ? t.zoomTransitionOutroLabel
                        : t.zoomTransitionIntroLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectTransition(null)}
                    aria-label={t.closeBtn}
                    className="p-1 rounded text-[#5F6570] hover:text-[#1A1C20] dark:text-[#98A2B8] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {transitionTypes.map((item) => {
                    const active = activeTransitionConfig.type === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          const nextDur =
                            activeTransitionBounds?.effectiveDuration ??
                            activeTransitionConfig.duration ??
                            0.55;
                          if (item.id !== 'none') {
                            ensureTransitionPreviewVisible(
                              selectedTransition.clipId,
                              selectedTransition.edge,
                              nextDur
                            );
                          }
                          onUpdateTransition(selectedTransition.clipId, selectedTransition.edge, {
                            type: item.id,
                            duration: nextDur,
                          });
                        }}
                        className={`px-2 py-2 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer truncate ${
                          active
                            ? 'bg-[#4F6EF7] border-[#4F6EF7] text-white font-semibold'
                            : 'bg-[#F7F5F0] border-[#D3CDC1] text-[#333740] hover:border-[#9CA3AF] dark:bg-[#0D101A] dark:border-[#2B354E] dark:text-[#CBD5E1] dark:hover:border-[#3D4C6E]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {activeTransitionConfig.type !== 'none' && activeTransitionBounds && (
                  <div className="space-y-2 pt-2 border-t border-[#D3CDC1] dark:border-[#27314A]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#333740] dark:text-[#CBD5E1]">
                        {t.zoomTransitionDurationLabel}
                      </span>
                      <span className="font-mono-tabular text-[#3B5BDB] dark:text-[#4F6EF7] font-semibold">
                        {activeTransitionBounds.effectiveDuration.toFixed(2)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={activeTransitionBounds.minDuration}
                      max={activeTransitionBounds.maxDuration}
                      step={0.05}
                      dir="ltr"
                      value={activeTransitionBounds.effectiveDuration}
                      onChange={(e) => {
                        const nextDur = parseFloat(e.target.value);
                        ensureTransitionPreviewVisible(
                          selectedTransition.clipId,
                          selectedTransition.edge,
                          nextDur
                        );
                        onUpdateTransition(selectedTransition.clipId, selectedTransition.edge, {
                          type: activeTransitionConfig.type,
                          duration: nextDur,
                        });
                      }}
                      className="studio-slider w-full"
                    />
                  </div>
                )}

                {activeTransitionConfig.type !== 'none' && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTransition(selectedTransition.clipId, selectedTransition.edge, {
                        type: 'none',
                        duration:
                          activeTransitionBounds?.effectiveDuration ??
                          activeTransitionConfig.duration ??
                          0.55,
                      })
                    }
                    className="w-full py-1.5 text-[11px] font-medium text-[#B91C1C] bg-[#FEE2E2] hover:bg-[#FECACA] border border-[#FCA5A5] dark:text-[#FCA5A5] dark:bg-[#1D151A] dark:hover:bg-[#2A1B22] dark:border-[#3F2028] rounded-lg transition-colors cursor-pointer"
                  >
                    {t.zoomTransitionClearBtn}
                  </button>
                )}
              </div>
            )}

            {!selectedOverlay && !selectedCallout && !selectedTransition && (
              <div className="py-5 text-center space-y-4">
                <div className="w-10 h-10 rounded-lg bg-[#EAE6DD] border border-[#D3CDC1] text-[#5F6570] dark:bg-[#161D2E] dark:border-[#2E3A56] flex items-center justify-center mx-auto dark:text-[#7E889F]">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-sm font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">
                    {t.noEffectSelectedTitle}
                  </h4>
                  <p className="text-xs text-[#5F6570] dark:text-[#7E889F] leading-relaxed">
                    {t.noEffectSelectedBody}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={onAddSpotlight}
                    className="px-3 py-2 text-xs font-semibold text-[#1A1C20] bg-[#F59E0B] hover:bg-[#D97706] dark:text-[#0B0D12] dark:bg-[#FBBF24] dark:hover:bg-[#F59E0B] rounded-lg transition-colors cursor-pointer"
                  >
                    {t.addSpotlightBtn}
                  </button>
                  <button
                    type="button"
                    onClick={onAddBlur}
                    className="px-3 py-2 text-xs font-semibold text-white bg-[#0891B2] hover:bg-[#0E7490] dark:text-[#0B0D12] dark:bg-[#22D3EE] dark:hover:bg-[#06B6D4] rounded-lg transition-colors cursor-pointer"
                  >
                    {t.addBlurBtn}
                  </button>
                </div>
                <div className="pt-3 border-t border-[#E5E0D6] dark:border-[#27314A] space-y-2">
                  <span className="block text-[11px] font-medium text-[#5F6570] dark:text-[#98A2B8]">
                    {t.calloutTrackLabel}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAddCallout('text')}
                      className="inline-flex items-center justify-center gap-1 py-2 px-1.5 text-[11px] font-medium rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] border border-[#D3CDC1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:text-[#E2E8F0] dark:border-[#2E3A56] transition-colors cursor-pointer"
                    >
                      <Type className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#C084FC]" />
                      <span>{t.addCalloutTextBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddCallout('arrow')}
                      className="inline-flex items-center justify-center gap-1 py-2 px-1.5 text-[11px] font-medium rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] border border-[#D3CDC1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:text-[#E2E8F0] dark:border-[#2E3A56] transition-colors cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#C084FC]" />
                      <span>{t.addCalloutArrowBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddCallout('box')}
                      className="inline-flex items-center justify-center gap-1 py-2 px-1.5 text-[11px] font-medium rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] border border-[#D3CDC1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:text-[#E2E8F0] dark:border-[#2E3A56] transition-colors cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#C084FC]" />
                      <span>{t.addCalloutBoxBtn}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!selectedOverlay && !selectedCallout && clipSegments.length > 0 && (
              <div className="pt-4 border-t border-[#E5E0D6] dark:border-[#27314A] text-start space-y-2">
                <span className="flex items-center gap-1.5 text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                  <Sparkles className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#4F6EF7]" />
                  <span>{t.zoomTransitionTitle}</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onSelectTransition({ clipId: clipSegments[0].id, edge: 'in' })
                    }
                    className={`px-2.5 py-1.5 text-[11px] rounded-md border transition-colors cursor-pointer ${
                      clipSegments[0].transitionIn &&
                      clipSegments[0].transitionIn.type !== 'none'
                        ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] text-[#3B5BDB] dark:text-[#93C5FD]'
                        : 'bg-[#EAE6DD] border-[#D3CDC1] text-[#333740] dark:bg-[#161D2E] dark:border-[#2E3A56] dark:text-[#CBD5E1]'
                    }`}
                  >
                    {t.zoomTransitionIntroLabel}
                  </button>
                  {clipSegments.slice(1).map((clip, idx) => (
                    <button
                      key={`btn-seam-${clip.id}`}
                      type="button"
                      onClick={() =>
                        onSelectTransition({
                          clipId: clip.id,
                          edge: 'in',
                          seamIndex: idx + 1,
                        })
                      }
                      className={`px-2.5 py-1.5 text-[11px] rounded-md border transition-colors cursor-pointer ${
                        clip.transitionIn && clip.transitionIn.type !== 'none'
                          ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] text-[#3B5BDB] dark:text-[#93C5FD]'
                          : 'bg-[#EAE6DD] border-[#D3CDC1] text-[#333740] dark:bg-[#161D2E] dark:border-[#2E3A56] dark:text-[#CBD5E1]'
                      }`}
                    >
                      {t.zoomTransitionSeamLabel(idx + 1)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      onSelectTransition({
                        clipId: clipSegments[clipSegments.length - 1].id,
                        edge: 'out',
                      })
                    }
                    className={`px-2.5 py-1.5 text-[11px] rounded-md border transition-colors cursor-pointer ${
                      clipSegments[clipSegments.length - 1].transitionOut &&
                      clipSegments[clipSegments.length - 1].transitionOut?.type !== 'none'
                        ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] text-[#3B5BDB] dark:text-[#93C5FD]'
                        : 'bg-[#EAE6DD] border-[#D3CDC1] text-[#333740] dark:bg-[#161D2E] dark:border-[#2E3A56] dark:text-[#CBD5E1]'
                    }`}
                  >
                    {t.zoomTransitionOutroLabel}
                  </button>
                </div>
              </div>
            )}

            {selectedCallout ? (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#161D2E] dark:border-[#2E3A56]">
                  <span className="text-xs font-semibold text-[#6D28D9] dark:text-[#C084FC]">
                    {selectedCallout.kind === 'text'
                      ? t.calloutTextTag
                      : selectedCallout.kind === 'arrow'
                      ? t.calloutArrowTag
                      : t.calloutBoxTag}
                  </span>
                  <span className="text-[11px] text-[#5F6570] dark:text-[#98A2B8] truncate">
                    {selectedCallout.kind === 'arrow' ? t.calloutArrowHint : t.calloutDragHint}
                  </span>
                </div>

                {/* Callout Text Label */}
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                    {t.calloutTextLabel}
                  </span>
                  <input
                    type="text"
                    value={selectedCallout.text || ''}
                    onChange={(e) => {
                      ensureSegmentPreviewVisible(selectedCallout);
                      onUpdateCallout(selectedCallout.id, { text: e.target.value });
                    }}
                    placeholder={
                      selectedCallout.kind === 'text' ? t.calloutTextTag : t.calloutTextLabel
                    }
                    className="w-full px-3 py-2 text-xs bg-[#EAE6DD] border border-[#D3CDC1] text-[#1A1C20] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg dark:text-[#F1F3F8] focus:outline-none focus:border-[#4F6EF7]"
                  />
                </label>

                {/* Timing Start / End */}
                <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <label className="space-y-1.5">
                    <span className="block text-xs text-[#5F6570] dark:text-[#98A2B8]">
                      {t.startTimeLabel}
                    </span>
                    <NumericTimeInput
                      min={0}
                      max={Math.max(0, selectedCallout.endTime - 0.4)}
                      value={selectedCallout.startTime}
                      onChange={(val) =>
                        onUpdateCallout(selectedCallout.id, { startTime: val })
                      }
                    />
                  </label>

                  <label className="space-y-1.5">
                    <span className="block text-xs text-[#5F6570] dark:text-[#98A2B8]">
                      {t.endTimeLabel}
                    </span>
                    <NumericTimeInput
                      min={selectedCallout.startTime + 0.4}
                      max={duration}
                      value={selectedCallout.endTime}
                      onChange={(val) =>
                        onUpdateCallout(selectedCallout.id, { endTime: val })
                      }
                    />
                  </label>
                </div>

                {/* Font Size (for text or labeled box) */}
                {(selectedCallout.kind === 'text' || Boolean(selectedCallout.text?.trim())) && (
                  <div className="space-y-2 pt-3 border-t border-[#E5E0D6] dark:border-[#27314A]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">
                        {t.calloutFontSizeLabel}
                      </span>
                      <span className="font-mono-tabular text-[#3B5BDB] dark:text-[#4F6EF7] font-semibold">
                        {Math.round(selectedCallout.fontSize ?? 32)}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={16}
                      max={64}
                      step={1}
                      dir="ltr"
                      value={selectedCallout.fontSize ?? 32}
                      onChange={(e) => {
                        ensureSegmentPreviewVisible(selectedCallout);
                        onUpdateCallout(selectedCallout.id, {
                          fontSize: parseInt(e.target.value, 10),
                        });
                      }}
                      className="studio-slider w-full"
                    />
                  </div>
                )}

                {/* Colors */}
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <label className="flex items-center justify-between gap-2 bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#161D2E] dark:border-[#2E3A56] rounded-lg px-2.5 py-2 cursor-pointer">
                    <span className="text-[11px] text-[#333740] dark:text-[#CBD5E1] truncate">
                      {t.calloutTextColorLabel}
                    </span>
                    <input
                      type="color"
                      value={selectedCallout.color || '#FFFFFF'}
                      onChange={(e) => {
                        ensureSegmentPreviewVisible(selectedCallout);
                        onUpdateCallout(selectedCallout.id, { color: e.target.value });
                      }}
                      className="w-6 h-6 rounded border border-[#C9C3B8] dark:border-[#2D3446] bg-transparent cursor-pointer shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#161D2E] dark:border-[#2E3A56] rounded-lg px-2.5 py-2 cursor-pointer">
                    <span className="text-[11px] text-[#333740] dark:text-[#CBD5E1] truncate">
                      {t.calloutBgColorLabel}
                    </span>
                    <input
                      type="color"
                      value={selectedCallout.bgColor || '#4F6EF7'}
                      onChange={(e) => {
                        ensureSegmentPreviewVisible(selectedCallout);
                        onUpdateCallout(selectedCallout.id, { bgColor: e.target.value });
                      }}
                      className="w-6 h-6 rounded border border-[#C9C3B8] dark:border-[#2D3446] bg-transparent cursor-pointer shrink-0"
                    />
                  </label>
                </div>

                {/* Backdrop Opacity */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">
                      {t.calloutBgOpacityLabel}
                    </span>
                    <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                      {Math.round((selectedCallout.bgOpacity ?? 0.9) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    dir="ltr"
                    value={selectedCallout.bgOpacity ?? 0.9}
                    onChange={(e) => {
                      ensureSegmentPreviewVisible(selectedCallout);
                      onUpdateCallout(selectedCallout.id, {
                        bgOpacity: parseFloat(e.target.value),
                      });
                    }}
                    className="studio-slider w-full"
                  />
                </div>

                {/* Stroke Width (for arrow / box) */}
                {selectedCallout.kind !== 'text' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">
                        {t.calloutStrokeWidthLabel}
                      </span>
                      <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                        {Math.round(selectedCallout.strokeWidth ?? 6)}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={14}
                      step={1}
                      dir="ltr"
                      value={selectedCallout.strokeWidth ?? 6}
                      onChange={(e) => {
                        ensureSegmentPreviewVisible(selectedCallout);
                        onUpdateCallout(selectedCallout.id, {
                          strokeWidth: parseInt(e.target.value, 10),
                        });
                      }}
                      className="studio-slider w-full"
                    />
                  </div>
                )}

                {/* Corner Radius (for text / box) */}
                {selectedCallout.kind !== 'arrow' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">
                        {t.calloutRadiusLabel}
                      </span>
                      <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                        {Math.round(selectedCallout.borderRadius ?? 14)}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={32}
                      step={1}
                      dir="ltr"
                      value={selectedCallout.borderRadius ?? 14}
                      onChange={(e) => {
                        ensureSegmentPreviewVisible(selectedCallout);
                        onUpdateCallout(selectedCallout.id, {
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
                    <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">
                      {t.effectFadeLabel}
                    </span>
                    <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                      {selectedCallout.transitionDuration.toFixed(2)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    dir="ltr"
                    value={selectedCallout.transitionDuration}
                    onChange={(e) =>
                      onUpdateCallout(selectedCallout.id, {
                        transitionDuration: parseFloat(e.target.value),
                      })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <button
                    type="button"
                    onClick={() => onDuplicateCallout(selectedCallout.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] rounded-lg transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t.duplicateSegment}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCallout(selectedCallout.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#B91C1C] bg-[#FEE2E2] hover:bg-[#FECACA] border border-[#FCA5A5] dark:text-[#FCA5A5] dark:bg-[#1D151A] dark:hover:bg-[#2A1B22] dark:border-[#3F2028] rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.deleteSegment}</span>
                  </button>
                </div>
              </div>
            ) : selectedOverlay ? (
              <div className="space-y-5">
                {/* Effect Type & Canvas Drag Tip */}
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#161D2E] dark:border-[#2E3A56]">
                  <span className="text-xs font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">
                    {selectedOverlay.kind === 'spotlight'
                      ? t.spotlightTrackLabel
                      : t.blurTrackLabel}
                  </span>
                  <span className="text-[11px] text-[#5F6570] dark:text-[#98A2B8]">{t.onCanvasDragHint}</span>
                </div>

                {/* Shape Switcher */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                    {t.effectShapeLabel}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg">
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
                              : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#8E98B0] dark:hover:text-[#F1F3F8]'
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
                    <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                      {t.blurTargetLabel}
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg">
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
                                ? 'bg-[#0891B2] text-white dark:bg-[#06B6D4] dark:text-[#0B0D12] font-semibold'
                                : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#8E98B0] dark:hover:text-[#F1F3F8]'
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
                <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <label className="space-y-1.5">
                    <span className="block text-xs text-[#5F6570] dark:text-[#98A2B8]">{t.startTimeLabel}</span>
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
                    <span className="block text-xs text-[#5F6570] dark:text-[#98A2B8]">{t.endTimeLabel}</span>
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
                <div className="space-y-2 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">
                      {selectedOverlay.kind === 'spotlight'
                        ? t.spotlightIntensityLabel
                        : t.blurIntensityLabel}
                    </span>
                    <span className="font-mono-tabular text-[#3B5BDB] dark:text-[#4F6EF7] font-semibold">
                      {selectedOverlay.kind === 'spotlight'
                        ? `${Math.round(selectedOverlay.intensity * 100)}%`
                        : `${Math.round(selectedOverlay.intensity)}px`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={selectedOverlay.kind === 'spotlight' ? 0.15 : 0}
                    max={selectedOverlay.kind === 'spotlight' ? 0.92 : 50}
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
                    <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.effectFeatherLabel}</span>
                    <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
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
                      <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.effectRadiusLabel}</span>
                      <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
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
                    <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.effectFadeLabel}</span>
                    <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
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
                <div className="flex items-center gap-2 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <button
                    type="button"
                    onClick={() => onDuplicateOverlay(selectedOverlay.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] rounded-lg transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t.duplicateSegment}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteOverlay(selectedOverlay.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-[#B91C1C] bg-[#FEE2E2] hover:bg-[#FECACA] border border-[#FCA5A5] dark:text-[#FCA5A5] dark:bg-[#1D151A] dark:hover:bg-[#2A1B22] dark:border-[#3F2028] rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.deleteSegment}</span>
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}

        {activeTab === 'overlay' && (
          <div className="space-y-5">
            {/* Add Buttons */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">
                  {t.mediaOverlayTitle}
                </span>
              </div>
              <p className="text-[11px] text-[#5F6570] dark:text-[#7E889F] leading-relaxed">
                {t.mediaOverlaySubtitle}
              </p>

              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const hasLiveWebcam = mediaOverlays.some(
                      (l) => l.kind === 'webcam' && !l.url
                    );
                    if (hasLiveWebcam && webcamStatus === 'active') {
                      onStopWebcamOverlay();
                    } else {
                      onAddWebcamOverlay();
                    }
                  }}
                  className={`inline-flex items-center justify-center gap-1 py-2 px-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    mediaOverlays.some((l) => l.kind === 'webcam' && !l.url) &&
                    webcamStatus === 'active'
                      ? 'bg-[#FEE2E2] border-[#FCA5A5] text-[#B91C1C] dark:bg-[#DC2626]/15 dark:border-[#DC2626]/40 dark:text-[#FCA5A5]'
                      : 'bg-[#4F6EF7] border-[#4F6EF7] text-white hover:bg-[#3F5EE6]'
                  }`}
                >
                  {mediaOverlays.some((l) => l.kind === 'webcam' && !l.url) &&
                  webcamStatus === 'active' ? (
                    <>
                      <CameraOff className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t.mediaOverlayStopCam}</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t.mediaOverlayAddWebcam}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => mediaImageInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1 py-2 px-1.5 text-[11px] font-medium rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] border border-[#D3CDC1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:text-[#E2E8F0] dark:border-[#2E3A56] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38BDF8] shrink-0" />
                  <span className="truncate">{t.mediaOverlayAddImage}</span>
                </button>

                <button
                  type="button"
                  onClick={() => mediaVideoInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1 py-2 px-1.5 text-[11px] font-medium rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] border border-[#D3CDC1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:text-[#E2E8F0] dark:border-[#2E3A56] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Video className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
                  <span className="truncate">{t.mediaOverlayAddVideo}</span>
                </button>
              </div>

              <input
                ref={mediaImageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadMediaOverlayImage(file);
                  e.target.value = '';
                }}
              />
              <input
                ref={mediaVideoInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadMediaOverlayVideo(file);
                  e.target.value = '';
                }}
              />

              {webcamStatus === 'error' && webcamError && (
                <div className="p-2.5 rounded-lg bg-[#FEE2E2] border border-[#FCA5A5] text-[#B91C1C] dark:bg-[#DC2626]/10 dark:border-[#DC2626]/30 text-[11px] dark:text-[#FCA5A5]">
                  {t.mediaOverlayPermissionError}
                </div>
              )}
            </div>

            {/* Layers List */}
            {mediaOverlays.length === 0 ? (
              <div className="py-5 px-3 rounded-xl bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] text-center space-y-1.5">
                <p className="text-xs font-semibold text-[#333740] dark:text-[#CBD5E1]">
                  {t.mediaOverlayEmptyTitle}
                </p>
                <p className="text-[11px] text-[#5F6570] dark:text-[#7E889F] leading-relaxed">
                  {t.mediaOverlayEmptyBody}
                </p>
              </div>
            ) : (
              <div className="space-y-2 pt-3 border-t border-[#E5E0D6] dark:border-[#27314A]">
                <span className="block text-[11px] font-medium text-[#5F6570] dark:text-[#98A2B8]">
                  {t.mediaOverlayLayersLabel}
                </span>
                <div className="space-y-1.5">
                  {mediaOverlays.map((layer) => {
                    const active = selectedMediaOverlay?.id === layer.id;
                    const tag =
                      layer.kind === 'webcam'
                        ? t.mediaOverlayWebcamTag
                        : layer.kind === 'image'
                        ? t.mediaOverlayImageTag
                        : t.mediaOverlayVideoTag;
                    return (
                      <div
                        key={layer.id}
                        onClick={() => onSelectMediaOverlay(layer.id)}
                        className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#4F6EF7]/15 border-[#4F6EF7] text-[#1A1C20] dark:text-[#F1F3F8]'
                            : 'bg-[#EAE6DD] border-[#D3CDC1] text-[#333740] hover:border-[#9CA3AF] dark:bg-[#161D2E] dark:border-[#2E3A56] dark:text-[#CBD5E1] dark:hover:border-[#3D4C6E]'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="px-1.5 py-0.5 text-[9px] font-semibold rounded bg-[#F7F5F0] text-[#5F6570] border border-[#D3CDC1] dark:bg-[#0D101A] dark:text-[#98A2B8] dark:border-[#2B354E] shrink-0">
                            {tag}
                          </span>
                          <span className="truncate font-medium">{layer.name}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateMediaOverlay(layer.id, { visible: !layer.visible });
                            }}
                            className="p-1 rounded text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#DFDAD0] dark:text-[#98A2B8] dark:hover:text-white dark:hover:bg-[#1B202C] cursor-pointer"
                          >
                            {layer.visible ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteMediaOverlay(layer.id);
                            }}
                            className="p-1 rounded text-[#B91C1C] hover:bg-[#FEE2E2] dark:text-[#FCA5A5] dark:hover:text-[#F87171] dark:hover:bg-[#2A1B22] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Selected Media Layer Properties */}
            {selectedMediaOverlay && (
              <div className="space-y-4 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                <div className="px-2.5 py-1.5 rounded-lg bg-[#EAE6DD] border border-[#D3CDC1] text-[11px] text-[#5F6570] dark:bg-[#161D2E] dark:border-[#2E3A56] dark:text-[#98A2B8]">
                  {t.mediaOverlayDragHint}
                </div>

                {selectedMediaOverlay.kind === 'webcam' &&
                  !selectedMediaOverlay.url &&
                  cameraDevices.length > 0 && (
                    <label className="block space-y-1.5">
                      <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                        {t.mediaOverlayCameraLabel}
                      </span>
                      <select
                        value={activeDeviceId || selectedMediaOverlay.deviceId || ''}
                        onChange={(e) => onSwitchCamera(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-[#EAE6DD] border border-[#D3CDC1] text-[#1A1C20] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg dark:text-[#F1F3F8] focus:outline-none focus:border-[#4F6EF7] cursor-pointer"
                      >
                        {cameraDevices.map((dev) => (
                          <option key={dev.deviceId} value={dev.deviceId}>
                            {dev.label || t.mediaOverlayDefaultCamera}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                {/* Frame Shape */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                    {t.effectShapeLabel}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg">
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
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateMediaOverlay(selectedMediaOverlay.id, { shape: opt.id })
                        }
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-[11px] rounded-md transition-colors cursor-pointer ${
                          selectedMediaOverlay.shape === opt.id
                            ? 'bg-[#4F6EF7] text-white font-semibold'
                            : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#8E98B0] dark:hover:text-[#F1F3F8]'
                        }`}
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Position Snap */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                    {t.mediaOverlayPositionLabel}
                  </span>
                  <div className="grid grid-cols-5 gap-1 p-1 bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg">
                    {[
                      { label: '↙', x: 0.14, y: 0.82, title: t.mediaOverlaySnapBL },
                      { label: '↘', x: 0.86, y: 0.82, title: t.mediaOverlaySnapBR },
                      { label: '↖', x: 0.14, y: 0.18, title: t.mediaOverlaySnapTL },
                      { label: '↗', x: 0.86, y: 0.18, title: t.mediaOverlaySnapTR },
                      { label: '•', x: 0.5, y: 0.5, title: t.mediaOverlaySnapCenter },
                    ].map((pos) => (
                      <button
                        key={pos.title}
                        type="button"
                        title={pos.title}
                        onClick={() =>
                          onUpdateMediaOverlay(selectedMediaOverlay.id, {
                            x: pos.x,
                            y: pos.y,
                          })
                        }
                        className="py-1.5 text-xs rounded-md text-[#333740] hover:bg-[#F7F5F0] hover:text-[#1A1C20] dark:text-[#CBD5E1] dark:hover:bg-[#1D263B] dark:hover:text-white transition-colors cursor-pointer"
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Size */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.mediaOverlaySizeLabel}</span>
                    <span className="font-mono-tabular text-[#3B5BDB] dark:text-[#4F6EF7] font-semibold">
                      {Math.round(selectedMediaOverlay.size * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.08}
                    max={0.85}
                    step={0.01}
                    dir="ltr"
                    value={selectedMediaOverlay.size}
                    onChange={(e) =>
                      onUpdateMediaOverlay(selectedMediaOverlay.id, {
                        size: parseFloat(e.target.value),
                      })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                {/* Corner Radius (for square / rectangle) */}
                {selectedMediaOverlay.shape !== 'circle' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">
                        {t.mediaOverlayRadiusLabel}
                      </span>
                      <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                        {selectedMediaOverlay.borderRadius}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={64}
                      step={2}
                      dir="ltr"
                      value={selectedMediaOverlay.borderRadius}
                      onChange={(e) =>
                        onUpdateMediaOverlay(selectedMediaOverlay.id, {
                          borderRadius: parseInt(e.target.value, 10),
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                )}

                {/* Border Width & Color */}
                <div className="space-y-2 pt-3 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">
                      {t.mediaOverlayBorderWidthLabel}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                        {selectedMediaOverlay.borderWidth}px
                      </span>
                      <input
                        type="color"
                        aria-label={t.mediaOverlayBorderColorLabel}
                        value={selectedMediaOverlay.borderColor || '#FFFFFF'}
                        onChange={(e) =>
                          onUpdateMediaOverlay(selectedMediaOverlay.id, {
                            borderColor: e.target.value,
                          })
                        }
                        className="w-6 h-6 rounded border border-[#C9C3B8] dark:border-[#2D3446] bg-transparent cursor-pointer"
                      />
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={14}
                    step={1}
                    dir="ltr"
                    value={selectedMediaOverlay.borderWidth}
                    onChange={(e) =>
                      onUpdateMediaOverlay(selectedMediaOverlay.id, {
                        borderWidth: parseInt(e.target.value, 10),
                      })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                {/* Shadow & Opacity */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#333740] dark:text-[#CBD5E1]">{t.mediaOverlayShadowLabel}</span>
                      <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                        {Math.round(selectedMediaOverlay.shadowIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      dir="ltr"
                      value={selectedMediaOverlay.shadowIntensity}
                      onChange={(e) =>
                        onUpdateMediaOverlay(selectedMediaOverlay.id, {
                          shadowIntensity: parseFloat(e.target.value),
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#333740] dark:text-[#CBD5E1]">{t.mediaOverlayOpacityLabel}</span>
                      <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                        {Math.round(selectedMediaOverlay.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      dir="ltr"
                      value={selectedMediaOverlay.opacity}
                      onChange={(e) =>
                        onUpdateMediaOverlay(selectedMediaOverlay.id, {
                          opacity: parseFloat(e.target.value),
                        })
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                </div>

                {/* Toggles: Mirror / Loop / Mute / Always Visible */}
                <div className="space-y-2.5 pt-3 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#333740] dark:text-[#CBD5E1]">
                      <FlipHorizontal2 className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#4F6EF7]" />
                      <span>{t.mediaOverlayMirrorLabel}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={selectedMediaOverlay.mirror}
                      onChange={(e) =>
                        onUpdateMediaOverlay(selectedMediaOverlay.id, {
                          mirror: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded border-[#C9C3B8] bg-[#EAE6DD] dark:border-[#363E52] dark:bg-[#0B0D12] text-[#4F6EF7]"
                    />
                  </label>

                  {(selectedMediaOverlay.kind === 'video' ||
                    (selectedMediaOverlay.kind === 'webcam' &&
                      Boolean(selectedMediaOverlay.url))) && (
                    <>
                      <label className="flex items-center justify-between cursor-pointer">
                        <span className="text-xs text-[#333740] dark:text-[#CBD5E1]">
                          {t.mediaOverlayLoopLabel}
                        </span>
                        <input
                          type="checkbox"
                          checked={selectedMediaOverlay.loop !== false}
                          onChange={(e) =>
                            onUpdateMediaOverlay(selectedMediaOverlay.id, {
                              loop: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-[#C9C3B8] bg-[#EAE6DD] dark:border-[#363E52] dark:bg-[#0B0D12] text-[#4F6EF7]"
                        />
                      </label>

                      <label className="flex items-center justify-between cursor-pointer">
                        <span className="text-xs text-[#333740] dark:text-[#CBD5E1]">
                          {t.mediaOverlayMuteLabel}
                        </span>
                        <input
                          type="checkbox"
                          checked={selectedMediaOverlay.muted !== false}
                          onChange={(e) =>
                            onUpdateMediaOverlay(selectedMediaOverlay.id, {
                              muted: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-[#C9C3B8] bg-[#EAE6DD] dark:border-[#363E52] dark:bg-[#0B0D12] text-[#4F6EF7]"
                        />
                      </label>
                    </>
                  )}

                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs text-[#333740] dark:text-[#CBD5E1]">
                      {t.mediaOverlayAlwaysVisible}
                    </span>
                    <input
                      type="checkbox"
                      checked={selectedMediaOverlay.alwaysVisible !== false}
                      onChange={(e) => {
                        const alwaysVisible = e.target.checked;
                        onUpdateMediaOverlay(selectedMediaOverlay.id, {
                          alwaysVisible,
                          startTime: selectedMediaOverlay.startTime ?? 0,
                          endTime:
                            selectedMediaOverlay.endTime ?? Math.max(0.5, duration),
                          ...(alwaysVisible ? { sourceOffset: 0 } : {}),
                        });
                      }}
                      className="h-4 w-4 rounded border-[#C9C3B8] bg-[#EAE6DD] dark:border-[#363E52] dark:bg-[#0B0D12] text-[#4F6EF7]"
                    />
                  </label>

                  {selectedMediaOverlay.alwaysVisible === false && (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <label className="space-y-1">
                        <span className="block text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                          {t.startTimeLabel}
                        </span>
                        <NumericTimeInput
                          min={0}
                          max={Math.max(0, (selectedMediaOverlay.endTime ?? duration) - 0.2)}
                          value={selectedMediaOverlay.startTime ?? 0}
                          onChange={(val) =>
                            onUpdateMediaOverlay(selectedMediaOverlay.id, {
                              startTime: val,
                            })
                          }
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="block text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                          {t.endTimeLabel}
                        </span>
                        <NumericTimeInput
                          min={(selectedMediaOverlay.startTime ?? 0) + 0.2}
                          max={duration}
                          value={selectedMediaOverlay.endTime ?? duration}
                          onChange={(val) =>
                            onUpdateMediaOverlay(selectedMediaOverlay.id, {
                              endTime: val,
                            })
                          }
                        />
                      </label>
                    </div>
                  )}

                  {(onSplitMediaOverlay || onDuplicateMediaOverlay) && (
                    <div className="flex items-center gap-2 pt-2">
                      {onSplitMediaOverlay && (
                        <button
                          type="button"
                          disabled={(() => {
                            const s =
                              selectedMediaOverlay.alwaysVisible !== false
                                ? 0
                                : selectedMediaOverlay.startTime ?? 0;
                            const e =
                              selectedMediaOverlay.alwaysVisible !== false
                                ? duration
                                : selectedMediaOverlay.endTime ?? duration;
                            return currentTime - s < 0.25 || e - currentTime < 0.25;
                          })()}
                          onClick={() => onSplitMediaOverlay(selectedMediaOverlay.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-medium text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] rounded-lg disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        >
                          <Scissors className="w-3.5 h-3.5 text-[#E11D48] dark:text-[#F43F5E]" />
                          <span>{t.splitMediaOverlayBtn}</span>
                        </button>
                      )}
                      {onDuplicateMediaOverlay && (
                        <button
                          type="button"
                          onClick={() => onDuplicateMediaOverlay(selectedMediaOverlay.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-medium text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] rounded-lg transition-colors cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{t.duplicateSegment}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'audio' && (
          <div className="space-y-5">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">
                <Volume2 className="w-4 h-4 text-[#3B5BDB] dark:text-[#4F6EF7]" />
                <span>{t.audioSectionTitle}</span>
              </div>
              {!sourceHasAudio && (
                <p className="text-[11px] text-[#B45309] dark:text-[#FBBF24] leading-relaxed">
                  {t.audioNoTrackNotice}
                </p>
              )}
            </div>

            {/* Original Audio Gain + Fade In/Out */}
            <div className="p-3.5 rounded-xl bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#161D2E] dark:border-[#2E3A56] space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">
                    {t.audioSourceVolumeLabel}
                  </span>
                  <span className="font-mono-tabular text-[#3B5BDB] dark:text-[#4F6EF7] font-semibold">
                    {Math.round(audioConfig.sourceVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  dir="ltr"
                  disabled={Boolean(audioConfig.bgmUrl && audioConfig.bgmReplaceOriginal)}
                  value={audioConfig.sourceVolume}
                  onChange={(e) =>
                    onUpdateAudio({ sourceVolume: parseFloat(e.target.value) })
                  }
                  className="studio-slider w-full disabled:opacity-40"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#D3CDC1] dark:border-[#27314A]">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#5F6570] dark:text-[#98A2B8]">
                      {t.audioFadeInLabel}
                    </span>
                    <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
                      {audioConfig.fadeInDuration.toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    step={0.1}
                    dir="ltr"
                    value={audioConfig.fadeInDuration}
                    onChange={(e) =>
                      onUpdateAudio({ fadeInDuration: parseFloat(e.target.value) })
                    }
                    className="studio-slider w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#5F6570] dark:text-[#98A2B8]">
                      {t.audioFadeOutLabel}
                    </span>
                    <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
                      {audioConfig.fadeOutDuration.toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    step={0.1}
                    dir="ltr"
                    value={audioConfig.fadeOutDuration}
                    onChange={(e) =>
                      onUpdateAudio({ fadeOutDuration: parseFloat(e.target.value) })
                    }
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            </div>

            {/* Background Music Track */}
            <div className="p-3.5 rounded-xl bg-[#EAE6DD] border border-[#D3CDC1] dark:bg-[#161D2E] dark:border-[#2E3A56] space-y-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">
                <Music className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#4F6EF7]" />
                <span>{t.audioBgmTitle}</span>
              </div>

              <input
                ref={bgmFileRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadBgm(file);
                  e.target.value = '';
                }}
              />

              {!audioConfig.bgmUrl ? (
                <button
                  type="button"
                  onClick={() => bgmFileRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 py-3 px-3 rounded-lg border border-dashed border-[#B8B2A6] hover:border-[#4F6EF7] bg-[#F7F5F0]/80 hover:bg-[#F7F5F0] dark:border-[#344263] dark:hover:border-[#4F6EF7] dark:bg-[#0D101A] dark:hover:bg-[#192032] text-xs font-medium text-[#333740] dark:text-[#CBD5E1] transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-[#4F6EF7]" />
                  <span>{t.audioBgmUploadBtn}</span>
                </button>
              ) : (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#F7F5F0] border border-[#D3CDC1] dark:bg-[#0D101A] dark:border-[#2B354E]">
                    <div className="min-w-0 flex items-center gap-2">
                      <Music className="w-3.5 h-3.5 text-[#4F6EF7] shrink-0" />
                      <span className="text-xs font-medium text-[#1A1C20] dark:text-[#F1F3F8] truncate">
                        {audioConfig.bgmName || 'bgm'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => bgmFileRef.current?.click()}
                        className="px-2 py-1 rounded text-[10px] font-medium bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] dark:bg-[#1D263B] dark:hover:bg-[#26324E] dark:text-[#E2E8F0] cursor-pointer"
                      >
                        {t.audioBgmReplaceBtn}
                      </button>
                      <button
                        type="button"
                        onClick={onRemoveBgm}
                        title={t.audioBgmRemoveBtn}
                        aria-label={t.audioBgmRemoveBtn}
                        className="p-1 rounded text-[#B91C1C] hover:bg-[#FEE2E2] dark:text-[#FCA5A5] dark:hover:bg-[#2A1B22] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#333740] dark:text-[#CBD5E1]">
                        {t.audioBgmVolumeLabel}
                      </span>
                      <span className="font-mono-tabular text-[#3B5BDB] dark:text-[#4F6EF7] font-semibold">
                        {Math.round(audioConfig.bgmVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      dir="ltr"
                      value={audioConfig.bgmVolume}
                      onChange={(e) =>
                        onUpdateAudio({ bgmVolume: parseFloat(e.target.value) })
                      }
                      className="studio-slider w-full"
                    />
                  </div>

                  <label className="flex items-center justify-between cursor-pointer pt-1">
                    <span className="text-xs text-[#333740] dark:text-[#CBD5E1]">
                      {t.audioBgmReplaceOriginalLabel}
                    </span>
                    <input
                      type="checkbox"
                      checked={audioConfig.bgmReplaceOriginal}
                      onChange={(e) =>
                        onUpdateAudio({ bgmReplaceOriginal: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-[#C9C3B8] bg-[#F7F5F0] dark:border-[#363E52] dark:bg-[#0B0D12] text-[#4F6EF7]"
                    />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs text-[#333740] dark:text-[#CBD5E1]">
                      {t.audioBgmLoopLabel}
                    </span>
                    <input
                      type="checkbox"
                      checked={audioConfig.bgmLoop}
                      onChange={(e) =>
                        onUpdateAudio({ bgmLoop: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-[#C9C3B8] bg-[#F7F5F0] dark:border-[#363E52] dark:bg-[#0B0D12] text-[#4F6EF7]"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'frame' && (
          <div className="space-y-5">
            {/* Aspect Ratio Selector */}
            <div className="space-y-2.5">
              <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                {t.aspectRatioLabel}
              </span>
              <div className="grid grid-cols-5 gap-1.5 p-1 bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg">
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
                          : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#8E98B0] dark:hover:text-[#F1F3F8]'
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Outer Margin / Padding */}
            <div className="space-y-2 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.paddingLabel}</span>
                <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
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
                <div className="space-y-3 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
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
                        className="text-[11px] text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#F1F3F8] transition-colors cursor-pointer"
                      >
                        {t.freeResetBtn}
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#5F6570] dark:text-[#98A2B8]">{t.freeScaleLabel}</span>
                      <span className="font-mono-tabular text-[#3B5BDB] dark:text-[#4F6EF7] font-semibold">
                        {freeScale.toFixed(2)}×
                      </span>
                    </div>
                    <div className="relative flex items-center">
                      <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 w-0.5 h-2.5 bg-[#94A3B8]/80 dark:bg-[#475569]/70 rounded-full" />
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
                      <div className="flex justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                        <span>{t.freeOffsetXLabel}</span>
                        <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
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
                      <div className="flex justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                        <span>{t.freeOffsetYLabel}</span>
                        <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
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

            {/* Corner Radius */}
            <div className="space-y-2 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.radiusLabel}</span>
                <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">{frame.borderRadius}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={64}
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
                <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.shadowLabel}</span>
                <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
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

            {/* Shadow Position (Left / Right / Top / Bottom / Center) */}
            {(() => {
              const sx = frame.shadowOffsetX ?? 0;
              const sy = frame.shadowOffsetY ?? 0.5;
              const posPresets = [
                { id: 'center', label: t.shadowPosCenter, x: 0, y: 0 },
                { id: 'bottom', label: t.shadowPosBottom, x: 0, y: 0.5 },
                { id: 'top', label: t.shadowPosTop, x: 0, y: -0.5 },
                { id: 'right', label: t.shadowPosRight, x: 0.5, y: 0 },
                { id: 'left', label: t.shadowPosLeft, x: -0.5, y: 0 },
              ];

              return (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                      {t.shadowPositionLabel}
                    </span>
                    <div className="grid grid-cols-5 gap-1 p-0.5 bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-md">
                      {posPresets.map((p) => {
                        const active = Math.abs(sx - p.x) < 0.08 && Math.abs(sy - p.y) < 0.08;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              onUpdateFrame({ shadowOffsetX: p.x, shadowOffsetY: p.y })
                            }
                            className={`px-1.5 py-0.5 text-[10px] rounded transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-[#4F6EF7] text-white font-semibold'
                                : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#8E98B0] dark:hover:text-[#F1F3F8]'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                        <span>{t.shadowPosXLabel}</span>
                        <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
                          {Math.round(sx * 100)}%
                        </span>
                      </div>
                      <div className="relative flex items-center">
                        <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 w-0.5 h-2 bg-[#94A3B8]/80 dark:bg-[#475569]/70 rounded-full" />
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          dir="ltr"
                          value={sx}
                          onChange={(e) =>
                            onUpdateFrame({ shadowOffsetX: parseFloat(e.target.value) })
                          }
                          className="studio-slider w-full relative z-10"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8]">
                        <span>{t.shadowPosYLabel}</span>
                        <span className="font-mono-tabular text-[#333740] dark:text-[#CBD5E1]">
                          {Math.round(sy * 100)}%
                        </span>
                      </div>
                      <div className="relative flex items-center">
                        <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 w-0.5 h-2 bg-[#94A3B8]/80 dark:bg-[#475569]/70 rounded-full" />
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          dir="ltr"
                          value={sy}
                          onChange={(e) =>
                            onUpdateFrame({ shadowOffsetY: parseFloat(e.target.value) })
                          }
                          className="studio-slider w-full relative z-10"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Minimal Window Header */}
            <div className="space-y-3 pt-4 border-t border-[#E5E0D6] dark:border-[#27314A]">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">{t.windowBarLabel}</span>
                <input
                  type="checkbox"
                  checked={frame.showWindowBar}
                  onChange={(e) => onUpdateFrame({ showWindowBar: e.target.checked })}
                  className="h-4 w-4 rounded border-[#C9C3B8] bg-[#EAE6DD] dark:border-[#363E52] dark:bg-[#0B0D12] text-[#4F6EF7]"
                />
              </label>

              {frame.showWindowBar && (
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg">
                  {(['dark', 'light'] as const).map((theme) => (
                    <button
                      key={theme}
                      type="button"
                      onClick={() => onUpdateFrame({ windowBarTheme: theme })}
                      className={`py-1.5 text-xs rounded-md transition-colors cursor-pointer ${
                        frame.windowBarTheme === theme
                          ? 'bg-[#F7F5F0] text-[#1A1C20] shadow-xs dark:bg-[#1D263B] dark:text-[#F1F3F8] font-medium'
                          : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#CBD5E1]'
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
              <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">{t.bgTypeLabel}</span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg">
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
                        ? 'bg-[#F7F5F0] text-[#1A1C20] shadow-xs dark:bg-[#1D263B] dark:text-[#F1F3F8] font-medium'
                        : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#CBD5E1]'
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
                          ? 'border-[#4F6EF7] bg-[#4F6EF7]/12 dark:bg-[#1D263B]'
                          : 'border-[#D3CDC1] hover:border-[#9CA3AF] bg-[#EAE6DD] dark:border-[#2E3A56] dark:hover:border-[#3D4C6E] dark:bg-[#161D2E]'
                      }`}
                    >
                      <div
                        className="h-11 w-full rounded-md mb-1.5"
                        style={{ background: cssGrad }}
                      />
                      <span className="block text-[11px] text-[#333740] dark:text-[#CBD5E1] truncate px-0.5">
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
                            : 'border-[#C9C3B8] dark:border-[#2D3446]'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>

                <label className="flex items-center justify-between pt-3 border-t border-[#E5E0D6] dark:border-[#27314A] cursor-pointer">
                  <span className="text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">{t.solidColorLabel}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                      {background.solidColor.toUpperCase()}
                    </span>
                    <input
                      type="color"
                      value={background.solidColor}
                      onChange={(e) => onUpdateBackground({ solidColor: e.target.value })}
                      className="w-8 h-8 rounded border border-[#C9C3B8] dark:border-[#2D3446] bg-transparent cursor-pointer"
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
                    <div className="relative h-28 rounded-lg overflow-hidden border border-[#D3CDC1] dark:border-[#2E3A56]">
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
                        className="flex-1 py-2 px-3 text-xs font-medium text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#E2E8F0] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] rounded-lg transition-colors cursor-pointer"
                      >
                        {t.uploadBgImage}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateBackground({ imageUrl: null })}
                        className="py-2 px-3 text-xs font-medium text-[#B91C1C] bg-[#FEE2E2] hover:bg-[#FECACA] border border-[#FCA5A5] dark:text-[#FCA5A5] dark:bg-[#1D151A] dark:hover:bg-[#2A1B22] dark:border-[#3F2028] rounded-lg transition-colors cursor-pointer"
                      >
                        {t.removeBgImage}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => bgFileRef.current?.click()}
                    className="w-full py-6 px-4 border border-dashed border-[#C9C3B8] hover:border-[#4F6EF7] rounded-lg flex flex-col items-center gap-2 text-xs text-[#333740] bg-[#EAE6DD] dark:border-[#344263] dark:text-[#CBD5E1] dark:bg-[#0D101A] transition-colors cursor-pointer"
                  >
                    <Upload className="w-5 h-5 text-[#5F6570] dark:text-[#7E889F]" />
                    <span>{t.uploadBgImage}</span>
                  </button>
                )}

                <div className="space-y-2 pt-3 border-t border-[#E5E0D6] dark:border-[#27314A]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#333740] dark:text-[#CBD5E1]">{t.bgBlurLabel}</span>
                    <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">{background.imageBlur}px</span>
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
                    <span className="text-[#333740] dark:text-[#CBD5E1]">{t.bgDimLabel}</span>
                    <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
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
      </div>
    </aside>
  );
};
