import React from 'react';
import { Crown, Download, KeyRound } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Language } from '../types/studio';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  t: Translations;
  lang: Language;
  hasSource: boolean;
  isPro: boolean;
  onToggleLang: () => void;
  onOpenSource: () => void;
  onOpenSaveProject: () => void;
  onResetStyle: () => void;
  onOpenExport: () => void;
  onOpenLicense: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  t,
  lang,
  hasSource,
  isPro,
  onToggleLang,
  onOpenSource,
  onOpenSaveProject,
  onResetStyle,
  onOpenExport,
  onOpenLicense,
}) => {
  return (
    <header className="h-14 border-b border-[#222733] bg-[#0E1118] px-5 flex items-center justify-between gap-4 shrink-0">
      {/* Brand logo + wordmark + Pro badge */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="flex items-center gap-2">
          <img
            src="/zoomix-emblem.png"
            alt={t.brandName}
            className="h-7 w-auto object-contain select-none"
          />
          <span className="text-base font-bold tracking-tight text-[#F1F3F8] whitespace-nowrap">
            {t.brandName}
          </span>
        </div>
        {isPro && (
          <button
            type="button"
            onClick={onOpenLicense}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#FDE68A] bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border border-[#F59E0B]/40 rounded-md transition-colors cursor-pointer"
          >
            <Crown className="w-3 h-3 text-[#FBBF24]" />
            <span>{t.proBadge}</span>
          </button>
        )}
      </div>

      {/* Editor actions: shown only when a video project is active */}
      {hasSource && (
        <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-[#98A2B8]">
          <button
            type="button"
            onClick={onOpenSource}
            className="hover:text-[#F1F3F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4F6EF7] rounded-sm"
          >
            {t.navSource}
          </button>
          <button
            type="button"
            onClick={onOpenSaveProject}
            className="hover:text-[#F1F3F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4F6EF7] rounded-sm"
          >
            {t.navSaveProject}
          </button>
          <button
            type="button"
            onClick={onResetStyle}
            className="hover:text-[#F1F3F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4F6EF7] rounded-sm"
          >
            {t.navStyle}
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="hover:text-[#F1F3F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4F6EF7] rounded-sm"
          >
            {t.langSwitch}
          </button>
        </nav>
      )}

      {/* Right actions */}
      <div className="flex items-center gap-2.5 shrink-0">
        <PWAInstallButton lang={lang} variant="compact" />

        {!isPro && (
          <button
            type="button"
            onClick={onOpenLicense}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#FDE68A] bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border border-[#F59E0B]/40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#FBBF24]" />
            <span>{t.activateFullBtn}</span>
          </button>
        )}

        {hasSource ? (
          <>
            <button
              type="button"
              onClick={onOpenSource}
              className="md:hidden text-xs font-medium text-[#98A2B8] hover:text-[#F1F3F8] whitespace-nowrap shrink-0 px-2 py-1 cursor-pointer"
            >
              {t.navSource}
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="md:hidden text-xs font-medium text-[#98A2B8] hover:text-[#F1F3F8] whitespace-nowrap shrink-0 px-2 py-1 cursor-pointer"
            >
              {t.langSwitch}
            </button>
            <button
              type="button"
              onClick={onOpenExport}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F6EF7]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.exportCta}</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onToggleLang}
            className="text-xs font-medium text-[#98A2B8] hover:text-[#F1F3F8] bg-[#161B26] hover:bg-[#1E2534] border border-[#252B3B] rounded-lg transition-colors whitespace-nowrap shrink-0 px-3 py-1.5 cursor-pointer"
          >
            {t.langSwitch}
          </button>
        )}
      </div>
    </header>
  );
};
