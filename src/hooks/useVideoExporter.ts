import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioConfig,
  BackgroundConfig,
  CalloutLayer,
  CursorConfig,
  ExportResolutionTier,
  FrameConfig,
  MediaOverlayLayer,
  OverlayEffectSegment,
  RecordingQuality,
  VideoClipSegment,
  VideoSource,
  WhooshSoundType,
  ZoomSegment,
} from '../types/studio';
import type {
  ExportWorkerInboundMessage,
  ExportWorkerOutboundMessage,
} from '../workers/videoExportWorker';
import type {
  GifWorkerInboundMessage,
  GifWorkerOutboundMessage,
} from '../workers/gifExportWorker';
import { isMediaOverlayActiveAtTime } from './useMediaOverlays';
import { renderStudioFrame } from '../utils/canvasRenderer';
import { playClickSoundEffect } from '../utils/clickSound';
import {
  computeTargetBitrate,
  getCodecFamilyFromMimeOrId,
  getCrisp2DContext,
  getSupportedExportCodecs,
  getTargetAudioBitrate,
  probeWebCodecsExportCodecs,
  resolveExportMimeType,
  resolveExportQuality,
  resolveWebCodecsAudioProfile,
  resolveWebCodecsVideoProfile,
} from '../utils/encodingProfile';
import {
  DEFAULT_AUDIO_CONFIG,
  getOutputDimensions,
} from '../utils/presets';
import { renderSampleFrameToCanvas, SAMPLE_HEIGHT, SAMPLE_WIDTH } from '../utils/sampleGenerator';
import {
  buildEditedClipSpans,
  createInitialClipSegments,
  editedTimeToSourceTime,
  getEditedDuration,
} from '../utils/timelineClips';
import { DesktopBridgeApi, isTauriRuntime } from '../utils/tauriBridge';
import {
  playWhooshSoundEffect,
  preloadCinematicWhoosh,
  preloadCustomWhoosh,
} from '../utils/whooshSound';

export { getSupportedExportCodecs, probeWebCodecsExportCodecs };

export interface ExportConfig {
  resolution: ExportResolutionTier;
  fps: 30 | 60 | 120;
  codecId: string;
  quality?: RecordingQuality;
  exportDir?: string | null;
}

const MAX_IN_FLIGHT_FRAMES = 8;
const MAX_GIF_IN_FLIGHT_FRAMES = 4;
const EXPORT_AUDIO_SAMPLE_RATE = 48000;
const EXPORT_DIR_STORAGE_KEY = 'zoomix_export_dir_v1';
const WEB_HANDLE_DB_NAME = 'zoomix-export-handles';
const WEB_HANDLE_STORE = 'handles';
const WEB_HANDLE_KEY = 'default-dir';

interface WebDirHandle {
  name: string;
  queryPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  getFileHandle: (
    name: string,
    opts?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

function getDesktopBridge(): DesktopBridgeApi | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { kadrDesktop?: DesktopBridgeApi }).kadrDesktop;
}

