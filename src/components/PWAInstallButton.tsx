import React, { useState } from 'react';
import { MonitorDown, WifiOff, X, Star, MoreVertical, Share } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types/studio';

interface PWAInstallButtonProps {
  lang: Language;
  variant?: 'prominent' | 'compact';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  lang,
  variant = 'prominent',
}) => {
  const { isInstallable, isInstalled, desktopOS, isDesktopSupportedOS, install } = usePWAInstall();
  const [showManualGuide, setShowManualGuide] = useState(false);
  const [guideTab, setGuideTab] = useState<'windows' | 'macos'>(
    desktopOS === 'macos' ? 'macos' : 'windows'
  );

  const isDesktopWrapper =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as {
        kadrDesktop?: { isElectron?: boolean; isTauri?: boolean; isDesktop?: boolean };
        __TAURI_INTERNALS__?: unknown;
      }).kadrDesktop?.isDesktop ||
        (window as unknown as { kadrDesktop?: { isElectron?: boolean } }).kadrDesktop?.isElectron ||
        (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__
    );

  if (isInstalled || !isDesktopSupportedOS || isDesktopWrapper) return null;

  const detectedLabel = desktopOS === 'macos' ? 'macOS' : 'Windows';

  const handleClick = async () => {
    setGuideTab(desktopOS === 'macos' ? 'macos' : 'windows');
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowManualGuide(true);
      }
    } else {
      setShowManualGuide(true);
    }
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1A1C20] dark:text-[#E2E8F0] bg-[#EAE6DD] dark:bg-[#161B26] hover:bg-[#DFDAD0] dark:hover:bg-[#1E2534] border border-[#D3CDC1] dark:border-[#2A3246] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <MonitorDown className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#4F6EF7]" />
          <span>{lang === 'ar' ? `تثبيت (${detectedLabel})` : `Install (${detectedLabel})`}</span>
        </button>
      ) : (
        <div className="w-full bg-[#F7F5F0] dark:bg-gradient-to-r dark:from-[#141926] dark:via-[#171E30] dark:to-[#141926] border border-[#D3CDC1] dark:border-[#2C3652] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#4F6EF7]/12 dark:bg-[#4F6EF7]/15 border border-[#4F6EF7]/30 dark:border-[#4F6EF7]/35 flex items-center justify-center shrink-0">
              <MonitorDown className="w-4.5 h-4.5 text-[#3B5BDB] dark:text-[#6C88FF]" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">
                  {lang === 'ar'
                    ? `تثبيت Zoomix Studio كبرنامج على جهازك (${detectedLabel})`
                    : `Install Zoomix Studio Desktop App (${detectedLabel})`}
                </p>
                <div dir="ltr" className="inline-flex items-center gap-1 text-[10px] font-medium">
                  <span
                    className={`px-1.5 py-0.5 rounded border ${
                      desktopOS === 'windows'
                        ? 'bg-[#4F6EF7]/15 dark:bg-[#4F6EF7]/20 text-[#3B5BDB] dark:text-[#93C5FD] border-[#4F6EF7]/40 dark:border-[#4F6EF7]/50'
                        : 'bg-[#EAE6DD] dark:bg-[#0E1118] text-[#5F6570] dark:text-[#7E889F] border-[#D3CDC1] dark:border-[#222733]'
                    }`}
                  >
                    Windows
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded border ${
                      desktopOS === 'macos'
                        ? 'bg-[#4F6EF7]/15 dark:bg-[#4F6EF7]/20 text-[#3B5BDB] dark:text-[#93C5FD] border-[#4F6EF7]/40 dark:border-[#4F6EF7]/50'
                        : 'bg-[#EAE6DD] dark:bg-[#0E1118] text-[#5F6570] dark:text-[#7E889F] border-[#D3CDC1] dark:border-[#222733]'
                    }`}
                  >
                    macOS
                  </span>
                </div>
              </div>
              <p className="text-xs text-[#4A4F5A] dark:text-[#98A2B8]">
                {lang === 'ar'
                  ? 'متوافق مع Windows و macOS — يعمل في نافذة مستقلة وبدون إنترنت بعد التثبيت.'
                  : 'For Windows & macOS — runs in a dedicated desktop window and works offline.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClick}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4F6EF7] hover:bg-[#3F5EE6] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            <MonitorDown className="w-3.5 h-3.5" />
            <span>
              {lang === 'ar' ? `تثبيت على ${detectedLabel}` : `Install for ${detectedLabel}`}
            </span>
          </button>
        </div>
      )}

      {showManualGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 dark:bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl bg-[#F7F5F0] dark:bg-[#12151E] border border-[#D3CDC1] dark:border-[#252B3B] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MonitorDown className="w-4 h-4 text-[#3B5BDB] dark:text-[#4F6EF7]" />
                <h3 className="text-base font-semibold text-[#1A1C20] dark:text-[#F1F3F8]">
                  {lang === 'ar'
                    ? 'تثبيت Zoomix Studio (Windows و macOS)'
                    : 'Install Zoomix Studio (Windows & macOS)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowManualGuide(false)}
                className="p-1 text-[#5F6570] dark:text-[#98A2B8] hover:text-[#1A1C20] dark:hover:text-[#F1F3F8] rounded-md hover:bg-[#EAE6DD] dark:hover:bg-[#1B202C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* OS Switcher Tabs */}
            <div dir="ltr" className="grid grid-cols-2 gap-1 p-1 bg-[#EAE6DD] dark:bg-[#0B0D12] border border-[#D3CDC1] dark:border-[#222733] rounded-lg">
              {(['windows', 'macos'] as const).map((osKey) => (
                <button
                  key={osKey}
                  type="button"
                  onClick={() => setGuideTab(osKey)}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    guideTab === osKey
                      ? 'bg-[#F7F5F0] dark:bg-[#1B202C] text-[#1A1C20] dark:text-[#F1F3F8] font-semibold shadow-xs'
                      : 'text-[#5F6570] dark:text-[#7E889F] hover:text-[#1A1C20] dark:hover:text-[#CBD5E1]'
                  }`}
                >
                  {osKey === 'macos' ? 'macOS' : 'Windows'}
                  {desktopOS === osKey && (lang === 'ar' ? ' (جهازك)' : ' (This PC)')}
                </button>
              ))}
            </div>

            {/* Visual Address Bar Illustration */}
            <div className="space-y-2 bg-[#EAE6DD] dark:bg-[#0B0D12] border border-[#D3CDC1] dark:border-[#222733] rounded-lg p-3.5">
              <p className="text-[11px] font-medium text-[#4A4F5A] dark:text-[#98A2B8]">
                {lang === 'ar'
                  ? 'إذا لم يظهر التثبيت التلقائي، اضغط على أيقونة التثبيت في شريط العنوان أعلى المتصفح:'
                  : 'If the prompt does not appear automatically, click the Install icon in your browser address bar:'}
              </p>

              <div
                dir="ltr"
                className="flex items-center justify-between gap-2 bg-[#F7F5F0] dark:bg-[#141822] border border-[#D3CDC1] dark:border-[#2B3347] rounded-md px-3 py-2"
              >
                <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#5F6570] dark:text-[#7E889F] truncate">
                  <span className="w-2 h-2 rounded-full bg-[#16A34A] dark:bg-[#4ADE80]/70 shrink-0" />
                  <span className="truncate">zoomix-studio.app</span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="relative flex items-center gap-1 px-2 py-1 rounded bg-[#4F6EF7]/15 dark:bg-[#4F6EF7]/20 border border-[#4F6EF7] text-[#3B5BDB] dark:text-[#93C5FD] shadow-[0_0_12px_rgba(79,110,247,0.2)] dark:shadow-[0_0_12px_rgba(79,110,247,0.35)]">
                    <MonitorDown className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#6C88FF]" />
                    <span className="text-[10px] font-semibold">Install</span>
                  </div>
                  <Star className="w-3.5 h-3.5 text-[#64748B]" />
                  <MoreVertical className="w-3.5 h-3.5 text-[#64748B]" />
                </div>
              </div>
            </div>

            {guideTab === 'macos' ? (
              <div className="text-xs text-[#333740] dark:text-[#CBD5E1] space-y-1.5 leading-relaxed">
                <p>
                  {lang === 'ar'
                    ? '• في متصفح Chrome أو Edge على macOS: اضغط على أيقونة الشاشة والسهم في شريط العنوان بالأعلى ثم اختر «تثبيت» (Install).'
                    : '• In Chrome or Edge on macOS: click the Monitor + Download icon in the address bar and choose "Install".'}
                </p>
                <p className="flex items-center gap-1.5 flex-wrap">
                  <Share className="w-3.5 h-3.5 text-[#3B5BDB] dark:text-[#4F6EF7] inline shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'في متصفح Safari (macOS): من قائمة File اختر Add to Dock (إضافة إلى Dock).'
                      : 'In Safari (macOS): open File → Add to Dock.'}
                  </span>
                </p>
              </div>
            ) : (
              <div className="text-xs text-[#333740] dark:text-[#CBD5E1] space-y-1.5 leading-relaxed">
                <p>
                  {lang === 'ar'
                    ? '• في متصفح Chrome أو Edge على Windows: اضغط على أيقونة التثبيت الظاهرة يمين شريط العنوان ثم اختر «تثبيت» (Install).'
                    : '• In Chrome or Edge on Windows: click the Install icon on the right side of the address bar, then click "Install".'}
                </p>
                <p className="text-[#5F6570] dark:text-[#98A2B8]">
                  {lang === 'ar'
                    ? '• أو من قائمة المتصفح (⋮) اختر: Apps ← Install Zoomix Studio.'
                    : '• Or from the browser menu (⋮), choose Apps → Install Zoomix Studio.'}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowManualGuide(false)}
              className="w-full py-2 text-xs font-medium text-[#1A1C20] dark:text-[#F1F3F8] bg-[#EAE6DD] dark:bg-[#1B202C] hover:bg-[#DFDAD0] dark:hover:bg-[#252B3B] border border-[#D3CDC1] dark:border-transparent rounded-lg transition-colors cursor-pointer"
            >
              {lang === 'ar' ? 'فهمت' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ lang: Language }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 start-4 z-50 flex items-center gap-2 rounded-lg bg-[#D97706] px-3 py-1.5 text-xs font-medium text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>
        {lang === 'ar'
          ? 'وضع عدم الاتصال — يعمل التطبيق محلياً'
          : 'Offline Mode — Running locally from cache'}
      </span>
    </div>
  );
};
