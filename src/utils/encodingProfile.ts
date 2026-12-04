import {
  ExportCodecOption,
  RecordingQuality,
  VideoSource,
} from '../types/studio';

export type CodecFamily = 'vp9' | 'h264' | 'vp8';

export interface DisplayCaptureBounds {
  logicalWidth: number;
  logicalHeight: number;
  devicePixelRatio: number;
  physicalWidth: number;
  physicalHeight: number;
}

export function getPhysicalDisplayBounds(): DisplayCaptureBounds {
  if (typeof window === 'undefined' || !window.screen) {
    return {
      logicalWidth: 1920,
      logicalHeight: 1080,
      devicePixelRatio: 1,
      physicalWidth: 1920,
      physicalHeight: 1080,
    };
  }
  const logicalWidth = Math.max(320, Math.round(window.screen.width || 1920));
  const logicalHeight = Math.max(240, Math.round(window.screen.height || 1080));
  const dpr = Math.max(1, Number(window.devicePixelRatio || 1));
  const physicalWidth = Math.max(320, Math.round((logicalWidth * dpr) / 2) * 2);
  const physicalHeight = Math.max(240, Math.round((logicalHeight * dpr) / 2) * 2);
  return {
    logicalWidth,
    logicalHeight,
    devicePixelRatio: dpr,
    physicalWidth,
    physicalHeight,
  };
}

export interface ExtendedDisplayTrackConstraints extends MediaTrackConstraints {
  resizeMode?: 'none' | 'crop-and-scale';
  cursor?: 'always' | 'motion' | 'never';
}

export function buildDisplayCaptureConstraints(
  quality: RecordingQuality,
  fps: 30 | 60 | 120,
  hideSystemCursor = false,
  forceNativeExact = false,
  bounds: DisplayCaptureBounds = getPhysicalDisplayBounds()
): ExtendedDisplayTrackConstraints {
  const constraints: ExtendedDisplayTrackConstraints = {
    frameRate: { ideal: fps, max: fps },
  };

  constraints.cursor = hideSystemCursor ? 'never' : 'always';

  const isPortraitScreen = bounds.physicalHeight > bounds.physicalWidth;

  if (quality === 'excellent' || forceNativeExact) {
    constraints.resizeMode = 'none';
    constraints.width = { ideal: bounds.physicalWidth };
    constraints.height = { ideal: bounds.physicalHeight };
  } else if (quality === 'good') {
    const capW = isPortraitScreen ? 1080 : 1920;
    const capH = isPortraitScreen ? 1920 : 1080;
    constraints.width = { ideal: Math.min(bounds.physicalWidth, capW), max: capW };
    constraints.height = { ideal: Math.min(bounds.physicalHeight, capH), max: capH };
  } else {
    const capW = isPortraitScreen ? 720 : 1280;
    const capH = isPortraitScreen ? 1280 : 720;
    constraints.width = { ideal: Math.min(bounds.physicalWidth, capW), max: capW };
    constraints.height = { ideal: Math.min(bounds.physicalHeight, capH), max: capH };
  }

  return constraints;
}

export function getCrisp2DContext(
  canvas: HTMLCanvasElement,
  opts?: { alpha?: boolean; willReadFrequently?: boolean }
): CanvasRenderingContext2D | null {
  let ctx: CanvasRenderingContext2D | null = null;
  const baseOpts: CanvasRenderingContext2DSettings = {
    alpha: opts?.alpha ?? true,
    ...(opts?.willReadFrequently !== undefined ? { willReadFrequently: opts.willReadFrequently } : {}),
  };
  try {
    ctx = canvas.getContext('2d', { ...baseOpts, colorSpace: 'srgb' });
  } catch {
    ctx = null;
  }
  if (!ctx) {
    ctx = canvas.getContext('2d', baseOpts);
  }
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }
  return ctx;
}

export function shouldSnap1to1Draw(
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  rawW: number,
  rawH: number
): { snapped: boolean; dx: number; dy: number; dw: number; dh: number } {
  if (
    rawW > 0 &&
    rawH > 0 &&
    Math.abs(dw - rawW) < 0.75 &&
    Math.abs(dh - rawH) < 0.75
  ) {
    return {
      snapped: true,
      dx: Math.round(dx),
      dy: Math.round(dy),
      dw: rawW,
      dh: rawH,
    };
  }
  return { snapped: false, dx, dy, dw, dh };
}

