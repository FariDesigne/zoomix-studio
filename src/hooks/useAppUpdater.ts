import { useCallback, useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { DesktopBridgeApi, isTauriRuntime } from '../utils/tauriBridge';

export const GITHUB_REPO_OWNER = 'FariDesigne';
export const GITHUB_REPO_NAME = 'zoomix-studio';
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
export const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;

const DISMISSED_VERSION_STORAGE_KEY = 'zoomix_dismissed_update_version_v1';
const FALLBACK_APP_VERSION = '1.0.0';

interface GitHubReleaseAsset {
  name: string;
  size: number;
  browser_download_url: string;
  digest?: string | null;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export interface AvailableUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  title: string;
  notes: string;
  publishedAt: string | null;
  releasePageUrl: string;
  downloadUrl: string;
  assetName: string | null;
  assetSizeBytes: number | null;
  assetSha256: string | null;
  platform: 'windows' | 'macos' | 'other';
}

export interface UpdateDownloadProgress {
  phase: 'downloading' | 'verifying' | 'launching';
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
}

export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'error';

export type UpdateDownloadState =
  | 'idle'
  | 'downloading'
  | 'verifying'
  | 'launching'
  | 'launched'
  | 'error';

function parseVersionParts(raw: string): number[] {
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0].split('+')[0];
  return cleaned.split('.').map((part) => {
    const n = Number.parseInt(part, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
}

export function compareSemVer(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function isAllowedGithubUrl(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  return (
    trimmed.startsWith(`https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/`) ||
    trimmed.startsWith('https://objects.githubusercontent.com/') ||
    trimmed.startsWith('https://release-assets.githubusercontent.com/')
  );
}

function detectPlatform(reported?: string): 'windows' | 'macos' | 'other' {
  const low = (reported || '').toLowerCase();
  if (low.includes('win')) return 'windows';
  if (low.includes('mac') || low.includes('darwin')) return 'macos';
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes('win')) return 'windows';
    if (ua.includes('mac')) return 'macos';
  }
  return 'other';
}

function pickBestAsset(
  assets: GitHubReleaseAsset[],
  platform: 'windows' | 'macos' | 'other'
): GitHubReleaseAsset | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const safeAssets = assets.filter((a) => isAllowedGithubUrl(a?.browser_download_url));
  if (safeAssets.length === 0) return null;

  if (platform === 'windows') {
    return (
      safeAssets.find((a) => /setup\.exe$/i.test(a.name)) ||
      safeAssets.find((a) => /\.exe$/i.test(a.name)) ||
      safeAssets.find((a) => /\.msi$/i.test(a.name)) ||
      null
    );
  }
  if (platform === 'macos') {
    return (
      safeAssets.find((a) => /universal.*\.dmg$/i.test(a.name)) ||
      safeAssets.find((a) => /\.dmg$/i.test(a.name)) ||
      null
    );
  }
  return null;
}

function parseSha256Digest(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^sha256:/i, '');
  return /^[0-9a-f]{64}$/i.test(cleaned) ? cleaned.toLowerCase() : null;
}

function readDismissedVersion(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_VERSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeDismissedVersion(version: string): void {
  try {
    window.localStorage.setItem(DISMISSED_VERSION_STORAGE_KEY, version);
  } catch {
    // Ignore storage write errors
  }
}

function getBridge(): DesktopBridgeApi | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { kadrDesktop?: DesktopBridgeApi }).kadrDesktop;
}

