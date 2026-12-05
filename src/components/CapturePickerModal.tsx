import React, { useEffect, useMemo, useState } from 'react';
import { AppWindow, Check, Monitor, RefreshCw, Volume2, X } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { DesktopCaptureSource } from '../types/studio';

interface CapturePickerModalProps {
  t: Translations;
  sources: DesktopCaptureSource[];
  isLoading: boolean;
  includeSystemAudio: boolean;
  onToggleIncludeSystemAudio: (val: boolean) => void;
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
  includeSystemAudio,
  onToggleIncludeSystemAudio,
  includeWindowPopups,
  onToggleIncludeWindowPopups,
  onRefresh,
  onSelectSource,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'screen' | 'window'>('screen');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const screenSources = useMemo(() => sources.filter((s) => s.isScreen), [sources]);
  const windowSources = useMemo(() => sources.filter((s) => !s.isScreen), [sources]);
  const visibleSources = activeTab === 'screen' ? screenSources : windowSources;

  useEffect(() => {
    if (visibleSources.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !visibleSources.some((s) => s.id === selectedId)) {
      setSelectedId(visibleSources[0].id);
    }
  }, [visibleSources, selectedId]);

  const selectedSource = useMemo(
    () => visibleSources.find((s) => s.id === selectedId) ?? null,
    [visibleSources, selectedId]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Enter' && selectedSource && !isLoading) {
        e.preventDefault();
        onSelectSource(selectedSource);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onSelectSource, selectedSource, isLoading]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="zoomix-capture-picker-title"
    >
      <div className="w-full max-w-3xl max-h-[86vh] bg-[#F7F5F0] dark:bg-[#141A29] border border-[#D3CDC1] dark:border-[#2E3A56] rounded-xl flex flex-col shadow-2xl overflow-hidden">
        {/* Header with Zoomix Studio identity */}
        <div className="px-5 py-4 border-b border-[#DDD8CE] dark:border-[#27314A] flex items-center justify-between gap-4 shrink-0 bg-[#EFECE6] dark:bg-[#101524]">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/zoomix-emblem.png"
              alt={t.brandName}
              className="h-6 w-6 object-contain select-none shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="zoomix-capture-picker-title"
                  className="text-sm font-bold text-[#1A1C20] dark:text-[#F1F3F8] truncate"
                >
                  {t.capturePickerTitle}
                </h2>
                <span className="text-xs font-medium text-[#4F6EF7] shrink-0">
                  {t.brandName}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeBtn}
            className="p-1.5 text-[#5F6570] dark:text-[#98A2B8] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] rounded-lg hover:bg-[#EAE6DD] dark:hover:bg-[#1D263B] focus:outline-none focus:ring-2 focus:ring-[#4F6EF7] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2-Tab Navigation: Full Screen / Window + Refresh */}
        <div className="px-5 py-3 border-b border-[#DDD8CE] dark:border-[#27314A] flex flex-wrap items-center justify-between gap-3 bg-[#F7F5F0] dark:bg-[#141A29] shrink-0">
          <div className="flex items-center gap-1 p-1 bg-[#EAE6DD] dark:bg-[#0B0F19] border border-[#D3CDC1] dark:border-[#2B354E] rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('screen')}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[#4F6EF7] ${
                activeTab === 'screen'
                  ? 'bg-[#4F6EF7] text-white shadow-xs'
                  : 'text-[#5F6570] dark:text-[#8F9BB3] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>{t.captureTabFullScreen}</span>
              <span className="font-mono-tabular text-[11px] opacity-80">
                ({screenSources.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('window')}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[#4F6EF7] ${
                activeTab === 'window'
                  ? 'bg-[#4F6EF7] text-white shadow-xs'
                  : 'text-[#5F6570] dark:text-[#8F9BB3] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8]'
              }`}
            >
              <AppWindow className="w-3.5 h-3.5" />
              <span>{t.captureTabWindow}</span>
              <span className="font-mono-tabular text-[11px] opacity-80">
                ({windowSources.length})
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1A1C20] dark:text-[#CBD5E1] bg-[#EAE6DD] dark:bg-[#1D263B] hover:bg-[#DFDAD0] dark:hover:bg-[#26324E] border border-[#D3CDC1] dark:border-[#344263] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[#4F6EF7]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{t.captureRefreshBtn}</span>
          </button>
        </div>

        {/* Source Grid */}
        <div className="flex-1 overflow-y-auto p-5 bg-[#F7F5F0] dark:bg-[#0D111C]">
          {isLoading && sources.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-[#5F6570] dark:text-[#8F9BB3]">
              <RefreshCw className="w-5 h-5 animate-spin text-[#4F6EF7]" />
              <span>{t.captureLoadingSources}</span>
            </div>
          ) : visibleSources.length === 0 ? (
            <div className="py-16 text-center text-xs text-[#5F6570] dark:text-[#8F9BB3]">
              {t.capturePickerEmpty}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleSources.map((src) => {
                const isSelected = src.id === selectedId;
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => setSelectedId(src.id)}
                    onDoubleClick={() => onSelectSource(src)}
                    className={`group text-start rounded-xl overflow-hidden transition-all cursor-pointer flex flex-col border focus:outline-none focus:ring-2 focus:ring-[#4F6EF7] ${
                      isSelected
                        ? 'bg-[#EAE6DD] dark:bg-[#1B243B] border-[#4F6EF7] ring-2 ring-[#4F6EF7]/35 shadow-md'
                        : 'bg-[#EFECE6] dark:bg-[#141A29] hover:bg-[#EAE6DD] dark:hover:bg-[#192136] border-[#D3CDC1] dark:border-[#2B3650] hover:border-[#4F6EF7]/60'
                    }`}
                  >
                    <div className="relative aspect-video w-full bg-[#E2DDD3] dark:bg-[#07080D] overflow-hidden border-b border-[#D3CDC1] dark:border-[#27314A]">
                      {src.thumbnailDataUrl ? (
                        <img
                          src={src.thumbnailDataUrl}
                          alt={src.name}
                          className="w-full h-full object-contain group-hover:scale-[1.02] transition-transform duration-150"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#5F6570] dark:text-[#64748B]">
                          {src.isScreen ? (
                            <Monitor className="w-8 h-8" />
                          ) : (
                            <AppWindow className="w-8 h-8" />
                          )}
                        </div>
                      )}
                      {isSelected && (
                        <span className="absolute top-2 end-2 w-5 h-5 rounded-full bg-[#4F6EF7] text-white flex items-center justify-center shadow-sm">
                          <Check className="w-3 h-3 stroke-[2.5]" />
                        </span>
                      )}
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

                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#5F6570] dark:text-[#8F9BB3]">
                        <span>
                          {src.isScreen ? t.captureSourceScreenLabel : t.captureSourceWindowLabel}
                        </span>
                        {src.width && src.height ? (
                          <span className="font-mono-tabular">
                            {src.width} × {src.height}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer: Audio + Popups toggles & Start Sharing / Cancel */}
        <div className="px-5 py-3.5 border-t border-[#DDD8CE] dark:border-[#27314A] bg-[#EFECE6] dark:bg-[#101524] flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeSystemAudio}
                onChange={(e) => onToggleIncludeSystemAudio(e.target.checked)}
                className="h-4 w-4 rounded border-[#B8B0A0] dark:border-[#3B4766] bg-[#F7F5F0] dark:bg-[#0D101A] text-[#4F6EF7] focus:ring-[#4F6EF7]"
              />
              <Volume2 className="w-3.5 h-3.5 text-[#4F6EF7]" />
              <span className="text-xs font-medium text-[#2A2E37] dark:text-[#E2E8F0]">
                {t.captureSystemAudioToggle}
              </span>
            </label>

            {activeTab === 'window' && (
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeWindowPopups}
                  onChange={(e) => onToggleIncludeWindowPopups(e.target.checked)}
                  className="h-4 w-4 rounded border-[#B8B0A0] dark:border-[#3B4766] bg-[#F7F5F0] dark:bg-[#0D101A] text-[#4F6EF7] focus:ring-[#4F6EF7]"
                />
                <span className="text-xs font-medium text-[#2A2E37] dark:text-[#E2E8F0]">
                  {t.includeWindowPopupsLabel}
                </span>
              </label>
            )}
          </div>

          <div className="flex items-center gap-2.5 ms-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#333740] dark:text-[#CBD5E1] bg-[#EAE6DD] hover:bg-[#DFDAD0] dark:bg-[#1D263B] dark:hover:bg-[#26324E] border border-[#D3CDC1] dark:border-[#344263] rounded-lg transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#4F6EF7]"
            >
              {t.cancelBtn}
            </button>

            <button
              type="button"
              disabled={!selectedSource || isLoading}
              onClick={() => {
                if (selectedSource) onSelectSource(selectedSource);
              }}
              className="px-5 py-2 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] disabled:bg-[#D3CDC1] disabled:text-[#7E8594] dark:disabled:bg-[#222A3F] dark:disabled:text-[#6B748A] disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#4F6EF7]"
            >
              {t.captureStartSharingBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