export function getCodecFamilyFromMimeOrId(mimeOrId: string): CodecFamily {
  const lower = (mimeOrId || '').toLowerCase();
  if (lower.includes('vp9') || lower.includes('vp09')) return 'vp9';
  if (lower.includes('mp4') || lower.includes('h264') || lower.includes('avc1')) return 'h264';
  return 'vp8';
}

export function computeTargetBitrate(params: {
  width: number;
  height: number;
  fps: 30 | 60 | 120;
  quality: RecordingQuality;
  codecKind?: CodecFamily;
}): number {
  const safeW = Math.max(320, params.width || 1920);
  const safeH = Math.max(240, params.height || 1080);
  const pixels = safeW * safeH;
  const ref1080p = 1920 * 1080;

  // Sub-linear area scaling so 720p/1080p/1440p/4K preserve crisp UI text edges
  const areaFactor = Math.pow(pixels / ref1080p, 0.85);
  const fpsFactor = params.fps >= 120 ? 2.15 : params.fps >= 60 ? 1.45 : 1.0;
  const qualityFactor =
    params.quality === 'excellent' ? 1.65 : params.quality === 'good' ? 1.0 : 0.52;
  const codecFactor =
    params.codecKind === 'vp9' ? 0.92 : params.codecKind === 'h264' ? 1.05 : 1.12;

  const base1080p30Bps = 12_000_000;
  const rawBps = base1080p30Bps * areaFactor * fpsFactor * qualityFactor * codecFactor;
  const clamped = Math.max(2_500_000, Math.min(65_000_000, rawBps));
  return Math.round(clamped / 100_000) * 100_000;
}

export function getTargetAudioBitrate(quality: RecordingQuality): number {
  if (quality === 'excellent') return 256_000;
  if (quality === 'good') return 192_000;
  return 128_000;
}

function defaultIsTypeSupported(mime: string): boolean {
  return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime);
}

const VP9_PROFILES_WITH_AUDIO = [
  'video/webm;codecs=vp09.00.51.08,opus',
  'video/webm;codecs=vp09.00.41.08,opus',
  'video/webm;codecs=vp9,opus',
];

const VP9_PROFILES_VIDEO_ONLY = [
  'video/webm;codecs=vp09.00.51.08',
  'video/webm;codecs=vp09.00.41.08',
  'video/webm;codecs=vp9',
];

const H264_PROFILES_WITH_AUDIO = [
  'video/mp4;codecs=avc1.640034,mp4a.40.2', // High Profile L5.2 (4K60/120)
  'video/mp4;codecs=avc1.640033,mp4a.40.2', // High Profile L5.1 (4K30/1440p60)
  'video/mp4;codecs=avc1.64002A,mp4a.40.2', // High Profile L4.2 (1080p60+)
  'video/mp4;codecs=avc1.640028,mp4a.40.2', // High Profile L4.0 (1080p30)
  'video/mp4;codecs=avc1.4D402A,mp4a.40.2', // Main Profile L4.2
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2', // Constrained Baseline fallback
  'video/mp4',
];

const H264_PROFILES_VIDEO_ONLY = [
  'video/mp4;codecs=avc1.640034',
  'video/mp4;codecs=avc1.640033',
  'video/mp4;codecs=avc1.64002A',
  'video/mp4;codecs=avc1.640028',
  'video/mp4;codecs=avc1.4D402A',
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
];

const VP8_PROFILES_WITH_AUDIO = ['video/webm;codecs=vp8,opus', 'video/webm'];
const VP8_PROFILES_VIDEO_ONLY = ['video/webm;codecs=vp8', 'video/webm'];

export function selectPreferredRecordingMime(
  hasAudio: boolean,
  quality: RecordingQuality,
  isTypeSupported: (mime: string) => boolean = defaultIsTypeSupported
): string | undefined {
  const vp9 = hasAudio ? VP9_PROFILES_WITH_AUDIO : VP9_PROFILES_VIDEO_ONLY;
  const h264 = hasAudio ? H264_PROFILES_WITH_AUDIO : H264_PROFILES_VIDEO_ONLY;
  const vp8 = hasAudio ? VP8_PROFILES_WITH_AUDIO : VP8_PROFILES_VIDEO_ONLY;

  const candidates =
    quality === 'excellent'
      ? [...vp9, ...h264, ...vp8]
      : quality === 'good'
      ? [...vp9, ...vp8, ...h264]
      : [...vp9, ...vp8, ...h264];

  return candidates.find((m) => isTypeSupported(m));
}

