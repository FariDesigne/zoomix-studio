import { invoke } from '@tauri-apps/api/core';
import { CursorConfig } from '../types/studio';

export interface DesktopBridgeApi {
  isElectron?: boolean;
  isTauri?: boolean;
  isDesktop?: boolean;
  getCursorNormalized?: () => Promise<{ x: number; y: number; leftDown?: boolean }>;
  startCursorTracker?: (cfg?: CursorConfig) => Promise<boolean>;
  setCursorTrackerPaused?: (paused: boolean) => Promise<boolean>;
  stopCursorTracker?: () => Promise<boolean>;
  updateOverlayConfig?: (cfg: CursorConfig) => Promise<boolean>;
  beginScreenSharePrompt?: () => Promise<boolean>;
  finishScreenSharePrompt?: (activeCapture?: boolean) => Promise<boolean>;
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: unknown;
  };
  return Boolean(win.__TAURI_INTERNALS__ || win.__TAURI__);
}

export function initTauriDesktopBridge(): void {
  if (typeof window === 'undefined' || !isTauriRuntime()) return;

  const win = window as unknown as {
    kadrDesktop?: DesktopBridgeApi;
  };

  if (win.kadrDesktop?.isElectron || win.kadrDesktop?.isTauri) {
    return;
  }

  win.kadrDesktop = {
    isTauri: true,
    isDesktop: true,
    isElectron: false,
    startCursorTracker: (cursorConfig?: CursorConfig) =>
      invoke<boolean>('start_cursor_tracker', { cursorConfig: cursorConfig ?? null }),
    setCursorTrackerPaused: (paused: boolean) =>
      invoke<boolean>('set_cursor_paused', { paused }),
    stopCursorTracker: () => invoke<boolean>('stop_cursor_tracker'),
    updateOverlayConfig: (cursorConfig: CursorConfig) =>
      invoke<boolean>('update_overlay_config', { cursorConfig }),
    getCursorNormalized: () =>
      invoke<{ x: number; y: number; leftDown?: boolean }>('get_cursor_normalized'),
    beginScreenSharePrompt: () => invoke<boolean>('begin_screen_share_prompt'),
    finishScreenSharePrompt: (activeCapture?: boolean) =>
      invoke<boolean>('finish_screen_share_prompt', {
        activeCapture: Boolean(activeCapture),
      }),
  };
}

export interface SetAppLanguageResult {
  saved: boolean;
  activeLang: string;
  needsRestart: boolean;
  restarting: boolean;
}

export async function syncTauriAppLanguage(
  lang: 'ar' | 'en',
  restartIfNeeded = false
): Promise<SetAppLanguageResult | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<SetAppLanguageResult>('set_app_language', {
      lang,
      restartIfNeeded,
    });
  } catch {
    return null;
  }
}
