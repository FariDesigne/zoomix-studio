import React from 'react';
import { ArrowDownToLine, Crown, Download, KeyRound, Moon, Sun } from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Language, ThemeMode } from '../types/studio';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  t: Translations;
  lang: Language;
  theme: ThemeMode;
  hasSource: boolean;
  isPro: boolean;
  availableUpdateVersion?: string | null;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onOpenSource: () => void;
  onOpenSaveProject: () => void;
  onResetStyle: () => void;
  onOpenExport: () => void;
  onOpenLicense: () => void;
  onOpenUpdate?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  t,
  lang,
  theme,
  hasSource,
  isPro,
  availableUpdateVersion,
  onToggleTheme,
  onToggleLang,
  onOpenSource,
  onOpenSaveProject,
  onResetStyle,
  onOpenExport,
  onOpenLicense,
  onOpenUpdate,
}) => {
  const isDark = theme === 'dark';

  return (
    <header className="h-14 border-b border-[#DDD8CE] bg-[#F7F5F0] dark:border-[#2C3752] dark:bg-[#121725] px-5 flex items-center justify-between gap-4 shrink-0 transition-colors duration-150">
      {/* Brand logo + wordmark + Pro badge */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="flex items-center gap-2">
          <img
            src="/zoomix-emblem.png"
            alt={t.brandName}
            className="h-7 w-auto object-contain select-none"
          />
          <span className="text-base font-bold tracking-tight text-[#1A1C20] dark:text-[#F1F3F8] whitespace-nowrap">
            {t.brandName}
          </span>
        </div>
        {isPro && (
          <button
            type="button"
            onClick={onOpenLicense}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#92400E] bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border border-[#D97706]/35 dark:text-[#FDE68A] dark:border-[#F59E0B]/40 rounded-md transition-colors cursor-pointer"
          >
            <Crown className="w-3 h-3 text-[#B45309] dark:text-[#FBBF24]" />
            <span>{t.proBadge}</span>
          </button>
        )}
      </div>

      {/* Editor actions: shown only when a video project is active */}
      {hasSource && (
        <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-[#4A4F5A] dark:text-[#98A2B8]">
          <button
            type="button"
            onClick={onOpenSource}
            className="hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4F6EF7] rounded-sm"
          >
            {t.navSource}
          </button>
          <button
            type="button"
            onClick={onOpenSaveProject}
            className="hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4F6EF7] rounded-sm"
          >
            {t.navSaveProject}
          </button>
          <button
            type="button"
            onClick={onResetStyle}
            className="hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4F6EF7] rounded-sm"
          >
            {t.navStyle}
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4F6EF7] rounded-sm"
          >
            {t.langSwitch}
          </button>
        </nav>
      )}

      {/* Right actions */}
      <div className="flex items-center gap-2 shrink-0">
        {availableUpdateVersion && onOpenUpdate && (
          <button
            type="button"
            onClick={onOpenUpdate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#065F46] bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/40 dark:text-[#6EE7B7] dark:bg-[#10B981]/15 dark:hover:bg-[#10B981]/25 dark:border-[#10B981]/45 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowDownToLine className="w-3.5 h-3.5 text-[#059669] dark:text-[#34D399] shrink-0" />
            <span>
              {lang === 'ar'
                ? `تحديث v${availableUpdateVersion}`
                : `Update v${availableUpdateVersion}`}
            </span>
          </button>
        )}

        <PWAInstallButton lang={lang} variant="compact" />

        {/* Sleek Theme Switcher (Soft Daylight <-> Dark) */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={isDark ? t.switchToLightTheme : t.switchToDarkTheme}
          aria-label={isDark ? t.switchToLightTheme : t.switchToDarkTheme}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#333740] hover:text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#CBD5E1] dark:hover:text-[#F1F3F8] dark:bg-[#1C2438] dark:hover:bg-[#242E47] dark:border-[#344263] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isDark ? (
            <Sun className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[#3B5BDB] shrink-0" />
          )}
          <span className="hidden sm:inline">
            {isDark ? t.themeLightLabel : t.themeDarkLabel}
          </span>
        </button>

        {!isPro && (
          <button
            type="button"
            onClick={onOpenLicense}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#92400E] bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border border-[#D97706]/35 dark:text-[#FDE68A] dark:border-[#F59E0B]/40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24]" />
            <span>{t.activateFullBtn}</span>
          </button>
        )}

        {hasSource ? (
          <>
            <button
              type="button"
              onClick={onOpenSource}
              className="md:hidden text-xs font-medium text-[#4A4F5A] hover:text-[#1A1C20] dark:text-[#98A2B8] dark:hover:text-[#F1F3F8] whitespace-nowrap shrink-0 px-2 py-1 cursor-pointer"
            >
              {t.navSource}
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="md:hidden text-xs font-medium text-[#4A4F5A] hover:text-[#1A1C20] dark:text-[#98A2B8] dark:hover:text-[#F1F3F8] whitespace-nowrap shrink-0 px-2 py-1 cursor-pointer"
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
            className="text-xs font-medium text-[#4A4F5A] hover:text-[#1A1C20] bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] dark:text-[#98A2B8] dark:hover:text-[#F1F3F8] dark:bg-[#1C2438] dark:hover:bg-[#242E47] dark:border-[#344263] rounded-lg transition-colors whitespace-nowrap shrink-0 px-3 py-1.5 cursor-pointer"
          >
            {t.langSwitch}
          </button>
        )}
      </div>
    </header>
  );
};
