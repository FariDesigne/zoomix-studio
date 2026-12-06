import React, { useEffect, useMemo, useState } from 'react';
import { X, Download, CheckCircle2, AlertTriangle, Lock, KeyRound, Folder, FolderOpen } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { ExportConfig } from '../hooks/useVideoExporter';
import {
  ExportCodecOption,
  ExportResolutionTier,
  FrameConfig,
  VideoSource,
} from '../types/studio';
import {
  getDefaultExportResolutionForSource,
  probeWebCodecsExportCodecs,
  resolveExportQuality,
} from '../utils/encodingProfile';
import { getOutputDimensions } from '../utils/presets';

interface ExportModalProps {
  t: Translations;
  isPro: boolean;
  source: VideoSource;
  editedDuration?: number;
  frame: FrameConfig;
  codecOptions: ExportCodecOption[];
  isExporting: boolean;
  progress: number;
  remainingSeconds: number;
  exportedUrl: string | null;
  exportedFilename: string;
  exportedFilePath: string | null;
  exportDirPath: string | null;
  hasCustomExportDir: boolean;
  canPickExportFolder: boolean;
  canOpenFileLocation: boolean;
  exportError: string | null;
  onStartExport: (config: ExportConfig) => void;
  onChooseExportFolder: () => Promise<string | null> | void;
  onOpenFileLocation: () => Promise<void> | void;
  onCancelExport: () => void;
  onDownloadAgain: () => void;
  onRequirePro: (featureLabel: string) => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  t,
  isPro,
  source,
  editedDuration,
  frame,
  codecOptions,
  isExporting,
  progress,
  remainingSeconds,
  exportedUrl,
  exportedFilename,
  exportedFilePath,
  exportDirPath,
  hasCustomExportDir,
  canPickExportFolder,
  canOpenFileLocation,
  exportError,
  onStartExport,
  onChooseExportFolder,
  onOpenFileLocation,
  onCancelExport,
  onDownloadAgain,
  onRequirePro,
  onClose,
}) => {
  const [resolution, setResolution] = useState<ExportResolutionTier>(() =>
    getDefaultExportResolutionForSource(source, isPro)
  );
  const [fps, setFps] = useState<30 | 60 | 120>(() =>
    isPro && source.capturedFps ? source.capturedFps : 30
  );
  const [liveCodecs, setLiveCodecs] = useState<ExportCodecOption[]>(codecOptions);
  const [codecId, setCodecId] = useState<string>(
    () =>
      codecOptions.find((c) => c.id === 'mp4-h264' && c.supported)?.id ||
      codecOptions[0]?.id ||
      'mp4-h264'
  );

  useEffect(() => {
    if (!isPro) {
      setResolution('720p');
      setFps(30);
    } else {
      setResolution(getDefaultExportResolutionForSource(source, true));
      setFps(source.capturedFps || 30);
    }
  }, [isPro, source]);

  const effectiveResolution: ExportResolutionTier = isPro ? resolution : '720p';
  const effectiveFps: 30 | 60 | 120 = isPro ? fps : 30;
  const effectiveQuality = resolveExportQuality(effectiveResolution, source.capturedQuality);

  const outDims = useMemo(
    () =>
      getOutputDimensions(
        frame.aspectRatio,
        source.width,
        source.height,
        effectiveResolution,
        frame
      ),
    [effectiveResolution, frame, source.height, source.width]
  );

  // Dynamically probe WebCodecs support (H.264 High Profile, VP9, VP8) for active dimensions & FPS
  useEffect(() => {
    let active = true;
    void probeWebCodecsExportCodecs({
      width: outDims.width,
      height: outDims.height,
      fps: effectiveFps,
      quality: effectiveQuality,
    }).then((probed) => {
      if (!active) return;
      setLiveCodecs(probed);
      const currentSupported = probed.find((c) => c.id === codecId && c.supported);
      if (!currentSupported) {
        const fallback =
          probed.find((c) => c.id === 'mp4-h264' && c.supported) ||
          probed.find((c) => c.supported);
        if (fallback) {
          setCodecId(fallback.id);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [codecId, effectiveFps, effectiveQuality, outDims.height, outDims.width]);

  const activeCodec =
    liveCodecs.find((c) => c.id === codecId) ||
    liveCodecs.find((c) => c.supported) ||
    liveCodecs[0];
  const mp4Option = liveCodecs.find((c) => c.id === 'mp4-h264');
  const mp4Unsupported = Boolean(mp4Option && !mp4Option.supported);
  const isGifFormat = activeCodec?.id === 'gif';
  const displayFps = isGifFormat ? Math.min(effectiveFps, 24) : effectiveFps;
  const displayDims = useMemo(() => {
    if (!isGifFormat) return outDims;
    const maxGifEdge = 1280;
    const curMaxEdge = Math.max(outDims.width, outDims.height);
    if (curMaxEdge <= maxGifEdge) return outDims;
    const scale = maxGifEdge / curMaxEdge;
    return {
      width: Math.max(2, Math.round((outDims.width * scale) / 2) * 2),
      height: Math.max(2, Math.round((outDims.height * scale) / 2) * 2),
    };
  }, [isGifFormat, outDims]);
  const effectiveDur = editedDuration ?? source.duration;
  const isDurationTrimmed = !isPro && effectiveDur > 60;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg bg-[#F7F5F0] dark:bg-[#161D2E] border border-[#D3CDC1] dark:border-[#344263] rounded-xl p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold text-[#1A1C20] dark:text-[#F1F3F8]">{t.exportModalTitle}</h2>
          {!isExporting && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t.closeBtn}
              className="p-1.5 text-[#5F6570] dark:text-[#98A2B8] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] rounded-lg hover:bg-[#EAE6DD] dark:hover:bg-[#222B42] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Active Exporting State */}
        {isExporting ? (
          <div className="py-5 space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#1A1C20] dark:text-[#F1F3F8]">{t.exportingProgress(progress)}</span>
              <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                {t.exportTimeRemaining(remainingSeconds)}
              </span>
            </div>

            <div className="h-2.5 w-full bg-[#EAE6DD] dark:bg-[#0D101A] border border-[#D3CDC1] dark:border-[#2B354E] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#4F6EF7] transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>

            <p className="text-[11px] font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
              {displayDims.width} × {displayDims.height} · {displayFps} FPS · {activeCodec?.label || 'MP4 · H.264'}
            </p>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onCancelExport}
                className="px-4 py-2 text-xs font-medium text-[#1A1C20] dark:text-[#CBD5E1] bg-[#EAE6DD] dark:bg-[#1D263B] hover:bg-[#DFDAD0] dark:hover:bg-[#26324E] border border-[#D3CDC1] dark:border-[#38476B] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.cancelExportBtn}
              </button>
            </div>
          </div>
        ) : exportedUrl ? (
          <div className="py-4 space-y-5">
            <div className="flex items-start gap-3 p-4 rounded-lg bg-[#D1FAE5] dark:bg-[#16A34A]/10 border border-[#6EE7B7] dark:border-[#16A34A]/30">
              <CheckCircle2 className="w-5 h-5 text-[#047857] dark:text-[#4ADE80] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">{t.exportCompleteTitle}</p>
                <p className="text-xs font-mono-tabular text-[#4A4F5A] dark:text-[#98A2B8] mt-0.5">
                  {exportedFilename} · {displayDims.width} × {displayDims.height} · {displayFps} FPS
                </p>
                {exportedFilePath && (
                  <p className="text-[11px] text-[#047857] dark:text-[#86EFAC] mt-1.5 leading-relaxed">
                    <span className="font-semibold">{t.exportSavedPathLabel} </span>
                    <span dir="ltr" className="font-mono-tabular break-all">
                      {exportedFilePath}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-[#5F6570] dark:text-[#98A2B8] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.closeBtn}
              </button>
              <button
                type="button"
                onClick={onDownloadAgain}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  canOpenFileLocation
                    ? 'text-[#1A1C20] dark:text-[#E2E8F0] bg-[#EAE6DD] dark:bg-[#1D263B] hover:bg-[#DFDAD0] dark:hover:bg-[#26324E] border border-[#D3CDC1] dark:border-[#38476B]'
                    : 'text-white bg-[#4F6EF7] hover:bg-[#3F5EE6]'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>{canOpenFileLocation ? t.downloadCopyBtn : t.downloadAgainBtn}</span>
              </button>
              {canOpenFileLocation && (
                <button
                  type="button"
                  onClick={() => void onOpenFileLocation()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>{t.openFileLocationBtn}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Resolution: 720p HD (Free), 1080p FHD (Pro), 4K (Pro) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">{t.exportResolutionLabel}</span>
                <span className="font-mono-tabular text-[#5F6570] dark:text-[#98A2B8]">
                  {displayDims.width} × {displayDims.height}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#EAE6DD] dark:bg-[#0D101A] border border-[#D3CDC1] dark:border-[#2B354E] rounded-lg">
                {(
                  [
                    { id: '720p', label: '720p HD' },
                    { id: '1080p', label: '1080p FHD' },
                    { id: '4k', label: '4K' },
                  ] as const
                ).map((res) => {
                  const isLocked = !isPro && res.id !== '720p';
                  return (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => {
                        if (isLocked) {
                          onRequirePro(`${t.exportResolutionLabel}: ${res.label}`);
                        } else {
                          setResolution(res.id);
                        }
                      }}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 text-xs font-mono-tabular rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        !isLocked && effectiveResolution === res.id
                          ? 'bg-[#F7F5F0] dark:bg-[#232D45] text-[#1A1C20] dark:text-[#F1F3F8] font-semibold shadow-xs'
                          : isLocked
                          ? 'text-[#5F6570] dark:text-[#98A2B8] hover:text-[#92400E] dark:hover:text-[#FDE68A] hover:bg-[#DFDAD0] dark:hover:bg-[#192032]'
                          : 'text-[#646973] dark:text-[#7E889F] hover:text-[#1A1C20] dark:hover:text-[#CBD5E1]'
                      }`}
                    >
                      {isLocked && <Lock className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24] shrink-0" />}
                      <span className="truncate">{res.label}</span>
                      {isLocked && (
                        <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-[#FEF3C7] dark:bg-[#F59E0B]/15 text-[#92400E] dark:text-[#FBBF24] border border-[#FCD34D] dark:border-[#F59E0B]/30 shrink-0">
                          {t.proBadge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Frame Rate (30 Free, 60 / 120 Pro) & Format */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                  {t.exportFpsLabel}
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#EAE6DD] dark:bg-[#0D101A] border border-[#D3CDC1] dark:border-[#2B354E] rounded-lg">
                  {([30, 60, 120] as const).map((val) => {
                    const isLocked = !isPro && val !== 30;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          if (isLocked) {
                            onRequirePro(`${t.exportFpsLabel}: ${val} fps`);
                          } else {
                            setFps(val);
                          }
                        }}
                        className={`inline-flex items-center justify-center gap-0.5 py-1.5 px-1 text-[11px] font-mono-tabular rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          !isLocked && effectiveFps === val
                            ? 'bg-[#F7F5F0] dark:bg-[#232D45] text-[#1A1C20] dark:text-[#F1F3F8] font-semibold shadow-xs'
                            : isLocked
                            ? 'text-[#5F6570] dark:text-[#98A2B8] hover:text-[#92400E] dark:hover:text-[#FDE68A] hover:bg-[#DFDAD0] dark:hover:bg-[#192032]'
                            : 'text-[#646973] dark:text-[#7E889F] hover:text-[#1A1C20] dark:hover:text-[#CBD5E1]'
                        }`}
                      >
                        {isLocked && <Lock className="w-2.5 h-2.5 text-[#B45309] dark:text-[#FBBF24] shrink-0" />}
                        <span>{val}</span>
                        {isLocked && (
                          <span className="text-[8px] font-bold px-0.5 rounded bg-[#FEF3C7] dark:bg-[#F59E0B]/15 text-[#92400E] dark:text-[#FBBF24]">
                            {t.proBadge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="space-y-1.5">
                <span className="block text-xs font-medium text-[#333740] dark:text-[#CBD5E1]">
                  {t.exportFormatLabel}
                </span>
                <select
                  value={codecId}
                  onChange={(e) => setCodecId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#EAE6DD] dark:bg-[#0D101A] border border-[#D3CDC1] dark:border-[#2B354E] rounded-lg text-[#1A1C20] dark:text-[#F1F3F8] focus:outline-none focus:border-[#4F6EF7] cursor-pointer"
                >
                  {liveCodecs.map((opt) => (
                    <option key={opt.id} value={opt.id} disabled={!opt.supported}>
                      {opt.label} {!opt.supported ? `(${t.exportCodecUnsupportedTag})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Save Folder Path Selection (persisted as default for future exports) */}
            {canPickExportFolder && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#333740] dark:text-[#CBD5E1]">
                    {t.exportSaveFolderLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-lg bg-[#EAE6DD] dark:bg-[#0D101A] border border-[#D3CDC1] dark:border-[#2B354E]">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <Folder className="w-4 h-4 text-[#4F6EF7] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p
                        dir="ltr"
                        title={exportDirPath || undefined}
                        className="text-xs font-mono-tabular text-[#1A1C20] dark:text-[#F1F3F8] truncate"
                      >
                        {exportDirPath || t.exportSaveFolderAutoAsk}
                      </p>
                      <p className="text-[10px] text-[#5F6570] dark:text-[#8E98B0] truncate mt-0.5">
                        {hasCustomExportDir ? t.exportSaveFolderDefaultHint : t.exportSaveFolderAutoAsk}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onChooseExportFolder()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#1A1C20] dark:text-[#E2E8F0] bg-[#F7F5F0] dark:bg-[#1D263B] hover:bg-[#FFFFFF] dark:hover:bg-[#26324E] border border-[#D3CDC1] dark:border-[#38476B] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#4F6EF7]" />
                    <span>{hasCustomExportDir ? t.changeExportFolderBtn : t.chooseExportFolderBtn}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Free Trial Notices */}
            {!isPro && (
              <div className="p-3 rounded-lg bg-[#FEF3C7] dark:bg-[#F59E0B]/10 border border-[#FCD34D] dark:border-[#F59E0B]/30 space-y-2 text-xs text-[#92400E] dark:text-[#FDE68A]">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 leading-relaxed">
                    <p>{t.exportWatermarkNote}</p>
                    {isDurationTrimmed && <p className="font-medium">{t.exportTrialLimitNotice}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequirePro(t.exportFullDurationFeature)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-[#FDE68A] hover:bg-[#FCD34D] dark:bg-[#F59E0B]/20 dark:hover:bg-[#F59E0B]/30 border border-[#F59E0B]/50 dark:border-[#F59E0B]/40 text-[#78350F] dark:text-[#FDE68A] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>{t.activateFullBtn}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Compatibility notices */}
            {mp4Unsupported && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-[#FEF3C7] dark:bg-[#D97706]/10 border border-[#FCD34D] dark:border-[#D97706]/30 text-xs text-[#92400E] dark:text-[#FCD34D] leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{t.exportBrowserSupportWarning}</span>
              </div>
            )}

            {!source.hasAudio && !isGifFormat && (
              <p className="text-xs text-[#5F6570] dark:text-[#7E889F]">{t.exportAudioMissingWarning}</p>
            )}

            {exportError && (
              <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#DC2626]/10 border border-[#FCA5A5] dark:border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
                {t.exportFailedError}
              </div>
            )}

            <div className="pt-3 border-t border-[#DDD8CE] dark:border-[#2B3650] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() =>
                  onStartExport({
                    resolution: effectiveResolution,
                    fps: effectiveFps,
                    codecId,
                    quality: effectiveQuality,
                    exportDir: hasCustomExportDir ? exportDirPath : undefined,
                  })
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.startExportBtn}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