export function getSupportedExportCodecs(
  isTypeSupported: (mime: string) => boolean = defaultIsTypeSupported
): ExportCodecOption[] {
  const bestVp9 =
    VP9_PROFILES_WITH_AUDIO.find(isTypeSupported) ||
    VP9_PROFILES_VIDEO_ONLY.find(isTypeSupported) ||
    'video/webm;codecs=vp9,opus';

  const bestVp8 =
    VP8_PROFILES_WITH_AUDIO.find(isTypeSupported) ||
    VP8_PROFILES_VIDEO_ONLY.find(isTypeSupported) ||
    'video/webm;codecs=vp8,opus';

  const bestMp4 =
    H264_PROFILES_WITH_AUDIO.find(isTypeSupported) ||
    H264_PROFILES_VIDEO_ONLY.find(isTypeSupported) ||
    'video/mp4;codecs=avc1.64002A,mp4a.40.2';

  return [
    {
      id: 'webm-vp9',
      label: 'WebM · VP9 (High Quality)',
      mimeType: bestVp9,
      extension: 'webm',
      supported:
        VP9_PROFILES_WITH_AUDIO.some(isTypeSupported) ||
        VP9_PROFILES_VIDEO_ONLY.some(isTypeSupported),
    },
    {
      id: 'webm-vp8',
      label: 'WebM · VP8 (Universal)',
      mimeType: bestVp8,
      extension: 'webm',
      supported:
        VP8_PROFILES_WITH_AUDIO.some(isTypeSupported) ||
        VP8_PROFILES_VIDEO_ONLY.some(isTypeSupported),
    },
    {
      id: 'mp4-h264',
      label: 'MP4 · H.264',
      mimeType: bestMp4,
      extension: 'mp4',
      supported:
        H264_PROFILES_WITH_AUDIO.some(isTypeSupported) ||
        H264_PROFILES_VIDEO_ONLY.some(isTypeSupported),
    },
  ];
}

export function resolveExportMimeType(
  codecId: string,
  hasAudio: boolean,
  isTypeSupported: (mime: string) => boolean = defaultIsTypeSupported
): string {
  const vp9List = hasAudio ? VP9_PROFILES_WITH_AUDIO : VP9_PROFILES_VIDEO_ONLY;
  const h264List = hasAudio ? H264_PROFILES_WITH_AUDIO : H264_PROFILES_VIDEO_ONLY;
  const vp8List = hasAudio ? VP8_PROFILES_WITH_AUDIO : VP8_PROFILES_VIDEO_ONLY;

  let ordered: string[];
  if (codecId === 'mp4-h264') {
    ordered = [...h264List, ...vp9List, ...vp8List];
  } else if (codecId === 'webm-vp9') {
    ordered = [...vp9List, ...vp8List, ...h264List];
  } else {
    ordered = [...vp8List, ...vp9List, ...h264List];
  }

  return ordered.find((m) => isTypeSupported(m)) || '';
}

export function getDefaultExportResolutionForSource(
  source: Pick<VideoSource, 'width' | 'height' | 'capturedQuality'>,
  isPro: boolean
): '720p' | '1080p' | 'source' {
  if (!isPro) return '720p';
  if (
    source.capturedQuality === 'excellent' ||
    source.width > 1920 ||
    source.height > 1080
  ) {
    return 'source';
  }
  if (source.capturedQuality === 'medium' && source.width <= 1280 && source.height <= 720) {
    return '720p';
  }
  return '1080p';
}

const QUALITY_RANK: Record<RecordingQuality, number> = {
  medium: 1,
  good: 2,
  excellent: 3,
};

export function resolveExportQuality(
  resolution: '720p' | '1080p' | 'source',
  sourceCapturedQuality?: RecordingQuality,
  explicitQuality?: RecordingQuality
): RecordingQuality {
  if (explicitQuality) return explicitQuality;
  const resTier: RecordingQuality =
    resolution === 'source' ? 'excellent' : resolution === '1080p' ? 'good' : 'medium';
  if (!sourceCapturedQuality) return resTier;
  // Never starve high-res exports, and preserve 'excellent' sharpness when source was captured as 'excellent'
  return QUALITY_RANK[sourceCapturedQuality] > QUALITY_RANK[resTier] && resolution !== '720p'
    ? sourceCapturedQuality
    : resTier;
}
