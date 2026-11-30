import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Upload, Play, Pause, Square, X, AlertCircle, ExternalLink, MousePointer, Lock } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { RecorderOptions } from '../hooks/useScreenRecorder';
import {
  CursorConfig,
  DesktopCaptureSource,
  Language,
  RecordingQuality,
  SavedProjectSummary,
} from '../types/studio';
import { CapturePickerModal } from './CapturePickerModal';
import { CursorStudioPanel } from './CursorStudioPanel';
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
  const [fps, setFps] = useState<30 | 60 | 120>(30);
  const [quality, setQuality] = useState<RecordingQuality>(isPro ? 'excellent' : 'medium');
  const [isDragging, setIsDragging] = useState(false);
  const [showCapturePicker, setShowCapturePicker] = useState(false);
  const [captureSources, setCaptureSources] = useState<DesktopCaptureSource[]>([]);
  const [isLoadingSources, setIsLoadingSources] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      hideSystemCursor: cursor.cursorStyle !== 'system',
      includeWindowPopups,
      cursorConfig: cursor,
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
      <div className="w-full max-w-lg mx-auto bg-[#12151E] border border-[#252B3B] rounded-xl p-8 text-center">
        {countdown !== null ? (
          <div className="space-y-4">
            <p className="text-sm text-[#98A2B8]">{t.countdownLabel}</p>
            <div className="text-5xl font-bold font-mono-tabular text-[#4F6EF7]">{countdown}</div>
            <button
              type="button"
              onClick={onCancelRecording}
              className="px-4 py-2 text-xs font-medium text-[#CBD5E1] bg-[#1B202C] hover:bg-[#252B3B] rounded-lg transition-colors cursor-pointer"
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
              <span className="text-sm font-medium text-[#F1F3F8]">
                {isPaused ? t.recordingPaused : t.recordingLive}
              </span>
            </div>

            <div className="space-y-1">
              <div className="text-4xl font-semibold font-mono-tabular text-[#F1F3F8]">
                {formatClock(elapsedSeconds)}
                {!isPro && <span className="text-lg text-[#98A2B8]"> / 01:00</span>}
              </div>
              {!isPro && (
                <p className="text-xs text-[#FCD34D]">{t.trialRecordingLimitHint}</p>
              )}
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onPauseToggle}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#F1F3F8] bg-[#1B202C] hover:bg-[#252B3B] border border-[#2C3345] rounded-lg transition-colors cursor-pointer"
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
                className="px-3.5 py-2.5 text-xs font-medium text-[#98A2B8] hover:text-[#F1F3F8] transition-colors cursor-pointer"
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
      className={`w-full max-w-6xl mx-auto ${
        isModal ? 'bg-[#12151E] border border-[#252B3B] rounded-xl p-6 md:p-8 relative' : 'py-3'
      }`}
    >
      {isModal && onCloseModal && (
        <button
          type="button"
          onClick={onCloseModal}
          aria-label={t.closeBtn}
          className="absolute top-4 end-4 p-2 text-[#98A2B8] hover:text-[#F1F3F8] rounded-lg hover:bg-[#1B202C] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {isModal ? (
        <div className="flex items-center gap-2.5 mb-5">
          <img
            src="/zoomix-emblem.png"
            alt={t.brandName}
            className="h-6 w-auto object-contain select-none"
          />
          <h2 className="text-lg font-bold text-[#F1F3F8]">{t.navSource}</h2>
        </div>
      ) : (
        <div className="max-w-2xl mx-auto text-center mb-6 space-y-3">
          <img
            src="/assets/aistudio/Zoomix_Studio_Logo_cb1fd7b0.png"
            alt={t.brandName}
            className="h-24 md:h-28 w-auto mx-auto object-contain select-none drop-shadow-[0_6px_22px_rgba(0,146,254,0.22)]"
          />
          <h1 className="text-2xl md:text-3xl font-bold text-[#F1F3F8] tracking-tight text-balance">
            {t.heroTitle}
          </h1>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Column 1: Screen Capture Setup + Upload / Sample */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="bg-[#12151E] border border-[#222733] rounded-xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 text-[#F1F3F8]">
                <Monitor className="w-5 h-5 text-[#4F6EF7]" />
                <h2 className="text-base font-semibold">{t.recorderTitle}</h2>
              </div>

              {!isRecorderSupported && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#D97706]/10 border border-[#D97706]/30 text-xs text-[#FCD34D] leading-relaxed">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t.browserNoScreenCapture}</span>
                </div>
              )}

              {isRecorderSupported && isPolicyBlocked && (
                <div className="space-y-2.5 p-3 rounded-lg bg-[#D97706]/10 border border-[#D97706]/30 text-xs text-[#FCD34D] leading-relaxed">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{t.iframeBlockedNotice}</span>
                  </div>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#D97706]/20 hover:bg-[#D97706]/30 text-[#FDE68A] font-medium transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t.openInNewTabBtn}</span>
                  </a>
                </div>
              )}

              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSystemAudio}
                  onChange={(e) => setIncludeSystemAudio(e.target.checked)}
                  className="h-4 w-4 rounded border-[#363E52] bg-[#0B0D12] text-[#4F6EF7] focus:ring-[#4F6EF7]"
                />
                <span className="text-sm font-medium text-[#E2E8F0]">{t.systemAudioLabel}</span>
              </label>

              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeMicAudio}
                  onChange={(e) => setIncludeMicAudio(e.target.checked)}
                  className="h-4 w-4 rounded border-[#363E52] bg-[#0B0D12] text-[#4F6EF7] focus:ring-[#4F6EF7]"
                />
                <span className="text-sm font-medium text-[#E2E8F0]">{t.micAudioLabel}</span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer select-none pt-3 border-t border-[#1E2330]">
                <input
                  type="checkbox"
                  checked={includeWindowPopups}
                  onChange={(e) => setIncludeWindowPopups(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#363E52] bg-[#0B0D12] text-[#4F6EF7] focus:ring-[#4F6EF7]"
                />
                <div>
                  <div className="text-sm font-medium text-[#E2E8F0]">
                    {t.includeWindowPopupsLabel}
                  </div>
                  <div className="text-[11px] text-[#7E889F] mt-0.5">
                    {t.includeWindowPopupsHint}
                  </div>
                </div>
              </label>

              {/* Recording Quality */}
              <div className="space-y-1.5 pt-3 border-t border-[#1E2330]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium text-[#98A2B8]">
                    {t.recordingQualityLabel}
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-[#0B0D12] rounded-lg border border-[#222733]">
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
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            !isLocked && quality === item.id
                              ? item.id === 'excellent'
                                ? 'bg-[#4F6EF7] text-white font-semibold'
                                : 'bg-[#222838] text-[#F1F3F8] font-medium'
                              : isLocked
                              ? 'text-[#98A2B8] hover:text-[#FDE68A] hover:bg-[#161B26]'
                              : 'text-[#7E889F] hover:text-[#E2E8F0]'
                          }`}
                        >
                          {isLocked && <Lock className="w-3 h-3 text-[#FBBF24]" />}
                          <span>{item.label}</span>
                          {isLocked && (
                            <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                              {t.proBadge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p className="text-[11px] text-[#7E889F]">
                  {quality === 'medium'
                    ? t.qualityMediumHint
                    : quality === 'good'
                    ? t.qualityGoodHint
                    : t.qualityExcellentHint}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-[#1E2330]">
                <span className="text-xs font-medium text-[#98A2B8]">{t.fpsLabel}</span>
                <div className="flex items-center gap-1 p-1 bg-[#0B0D12] rounded-lg border border-[#222733]">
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
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono-tabular rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          !isLocked && fps === val
                            ? 'bg-[#222838] text-[#F1F3F8] font-medium'
                            : isLocked
                            ? 'text-[#98A2B8] hover:text-[#FDE68A] hover:bg-[#161B26]'
                            : 'text-[#7E889F] hover:text-[#E2E8F0]'
                        }`}
                      >
                        {isLocked && <Lock className="w-3 h-3 text-[#FBBF24]" />}
                        <span>{val} fps</span>
                        {isLocked && (
                          <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                            {t.proBadge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {!isPro && (
                <p className="text-[11px] text-[#98A2B8] text-center">
                  {t.trialRecordingLimitHint}
                </p>
              )}
              <button
                type="button"
                disabled={!isRecorderSupported}
                onClick={handleTriggerStartRecording}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] disabled:bg-[#222733] disabled:text-[#6B748A] disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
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
            className={`flex-1 bg-[#12151E] border rounded-xl p-6 flex flex-col justify-between gap-5 transition-colors ${
              isDragging ? 'border-[#4F6EF7] bg-[#4F6EF7]/5' : 'border-[#222733]'
            }`}
          >
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 text-[#F1F3F8]">
                <Upload className="w-5 h-5 text-[#98A2B8]" />
                <h2 className="text-base font-semibold">{t.uploadCardTitle}</h2>
              </div>

              <div
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                }}
                className="border border-dashed border-[#2F3648] hover:border-[#4F6EF7] rounded-lg p-5 text-center cursor-pointer transition-colors bg-[#0D1017]"
              >
                <Upload className="w-5 h-5 text-[#7E889F] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#E2E8F0] mb-1">{t.uploadDropLabel}</p>
                <p className="text-xs text-[#7E889F] font-mono-tabular">{t.dropHint}</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadFile(file);
                  }}
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#1E2330]">
              <button
                type="button"
                onClick={onLoadSample}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-[#E2E8F0] bg-[#1B202C] hover:bg-[#252B3B] border border-[#2C3345] rounded-lg transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t.loadSampleBtn}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Column 2: Pre-Recording Cursor & Click Effects Studio */}
        <div className="lg:col-span-7 bg-[#12151E] border border-[#222733] rounded-xl p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2.5 text-[#F1F3F8]">
            <MousePointer className="w-5 h-5 text-[#4F6EF7]" />
            <h2 className="text-base font-semibold">{t.cursorPanelTitle}</h2>
          </div>

          <CursorStudioPanel
            t={t}
            cursor={cursor}
            onUpdateCursor={onUpdateCursor}
            showInteractivePreview
            isDesktopApp={Boolean(
              kadrDesktop?.isElectron || kadrDesktop?.isTauri || kadrDesktop?.isDesktop
            )}
          />
        </div>
      </div>

      <div className="mt-5 flex justify-center">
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
              hideSystemCursor: cursor.cursorStyle !== 'system',
              includeWindowPopups,
              cursorConfig: cursor,
              desktopTarget: src,
            });
          }}
          onClose={() => setShowCapturePicker(false)}
        />
      )}
    </div>
  );
};
