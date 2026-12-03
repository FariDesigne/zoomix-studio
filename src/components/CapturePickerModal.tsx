import React, { useState } from 'react';
import { AppWindow, Monitor, RefreshCw, X } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { DesktopCaptureSource } from '../types/studio';

interface CapturePickerModalProps {
  t: Translations;
  sources: DesktopCaptureSource[];
  isLoading: boolean;
  includeWindowPopups: boolean;
  onToggleIncludeWindowPopups: (val: boolean) => void;
  onRefresh: () => void;
  onSelectSource: (source: DesktopCaptureSource) => void;
  onClose: () => void;
}

export const CapturePickerModal: React.FC<CapturePickerModalProps> = ({
  t,
  sources,
  isLoading,
  includeWindowPopups,
  onToggleIncludeWindowPopups,
  onRefresh,
  onSelectSource,
  onClose,
}) => {
  const [filter, setFilter] = useState<'all' | 'window' | 'screen'>('all');

  const filtered = sources.filter((s) => {
    if (filter === 'window') return !s.isScreen;
    if (filter === 'screen') return s.isScreen;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-3xl max-h-[85vh] bg-[#F7F5F0] dark:bg-[#161D2E] border border-[#D3CDC1] dark:border-[#344263] rounded-xl flex flex-col shadow-2xl overflow-hidden">
        <div className="p-5 border-b border-[#DDD8CE] dark:border-[#2B3650] flex items-center justify-between gap-4 shrink-0">
          <h2 className="text-base font-bold text-[#1A1C20] dark:text-[#F1F3F8]">{t.capturePickerTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-1.5 text-[#5F6570] dark:text-[#98A2B8] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] rounded-lg hover:bg-[#EAE6DD] dark:hover:bg-[#222B42] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[#DDD8CE] dark:border-[#2B3650] flex flex-wrap items-center justify-between gap-3 bg-[#EFECE6] dark:bg-[#111624] shrink-0">
          <div className="flex items-center gap-1 p-1 bg-[#EAE6DD] dark:bg-[#0D101A] border border-[#D3CDC1] dark:border-[#2B354E] rounded-lg">
            {(
              [
                { id: 'all', label: t.captureFilterAll },
                { id: 'window', label: t.captureFilterWindows },
                { id: 'screen', label: t.captureFilterScreens },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-[#F7F5F0] dark:bg-[#1D263B] text-[#1A1C20] dark:text-[#F1F3F8] shadow-xs'
                    : 'text-[#5F6570] dark:text-[#7E889F] hover:text-[#1A1C20] dark:hover:text-[#CBD5E1]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1A1C20] dark:text-[#CBD5E1] bg-[#EAE6DD] dark:bg-[#1D263B] hover:bg-[#DFDAD0] dark:hover:bg-[#26324E] border border-[#D3CDC1] dark:border-[#344263] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{t.captureRefreshBtn}</span>
          </button>
        </div>

        {filter !== 'screen' && (
          <div className="px-5 py-2.5 border-b border-[#DDD8CE] dark:border-[#2B3650] bg-[#EFECE6] dark:bg-[#121725] shrink-0">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeWindowPopups}
                onChange={(e) => onToggleIncludeWindowPopups(e.target.checked)}
                className="h-4 w-4 rounded border-[#B8B0A0] dark:border-[#3B4766] bg-[#EAE6DD] dark:bg-[#0D101A] text-[#4F6EF7] focus:ring-[#4F6EF7]"
              />
              <span className="text-xs font-medium text-[#2A2E37] dark:text-[#E2E8F0]">
                {t.includeWindowPopupsLabel}
              </span>
            </label>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#5F6570] dark:text-[#7E889F]">
              {t.capturePickerEmpty}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onSelectSource(src)}
                  className="group text-start bg-[#EFECE6] dark:bg-[#1D2539] hover:bg-[#EAE6DD] dark:hover:bg-[#232D45] border border-[#D3CDC1] dark:border-[#313D5B] hover:border-[#4F6EF7] rounded-xl overflow-hidden transition-colors cursor-pointer flex flex-col"
                >
                  <div className="aspect-video w-full bg-[#E2DDD3] dark:bg-[#080A10] overflow-hidden border-b border-[#D3CDC1] dark:border-[#2B3650]">
                    <img
                      src={src.thumbnailDataUrl}
                      alt={src.name}
                      className="w-full h-full object-contain group-hover:scale-[1.02] transition-transform duration-150"
                    />
                  </div>
                  <div className="p-3 space-y-1">
                    <div className="flex items-center gap-2">
                      {src.appIconDataUrl ? (
                        <img src={src.appIconDataUrl} alt="" className="w-4 h-4 shrink-0 rounded-xs" />
                      ) : src.isScreen ? (
                        <Monitor className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#4F6EF7] shrink-0" />
                      ) : (
                        <AppWindow className="w-3.5 h-3.5 text-[#5F6570] dark:text-[#98A2B8] shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-[#1A1C20] dark:text-[#F1F3F8] truncate">
                        {src.name}
                      </span>
                    </div>
                    <span className="block text-[11px] text-[#5F6570] dark:text-[#7E889F]">
                      {src.isScreen ? t.captureSourceScreenLabel : t.captureSourceWindowLabel}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
