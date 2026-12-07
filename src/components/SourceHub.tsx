import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Upload, Play, Pause, Square, X, AlertCircle, ExternalLink, MousePointer, Lock, Camera } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { CameraDeviceInfo, WebcamStatus } from '../hooks/useMediaOverlays';
import { RecorderOptions } from '../hooks/useScreenRecorder';
import {
  CursorConfig,
  DesktopCaptureSource,
  Language,
  MediaOverlayLayer,
  RecordingQuality,
  SavedProjectSummary,
} from '../types/studio';
import { CapturePickerModal } from './CapturePickerModal';
import { CursorStudioPanel } from './CursorStudioPanel';
import { MediaOverlaySetupCard } from './MediaOverlaySetupCard';
import { PWAInstallButton } from './PWAInstallButton';
import { SavedProjectsShelf } from './SavedProjectsShelf';

interface SourceHubProps {
  t: Translations;
  lang: Language;
  isPro: boolean;
  isModal?: boolean;
  isRecorderSupported: boolean;
  isPolicyBlocked: boolean;
  isRecording: boolean;
  isPaused: boolean;
  elapsedSeconds: number;
  countdown: number | null;
  savedProjects: SavedProjectSummary[];
  activeProjectId: string | null;
  cursor: CursorConfig;
  onUpdateCursor: (patch: Partial<CursorConfig>) => void;
  mediaOverlays: MediaOverlayLayer[];
  selectedMediaOverlayId: string | null;
  webcamStream: MediaStream | null;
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
  onDeleteMediaOverlay: (id: string) => void;
  onStartRecording: (opts: RecorderOptions) => void;
  onStopRecording: () => void;
  onPauseToggle: () => void;
  onCancelRecording: () => void;
  onUploadFile: (file: File) => void;
  onLoadSample: () => void;
  onOpenProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onRequirePro: (featureLabel: string) => void;
  onCloseModal?: () => void;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const SourceHub: React.FC<SourceHubProps> = ({
  t,
  lang,
  isPro,
  isModal = false,
  isRecorderSupported,
  isPolicyBlocked,
  isRecording,
  isPaused,
  elapsedSeconds,
  countdown,
  savedProjects,
  activeProjectId,
  cursor,
  onUpdateCursor,
  mediaOverlays,
  selectedMediaOverlayId,
  webcamStream,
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
  onDeleteMediaOverlay,
  onStartRecording,
  onStopRecording,
  onPauseToggle,
  onCancelRecording,
  onUploadFile,
  onLoadSample,
  onOpenProject,
  onDeleteProject,
  onRequirePro,
  onCloseModal,
}) => {
  const [includeSystemAudio, setIncludeSystemAudio] = useState(true);
  const [includeMicAudio, setIncludeMicAudio] = useState(false);
  const [includeWindowPopups, setIncludeWindowPopups] = useState(true);
  const [fps, setFps] = useState<30 | 60 | 120>(() => {
    if (!isPro || typeof window === 'undefined') return 30;
    try {
      const saved = Number(window.localStorage.getItem('zoomix_rec_fps_v1'));
      if (saved === 60 || saved === 120) return saved;
    } catch {
      // ignore storage read error
    }
    return 30;
  });
  const [quality, setQuality] = useState<RecordingQuality>(() => {
    if (!isPro || typeof window === 'undefined') return 'medium';
    try {
      const saved = window.localStorage.getItem('zoomix_rec_quality_v1');
      if (saved === 'medium' || saved === 'good' || saved === 'excellent') return saved;
    } catch {
      // ignore storage read error
    }
    return 'medium';
  });
  const [rightStudioTab, setRightStudioTab] = useState<'cursor' | 'overlay'>('cursor');
  const [isDragging, setIsDragging] = useState(false);
  const [showCapturePicker, setShowCapturePicker] = useState(false);
  const [captureSources, setCaptureSources] = useState<DesktopCaptureSource[]>([]);
  const [isLoadingSources, setIsLoadingSources] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hudCamVideoRef = useRef<HTMLVideoElement | null>(null);

  const hasVisibleMediaOverlay = mediaOverlays.some((l) => l.visible);
  const activeWebcamStream =
    webcamStatus === 'active' &&
    webcamStream &&
    mediaOverlays.some((l) => l.kind === 'webcam' && l.visible)
      ? webcamStream
      : null;

  useEffect(() => {
    const el = hudCamVideoRef.current;
    if (!el) return;
    if (activeWebcamStream) {
      el.srcObject = activeWebcamStream;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [activeWebcamStream, isRecording, countdown]);

  const kadrDesktop =
    typeof window !== 'undefined'
      ? (window as unknown as {
          kadrDesktop?: {
            isElectron?: boolean;
            isTauri?: boolean;
            isDesktop?: boolean;
            listCaptureSources?: () => Promise<DesktopCaptureSource[]>;
            updateOverlayConfig?: (cfg: CursorConfig) => Promise<boolean>;
          };
        }).kadrDesktop
      : undefined;

  useEffect(() => {
    if (!isPro) {
      setQuality('medium');
      setFps(30);
    } else if (typeof window !== 'undefined') {
      try {
        const savedQuality = window.localStorage.getItem('zoomix_rec_quality_v1');
        if (savedQuality === 'medium' || savedQuality === 'good' || savedQuality === 'excellent') {
          setQuality(savedQuality);
        }
        const savedFps = Number(window.localStorage.getItem('zoomix_rec_fps_v1'));
        if (savedFps === 30 || savedFps === 60 || savedFps === 120) {
          setFps(savedFps);
        }
      } catch {
        // ignore storage read error
      }
    }
  }, [isPro]);

  useEffect(() => {
    if (isRecording && kadrDesktop?.updateOverlayConfig) {
      kadrDesktop.updateOverlayConfig(cursor).catch(() => {});
    }
  }, [isRecording, cursor, kadrDesktop]);

  const loadDesktopSources = async () => {
    if (!kadrDesktop?.listCaptureSources) return;
    setIsLoadingSources(true);
    try {
      const list = await kadrDesktop.listCaptureSources();
      setCaptureSources(list);
    } catch {
      setCaptureSources([]);
    } finally {
      setIsLoadingSources(false);
    }
  };

  const handleTriggerStartRecording = async () => {
    if (kadrDesktop?.listCaptureSources) {
      setShowCapturePicker(true);
      await loadDesktopSources();
      return;
    }

    onStartRecording({
      includeSystemAudio,
      includeMicAudio,
      fps,
      quality,
      hideSystemCursor: false,
      includeWindowPopups: false,
      cursorConfig: cursor,
      webcamStream: activeWebcamStream,
    });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  // Live Recording / Countdown View
  if (countdown !== null || isRecording) {
    return (
      <div className="w-full max-w-lg mx-auto bg-[#F7F5F0] border border-[#DDD8CE] dark:bg-[#141A29] dark:border-[#303B56] rounded-xl p-8 text-center shadow-sm">
        {countdown !== null ? (
          <div className="space-y-4">
            <p className="text-sm text-[#5F6570] dark:text-[#98A2B8]">{t.countdownLabel}</p>
            <div className="text-5xl font-bold font-mono-tabular text-[#4F6EF7]">{countdown}</div>
            <button
              type="button"
              onClick={onCancelRecording}
              className="px-4 py-2 text-xs font-medium text-[#333740] bg-[#EAE6DD] hover:bg-[#DFDAD0] dark:text-[#CBD5E1] dark:bg-[#1D263B] dark:hover:bg-[#26324E] rounded-lg transition-colors cursor-pointer"
            >
              {t.cancelBtn}
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center justify-center gap-2.5">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  isPaused ? 'bg-[#D97706]' : 'bg-[#E5484D] animate-pulse'
                }`}
              />
              <span className="text-sm font-medium text-[#1A1C20] dark:text-[#F1F3F8]">
                {isPaused ? t.recordingPaused : t.recordingLive}
              </span>
            </div>

            <div className="space-y-1">
              <div className="text-4xl font-semibold font-mono-tabular text-[#1A1C20] dark:text-[#F1F3F8]">
                {formatClock(elapsedSeconds)}
                {!isPro && (
                  <span className="text-lg text-[#5F6570] dark:text-[#98A2B8]"> / 01:00</span>
                )}
              </div>
              {!isPro && (
                <p className="text-xs text-[#B45309] dark:text-[#FCD34D]">
                  {t.trialRecordingLimitHint}
                </p>
              )}
            </div>

            {activeWebcamStream && (
              <div className="flex justify-center">
                <div className="w-24 h-16 rounded-xl overflow-hidden border border-[#4F6EF7]/60 bg-[#EAE6DD] dark:bg-[#0B0D12] shadow-lg">
                  <video
                    ref={hudCamVideoRef}
                    muted
                    playsInline
                    autoPlay
                    className="w-full h-full object-cover"
                    style={{
                      transform: mediaOverlays.find((l) => l.kind === 'webcam')?.mirror
                        ? 'scaleX(-1)'
                        : undefined,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onPauseToggle}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#F1F3F8] dark:bg-[#1D263B] dark:hover:bg-[#26324E] dark:border-[#38476B] rounded-lg transition-colors cursor-pointer"
              >
                {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{isPaused ? t.resumeRecordingBtn : t.pauseRecordingBtn}</span>
              </button>

              <button
                type="button"
                onClick={onStopRecording}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#E5484D] hover:bg-[#D1383D] rounded-lg transition-colors cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{t.stopRecordingBtn}</span>
              </button>

              <button
                type="button"
                onClick={onCancelRecording}
                className="px-3.5 py-2.5 text-xs font-medium text-[#5F6570] hover:text-[#1A1C20] dark:text-[#98A2B8] dark:hover:text-[#F1F3F8] transition-colors cursor-pointer"
              >
                {t.cancelBtn}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`w-full max-w-[1380px] mx-auto ${
        isModal
          ? 'bg-[#F7F5F0] border border-[#DDD8CE] dark:bg-[#161D2E] dark:border-[#344263] rounded-xl p-4 md:p-5 relative shadow-2xl'
          : 'py-1'
      }`}
    >
      {isModal && onCloseModal && (
        <button
          type="button"
          onClick={onCloseModal}
          aria-label={t.closeBtn}
          className="absolute top-3.5 end-3.5 p-1.5 text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-[#F1F3F8] rounded-lg dark:hover:bg-[#222B42] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {isModal ? (
        <div className="flex items-center gap-2.5 mb-3.5">
          <img
            src="/zoomix-emblem.png"
            alt={t.brandName}
            className="h-5 w-auto object-contain select-none"
          />
          <h2 className="text-base font-bold text-[#1A1C20] dark:text-[#F1F3F8]">{t.navSource}</h2>
        </div>
      ) : (
        <div className="max-w-4xl mx-auto text-center mb-3.5 flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-3.5">
          <img
            src="/assets/aistudio/Zoomix_Studio_Logo_cb1fd7b0.png"
            alt={t.brandName}
            className="h-12 md:h-14 w-auto object-contain select-none shrink-0"
          />
          <h1 className="text-lg md:text-2xl font-bold text-[#1A1C20] dark:text-[#F1F3F8] tracking-tight text-balance">
            {t.heroTitle}
          </h1>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Column 1: Screen Capture Setup + Upload / Sample */}
        <div className="lg:col-span-5 flex flex-col gap-3.5">
          <div className="bg-[#F7F5F0] border border-[#DDD8CE] dark:bg-[#141A29] dark:border-[#2E3A56] rounded-xl p-4 flex flex-col justify-between gap-3 shadow-xs">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-[#1A1C20] dark:text-[#F1F3F8]">
                <Monitor className="w-4 h-4 text-[#4F6EF7]" />
                <h2 className="text-sm font-semibold">{t.recorderTitle}</h2>
              </div>

              {!isRecorderSupported && (
                <div className="flex items-start gap-2 p-2.5 rounded-lg bg-[#D97706]/10 border border-[#D97706]/30 text-[11px] text-[#92400E] dark:text-[#FCD34D] leading-snug">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t.browserNoScreenCapture}</span>
                </div>
              )}

              {isRecorderSupported && isPolicyBlocked && (
                <div className="space-y-2 p-2.5 rounded-lg bg-[#D97706]/10 border border-[#D97706]/30 text-[11px] text-[#92400E] dark:text-[#FCD34D] leading-snug">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{t.iframeBlockedNotice}</span>
                  </div>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#D97706]/20 hover:bg-[#D97706]/30 text-[#78350F] dark:text-[#FDE68A] font-medium transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t.openInNewTabBtn}</span>
                  </a>
                </div>
              )}

              <div className="space-y-2">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeSystemAudio}
                    onChange={(e) => setIncludeSystemAudio(e.target.checked)}
                    className="h-4 w-4 rounded border-[#C6C0B4] bg-[#F7F5F0] dark:border-[#3B4766] dark:bg-[#0D101A] text-[#4F6EF7] focus:ring-[#4F6EF7]"
                  />
                  <span className="text-[13px] font-medium text-[#2A2E37] dark:text-[#E2E8F0]">
                    {t.systemAudioLabel}
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeMicAudio}
                    onChange={(e) => setIncludeMicAudio(e.target.checked)}
                    className="h-4 w-4 rounded border-[#C6C0B4] bg-[#F7F5F0] dark:border-[#3B4766] dark:bg-[#0D101A] text-[#4F6EF7] focus:ring-[#4F6EF7]"
                  />
                  <span className="text-[13px] font-medium text-[#2A2E37] dark:text-[#E2E8F0]">
                    {t.micAudioLabel}
                  </span>
                </label>
              </div>

              {/* Quick Webcam / Media Overlay Shortcut */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E0D6] dark:border-[#27314A]">
                <button
                  type="button"
                  onClick={() => {
                    setRightStudioTab('overlay');
                    if (!hasVisibleMediaOverlay) {
                      onAddWebcamOverlay();
                    }
                  }}
                  className="inline-flex items-center gap-2 text-xs font-medium text-[#2A2E37] hover:text-[#1A1C20] dark:text-[#E2E8F0] dark:hover:text-white cursor-pointer"
                >
                  <Camera
                    className={`w-4 h-4 ${
                      hasVisibleMediaOverlay
                        ? 'text-[#15803D] dark:text-[#4ADE80]'
                        : 'text-[#4F6EF7]'
                    }`}
                  />
                  <span>{t.mediaOverlayEnableLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightStudioTab('overlay')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                    hasVisibleMediaOverlay
                      ? 'bg-[#16A34A]/12 border-[#16A34A]/35 text-[#15803D] dark:bg-[#16A34A]/15 dark:border-[#16A34A]/40 dark:text-[#4ADE80]'
                      : 'bg-[#EAE6DD] border-[#D3CDC1] text-[#333740] hover:text-[#1A1C20] dark:bg-[#1D263B] dark:border-[#344263] dark:text-[#CBD5E1] dark:hover:text-white dark:hover:bg-[#26324E]'
                  }`}
                >
                  {hasVisibleMediaOverlay
                    ? `${mediaOverlays.filter((l) => l.visible).length}`
                    : t.mediaOverlayAddWebcam}
                </button>
              </div>

              {/* Recording Quality */}
              <div className="space-y-1 pt-2 border-t border-[#E5E0D6] dark:border-[#27314A]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium text-[#4A4F5A] dark:text-[#98A2B8]">
                    {t.recordingQualityLabel}
                  </span>
                  <div className="flex items-center gap-1 p-0.5 bg-[#EAE6DD] rounded-lg border border-[#D8D3C8] dark:bg-[#0D101A] dark:border-[#2B354E]">
                    {(
                      [
                        { id: 'medium', label: t.qualityMediumLabel },
                        { id: 'good', label: t.qualityGoodLabel },
                        { id: 'excellent', label: t.qualityExcellentLabel },
                      ] as const
                    ).map((item) => {
                      const isLocked = !isPro && item.id !== 'medium';
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (isLocked) {
                              onRequirePro(`${t.recordingQualityLabel}: ${item.label}`);
                            } else {
                              setQuality(item.id);
                              try {
                                window.localStorage.setItem('zoomix_rec_quality_v1', item.id);
                              } catch {
                                // ignore storage write error
                              }
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono-tabular rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            !isLocked && quality === item.id
                              ? item.id === 'excellent'
                                ? 'bg-[#4F6EF7] text-white font-semibold'
                                : 'bg-[#F7F5F0] text-[#1A1C20] shadow-xs dark:bg-[#232D45] dark:text-[#F1F3F8] font-medium'
                              : isLocked
                              ? 'text-[#5F6570] hover:text-[#92400E] hover:bg-[#DFDAD0] dark:text-[#98A2B8] dark:hover:text-[#FDE68A] dark:hover:bg-[#192032]'
                              : 'text-[#646973] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#E2E8F0]'
                          }`}
                        >
                          {isLocked && (
                            <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />
                          )}
                          <span>{item.label}</span>
                          {isLocked && (
                            <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-[#F59E0B]/15 text-[#92400E] border border-[#D97706]/30 dark:text-[#FBBF24] dark:border-[#F59E0B]/30">
                              {t.proBadge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p className="text-[10.5px] text-[#646973] dark:text-[#7E889F] leading-snug">
                  {quality === 'medium'
                    ? t.qualityMediumHint
                    : quality === 'good'
                    ? t.qualityGoodHint
                    : t.qualityExcellentHint}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-[#E5E0D6] dark:border-[#27314A]">
                <span className="text-xs font-medium text-[#4A4F5A] dark:text-[#98A2B8]">
                  {t.fpsLabel}
                </span>
                <div className="flex items-center gap-1 p-0.5 bg-[#EAE6DD] rounded-lg border border-[#D8D3C8] dark:bg-[#0D101A] dark:border-[#2B354E]">
                  {([30, 60, 120] as const).map((val) => {
                    const isLocked = !isPro && val !== 30;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          if (isLocked) {
                            onRequirePro(`${t.fpsLabel}: ${val} fps`);
                          } else {
                            setFps(val);
                            try {
                              window.localStorage.setItem('zoomix_rec_fps_v1', String(val));
                            } catch {
                              // ignore storage write error
                            }
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono-tabular rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          !isLocked && fps === val
                            ? 'bg-[#F7F5F0] text-[#1A1C20] shadow-xs dark:bg-[#232D45] dark:text-[#F1F3F8] font-medium'
                            : isLocked
                            ? 'text-[#5F6570] hover:text-[#92400E] hover:bg-[#DFDAD0] dark:text-[#98A2B8] dark:hover:text-[#FDE68A] dark:hover:bg-[#192032]'
                            : 'text-[#646973] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#E2E8F0]'
                        }`}
                      >
                        {isLocked && (
                          <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />
                        )}
                        <span>{val} fps</span>
                        {isLocked && (
                          <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-[#F59E0B]/15 text-[#92400E] border border-[#D97706]/30 dark:text-[#FBBF24] dark:border-[#F59E0B]/30">
                            {t.proBadge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              {!isPro && (
                <p className="text-[10.5px] text-[#5F6570] dark:text-[#98A2B8] text-center">
                  {t.trialRecordingLimitHint}
                </p>
              )}
              <button
                type="button"
                disabled={!isRecorderSupported}
                onClick={handleTriggerStartRecording}
                className="w-full py-2 px-4 text-sm font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] disabled:bg-[#DFDAD0] disabled:text-[#8B909B] dark:disabled:bg-[#222A3F] dark:disabled:text-[#6B748A] disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
              >
                {t.startRecordingBtn}
              </button>
            </div>
          </div>

          {/* Upload Video or Load Instant Sample */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`flex-1 bg-[#F7F5F0] dark:bg-[#141A29] border rounded-xl p-4 flex flex-col justify-between gap-2.5 transition-colors shadow-xs ${
              isDragging
                ? 'border-[#4F6EF7] bg-[#4F6EF7]/5'
                : 'border-[#DDD8CE] dark:border-[#2E3A56]'
            }`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-[#1A1C20] dark:text-[#F1F3F8]">
                <Upload className="w-4 h-4 text-[#5F6570] dark:text-[#98A2B8]" />
                <h2 className="text-sm font-semibold">{t.uploadCardTitle}</h2>
              </div>

              <div
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                }}
                className="border border-dashed border-[#C9C3B6] hover:border-[#4F6EF7] dark:border-[#344263] dark:hover:border-[#4F6EF7] rounded-lg px-4 py-3 text-center cursor-pointer transition-colors bg-[#EFECE6] dark:bg-[#0D101A] dark:hover:bg-[#101524]"
              >
                <Upload className="w-4 h-4 text-[#646973] dark:text-[#7E889F] mx-auto mb-1" />
                <p className="text-[13px] font-medium text-[#1A1C20] dark:text-[#E2E8F0] leading-snug">
                  {t.uploadDropLabel}
                </p>
                <p className="text-[11px] text-[#646973] dark:text-[#7E889F] font-mono-tabular mt-0.5">
                  {t.dropHint}
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.currentTarget.value = '';
                    if (file) onUploadFile(file);
                  }}
                />
              </div>

              {!isPro && (
                <p className="flex items-center justify-center gap-1.5 text-[10.5px] text-[#5F6570] dark:text-[#98A2B8] text-center">
                  <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
                  <span>{t.trialImportLimitHint}</span>
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-[#E5E0D6] dark:border-[#27314A]">
              <button
                type="button"
                onClick={onLoadSample}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-medium text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#E2E8F0] dark:bg-[#1D263B] dark:hover:bg-[#26324E] dark:border-[#344263] rounded-lg transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t.loadSampleBtn}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Column 2: Pre-Recording Cursor Studio & Webcam/Media Overlay Studio */}
        <div className="lg:col-span-7 bg-[#F7F5F0] border border-[#DDD8CE] dark:bg-[#141A29] dark:border-[#2E3A56] rounded-xl p-4 flex flex-col gap-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#1A1C20] dark:text-[#F1F3F8]">
              {rightStudioTab === 'cursor' ? (
                <MousePointer className="w-4 h-4 text-[#4F6EF7]" />
              ) : (
                <Camera className="w-4 h-4 text-[#4F6EF7]" />
              )}
              <h2 className="text-sm font-semibold">
                {rightStudioTab === 'cursor' ? t.cursorPanelTitle : t.mediaOverlayTitle}
              </h2>
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-[#EAE6DD] border border-[#D8D3C8] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg">
              <button
                type="button"
                onClick={() => setRightStudioTab('cursor')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  rightStudioTab === 'cursor'
                    ? 'bg-[#F7F5F0] text-[#1A1C20] shadow-xs dark:bg-[#1D263B] dark:text-[#F1F3F8]'
                    : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#CBD5E1]'
                }`}
              >
                <MousePointer className="w-3.5 h-3.5" />
                <span>{t.cursorTabLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => setRightStudioTab('overlay')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  rightStudioTab === 'overlay'
                    ? 'bg-[#F7F5F0] text-[#1A1C20] shadow-xs dark:bg-[#1D263B] dark:text-[#F1F3F8]'
                    : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#CBD5E1]'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{t.overlayTabLabel}</span>
                {hasVisibleMediaOverlay && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] dark:bg-[#4ADE80]" />
                )}
              </button>
            </div>
          </div>

          {rightStudioTab === 'cursor' ? (
            <CursorStudioPanel
              t={t}
              cursor={cursor}
              onUpdateCursor={onUpdateCursor}
              showInteractivePreview
              isDesktopApp={Boolean(
                kadrDesktop?.isElectron || kadrDesktop?.isTauri || kadrDesktop?.isDesktop
              )}
            />
          ) : (
            <MediaOverlaySetupCard
              t={t}
              layers={mediaOverlays}
              selectedLayerId={selectedMediaOverlayId}
              webcamStream={webcamStream}
              webcamStatus={webcamStatus}
              webcamError={webcamError}
              cameraDevices={cameraDevices}
              activeDeviceId={activeDeviceId}
              onSelectLayer={onSelectMediaOverlay}
              onAddWebcam={onAddWebcamOverlay}
              onStopWebcam={onStopWebcamOverlay}
              onSwitchCamera={onSwitchCamera}
              onUploadImage={onUploadMediaOverlayImage}
              onUploadVideo={onUploadMediaOverlayVideo}
              onUpdateLayer={onUpdateMediaOverlay}
              onDeleteLayer={onDeleteMediaOverlay}
              compact
            />
          )}
        </div>
      </div>

      <div className="mt-3.5 flex justify-center">
        <PWAInstallButton lang={lang} />
      </div>

      <SavedProjectsShelf
        t={t}
        lang={lang}
        projects={savedProjects}
        activeProjectId={activeProjectId}
        onOpenProject={onOpenProject}
        onDeleteProject={onDeleteProject}
      />

      {showCapturePicker && (
        <CapturePickerModal
          t={t}
          sources={captureSources}
          isLoading={isLoadingSources}
          includeSystemAudio={includeSystemAudio}
          onToggleIncludeSystemAudio={setIncludeSystemAudio}
          includeWindowPopups={includeWindowPopups}
          onToggleIncludeWindowPopups={setIncludeWindowPopups}
          onRefresh={loadDesktopSources}
          onSelectSource={(src) => {
            setShowCapturePicker(false);
            onStartRecording({
              includeSystemAudio,
              includeMicAudio,
              fps,
              quality,
              hideSystemCursor: false,
              includeWindowPopups,
              cursorConfig: cursor,
              desktopTarget: src,
              webcamStream: activeWebcamStream,
            });
          }}
          onClose={() => setShowCapturePicker(false)}
        />
      )}
    </div>
  );
};
