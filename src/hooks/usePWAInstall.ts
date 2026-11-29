import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type DesktopOS = 'windows' | 'macos' | 'other';

function detectDesktopOS(): DesktopOS {
  if (typeof navigator === 'undefined') return 'other';
  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string; mobile?: boolean };
  };
  const ua = (nav.userAgent || '').toLowerCase();
  const platform = `${nav.userAgentData?.platform || ''} ${nav.platform || ''}`.toLowerCase();
  const isMobileOrTablet =
    Boolean(nav.userAgentData?.mobile) ||
    /iphone|ipad|ipod|android|mobile|tablet|silk|kindle/.test(ua);

  if (isMobileOrTablet) return 'other';

  // Exclude iPadOS reporting as MacIntel with multi-touch
  if (/mac/.test(platform) || /macintosh|mac os x/.test(ua)) {
    if (nav.maxTouchPoints > 1 && /macintel/.test((nav.platform || '').toLowerCase())) {
      return 'other';
    }
    return 'macos';
  }

  if (/win/.test(platform) || /windows/.test(ua)) {
    return 'windows';
  }

  return 'other';
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [desktopOS, setDesktopOS] = useState<DesktopOS>(() => detectDesktopOS());

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);
    setDesktopOS(detectDesktopOS());

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    desktopOS,
    isDesktopSupportedOS: desktopOS === 'windows' || desktopOS === 'macos',
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return isOnline;
}
