import React from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AvailableUpdateInfo,
  UpdateDownloadProgress,
  UpdateDownloadState,
} from '../hooks/useAppUpdater';
import { Language } from '../types/studio';

interface UpdateModalProps {
  lang: Language;
  updateInfo: AvailableUpdateInfo;
  downloadState: UpdateDownloadState;
  downloadProgress: UpdateDownloadProgress | null;
  downloadError: string | null;
  onStartUpdate: () => void;
  onCancelDownload: () => void;
  onDismiss: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  return `${Math.max(1, Math.round(kb))} KB`;
}

function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec <= 0) return '';
  const mb = bytesPerSec / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB/s`;
  const kb = bytesPerSec / 1024;
  return `${Math.max(1, Math.round(kb))} KB/s`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  lang,
  updateInfo,
  downloadState,
  downloadProgress,
  downloadError,
  onStartUpdate,
  onCancelDownload,
  onDismiss,
}) => {
  const isAr = lang === 'ar';
  const isBusy =
    downloadState === 'downloading' ||
    downloadState === 'verifying' ||
    downloadState === 'launching';

  const percent = Math.max(0, Math.min(100, Math.round(downloadProgress?.percent ?? 0)));
  const downloadedBytes = downloadProgress?.downloadedBytes ?? 0;
  const totalBytes = downloadProgress?.totalBytes || updateInfo.assetSizeBytes || 0;
  const speedLabel = formatSpeed(downloadProgress?.speedBytesPerSec ?? 0);

  const platformLabel =
    updateInfo.platform === 'windows'
      ? 'Windows'
      : updateInfo.platform === 'macos'
      ? 'macOS'
      : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/75 backdrop-blur-xs p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl bg-[#F7F5F0] dark:bg-[#141A29] border border-[#D3CDC1] dark:border-[#344263] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-[#E3DED3] dark:border-[#242F49] flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#4F6EF7]/15 border border-[#4F6EF7]/35 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#3B5BDB] dark:text-[#7C96FF]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#1A1C20] dark:text-[#F1F3F8]">
                {isAr ? 'يتوفر تحديث جديد' : 'New Update Available'}
              </h3>
              <p
                className="text-xs text-[#5F6570] dark:text-[#98A2B8] mt-0.5 flex items-center gap-1.5"
                dir="ltr"
              >
                <span className="font-mono">v{updateInfo.currentVersion}</span>
                <span>→</span>
                <span className="font-mono font-semibold text-[#3B5BDB] dark:text-[#7C96FF]">
                  v{updateInfo.latestVersion}
                </span>
              </p>
            </div>
          </div>
          {!isBusy && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="p-1.5 rounded-lg text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-[#F1F3F8] dark:hover:bg-[#1E273D] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-6 py-4 space-y-4">
          {updateInfo.notes && downloadState === 'idle' && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#4A4F5A] dark:text-[#CBD5E1]">
                {isAr ? 'ما الجديد في هذا الإصدار:' : "What's new in this release:"}
              </p>
              <div className="max-h-40 overflow-y-auto rounded-xl bg-[#EFECE5] dark:bg-[#0D111C] border border-[#DFD9CC] dark:border-[#242F49] p-3 text-xs leading-relaxed text-[#333740] dark:text-[#CBD5E1] whitespace-pre-wrap">
                {updateInfo.notes}
              </div>
            </div>
          )}

          {updateInfo.assetName && downloadState === 'idle' && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#EFECE5] dark:bg-[#0D111C] border border-[#DFD9CC] dark:border-[#242F49] px-3.5 py-2.5 text-xs">
              <span className="font-mono text-[#333740] dark:text-[#CBD5E1] truncate" dir="ltr">
                {updateInfo.assetName}
              </span>
              {updateInfo.assetSizeBytes && (
                <span className="font-mono text-[#5F6570] dark:text-[#98A2B8] shrink-0" dir="ltr">
                  {formatBytes(updateInfo.assetSizeBytes)}
                </span>
              )}
            </div>
          )}

          {/* Live In-App Download Progress */}
          {(downloadState === 'downloading' ||
            downloadState === 'verifying' ||
            downloadState === 'launching' ||
            downloadState === 'launched') && (
            <div className="rounded-xl bg-[#EFECE5] dark:bg-[#0D111C] border border-[#DFD9CC] dark:border-[#242F49] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <div className="flex items-center gap-2 text-[#1A1C20] dark:text-[#F1F3F8]">
                  {downloadState === 'downloading' && (
                    <Loader2 className="w-4 h-4 text-[#4F6EF7] animate-spin shrink-0" />
                  )}
                  {downloadState === 'verifying' && (
                    <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
                  )}
                  {(downloadState === 'launching' || downloadState === 'launched') && (
                    <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
                  )}
                  <span>
                    {downloadState === 'downloading' &&
                      (isAr ? 'جارٍ تحميل التحديث...' : 'Downloading update...')}
                    {downloadState === 'verifying' &&
                      (isAr ? 'جارٍ التحقق من سلامة الملف...' : 'Verifying installer...')}
                    {downloadState === 'launching' &&
                      (isAr ? 'جارٍ فتح المثبّت تلقائياً...' : 'Launching installer...')}
                    {downloadState === 'launched' &&
                      (isAr
                        ? updateInfo.platform === 'windows'
                          ? 'تم فتح المثبّت — سيُغلق التطبيق لإكمال التحديث'
                          : 'تم فتح ملف التثبيت بنجاح'
                        : updateInfo.platform === 'windows'
                        ? 'Installer launched — closing app to update'
                        : 'Installer opened successfully')}
                  </span>
                </div>
                <span className="font-mono text-[#3B5BDB] dark:text-[#7C96FF]" dir="ltr">
                  {percent}%
                </span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-[#DDD7CA] dark:bg-[#1E273D] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    downloadState === 'verifying' ||
                    downloadState === 'launching' ||
                    downloadState === 'launched'
                      ? 'bg-[#10B981]'
                      : 'bg-[#4F6EF7]'
                  }`}
                  style={{ width: `${Math.max(downloadState === 'downloading' ? 3 : 100, percent)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#5F6570] dark:text-[#98A2B8] font-mono" dir="ltr">
                <span>
                  {formatBytes(downloadedBytes)}
                  {totalBytes > 0 ? ` / ${formatBytes(totalBytes)}` : ''}
                </span>
                <span>{downloadState === 'downloading' ? speedLabel : ''}</span>
              </div>
            </div>
          )}

          {/* Error state */}
          {downloadState === 'error' && (
            <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 px-3.5 py-3 flex items-start gap-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {isAr ? 'تعذّر إكمال تحميل التحديث' : 'Could not complete update download'}
                </p>
                {downloadError && (
                  <p className="opacity-85 break-words">{downloadError}</p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="px-6 pb-5 pt-1 flex items-center justify-end gap-2">
          {downloadState === 'downloading' ? (
            <button
              type="button"
              onClick={onCancelDownload}
              className="px-4 py-2 text-xs font-medium text-[#4A4F5A] hover:text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:hover:text-[#F1F3F8] dark:bg-[#1C2438] dark:hover:bg-[#242E47] dark:border-[#344263] rounded-xl transition-colors cursor-pointer"
            >
              {isAr ? 'إلغاء التحميل' : 'Cancel'}
            </button>
          ) : downloadState === 'verifying' || downloadState === 'launching' ? (
            <div className="h-9 flex items-center text-xs text-[#5F6570] dark:text-[#98A2B8]">
              {isAr ? 'يرجى الانتظار...' : 'Please wait...'}
            </div>
          ) : downloadState === 'launched' ? (
            <button
              type="button"
              onClick={onDismiss}
              className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded-xl transition-colors cursor-pointer"
            >
              {isAr ? 'حسناً' : 'Done'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onDismiss}
                className="px-4 py-2.5 text-xs font-medium text-[#4A4F5A] hover:text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:hover:text-[#F1F3F8] dark:bg-[#1C2438] dark:hover:bg-[#242E47] dark:border-[#344263] rounded-xl transition-colors cursor-pointer"
              >
                {isAr ? 'لاحقاً' : 'Later'}
              </button>
              <button
                type="button"
                onClick={onStartUpdate}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-xl transition-colors cursor-pointer shadow-sm"
              >
                {downloadState === 'error' ? (
                  <RotateCcw className="w-4 h-4" />
                ) : (
                  <ArrowDownToLine className="w-4 h-4" />
                )}
                <span>
                  {downloadState === 'error'
                    ? isAr
                      ? 'إعادة المحاولة'
                      : 'Retry'
                    : isAr
                    ? platformLabel
                      ? `تحديث الآن (${platformLabel})`
                      : 'تحديث الآن'
                    : platformLabel
                    ? `Update Now (${platformLabel})`
                    : 'Update Now'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
