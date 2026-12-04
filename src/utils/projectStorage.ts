import {
  AudioConfig,
  BackgroundConfig,
  CalloutLayer,
  CursorConfig,
  FrameConfig,
  MediaOverlayLayer,
  OverlayEffectSegment,
  SavedProjectMedia,
  SavedProjectSummary,
  VideoClipSegment,
  VideoSource,
  ZoomSegment,
} from '../types/studio';
import { renderStudioFrame } from './canvasRenderer';
import { getOutputDimensions } from './presets';
import {
  renderSampleFrameToCanvas,
  SAMPLE_HEIGHT,
  SAMPLE_WIDTH,
} from './sampleGenerator';

const DB_NAME = 'kadr-studio-db';
const DB_VERSION = 2;
const STORE_PROJECTS = 'projects';
const STORE_MEDIA = 'media';
const STORE_LICENSE = 'license';

function openStudioDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_LICENSE)) {
        db.createObjectStore(STORE_LICENSE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function urlToBlob(url: string | null | undefined): Promise<Blob | null> {
  if (!url || url.startsWith('sample://')) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

export function generateProjectThumbnail(params: {
  source: VideoSource;
  videoElement: HTMLVideoElement | null;
  currentTime: number;
  cursorTime?: number;
  zoomSegments: ZoomSegment[];
  clipSegments?: VideoClipSegment[];
  overlaySegments?: OverlayEffectSegment[];
  calloutLayers?: CalloutLayer[];
  background: BackgroundConfig;
  frame: FrameConfig;
  cursor: CursorConfig;
  bgImageElement: HTMLImageElement | null;
  mediaOverlays?: MediaOverlayLayer[];
  mediaOverlayDrawables?: Record<string, HTMLImageElement | HTMLVideoElement | null>;
}): string | null {
  try {
    const {
      source,
      videoElement,
      currentTime,
      cursorTime,
      zoomSegments,
      overlaySegments,
      background,
      frame,
      cursor,
      bgImageElement,
      mediaOverlays,
      mediaOverlayDrawables,
    } = params;

    const dims = getOutputDimensions(
      frame.aspectRatio,
      source.width,
      source.height,
      '720p'
    );
    const scale = Math.min(1, 480 / Math.max(dims.width, dims.height));
    const thumbW = Math.max(160, Math.round(dims.width * scale));
    const thumbH = Math.max(120, Math.round(dims.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = thumbW;
    canvas.height = thumbH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    let drawable: HTMLVideoElement | HTMLCanvasElement | null = null;
    if (source.origin === 'sample') {
      const sc = document.createElement('canvas');
      sc.width = SAMPLE_WIDTH;
      sc.height = SAMPLE_HEIGHT;
      renderSampleFrameToCanvas(sc, currentTime);
      drawable = sc;
    } else {
      drawable = videoElement;
    }

    if (!drawable) return null;

    renderStudioFrame({
      ctx,
      canvasWidth: thumbW,
      canvasHeight: thumbH,
      video: drawable,
      videoWidth: source.width,
      videoHeight: source.height,
      currentTime,
      cursorTime,
      clipSegments: params.clipSegments,
      zoomSegments,
      overlaySegments,
      calloutLayers: params.calloutLayers,
      background,
      frame,
      cursor,
      cursorTrack: source.cursorTrack,
      bgImageElement,
      mediaOverlays,
      mediaOverlayDrawables,
      showFocusGuide: false,
      showCustomCursorArrow: source.origin === 'sample',
    });

    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return null;
  }
}

export async function listSavedProjects(): Promise<SavedProjectSummary[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openStudioDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result as SavedProjectSummary[]) || [];
      rows.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveProjectToDB(params: {
  existingId?: string | null;
  name: string;
  source: VideoSource;
  zoomSegments: ZoomSegment[];
  clipSegments?: VideoClipSegment[];
  overlaySegments?: OverlayEffectSegment[];
  calloutLayers?: CalloutLayer[];
  mediaOverlays?: MediaOverlayLayer[];
  frame: FrameConfig;
  background: BackgroundConfig;
  cursor: CursorConfig;
  audio?: AudioConfig;
  thumbnailDataUrl: string | null;
  skipVideoBlob?: boolean;
  skipBgBlob?: boolean;
}): Promise<SavedProjectSummary> {
  const db = await openStudioDB();
  const now = Date.now();
  const id = params.existingId || `proj-${now}-${Math.random().toString(36).slice(2, 6)}`;

  let createdAt = now;
  if (params.existingId) {
    const existing = await new Promise<SavedProjectSummary | undefined>((resolve) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(id);
      req.onsuccess = () => resolve(req.result as SavedProjectSummary | undefined);
      req.onerror = () => resolve(undefined);
    });
    if (existing) createdAt = existing.createdAt;
  }

  let hasExistingMediaRecord = false;
  if (params.existingId && (params.skipVideoBlob || params.skipBgBlob)) {
    hasExistingMediaRecord = await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).getKey(id);
      req.onsuccess = () => resolve(req.result !== undefined);
      req.onerror = () => resolve(false);
    });
  }

  const canSkipVideo = Boolean(params.skipVideoBlob && hasExistingMediaRecord);
  const canSkipBg = Boolean(params.skipBgBlob && hasExistingMediaRecord);
  const hasOverlayMedia = Boolean(params.mediaOverlays?.some((l) => Boolean(l.url)));
  const hasBgmAudio = Boolean(params.audio?.bgmUrl);

  let existingMedia: SavedProjectMedia | undefined;
  if (canSkipVideo || canSkipBg || hasOverlayMedia || hasBgmAudio) {
    existingMedia = await new Promise<SavedProjectMedia | undefined>((resolve) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).get(id);
      req.onsuccess = () => resolve(req.result as SavedProjectMedia | undefined);
      req.onerror = () => resolve(undefined);
    });
  }

  const videoBlob = canSkipVideo
    ? existingMedia?.videoBlob ?? null
    : await urlToBlob(params.source.url);

  const bgImageBlob = canSkipBg
    ? existingMedia?.bgImageBlob ?? null
    : await urlToBlob(params.background.imageUrl);

  const bgmBlob = params.audio?.bgmUrl
    ? (await urlToBlob(params.audio.bgmUrl)) || existingMedia?.bgmBlob || null
    : null;

  const nextOverlayBlobs: Record<string, Blob> = {};
  const persistedMediaOverlays: MediaOverlayLayer[] = [];
  for (const layer of params.mediaOverlays || []) {
    if (layer.url) {
      const blob =
        (await urlToBlob(layer.url)) || existingMedia?.overlayBlobs?.[layer.id] || null;
      if (blob) {
        nextOverlayBlobs[layer.id] = blob;
        persistedMediaOverlays.push({ ...layer, url: 'stored-overlay' });
      } else {
        persistedMediaOverlays.push({ ...layer, url: null });
      }
    } else {
      persistedMediaOverlays.push({ ...layer, url: null });
    }
  }

  const hasStoredBgImage =
    params.background.type === 'image' &&
    Boolean(bgImageBlob || (canSkipBg && params.background.imageUrl));

  const summary: SavedProjectSummary = {
    id,
    name: params.name.trim() || params.source.name,
    createdAt,
    updatedAt: now,
    thumbnailDataUrl: params.thumbnailDataUrl,
    zoomCount: params.zoomSegments.length,
    sourceMeta: {
      name: params.source.name,
      width: params.source.width,
      height: params.source.height,
      duration: params.source.duration,
      hasAudio: params.source.hasAudio,
      origin: params.source.origin,
      cursorTrack: params.source.cursorTrack,
      capturedQuality: params.source.capturedQuality,
      capturedFps: params.source.capturedFps,
    },
    frame: params.frame,
    background: {
      ...params.background,
      // Do not persist stale blob URL strings; rebuilt from bgImageBlob on load
      imageUrl: hasStoredBgImage ? 'stored-bg' : null,
    },
    cursor: params.cursor,
    zoomSegments: params.zoomSegments,
    clipSegments: params.clipSegments,
    overlaySegments: params.overlaySegments,
    calloutLayers: params.calloutLayers,
    mediaOverlays: persistedMediaOverlays,
    audio: params.audio
      ? {
          ...params.audio,
          bgmUrl: bgmBlob ? 'stored-bgm' : null,
        }
      : undefined,
  };

  if (
    canSkipVideo &&
    canSkipBg &&
    !hasOverlayMedia &&
    !existingMedia?.overlayBlobs &&
    !bgmBlob &&
    !existingMedia?.bgmBlob
  ) {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECTS], 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(summary);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save project'));
    });
  } else {
    const media: SavedProjectMedia = {
      id,
      videoBlob,
      bgImageBlob,
      bgmBlob,
      overlayBlobs: Object.keys(nextOverlayBlobs).length > 0 ? nextOverlayBlobs : undefined,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECTS, STORE_MEDIA], 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(summary);
      tx.objectStore(STORE_MEDIA).put(media);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save project'));
    });
  }

  return summary;
}

