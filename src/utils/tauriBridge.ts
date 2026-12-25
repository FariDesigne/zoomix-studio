import { invoke } from '@tauri-apps/api/core';
import { CursorConfig, CursorShape, DesktopCaptureSource } from '../types/studio';

export interface StartNativeCaptureOptions {
  sourceId: string;
  isScreen: boolean;
  fps: number;
  quality: string;
  includeCursor: boolean;
  includeSystemAudio: boolean;
  includeMicAudio?: boolean;
  includeWindowPopups: boolean;
}

export interface NativeCaptureInfo {
  width: number;
  height: number;
  pixelFormat: 'bgra' | 'rgba' | string;
  hasSystemAudio: boolean;
  hasMicAudio?: boolean;
  directToDisk?: boolean;
  isScreen: boolean;
}

export interface NativeRecordingResult {
  filePath: string;
  streamUrl: string;
  width: number;
  height: number;
  durationSec: number;
  hasAudio: boolean;
  firstVideoTsUs: number;
}

export interface ExportDirState {
  path: string;
  isCustom: boolean;
}

export interface DesktopBridgeApi {
  isElectron?: boolean;
  isTauri?: boolean;
  isDesktop?: boolean;
  getDesktopPlatform?: () => Promise<'windows' | 'macos' | 'linux' | string>;
  getAppVersion?: () => Promise<string>;
  openExternalUrl?: (url: string) => Promise<boolean>;
  downloadAndInstallUpdate?: (opts: {
    url: string;
    filename: string;
    expectedSize?: number | null;
    expectedSha256?: string | null;
  }) => Promise<string>;
  cancelUpdateDownload?: () => Promise<boolean>;
  getCursorNormalized?: () => Promise<{
    x: number;
    y: number;
    leftDown?: boolean;
    timeUs?: number | null;
    shape?: CursorShape | string;
  }>;
  startCursorTracker?: (cfg?: CursorConfig) => Promise<boolean>;
  setCursorTrackerPaused?: (paused: boolean) => Promise<boolean>;
  stopCursorTracker?: () => Promise<boolean>;
  updateOverlayConfig?: (cfg: CursorConfig) => Promise<boolean>;
  listCaptureSources?: () => Promise<DesktopCaptureSource[]>;
  startNativeCapture?: (options: StartNativeCaptureOptions) => Promise<NativeCaptureInfo>;
  pauseNativeCapture?: (paused: boolean) => Promise<boolean>;
  stopNativeCapture?: () => Promise<NativeRecordingResult | boolean | null>;
  pollNativeCaptureFrame?: (lastSeq: number) => Promise<ArrayBuffer>;
  pollNativeAudioChunk?: () => Promise<ArrayBuffer>;
  getExportDirState?: () => Promise<ExportDirState>;
  pickExportFolder?: (initialDir?: string | null) => Promise<string | null>;
  saveExportedFile?: (
    dirPath: string | null | undefined,
    filename: string,
    buffer: ArrayBuffer
  ) => Promise<string>;
  revealExportedFile?: (path: string) => Promise<boolean>;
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
    getDesktopPlatform: () => invoke<string>('get_desktop_platform'),
    getAppVersion: () => invoke<string>('get_app_version'),
    openExternalUrl: (url: string) => invoke<boolean>('open_external_url', { url }),
    downloadAndInstallUpdate: (opts) =>
      invoke<string>('download_and_install_update', {
        url: opts.url,
        filename: opts.filename,
        expectedSize: opts.expectedSize ?? null,
        expectedSha256: opts.expectedSha256 ?? null,
      }),
    cancelUpdateDownload: () => invoke<boolean>('cancel_update_download'),
    startCursorTracker: (cursorConfig?: CursorConfig) =>
      invoke<boolean>('start_cursor_tracker', { cursorConfig: cursorConfig ?? null }),
    setCursorTrackerPaused: (paused: boolean) =>
      invoke<boolean>('set_cursor_paused', { paused }),
    stopCursorTracker: () => invoke<boolean>('stop_cursor_tracker'),
    updateOverlayConfig: (cursorConfig: CursorConfig) =>
      invoke<boolean>('update_overlay_config', { cursorConfig }),
    getCursorNormalized: () =>
      invoke<{
        x: number;
        y: number;
        leftDown?: boolean;
        timeUs?: number | null;
        shape?: CursorShape | string;
      }>('get_cursor_normalized'),
    listCaptureSources: () => invoke<DesktopCaptureSource[]>('list_capture_sources'),
    startNativeCapture: (options: StartNativeCaptureOptions) =>
      invoke<NativeCaptureInfo>('start_native_capture', { options }),
    pauseNativeCapture: (paused: boolean) =>
      invoke<boolean>('pause_native_capture', { paused }),
    stopNativeCapture: () =>
      invoke<NativeRecordingResult | null>('stop_native_capture'),
    pollNativeCaptureFrame: (lastSeq: number) =>
      invoke<ArrayBuffer>('poll_native_capture_frame', { lastSeq }),
    pollNativeAudioChunk: () => invoke<ArrayBuffer>('poll_native_audio_chunk'),
    getExportDirState: () => invoke<ExportDirState>('get_export_dir_state'),
    pickExportFolder: (initialDir?: string | null) =>
      invoke<string | null>('pick_export_folder', { initialDir: initialDir ?? null }),
    saveExportedFile: (
      dirPath: string | null | undefined,
      filename: string,
      buffer: ArrayBuffer
    ) =>
      invoke<string>('save_exported_file', new Uint8Array(buffer), {
        headers: {
          'x-export-dir': encodeURIComponent(dirPath ?? ''),
          'x-export-filename': encodeURIComponent(filename),
        },
      }),
    revealExportedFile: (path: string) =>
      invoke<boolean>('reveal_exported_file', { path }),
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