function loadSavedWebDirHandle(): Promise<WebDirHandle | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(WEB_HANDLE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(WEB_HANDLE_STORE)) {
          db.createObjectStore(WEB_HANDLE_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(WEB_HANDLE_STORE, 'readonly');
          const getReq = tx.objectStore(WEB_HANDLE_STORE).get(WEB_HANDLE_KEY);
          getReq.onsuccess = () => resolve((getReq.result as WebDirHandle | undefined) ?? null);
          getReq.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function persistWebDirHandle(handle: WebDirHandle): Promise<void> {
  if (typeof indexedDB === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(WEB_HANDLE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(WEB_HANDLE_STORE)) {
          db.createObjectStore(WEB_HANDLE_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(WEB_HANDLE_STORE, 'readwrite');
          tx.objectStore(WEB_HANDLE_STORE).put(handle, WEB_HANDLE_KEY);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function drawTrialWatermark(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number
) {
  const text = 'Zoomix Studio';
  const fontSize = Math.max(14, Math.round(canvasWidth * 0.0165));
  const padX = Math.round(fontSize * 0.72);
  const padY = Math.round(fontSize * 0.42);
  const margin = Math.max(16, Math.round(canvasWidth * 0.02));

  ctx.save();
  ctx.font = `600 ${fontSize}px Plus Jakarta Sans, Inter, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const metrics = ctx.measureText(text);
  const boxW = metrics.width + padX * 2;
  const boxH = fontSize + padY * 2;
  const boxX = canvasWidth - margin - boxW;
  const boxY = canvasHeight - margin - boxH;
  const radius = Math.min(8, boxH / 2);

  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, radius);
  ctx.fillStyle = 'rgba(11, 13, 18, 0.42)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.stroke();

  ctx.fillStyle = 'rgba(241, 243, 248, 0.78)';
  ctx.fillText(text, boxX + padX, boxY + boxH / 2);
  ctx.restore();
}

function seekVideoExact(
  video: HTMLVideoElement,
  targetTime: number,
  timeoutMs = 1200
): Promise<void> {
  return new Promise((resolve) => {
    const vidDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
    const clampedTarget = Math.max(0, Math.min(vidDur === Infinity ? targetTime : Math.max(0, vidDur - 0.002), targetTime));

    if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - clampedTarget) <= 0.0005) {
      resolve();
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    video.addEventListener('seeked', finish, { once: true });
    try {
      video.currentTime = clampedTarget;
    } catch {
      finish();
    }
  });
}

async function decodeUrlAudioBuffer(
  ctx: BaseAudioContext,
  url: string
): Promise<AudioBuffer | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bytes = await res.arrayBuffer();
    if (!bytes || bytes.byteLength === 0) return null;
    return await ctx.decodeAudioData(bytes);
  } catch {
    return null;
  }
}

export function useVideoExporter() {
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [exportedUrl, setExportedUrl] = useState<string | null>(null);
  const [exportedFilename, setExportedFilename] = useState<string>('zoomix-studio-export.mp4');
  const [exportedFilePath, setExportedFilePath] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportDirPath, setExportDirPath] = useState<string | null>(() => {
    try {
      return localStorage.getItem(EXPORT_DIR_STORAGE_KEY) || null;
    } catch {
      return null;
    }
  });
  const [hasCustomExportDir, setHasCustomExportDir] = useState<boolean>(false);

  const exportDirPathRef = useRef<string | null>(exportDirPath);
  exportDirPathRef.current = exportDirPath;
  const hasCustomExportDirRef = useRef<boolean>(hasCustomExportDir);
  hasCustomExportDirRef.current = hasCustomExportDir;
  const webDirHandleRef = useRef<WebDirHandle | null>(null);

  const cancelFlagRef = useRef(false);
  const workerRef = useRef<Worker | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const schedulerTimerRef = useRef<number | null>(null);
  const msgChannelRef = useRef<MessageChannel | null>(null);
  const cancelWakeRef = useRef<(() => void) | null>(null);

  const codecOptions = useMemo(() => getSupportedExportCodecs(), []);

  useEffect(() => {
    let active = true;
    if (isTauriRuntime()) {
      const bridge = getDesktopBridge();
      void bridge?.getExportDirState?.().then((state) => {
        if (!active || !state?.path) return;
        setExportDirPath(state.path);
        exportDirPathRef.current = state.path;
        setHasCustomExportDir(Boolean(state.isCustom));
        hasCustomExportDirRef.current = Boolean(state.isCustom);
        if (state.isCustom) {
          try {
            localStorage.setItem(EXPORT_DIR_STORAGE_KEY, state.path);
          } catch {
            // ignore storage errors
          }
        }
      });
    } else {
      void loadSavedWebDirHandle().then((handle) => {
        if (!active || !handle) return;
        webDirHandleRef.current = handle;
        setExportDirPath(handle.name);
        exportDirPathRef.current = handle.name;
        setHasCustomExportDir(true);
        hasCustomExportDirRef.current = true;
      });
    }
    return () => {
      active = false;
    };
  }, []);

  const canPickExportFolder = useMemo(() => {
    if (isTauriRuntime()) return true;
    if (typeof window === 'undefined') return false;
    const picker = (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
    return typeof picker === 'function';
  }, []);

  const chooseExportFolder = useCallback(async (): Promise<string | null> => {
    if (isTauriRuntime()) {
      const bridge = getDesktopBridge();
      if (!bridge?.pickExportFolder) return null;
      const picked = await bridge.pickExportFolder(exportDirPathRef.current);
      if (picked && picked.trim()) {
        const clean = picked.trim();
        setExportDirPath(clean);
        exportDirPathRef.current = clean;
        setHasCustomExportDir(true);
        hasCustomExportDirRef.current = true;
        try {
          localStorage.setItem(EXPORT_DIR_STORAGE_KEY, clean);
        } catch {
          // ignore
        }
        return clean;
      }
      return null;
    }

    if (typeof window !== 'undefined') {
      const picker = (
        window as unknown as {
          showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<WebDirHandle>;
        }
      ).showDirectoryPicker;
      if (typeof picker === 'function') {
        try {
          const handle = await picker({ mode: 'readwrite' });
          webDirHandleRef.current = handle;
          setExportDirPath(handle.name);
          exportDirPathRef.current = handle.name;
          setHasCustomExportDir(true);
          hasCustomExportDirRef.current = true;
          await persistWebDirHandle(handle);
          return handle.name;
        } catch {
          return null;
        }
      }
    }
    return null;
  }, []);

  const openExportLocation = useCallback(async () => {
    const bridge = getDesktopBridge();
    const target = exportedFilePath || exportDirPathRef.current;
    if (isTauriRuntime() && bridge?.revealExportedFile && target) {
      try {
        await bridge.revealExportedFile(target);
      } catch {
        // ignore reveal failure
      }
    }
  }, [exportedFilePath]);

  const clearScheduler = useCallback(() => {
    if (schedulerTimerRef.current !== null) {
      window.clearTimeout(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
    if (msgChannelRef.current) {
      try {
        msgChannelRef.current.port1.onmessage = null;
        msgChannelRef.current.port1.close();
        msgChannelRef.current.port2.close();
      } catch {
        // ignore channel close error
      }
      msgChannelRef.current = null;
    }
  }, []);

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      try {
        workerRef.current.postMessage({ type: 'cancel' });
        workerRef.current.terminate();
      } catch {
        // ignore terminate error
      }
      workerRef.current = null;
    }
  }, []);

  const resetExportResult = useCallback(() => {
    if (exportedUrl) {
      URL.revokeObjectURL(exportedUrl);
    }
    setExportedUrl(null);
    setExportedFilePath(null);
    setExportError(null);
    setProgress(0);
    setRemainingSeconds(0);
  }, [exportedUrl]);

  const cancelExport = useCallback(() => {
    cancelFlagRef.current = true;
    clearScheduler();
    if (cancelWakeRef.current) {
      cancelWakeRef.current();
      cancelWakeRef.current = null;
    }
    terminateWorker();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsExporting(false);
  }, [clearScheduler, terminateWorker]);

  const triggerDownload = useCallback((url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  const startExport = useCallback(
    async (params: {
      source: VideoSource;
      clipSegments?: VideoClipSegment[];
      zoomSegments: ZoomSegment[];
      overlaySegments?: OverlayEffectSegment[];
      calloutLayers?: CalloutLayer[];
      mediaOverlays?: MediaOverlayLayer[];
      liveWebcamVideo?: HTMLVideoElement | null;
      audioConfig?: AudioConfig;
      background: BackgroundConfig;
      frame: FrameConfig;
      cursor: CursorConfig;
      bgImageElement: HTMLImageElement | null;
      config: ExportConfig;
      isPro: boolean;
    }) => {
      const {
        source,
        clipSegments,
        zoomSegments,
        overlaySegments = [],
        calloutLayers = [],
        mediaOverlays = [],
        liveWebcamVideo = null,
        audioConfig = DEFAULT_AUDIO_CONFIG,
        background,
        frame,
        cursor,
        bgImageElement,
        config,
        isPro,
      } = params;

      const effectiveClips =
        clipSegments && clipSegments.length > 0
          ? clipSegments
          : createInitialClipSegments(source.duration);
      const spans = buildEditedClipSpans(effectiveClips);

      // Prompt for save folder on the first desktop export if none has been saved yet
      let activeTargetDir = config.exportDir ?? exportDirPathRef.current;
      if (isTauriRuntime() && !hasCustomExportDirRef.current && !config.exportDir) {
        const picked = await chooseExportFolder();
        if (!picked) {
          return;
        }
        activeTargetDir = picked;
      }

      // High resolutions (1080p FHD / 4K) and high frame rates (60 / 120 FPS) require Pro
      const effectiveResolution: ExportResolutionTier = isPro
        ? config.resolution || '1080p'
        : '720p';
      const effectiveFps: 30 | 60 | 120 = isPro ? config.fps || 30 : 30;
      const rawDuration = getEditedDuration(effectiveClips, source.duration);
      const duration = isPro ? rawDuration : Math.min(rawDuration, 60);

      const finalizeExportedOutput = async (blob: Blob, filename: string) => {
        const url = URL.createObjectURL(blob);
        let savedPath: string | null = null;
        const bridge = getDesktopBridge();

        if (isTauriRuntime() && bridge?.saveExportedFile) {
          try {
            const buf = await blob.arrayBuffer();
            savedPath = await bridge.saveExportedFile(activeTargetDir, filename, buf);
            if (activeTargetDir) {
              setExportDirPath(activeTargetDir);
              exportDirPathRef.current = activeTargetDir;
              setHasCustomExportDir(true);
              hasCustomExportDirRef.current = true;
              try {
                localStorage.setItem(EXPORT_DIR_STORAGE_KEY, activeTargetDir);
              } catch {
                // ignore
              }
            }
          } catch (saveErr) {
            URL.revokeObjectURL(url);
            setExportError(
              saveErr instanceof Error ? saveErr.message : 'Failed to save exported file'
            );
            setIsExporting(false);
            return;
          }
        } else if (webDirHandleRef.current) {
          try {
            const handle = webDirHandleRef.current;
            let granted = true;
            if (handle.queryPermission) {
              const state = await handle.queryPermission({ mode: 'readwrite' });
              if (state !== 'granted' && handle.requestPermission) {
                const req = await handle.requestPermission({ mode: 'readwrite' });
                granted = req === 'granted';
              } else {
                granted = state === 'granted';
              }
            }
            if (granted) {
              const fileHandle = await handle.getFileHandle(filename, { create: true });
              const writable = await fileHandle.createWritable();
              await writable.write(blob);
              await writable.close();
              savedPath = `${handle.name}/${filename}`;
            } else {
              triggerDownload(url, filename);
            }
          } catch {
            triggerDownload(url, filename);
          }
        } else {
          triggerDownload(url, filename);
        }

        setExportedUrl(url);
        setExportedFilename(filename);
        setExportedFilePath(savedPath);
        setProgress(100);
        setRemainingSeconds(0);
        setIsExporting(false);
      };

      resetExportResult();
      cancelFlagRef.current = false;
      setIsExporting(true);
      setProgress(0);
      setRemainingSeconds(Math.ceil(duration));

      const { width: outW, height: outH } = getOutputDimensions(
        frame.aspectRatio,
        source.width,
        source.height,
        effectiveResolution,
        frame
      );

      const effectiveQuality = resolveExportQuality(
        effectiveResolution,
        source.capturedQuality,
        config.quality
      );

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outW;
      exportCanvas.height = outH;
      const exportCtx = getCrisp2DContext(exportCanvas, { alpha: false });

      if (!exportCtx) {
        setExportError('Canvas 2D context unavailable');
        setIsExporting(false);
        return;
      }

      const exportOverlayDrawables: Record<string, HTMLImageElement | HTMLVideoElement | null> = {};
      const exportOverlayVideos: { layer: MediaOverlayLayer; el: HTMLVideoElement }[] = [];
      const mediaRefs: { video: HTMLVideoElement | null; sample: HTMLCanvasElement | null } = {
        video: null,
        sample: null,
      };

      const cleanupMedia = () => {
        clearScheduler();
        if (mediaRefs.video) {
          mediaRefs.video.pause();
          mediaRefs.video.src = '';
          mediaRefs.video = null;
        }
        for (const item of exportOverlayVideos) {
          item.el.pause();
          item.el.src = '';
        }
        exportOverlayVideos.length = 0;
      };

      const preloadAssets = async () => {
        if (source.origin === 'sample') {
          const sc = document.createElement('canvas');
          sc.width = SAMPLE_WIDTH;
          sc.height = SAMPLE_HEIGHT;
          mediaRefs.sample = sc;
        } else {
          const vid = document.createElement('video');
          vid.playsInline = true;
          if (source.url.startsWith('http://') || source.url.startsWith('https://')) {
            vid.crossOrigin = 'anonymous';
          }
          vid.preload = 'auto';
          vid.muted = true;
          vid.src = source.url;
          mediaRefs.video = vid;

          await new Promise<void>((resolve, reject) => {
            vid.onloadeddata = () => resolve();
            vid.onerror = () => reject(new Error('Failed to load video for export'));
          });
        }

        for (const layer of mediaOverlays) {
          if (!layer.visible) continue;
          if (layer.kind === 'image' && layer.url) {
            const img = new Image();
            if (layer.url.startsWith('http://') || layer.url.startsWith('https://')) {
              img.crossOrigin = 'anonymous';
            }
            await new Promise<void>((resolve) => {
              img.onload = () => resolve();
              img.onerror = () => resolve();
              img.src = layer.url!;
            });
            exportOverlayDrawables[layer.id] = img;
          } else if ((layer.kind === 'video' || (layer.kind === 'webcam' && layer.url)) && layer.url) {
            const vid = document.createElement('video');
            vid.playsInline = true;
            if (layer.url.startsWith('http://') || layer.url.startsWith('https://')) {
              vid.crossOrigin = 'anonymous';
            }
            vid.preload = 'auto';
            vid.loop = layer.loop !== false;
            vid.muted = true;
            vid.src = layer.url;
            await new Promise<void>((resolve) => {
              const t = window.setTimeout(resolve, 2500);
              vid.onloadeddata = () => {
                window.clearTimeout(t);
                resolve();
              };
              vid.onerror = () => {
                window.clearTimeout(t);
                resolve();
              };
            });
            exportOverlayDrawables[layer.id] = vid;
            exportOverlayVideos.push({ layer, el: vid });
          } else if (layer.kind === 'webcam' && !layer.url) {
            exportOverlayDrawables[layer.id] = liveWebcamVideo;
          }
        }
      };

      try {
        await preloadAssets();
        if (cancelFlagRef.current) {
          cleanupMedia();
          setIsExporting(false);
          return;
        }

        const requestedCodecId = config.codecId || 'mp4-h264';

        // Shared Event-loop yield + overlay sync helpers for worker-backed export loops
        const yieldChannel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
        msgChannelRef.current = yieldChannel;
        const yieldToUi = (): Promise<void> =>
          new Promise((resolve) => {
            if (yieldChannel) {
              yieldChannel.port1.onmessage = () => resolve();
              yieldChannel.port2.postMessage(null);
            } else {
              schedulerTimerRef.current = window.setTimeout(resolve, 0);
            }
          });

        const syncOverlayVideosOffline = async (editedTime: number) => {
          if (exportOverlayVideos.length === 0) return;
          const tasks: Promise<void>[] = [];
          for (const { layer, el } of exportOverlayVideos) {
            if (el.readyState < 1) continue;
            if (!isMediaOverlayActiveAtTime(layer, editedTime)) continue;
            const clipStart = layer.alwaysVisible !== false ? 0 : layer.startTime ?? 0;
            const srcOffset = Math.max(0, layer.sourceOffset ?? 0);
            const rawLocal = Math.max(0, srcOffset + (editedTime - clipStart));
            const vidDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
            if (vidDur > 0) {
              const targetT =
                layer.loop !== false ? rawLocal % vidDur : Math.min(vidDur - 0.01, rawLocal);
              tasks.push(seekVideoExact(el, targetT, 600));
            }
          }
          if (tasks.length > 0) {
            await Promise.all(tasks);
          }
        };

        // Animated GIF export via dedicated off-thread gifenc worker (capped at 24fps & 1280px max edge for crisp speed/size)
        if (requestedCodecId === 'gif' && typeof Worker !== 'undefined') {
          const gifFps = Math.min(effectiveFps, 24);
          const maxGifEdge = 1280;
          const curMaxEdge = Math.max(outW, outH);
          const gifScale = curMaxEdge > maxGifEdge ? maxGifEdge / curMaxEdge : 1;
          const gifW = Math.max(2, Math.round((outW * gifScale) / 2) * 2);
          const gifH = Math.max(2, Math.round((outH * gifScale) / 2) * 2);

          const gifCanvas = document.createElement('canvas');
          gifCanvas.width = gifW;
          gifCanvas.height = gifH;
          const gifCtx = getCrisp2DContext(gifCanvas, { alpha: false, willReadFrequently: true });
          if (!gifCtx) {
            throw new Error('GIF Canvas 2D context unavailable');
          }

          const gifWorker = new Worker(new URL('../workers/gifExportWorker.ts', import.meta.url), {
            type: 'module',
          });
          workerRef.current = gifWorker;

          let gifFatal: Error | null = null;
          let inFlightGifFrames = 0;
          const gifCreditWaiters: (() => void)[] = [];
          let resolveGifReady!: () => void;
          let rejectGifReady!: (err: Error) => void;
          const gifReadyPromise = new Promise<void>((res, rej) => {
            resolveGifReady = res;
            rejectGifReady = rej;
          });
          let resolveGifComplete!: (buf: ArrayBuffer) => void;
          let rejectGifComplete!: (err: Error) => void;
          const gifCompletePromise = new Promise<ArrayBuffer>((res, rej) => {
            resolveGifComplete = res;
            rejectGifComplete = rej;
          });

          const wakeGifCredits = () => {
            while (gifCreditWaiters.length > 0 && inFlightGifFrames < MAX_GIF_IN_FLIGHT_FRAMES) {
              const fn = gifCreditWaiters.shift();
              if (fn) fn();
            }
          };

          cancelWakeRef.current = () => {
            const err = new Error('Export cancelled');
            rejectGifReady(err);
            rejectGifComplete(err);
            while (gifCreditWaiters.length > 0) {
              const fn = gifCreditWaiters.shift();
              if (fn) fn();
            }
          };

          gifWorker.onmessage = (ev: MessageEvent<GifWorkerOutboundMessage>) => {
            const msg = ev.data;
            if (!msg) return;
            if (msg.type === 'ready') {
              resolveGifReady();
            } else if (msg.type === 'credit') {
              inFlightGifFrames = Math.max(0, inFlightGifFrames - 1);
              wakeGifCredits();
            } else if (msg.type === 'complete') {
              resolveGifComplete(msg.buffer);
            } else if (msg.type === 'error') {
              const err = new Error(msg.message || 'GIF encoding failed');
              gifFatal = err;
              rejectGifReady(err);
              rejectGifComplete(err);
              wakeGifCredits();
            }
          };

          gifWorker.onerror = (ev) => {
            const err = new Error(ev.message || 'GIF worker error');
            gifFatal = err;
            rejectGifReady(err);
            rejectGifComplete(err);
            wakeGifCredits();
          };

          const initGifMsg: GifWorkerInboundMessage = {
            type: 'init',
            width: gifW,
            height: gifH,
            delayMs: Math.round(1000 / gifFps),
          };
          gifWorker.postMessage(initGifMsg);
          await gifReadyPromise;

          const waitForGifCredit = async () => {
            while (
              inFlightGifFrames >= MAX_GIF_IN_FLIGHT_FRAMES &&
              !cancelFlagRef.current &&
              !gifFatal
            ) {
              await new Promise<void>((resolve) => {
                gifCreditWaiters.push(resolve);
              });
            }
          };

          const totalGifFrames = Math.max(1, Math.round(duration * gifFps));
          const exportStartWall = performance.now();
          let lastUiYieldMs = exportStartWall;
          let lastProgressUiMs = exportStartWall;

          let pendingSeekPromise: Promise<void> | null =
            source.origin !== 'sample' && mediaRefs.video
              ? seekVideoExact(
                  mediaRefs.video,
                  editedTimeToSourceTime(0, effectiveClips, source.duration).sourceTime,
                  1400
                )
              : null;
          let pendingOverlaySeekPromise: Promise<void> | null =
            exportOverlayVideos.length > 0 ? syncOverlayVideosOffline(0) : null;

          for (let frameIndex = 0; frameIndex < totalGifFrames; frameIndex++) {
            if (cancelFlagRef.current || gifFatal) break;

            if (pendingOverlaySeekPromise) await pendingOverlaySeekPromise;
            if (pendingSeekPromise) await pendingSeekPromise;
            if (cancelFlagRef.current || gifFatal) break;

            const editedT = Math.min(duration, frameIndex / gifFps);
            const sourceT = editedTimeToSourceTime(editedT, effectiveClips, source.duration).sourceTime;

            if (source.origin === 'sample' && mediaRefs.sample) {
              renderSampleFrameToCanvas(mediaRefs.sample, sourceT);
              renderStudioFrame({
                ctx: gifCtx,
                canvasWidth: gifW,
                canvasHeight: gifH,
                video: mediaRefs.sample,
                videoWidth: SAMPLE_WIDTH,
                videoHeight: SAMPLE_HEIGHT,
                currentTime: editedT,
                cursorTime: sourceT,
                zoomSegments,
                clipSegments: effectiveClips,
                overlaySegments,
                calloutLayers,
                background,
                frame,
                cursor,
                cursorTrack: source.cursorTrack,
                bgImageElement,
                mediaOverlays,
                mediaOverlayDrawables: exportOverlayDrawables,
                showFocusGuide: false,
                showCustomCursorArrow: true,
              });
            } else if (mediaRefs.video) {
              renderStudioFrame({
                ctx: gifCtx,
                canvasWidth: gifW,
                canvasHeight: gifH,
                video: mediaRefs.video,
                videoWidth: source.width,
                videoHeight: source.height,
                currentTime: editedT,
                cursorTime: sourceT,
                zoomSegments,
                clipSegments: effectiveClips,
                overlaySegments,
                calloutLayers,
                background,
                frame,
                cursor,
                cursorTrack: source.cursorTrack,
                bgImageElement,
                mediaOverlays,
                mediaOverlayDrawables: exportOverlayDrawables,
                showFocusGuide: false,
                showCustomCursorArrow:
                  source.origin === 'recorded' && source.cursorBakedIn === false,
              });
            }

            if (!isPro) {
              drawTrialWatermark(gifCtx, gifW, gifH);
            }

            const rgbaBuf = gifCtx.getImageData(0, 0, gifW, gifH).data.buffer;

            // Pipeline next frame seek while waiting for GIF worker credit
            if (frameIndex + 1 < totalGifFrames) {
              const nextEditedT = Math.min(duration, (frameIndex + 1) / gifFps);
              const nextSourceT = editedTimeToSourceTime(
                nextEditedT,
                effectiveClips,
                source.duration
              ).sourceTime;
              pendingSeekPromise =
                source.origin !== 'sample' && mediaRefs.video
                  ? seekVideoExact(mediaRefs.video, nextSourceT, 1400)
                  : null;
              pendingOverlaySeekPromise =
                exportOverlayVideos.length > 0 ? syncOverlayVideosOffline(nextEditedT) : null;
            } else {
              pendingSeekPromise = null;
              pendingOverlaySeekPromise = null;
            }

            await waitForGifCredit();
            if (cancelFlagRef.current || gifFatal) break;

            inFlightGifFrames += 1;
            const frameMsg: GifWorkerInboundMessage = {
              type: 'frame',
              buffer: rgbaBuf,
              frameIndex,
            };
            gifWorker.postMessage(frameMsg, [rgbaBuf]);

            const now = performance.now();
            const doneCount = frameIndex + 1;
            if (now - lastProgressUiMs >= 80 || doneCount === totalGifFrames) {
              lastProgressUiMs = now;
              const pct = Math.min(97, Math.round((doneCount / totalGifFrames) * 97));
              const elapsedSec = (now - exportStartWall) / 1000;
              const estTotalSec = (elapsedSec / doneCount) * totalGifFrames;
              const remSec = Math.max(0, Math.ceil(estTotalSec - elapsedSec));
              setProgress(pct);
              setRemainingSeconds(remSec);
            }

            if (now - lastUiYieldMs >= 16) {
              lastUiYieldMs = now;
              await yieldToUi();
            }
          }

          if (gifFatal) {
            throw gifFatal;
          }
          if (cancelFlagRef.current) {
            cleanupMedia();
            terminateWorker();
            setIsExporting(false);
            return;
          }

          setProgress(98);
          setRemainingSeconds(1);
          gifWorker.postMessage({ type: 'finalize' } satisfies GifWorkerInboundMessage);
          const gifBuffer = await gifCompletePromise;

          cleanupMedia();
          gifWorker.terminate();
          workerRef.current = null;
          cancelWakeRef.current = null;

          if (cancelFlagRef.current) {
            setIsExporting(false);
            return;
          }

          const blob = new Blob([gifBuffer], { type: 'image/gif' });
          const filename = `zoomix-studio-${Date.now()}.gif`;
          await finalizeExportedOutput(blob, filename);
          return;
        }

        const videoProfile = await resolveWebCodecsVideoProfile({
          codecId: requestedCodecId,
          width: outW,
          height: outH,
          fps: effectiveFps,
          quality: effectiveQuality,
        });

        // Use Dedicated WebCodecs Worker + OfflineAudioContext whenever VideoEncoder is available
        if (videoProfile && typeof Worker !== 'undefined') {
          const effectiveSourceGain =
            audioConfig.bgmUrl && audioConfig.bgmReplaceOriginal
              ? 0
              : Math.max(0, Math.min(1.5, audioConfig.sourceVolume ?? 1));
          const fadeInSec = Math.max(0, audioConfig.fadeInDuration ?? 0);
          const fadeOutSec = Math.max(0, audioConfig.fadeOutDuration ?? 0);
          const bgmTargetVol = Math.max(0, Math.min(1, audioConfig.bgmVolume ?? 0.25));

          const hasWhooshSounds = zoomSegments.some(
            (seg) => seg.whooshSound && seg.whooshSound !== 'none' && (seg.whooshVolume ?? 0.65) > 0.001
          );
          const hasBgm = Boolean(audioConfig.bgmUrl && bgmTargetVol > 0.001);
          const sourceAudioWanted = source.origin !== 'sample' && source.hasAudio && effectiveSourceGain > 0.001;
          const overlayAudioWanted = mediaOverlays.some(
            (l) => l.visible && l.muted === false && Boolean(l.url) && (l.kind === 'video' || l.kind === 'webcam')
          );
          const shouldSynthesizeClickInExport =
            cursor.clickSound && !(source.clickSoundBakedIn && sourceAudioWanted);

          const anyAudioWanted =
            sourceAudioWanted ||
            hasBgm ||
            overlayAudioWanted ||
            hasWhooshSounds ||
            shouldSynthesizeClickInExport;

          let renderedAudioBuffer: AudioBuffer | null = null;
          const audioProfile = anyAudioWanted
            ? await resolveWebCodecsAudioProfile(
                videoProfile.extension,
                effectiveQuality,
                EXPORT_AUDIO_SAMPLE_RATE,
                2
              )
            : null;

          if (anyAudioWanted && audioProfile && typeof OfflineAudioContext !== 'undefined') {
            try {
              const totalAudioFrames = Math.max(
                EXPORT_AUDIO_SAMPLE_RATE / 10,
                Math.ceil(duration * EXPORT_AUDIO_SAMPLE_RATE)
              );
              const offlineCtx = new OfflineAudioContext(2, totalAudioFrames, EXPORT_AUDIO_SAMPLE_RATE);

              const masterFadeGain = offlineCtx.createGain();
              masterFadeGain.connect(offlineCtx.destination);
              masterFadeGain.gain.setValueAtTime(
                fadeInSec > 0.02 ? 0.0001 : 1,
                0
              );
              if (fadeInSec > 0.02) {
                masterFadeGain.gain.linearRampToValueAtTime(1, Math.min(duration, fadeInSec));
              }
              if (fadeOutSec > 0.02 && duration > fadeOutSec + 0.05) {
                masterFadeGain.gain.setValueAtTime(1, Math.max(0, duration - fadeOutSec));
                masterFadeGain.gain.linearRampToValueAtTime(0.0001, duration);
              }

              // 1. Source video audio across edited/trimmed clip spans
              if (sourceAudioWanted) {
                const decodedSrc = await decodeUrlAudioBuffer(offlineCtx, source.url);
                if (decodedSrc) {
                  const srcGain = offlineCtx.createGain();
                  srcGain.gain.value = effectiveSourceGain;
                  srcGain.connect(masterFadeGain);

                  for (const span of spans) {
                    if (span.editedStart >= duration) break;
                    const maxPlayable = Math.min(span.duration, duration - span.editedStart);
                    const offset = Math.max(0, span.clip.sourceStart);
                    if (offset >= decodedSrc.duration || maxPlayable <= 0.005) continue;
                    const bufNode = offlineCtx.createBufferSource();
                    bufNode.buffer = decodedSrc;
                    bufNode.connect(srcGain);
                    bufNode.start(span.editedStart, offset, Math.min(maxPlayable, decodedSrc.duration - offset));
                  }
                }
              }

              // 2. Background Music
              if (hasBgm && audioConfig.bgmUrl) {
                const decodedBgm = await decodeUrlAudioBuffer(offlineCtx, audioConfig.bgmUrl);
                if (decodedBgm) {
                  const bgmGain = offlineCtx.createGain();
                  bgmGain.gain.value = bgmTargetVol;
                  bgmGain.connect(masterFadeGain);

                  const bgmNode = offlineCtx.createBufferSource();
                  bgmNode.buffer = decodedBgm;
                  bgmNode.loop = audioConfig.bgmLoop !== false;
                  bgmNode.connect(bgmGain);
                  bgmNode.start(0);
                  if (audioConfig.bgmLoop === false) {
                    bgmNode.stop(Math.min(duration, decodedBgm.duration));
                  } else {
                    bgmNode.stop(duration);
                  }
                }
              }

              // 3. Unmuted Media Overlays audio
              if (overlayAudioWanted) {
                for (const layer of mediaOverlays) {
                  if (!layer.visible || layer.muted !== false || !layer.url) continue;
                  if (layer.kind !== 'video' && layer.kind !== 'webcam') continue;
                  const decodedOverlay = await decodeUrlAudioBuffer(offlineCtx, layer.url);
                  if (!decodedOverlay) continue;

                  const winStart = layer.alwaysVisible !== false ? 0 : Math.max(0, layer.startTime ?? 0);
                  const winEnd = layer.alwaysVisible !== false ? duration : Math.min(duration, layer.endTime ?? duration);
                  const playDur = Math.max(0, winEnd - winStart);
                  if (playDur <= 0.01) continue;

                  const node = offlineCtx.createBufferSource();
                  node.buffer = decodedOverlay;
                  node.loop = layer.loop !== false;
                  node.connect(masterFadeGain);
                  const srcOffset = Math.max(0, (layer.sourceOffset ?? 0) % Math.max(0.05, decodedOverlay.duration));
                  node.start(winStart, srcOffset);
                  node.stop(winEnd);
                }
              }

              // 4. Preload & schedule zoom whooshes sample-accurately
              if (hasWhooshSounds) {
                if (zoomSegments.some((seg) => seg.whooshSound === 'cinematic')) {
                  await preloadCinematicWhoosh(offlineCtx);
                }
                const customUrls = new Set(
                  zoomSegments
                    .map((seg) => (seg.whooshSound === 'custom' ? seg.whooshCustomUrl : null))
                    .filter((u): u is string => Boolean(u))
                );
                for (const url of customUrls) {
                  await preloadCustomWhoosh(url, offlineCtx);
                }

                for (const seg of zoomSegments) {
                  if (!seg.whooshSound || seg.whooshSound === 'none') continue;
                  const segLen = Math.max(0.1, seg.endTime - seg.startTime);
                  const ramp = Math.min(seg.transitionDuration, segLen * 0.45);
                  const vol = seg.whooshVolume ?? 0.65;

                  if (seg.startTime < duration) {
                    playWhooshSoundEffect({
                      type: seg.whooshSound as WhooshSoundType,
                      customUrl: seg.whooshCustomUrl,
                      direction: 'in',
                      durationSec: ramp,
                      volume: vol,
                      externalCtx: offlineCtx,
                      externalDest: offlineCtx.destination,
                      atTime: Math.max(0, seg.startTime),
                    });
                  }
                  const outAt = Math.max(seg.startTime, seg.endTime - ramp);
                  if (outAt < duration) {
                    playWhooshSoundEffect({
                      type: seg.whooshSound as WhooshSoundType,
                      customUrl: seg.whooshCustomUrl,
                      direction: 'out',
                      durationSec: ramp,
                      volume: vol,
                      externalCtx: offlineCtx,
                      externalDest: offlineCtx.destination,
                      atTime: Math.max(0, outAt),
                    });
                  }
                }
              }

              // 5. Schedule synthesized click sounds mapped from sourceTime -> editedTime
              if (shouldSynthesizeClickInExport) {
                for (const pt of source.cursorTrack || []) {
                  if (!pt.isClick) continue;
                  for (const span of spans) {
                    if (pt.time >= span.clip.sourceStart - 0.005 && pt.time <= span.clip.sourceEnd + 0.005) {
                      const editedAt = span.editedStart + Math.max(0, pt.time - span.clip.sourceStart);
                      if (editedAt >= 0 && editedAt < duration) {
                        playClickSoundEffect(offlineCtx, offlineCtx.destination, editedAt);
                      }
                    }
                  }
                }
              }

              renderedAudioBuffer = await offlineCtx.startRendering();
            } catch {
              renderedAudioBuffer = null;
            }
          }

          if (cancelFlagRef.current) {
            cleanupMedia();
            setIsExporting(false);
            return;
          }

          const worker = new Worker(new URL('../workers/videoExportWorker.ts', import.meta.url), {
            type: 'module',
          });
          workerRef.current = worker;

          let workerFatal: Error | null = null;
          let inFlightFrames = 0;
          const creditWaiters: (() => void)[] = [];
          let resolveReady!: () => void;
          let rejectReady!: (err: Error) => void;
          const readyPromise = new Promise<void>((res, rej) => {
            resolveReady = res;
            rejectReady = rej;
          });
          let resolveComplete!: (buf: ArrayBuffer) => void;
          let rejectComplete!: (err: Error) => void;
          const completePromise = new Promise<ArrayBuffer>((res, rej) => {
            resolveComplete = res;
            rejectComplete = rej;
          });

          const wakeCredits = () => {
            while (creditWaiters.length > 0 && inFlightFrames < MAX_IN_FLIGHT_FRAMES) {
              const fn = creditWaiters.shift();
              if (fn) fn();
            }
          };

          cancelWakeRef.current = () => {
            const err = new Error('Export cancelled');
            rejectReady(err);
            rejectComplete(err);
            while (creditWaiters.length > 0) {
              const fn = creditWaiters.shift();
              if (fn) fn();
            }
          };

          worker.onmessage = (ev: MessageEvent<ExportWorkerOutboundMessage>) => {
            const msg = ev.data;
            if (!msg) return;
            if (msg.type === 'ready') {
              resolveReady();
            } else if (msg.type === 'credit') {
              inFlightFrames = Math.max(0, inFlightFrames - 1);
              wakeCredits();
            } else if (msg.type === 'complete') {
              resolveComplete(msg.buffer);
            } else if (msg.type === 'error') {
              const err = new Error(msg.message || 'Encoding failed');
              workerFatal = err;
              rejectReady(err);
              rejectComplete(err);
              wakeCredits();
            }
          };

          worker.onerror = (ev) => {
            const err = new Error(ev.message || 'Export worker error');
            workerFatal = err;
            rejectReady(err);
            rejectComplete(err);
            wakeCredits();
          };

          const useAudioInWorker = Boolean(renderedAudioBuffer && audioProfile);
          const initMsg: ExportWorkerInboundMessage = {
            type: 'init',
            payload: {
              extension: videoProfile.extension,
              muxerVideoCodec: videoProfile.muxerCodec,
              videoConfig: videoProfile.encoderConfig,
              fps: effectiveFps,
              gopIntervalFrames: effectiveFps * 2, // Strict 2-second closed GOP
              ...(useAudioInWorker && audioProfile
                ? {
                    audio: {
                      muxerCodec: audioProfile.muxerCodec,
                      encoderConfig: audioProfile.encoderConfig,
                      sampleRate: renderedAudioBuffer!.sampleRate,
                      numberOfChannels: Math.min(2, renderedAudioBuffer!.numberOfChannels),
                    },
                  }
                : {}),
            },
          };
          worker.postMessage(initMsg);
          await readyPromise;

          // Pump pre-rendered OfflineAudioContext PCM to AudioEncoder in clean 4096-frame blocks
          if (useAudioInWorker && renderedAudioBuffer && !cancelFlagRef.current && !workerFatal) {
            const numCh = Math.min(2, renderedAudioBuffer.numberOfChannels);
            const totalSamples = renderedAudioBuffer.length;
            const sr = renderedAudioBuffer.sampleRate;
            const chData = Array.from({ length: numCh }, (_, c) => renderedAudioBuffer!.getChannelData(c));
            const batchFrames = 4096;

            for (let offset = 0; offset < totalSamples; offset += batchFrames) {
              if (cancelFlagRef.current || workerFatal) break;
              const count = Math.min(batchFrames, totalSamples - offset);
              const slices = chData.map((arr) => {
                const copy = new Float32Array(count);
                copy.set(arr.subarray(offset, offset + count));
                return copy;
              });
              const timestampUs = Math.round((offset * 1_000_000) / sr);
              const msg: ExportWorkerInboundMessage = {
                type: 'audio-pcm',
                channels: slices,
                sampleRate: sr,
                numberOfFrames: count,
                timestampUs,
              };
              worker.postMessage(
                msg,
                slices.map((s) => s.buffer)
              );
            }
          }

          const waitForFrameCredit = async () => {
            while (inFlightFrames >= MAX_IN_FLIGHT_FRAMES && !cancelFlagRef.current && !workerFatal) {
              await new Promise<void>((resolve) => {
                creditWaiters.push(resolve);
              });
            }
          };

          const totalFrames = Math.max(1, Math.round(duration * effectiveFps));
          const exportStartWall = performance.now();
          let lastUiYieldMs = exportStartWall;
          let lastProgressUiMs = exportStartWall;

          let pendingSeekPromise: Promise<void> | null =
            source.origin !== 'sample' && mediaRefs.video
              ? seekVideoExact(
                  mediaRefs.video,
                  editedTimeToSourceTime(0, effectiveClips, source.duration).sourceTime,
                  1400
                )
              : null;
          let pendingOverlaySeekPromise: Promise<void> | null =
            exportOverlayVideos.length > 0 ? syncOverlayVideosOffline(0) : null;

          for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
            if (cancelFlagRef.current || workerFatal) break;

            if (pendingOverlaySeekPromise) await pendingOverlaySeekPromise;
            if (pendingSeekPromise) await pendingSeekPromise;
            if (cancelFlagRef.current || workerFatal) break;

            const editedT = Math.min(duration, frameIndex / effectiveFps);
            const ptsUs = Math.round((frameIndex * 1_000_000) / effectiveFps);
            const nextPtsUs = Math.round(((frameIndex + 1) * 1_000_000) / effectiveFps);
            const durUs = Math.max(1, nextPtsUs - ptsUs);
            const sourceT = editedTimeToSourceTime(editedT, effectiveClips, source.duration).sourceTime;

            if (source.origin === 'sample' && mediaRefs.sample) {
              renderSampleFrameToCanvas(mediaRefs.sample, sourceT);
              renderStudioFrame({
                ctx: exportCtx,
                canvasWidth: outW,
                canvasHeight: outH,
                video: mediaRefs.sample,
                videoWidth: SAMPLE_WIDTH,
                videoHeight: SAMPLE_HEIGHT,
                currentTime: editedT,
                cursorTime: sourceT,
                zoomSegments,
                clipSegments: effectiveClips,
                overlaySegments,
                calloutLayers,
                background,
                frame,
                cursor,
                cursorTrack: source.cursorTrack,
                bgImageElement,
                mediaOverlays,
                mediaOverlayDrawables: exportOverlayDrawables,
                showFocusGuide: false,
                showCustomCursorArrow: true,
              });
            } else if (mediaRefs.video) {
              renderStudioFrame({
                ctx: exportCtx,
                canvasWidth: outW,
                canvasHeight: outH,
                video: mediaRefs.video,
                videoWidth: source.width,
                videoHeight: source.height,
                currentTime: editedT,
                cursorTime: sourceT,
                zoomSegments,
                clipSegments: effectiveClips,
                overlaySegments,
                calloutLayers,
                background,
                frame,
                cursor,
                cursorTrack: source.cursorTrack,
                bgImageElement,
                mediaOverlays,
                mediaOverlayDrawables: exportOverlayDrawables,
                showFocusGuide: false,
                showCustomCursorArrow:
                  source.origin === 'recorded' && source.cursorBakedIn === false,
              });
            }

            if (!isPro) {
              drawTrialWatermark(exportCtx, outW, outH);
            }

            let frameTransfer: VideoFrame | ImageBitmap;
            try {
              frameTransfer = new VideoFrame(exportCanvas, {
                timestamp: ptsUs,
                duration: durUs,
              });
            } catch {
              frameTransfer = await createImageBitmap(exportCanvas);
            }

            // Immediately start decoding/seeking frame i+1 while waiting for encoder credit
            if (frameIndex + 1 < totalFrames) {
              const nextEditedT = Math.min(duration, (frameIndex + 1) / effectiveFps);
              const nextSourceT = editedTimeToSourceTime(
                nextEditedT,
                effectiveClips,
                source.duration
              ).sourceTime;
              pendingSeekPromise =
                source.origin !== 'sample' && mediaRefs.video
                  ? seekVideoExact(mediaRefs.video, nextSourceT, 1400)
                  : null;
              pendingOverlaySeekPromise =
                exportOverlayVideos.length > 0 ? syncOverlayVideosOffline(nextEditedT) : null;
            } else {
              pendingSeekPromise = null;
              pendingOverlaySeekPromise = null;
            }

            await waitForFrameCredit();
            if (cancelFlagRef.current || workerFatal) {
              try {
                frameTransfer.close();
              } catch {
                // ignore
              }
              break;
            }

            inFlightFrames += 1;
            const frameMsg: ExportWorkerInboundMessage = {
              type: 'frame',
              frameIndex,
              frame: frameTransfer,
              timestampUs: ptsUs,
              durationUs: durUs,
              keyFrame: frameIndex % (effectiveFps * 2) === 0,
            };
            try {
              worker.postMessage(frameMsg, [frameTransfer]);
            } catch (postErr) {
              inFlightFrames = Math.max(0, inFlightFrames - 1);
              try {
                frameTransfer.close();
              } catch {
                // ignore
              }
              throw postErr;
            }

            const now = performance.now();
            const doneCount = frameIndex + 1;
            if (now - lastProgressUiMs >= 80 || doneCount === totalFrames) {
              lastProgressUiMs = now;
              const pct = Math.min(97, Math.round((doneCount / totalFrames) * 97));
              const elapsedSec = (now - exportStartWall) / 1000;
              const estTotalSec = (elapsedSec / doneCount) * totalFrames;
              const remSec = Math.max(0, Math.ceil(estTotalSec - elapsedSec));
              setProgress(pct);
              setRemainingSeconds(remSec);
            }

            if (now - lastUiYieldMs >= 16) {
              lastUiYieldMs = now;
              await yieldToUi();
            }
          }

          if (workerFatal) {
            throw workerFatal;
          }
          if (cancelFlagRef.current) {
            cleanupMedia();
            terminateWorker();
            setIsExporting(false);
            return;
          }

          setProgress(98);
          setRemainingSeconds(1);
          worker.postMessage({ type: 'finalize' } satisfies ExportWorkerInboundMessage);
          const outBuffer = await completePromise;

          cleanupMedia();
          worker.terminate();
          workerRef.current = null;
          cancelWakeRef.current = null;

          if (cancelFlagRef.current) {
            setIsExporting(false);
            return;
          }

          const finalMime = videoProfile.extension === 'mp4' ? 'video/mp4' : 'video/webm';
          const blob = new Blob([outBuffer], { type: finalMime });
          const filename = `zoomix-studio-${Date.now()}.${videoProfile.extension}`;
          await finalizeExportedOutput(blob, filename);
          return;
        }

        // Legacy MediaRecorder emergency fallback (only when WebCodecs VideoEncoder is unavailable)
        let stream = exportCanvas.captureStream(0);
        let canvasVideoTrack = stream.getVideoTracks()[0] as
          | (MediaStreamTrack & { requestFrame?: () => void })
          | undefined;
        const supportsRequestFrame = Boolean(
          canvasVideoTrack && typeof canvasVideoTrack.requestFrame === 'function'
        );
        if (!supportsRequestFrame) {
          stream.getTracks().forEach((t) => t.stop());
          stream = exportCanvas.captureStream(effectiveFps);
          canvasVideoTrack = stream.getVideoTracks()[0] as
            | (MediaStreamTrack & { requestFrame?: () => void })
            | undefined;
        }

        const audioHolder: {
          ctx: AudioContext | null;
          dest: MediaStreamAudioDestinationNode | null;
        } = { ctx: null, dest: null };
        const ensureExportAudio = () => {
          if (!audioHolder.ctx) {
            const ctx = new AudioContext();
            const dest = ctx.createMediaStreamDestination();
            dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
            audioHolder.ctx = ctx;
            audioHolder.dest = dest;
          }
          return audioHolder;
        };

        const effectiveSourceGain =
          audioConfig.bgmUrl && audioConfig.bgmReplaceOriginal
            ? 0
            : Math.max(0, Math.min(1.5, audioConfig.sourceVolume ?? 1));
        const hasAudioFallback = source.origin !== 'sample' && source.hasAudio && effectiveSourceGain > 0;
        if (mediaRefs.video && hasAudioFallback) {
          mediaRefs.video.muted = false;
          try {
            const { ctx: actx, dest: adest } = ensureExportAudio();
            if (actx && adest) {
              const ms = actx.createMediaElementSource(mediaRefs.video);
              const g = actx.createGain();
              g.gain.value = effectiveSourceGain;
              ms.connect(g);
              g.connect(adest);
            }
          } catch {
            mediaRefs.video.muted = true;
          }
        }

        const activeMime = resolveExportMimeType(requestedCodecId, stream.getAudioTracks().length > 0);
        const exportBitrate = computeTargetBitrate({
          width: outW,
          height: outH,
          fps: effectiveFps,
          quality: effectiveQuality,
          codecKind: getCodecFamilyFromMimeOrId(activeMime || requestedCodecId),
        });
        const exportAudioBitrate = getTargetAudioBitrate(effectiveQuality);

        const chunks: Blob[] = [];
        const recorder = new MediaRecorder(stream, {
          ...(activeMime ? { mimeType: activeMime } : {}),
          videoBitsPerSecond: exportBitrate,
          ...(stream.getAudioTracks().length > 0 ? { audioBitsPerSecond: exportAudioBitrate } : {}),
        });
        recorderRef.current = recorder;
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };
        recorder.onstop = () => {
          cleanupMedia();
          if (audioHolder.ctx && audioHolder.ctx.state !== 'closed') {
            audioHolder.ctx.close().catch(() => {});
          }
          stream.getTracks().forEach((t) => t.stop());
          if (cancelFlagRef.current) {
            setIsExporting(false);
            return;
          }
          const finalMime = recorder.mimeType || activeMime || 'video/webm';
          const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
          const blob = new Blob(chunks, { type: finalMime });
          const filename = `zoomix-studio-${Date.now()}.${ext}`;
          void finalizeExportedOutput(blob, filename);
        };

        if (mediaRefs.video) {
          await seekVideoExact(mediaRefs.video, spans[0]?.clip.sourceStart ?? 0);
          await mediaRefs.video.play();
        }
        recorder.start(1000);
        const startWall = performance.now();
        const intervalMs = 1000 / effectiveFps;

        const tickLegacy = () => {
          if (cancelFlagRef.current) return;
          const elapsed = (performance.now() - startWall) / 1000;
          const editedT = Math.min(duration, elapsed);
          const sourceT = editedTimeToSourceTime(editedT, effectiveClips, source.duration).sourceTime;
          if (source.origin === 'sample' && mediaRefs.sample) {
            renderSampleFrameToCanvas(mediaRefs.sample, sourceT);
            renderStudioFrame({
              ctx: exportCtx,
              canvasWidth: outW,
              canvasHeight: outH,
              video: mediaRefs.sample,
              videoWidth: SAMPLE_WIDTH,
              videoHeight: SAMPLE_HEIGHT,
              currentTime: editedT,
              cursorTime: sourceT,
              zoomSegments,
              clipSegments: effectiveClips,
              overlaySegments,
              calloutLayers,
              background,
              frame,
              cursor,
              cursorTrack: source.cursorTrack,
              bgImageElement,
              mediaOverlays,
              mediaOverlayDrawables: exportOverlayDrawables,
              showFocusGuide: false,
              showCustomCursorArrow: true,
            });
          } else if (mediaRefs.video && mediaRefs.video.readyState >= 2) {
            renderStudioFrame({
              ctx: exportCtx,
              canvasWidth: outW,
              canvasHeight: outH,
              video: mediaRefs.video,
              videoWidth: source.width,
              videoHeight: source.height,
              currentTime: editedT,
              cursorTime: sourceT,
              zoomSegments,
              clipSegments: effectiveClips,
              overlaySegments,
              calloutLayers,
              background,
              frame,
              cursor,
              cursorTrack: source.cursorTrack,
              bgImageElement,
              mediaOverlays,
              mediaOverlayDrawables: exportOverlayDrawables,
              showFocusGuide: false,
              showCustomCursorArrow:
                source.origin === 'recorded' && source.cursorBakedIn === false,
            });
          }
          if (!isPro) drawTrialWatermark(exportCtx, outW, outH);
          if (supportsRequestFrame) canvasVideoTrack?.requestFrame?.();
          setProgress(Math.min(99, Math.round((editedT / duration) * 100)));
          setRemainingSeconds(Math.max(0, Math.ceil(duration - editedT)));
          if (editedT >= duration) {
            if (recorder.state !== 'inactive') recorder.stop();
            return;
          }
          schedulerTimerRef.current = window.setTimeout(tickLegacy, intervalMs);
        };
        tickLegacy();
      } catch (err) {
        cleanupMedia();
        terminateWorker();
        cancelWakeRef.current = null;
        if (!cancelFlagRef.current) {
          setExportError(err instanceof Error ? err.message : 'Export failed');
        }
        setIsExporting(false);
      }
    },
    [chooseExportFolder, clearScheduler, resetExportResult, terminateWorker, triggerDownload]
  );

  const canOpenFileLocation = isTauriRuntime() && Boolean(exportedFilePath || exportDirPath);

  return {
    codecOptions,
    isExporting,
    progress,
    remainingSeconds,
    exportedUrl,
    exportedFilename,
    exportedFilePath,
    exportDirPath,
    hasCustomExportDir,
    canPickExportFolder,
    canOpenFileLocation,
    exportError,
    startExport,
    cancelExport,
    resetExportResult,
    triggerDownload,
    chooseExportFolder,
    openExportLocation,
  };
}