export function useAppUpdater() {
  const [status, setStatus] = useState<UpdateCheckStatus>('idle');
  const [updateInfo, setUpdateInfo] = useState<AvailableUpdateInfo | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [downloadState, setDownloadState] = useState<UpdateDownloadState>('idle');
  const [downloadProgress, setDownloadProgress] = useState<UpdateDownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const checkForUpdates = useCallback(async (opts?: { manual?: boolean }) => {
    const manual = Boolean(opts?.manual);
    const bridge = getBridge();
    const isDesktop = Boolean(bridge?.isDesktop || bridge?.isTauri || bridge?.isElectron);

    if (!isDesktop && !manual) {
      return;
    }

    setStatus('checking');
    try {
      const [rawVersion, rawPlatform] = await Promise.all([
        bridge?.getAppVersion
          ? bridge.getAppVersion().catch(() => FALLBACK_APP_VERSION)
          : Promise.resolve(FALLBACK_APP_VERSION),
        bridge?.getDesktopPlatform
          ? bridge.getDesktopPlatform().catch(() => '')
          : Promise.resolve(''),
      ]);

      const currentVersion = (rawVersion || FALLBACK_APP_VERSION).trim().replace(/^v/i, '');
      const platform = detectPlatform(rawPlatform);

      const response = await fetch(GITHUB_RELEASES_API_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
        },
        cache: 'no-store',
      });

      if (!response.ok) {
        setStatus('error');
        return;
      }

      const data = (await response.json()) as GitHubReleaseResponse;
      if (!data || data.draft || data.prerelease || !data.tag_name) {
        setStatus('up-to-date');
        return;
      }

      const tagName = data.tag_name.trim();
      const latestVersion = tagName.replace(/^v/i, '');

      if (compareSemVer(latestVersion, currentVersion) > 0) {
        const asset = pickBestAsset(data.assets || [], platform);
        const releasePageUrl = isAllowedGithubUrl(data.html_url)
          ? data.html_url
          : GITHUB_RELEASES_PAGE_URL;
        const downloadUrl = asset?.browser_download_url || releasePageUrl;

        const info: AvailableUpdateInfo = {
          currentVersion,
          latestVersion,
          tagName,
          title: (data.name || `Zoomix Studio ${tagName}`).trim(),
          notes: (data.body || '').trim(),
          publishedAt: data.published_at || null,
          releasePageUrl,
          downloadUrl,
          assetName: asset?.name || null,
          assetSizeBytes: typeof asset?.size === 'number' && asset.size > 0 ? asset.size : null,
          assetSha256: parseSha256Digest(asset?.digest),
          platform,
        };

        setUpdateInfo(info);
        setStatus('available');

        const dismissed = readDismissedVersion();
        if (manual || dismissed !== latestVersion) {
          setShowModal(true);
        }
      } else {
        setUpdateInfo(null);
        setStatus('up-to-date');
      }
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkForUpdates({ manual: false });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [checkForUpdates]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    let active = true;

    listen<UpdateDownloadProgress>('zoomix:update-progress', (event) => {
      if (!active || !event.payload) return;
      const p = event.payload;
      setDownloadProgress(p);
      if (p.phase === 'verifying') {
        setDownloadState('verifying');
      } else if (p.phase === 'launching') {
        setDownloadState('launching');
      } else {
        setDownloadState('downloading');
      }
    })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {
        // Ignore event subscription failures outside Tauri
      });

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  const dismissUpdate = useCallback(() => {
    if (
      downloadState === 'downloading' ||
      downloadState === 'verifying' ||
      downloadState === 'launching'
    ) {
      return;
    }
    if (updateInfo?.latestVersion) {
      writeDismissedVersion(updateInfo.latestVersion);
    }
    setShowModal(false);
  }, [downloadState, updateInfo?.latestVersion]);

  const startInAppUpdate = useCallback(async () => {
    if (!updateInfo) return;
    if (!isAllowedGithubUrl(updateInfo.downloadUrl)) {
      setDownloadState('error');
      setDownloadError('Invalid download URL');
      return;
    }

    const bridge = getBridge();
    if (!bridge?.downloadAndInstallUpdate || !updateInfo.assetName) {
      // Fallback only if no native asset/bridge is available (e.g. browser preview)
      if (bridge?.openExternalUrl) {
        await bridge.openExternalUrl(updateInfo.downloadUrl).catch(() => {});
      } else {
        const anchor = document.createElement('a');
        anchor.href = updateInfo.downloadUrl;
        anchor.rel = 'noopener noreferrer';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
      return;
    }

    setDownloadError(null);
    setDownloadState('downloading');
    setDownloadProgress({
      phase: 'downloading',
      downloadedBytes: 0,
      totalBytes: updateInfo.assetSizeBytes ?? 0,
      percent: 0,
      speedBytesPerSec: 0,
    });

    try {
      await bridge.downloadAndInstallUpdate({
        url: updateInfo.downloadUrl,
        filename: updateInfo.assetName,
        expectedSize: updateInfo.assetSizeBytes,
        expectedSha256: updateInfo.assetSha256,
      });
      setDownloadState('launched');
      setDownloadProgress((prev) => ({
        phase: 'launching',
        downloadedBytes: prev?.totalBytes || updateInfo.assetSizeBytes || 0,
        totalBytes: prev?.totalBytes || updateInfo.assetSizeBytes || 0,
        percent: 100,
        speedBytesPerSec: 0,
      }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err || '');
      if (message === 'CANCELLED') {
        setDownloadState('idle');
        setDownloadProgress(null);
        setDownloadError(null);
        return;
      }
      setDownloadState('error');
      setDownloadError(message || 'Update download failed');
    }
  }, [updateInfo]);

  const cancelDownload = useCallback(async () => {
    const bridge = getBridge();
    if (bridge?.cancelUpdateDownload) {
      await bridge.cancelUpdateDownload().catch(() => {});
    }
  }, []);

  return {
    status,
    updateInfo,
    showModal,
    setShowModal,
    downloadState,
    downloadProgress,
    downloadError,
    checkForUpdates,
    dismissUpdate,
    startInAppUpdate,
    cancelDownload,
  };
}
