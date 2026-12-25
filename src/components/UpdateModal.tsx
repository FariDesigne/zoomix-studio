import React from 'react';
import { ArrowDownToLine, ExternalLink, Sparkles, X } from 'lucide-react';
import { AvailableUpdateInfo } from '../hooks/useAppUpdater';
import { Language } from '../types/studio';

interface UpdateModalProps {
  lang: Language;
  updateInfo: AvailableUpdateInfo;
  onDownload: (url: string) => void;
  onDismiss: () => void;
}

function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  return `${Math.max(1, Math.round(kb))} KB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  lang,
  updateInfo,
  onDownload,
  onDismiss,
}) => {
  const isAr = lang === 'ar';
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
              <p className="text-xs text-[#5F6570] dark:text-[#98A2B8] mt-0.5 flex items-center gap-1.5" dir="ltr">
                <span className="font-mono">v{updateInfo.currentVersion}</span>
                <span>→</span>
                <span className="font-mono font-semibold text-[#3B5BDB] dark:text-[#7C96FF]">
                  v{updateInfo.latestVersion}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="p-1.5 rounded-lg text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-[#F1F3F8] dark:hover:bg-[#1E273D] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-4 space-y-4">
          {updateInfo.notes && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#4A4F5A] dark:text-[#CBD5E1]">
                {isAr ? 'ما الجديد في هذا الإصدار:' : "What's new in this release:"}
              </p>
              <div className="max-h-44 overflow-y-auto rounded-xl bg-[#EFECE5] dark:bg-[#0D111C] border border-[#DFD9CC] dark:border-[#242F49] p-3 text-xs leading-relaxed text-[#333740] dark:text-[#CBD5E1] whitespace-pre-wrap">
                {updateInfo.notes}
              </div>
            </div>
          )}

          {updateInfo.assetName && (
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
        </div>

        {/* Actions */}
        <div className="px-6 pb-5 pt-2 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onDownload(updateInfo.downloadUrl)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-xl transition-colors cursor-pointer shadow-sm"
          >
            <ArrowDownToLine className="w-4 h-4" />
            <span>
              {isAr
                ? platformLabel
                  ? `تحميل التحديث (${platformLabel})`
                  : 'تحميل التحديث الآن'
                : platformLabel
                ? `Download Update (${platformLabel})`
                : 'Download Update Now'}
            </span>
          </button>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => onDownload(updateInfo.releasePageUrl)}
              className="inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-[#4A4F5A] hover:text-[#1A1C20] dark:text-[#98A2B8] dark:hover:text-[#F1F3F8] transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isAr ? 'صفحة الإصدار على GitHub' : 'View on GitHub'}</span>
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="px-3 py-1.5 text-xs font-medium text-[#4A4F5A] hover:text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:hover:text-[#F1F3F8] dark:bg-[#1C2438] dark:hover:bg-[#242E47] dark:border-[#344263] rounded-lg transition-colors cursor-pointer"
            >
              {isAr ? 'لاحقاً' : 'Later'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