export async function loadProjectFromDB(id: string): Promise<{
  summary: SavedProjectSummary;
  source: VideoSource;
  bgImageUrl: string | null;
  bgmUrl: string | null;
  mediaOverlays: MediaOverlayLayer[];
} | null> {
  const db = await openStudioDB();

  const summary = await new Promise<SavedProjectSummary | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).get(id);
    req.onsuccess = () => resolve(req.result as SavedProjectSummary | undefined);
    req.onerror = () => reject(req.error);
  });

  if (!summary) return null;

  const media = await new Promise<SavedProjectMedia | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    const req = tx.objectStore(STORE_MEDIA).get(id);
    req.onsuccess = () => resolve(req.result as SavedProjectMedia | undefined);
    req.onerror = () => reject(req.error);
  });

  let videoUrl = 'sample://metricflow-demo';
  if (summary.sourceMeta.origin !== 'sample') {
    if (!media?.videoBlob) {
      throw new Error('MISSING_VIDEO_BLOB');
    }
    videoUrl = URL.createObjectURL(media.videoBlob);
  }

  let bgImageUrl: string | null = null;
  if (media?.bgImageBlob) {
    bgImageUrl = URL.createObjectURL(media.bgImageBlob);
  }

  let bgmUrl: string | null = null;
  if (media?.bgmBlob) {
    bgmUrl = URL.createObjectURL(media.bgmBlob);
  }

  const restoredMediaOverlays: MediaOverlayLayer[] = (summary.mediaOverlays || []).map((layer) => {
    const blob = media?.overlayBlobs?.[layer.id];
    if (blob) {
      return {
        ...layer,
        url: URL.createObjectURL(blob),
      };
    }
    return {
      ...layer,
      url: layer.url && layer.url !== 'stored-overlay' ? layer.url : null,
    };
  });

  return {
    summary,
    source: {
      url: videoUrl,
      name: summary.sourceMeta.name,
      width: summary.sourceMeta.width,
      height: summary.sourceMeta.height,
      duration: summary.sourceMeta.duration,
      hasAudio: summary.sourceMeta.hasAudio,
      origin: summary.sourceMeta.origin,
      cursorTrack: summary.sourceMeta.cursorTrack,
      capturedQuality: summary.sourceMeta.capturedQuality,
      capturedFps: summary.sourceMeta.capturedFps,
    },
    bgImageUrl,
    bgmUrl,
    mediaOverlays: restoredMediaOverlays,
  };
}

export async function deleteProjectFromDB(id: string): Promise<void> {
  const db = await openStudioDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_MEDIA], 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.objectStore(STORE_MEDIA).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete project'));
  });
}
