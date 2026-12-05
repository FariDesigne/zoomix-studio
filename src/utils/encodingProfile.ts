import {
  ExportCodecOption,
  ExportResolutionTier,
  RecordingQuality,
  VideoSource,
} from '../types/studio';

export type CodecFamily = 'h264' | 'hevc' | 'vp9' | 'vp8';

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
  if (lower.includes('hevc') || lower.includes('h265') || lower.includes('hvc1') || lower.includes('hev1')) {
    return 'hevc';
  }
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

  // Sub-linear area & high-FPS scaling so 1080p/Source/4K @ 30/60/120fps keep crisp UI text without stalling
  const areaFactor = Math.pow(pixels / ref1080p, 0.78);
  const fpsFactor = params.fps >= 120 ? 2.1 : params.fps >= 60 ? 1.48 : 1.0;
  const qualityFactor =
    params.quality === 'excellent' ? 2.15 : params.quality === 'good' ? 1.3 : 0.72;
  const codecFactor =
    params.codecKind === 'hevc'
      ? 0.74
      : params.codecKind === 'vp9'
      ? 0.86
      : params.codecKind === 'h264'
      ? 1.04
      : 1.15;

  const base1080p30Bps = 14_000_000;
  const rawBps = base1080p30Bps * areaFactor * fpsFactor * qualityFactor * codecFactor;
  const clamped = Math.max(4_000_000, Math.min(110_000_000, rawBps));
  return Math.round(clamped / 100_000) * 100_000;
}

export function getTargetAudioBitrate(quality: RecordingQuality): number {
  if (quality === 'excellent') return 256_000;
  if (quality === 'good') return 192_000;
  return 160_000;
}

function defaultIsTypeSupported(mime: string): boolean {
  return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime);
}

const VP9_PROFILES_WITH_AUDIO = [
  'video/webm;codecs=vp09.01.51.08,opus',
  'video/webm;codecs=vp09.00.51.08,opus',
  'video/webm;codecs=vp09.00.41.08,opus',
  'video/webm;codecs=vp9,opus',
];

const VP9_PROFILES_VIDEO_ONLY = [
  'video/webm;codecs=vp09.01.51.08',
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
      : [...vp9, ...vp8, ...h264];

  return candidates.find((m) => isTypeSupported(m));
}

/**
 * Synchronous baseline list of export codecs with MP4 · H.264 strictly 1st (default)
 * and WebM · VP9 kept as secondary Web-only option.
 */
export function getSupportedExportCodecs(
  isTypeSupported: (mime: string) => boolean = defaultIsTypeSupported
): ExportCodecOption[] {
  const hasWebCodecs = typeof VideoEncoder !== 'undefined';

  const bestMp4 =
    H264_PROFILES_WITH_AUDIO.find(isTypeSupported) ||
    H264_PROFILES_VIDEO_ONLY.find(isTypeSupported) ||
    'video/mp4;codecs=avc1.640034,mp4a.40.2';

  const bestVp9 =
    VP9_PROFILES_WITH_AUDIO.find(isTypeSupported) ||
    VP9_PROFILES_VIDEO_ONLY.find(isTypeSupported) ||
    'video/webm;codecs=vp09.00.51.08,opus';

  const bestVp8 =
    VP8_PROFILES_WITH_AUDIO.find(isTypeSupported) ||
    VP8_PROFILES_VIDEO_ONLY.find(isTypeSupported) ||
    'video/webm;codecs=vp8,opus';

  const h264Supported =
    hasWebCodecs ||
    H264_PROFILES_WITH_AUDIO.some(isTypeSupported) ||
    H264_PROFILES_VIDEO_ONLY.some(isTypeSupported);

  const vp9Supported =
    hasWebCodecs ||
    VP9_PROFILES_WITH_AUDIO.some(isTypeSupported) ||
    VP9_PROFILES_VIDEO_ONLY.some(isTypeSupported);

  const vp8Supported =
    hasWebCodecs ||
    VP8_PROFILES_WITH_AUDIO.some(isTypeSupported) ||
    VP8_PROFILES_VIDEO_ONLY.some(isTypeSupported);

  return [
    {
      id: 'mp4-h264',
      label: 'MP4 · H.264',
      mimeType: bestMp4,
      extension: 'mp4',
      supported: h264Supported,
      codecString: 'avc1.640034',
    },
    {
      id: 'mp4-hevc',
      label: 'MP4 · H.265 (HEVC)',
      mimeType: 'video/mp4;codecs=hvc1.1.6.L153.B0,mp4a.40.2',
      extension: 'mp4',
      supported: hasWebCodecs,
      codecString: 'hvc1.1.6.L153.B0',
    },
    {
      id: 'webm-vp9',
      label: 'WebM · VP9 (Web)',
      mimeType: bestVp9,
      extension: 'webm',
      supported: vp9Supported,
      codecString: 'vp09.00.51.08',
    },
    {
      id: 'webm-vp8',
      label: 'WebM · VP8',
      mimeType: bestVp8,
      extension: 'webm',
      supported: vp8Supported,
      codecString: 'vp8',
    },
  ];
}

export interface ExtendedVideoEncoderConfig extends VideoEncoderConfig {
  hevc?: { format: 'hevc' | 'annexb' };
}

export interface ResolvedWebCodecsVideoProfile {
  codecId: string;
  extension: 'mp4' | 'webm';
  muxerCodec: 'avc' | 'hevc' | 'V_VP9' | 'V_VP8';
  encoderConfig: ExtendedVideoEncoderConfig;
}

export interface ResolvedWebCodecsAudioProfile {
  muxerCodec: 'aac' | 'opus' | 'A_OPUS';
  encoderConfig: AudioEncoderConfig;
}

function getH264CandidateStrings(width: number, height: number, fps: number): string[] {
  const highResOrHighFps = width * height > 2_500_000 || fps >= 120;
  // Strictly prefer High Profile (0x64 = 100 -> yuv420p 8-bit 4:2:0), then Main Profile fallback
  return highResOrHighFps
    ? [
        'avc1.64003D', // High L6.1 (4K120+)
        'avc1.64003C', // High L6.0 (4K120)
        'avc1.640034', // High L5.2 (4K60)
        'avc1.640033', // High L5.1 (4K30 / 1080p120)
        'avc1.64002A', // High L4.2 (1080p60)
        'avc1.640028', // High L4.0 (1080p30)
        'avc1.64001F', // High L3.1
        'avc1.4D4034', // Main L5.2
        'avc1.4D4033', // Main L5.1
        'avc1.4D402A', // Main L4.2
      ]
    : [
        'avc1.64002A', // High L4.2 (1080p60)
        'avc1.640033', // High L5.1
        'avc1.640034', // High L5.2
        'avc1.640028', // High L4.0 (1080p30)
        'avc1.64001F', // High L3.1
        'avc1.4D402A', // Main L4.2
        'avc1.4D4028', // Main L4.0
      ];
}

function getHevcCandidateStrings(width: number, height: number, fps: number): string[] {
  const highResOrHighFps = width * height > 2_500_000 || fps >= 120;
  // Main Profile (1.6) 8-bit 4:2:0 yuv420p with hvc1 parameter sets in MP4 header for NLEs
  return highResOrHighFps
    ? [
        'hvc1.1.6.L156.B0', // Main L5.2 (4K60/120)
        'hvc1.1.6.L153.B0', // Main L5.1 (4K30/60)
        'hvc1.1.6.L150.B0', // Main L5.0
        'hvc1.1.6.L123.B0', // Main L4.1
        'hvc1.1.6.L120.B0', // Main L4.0
      ]
    : [
        'hvc1.1.6.L123.B0', // Main L4.1 (1080p60)
        'hvc1.1.6.L150.B0', // Main L5.0
        'hvc1.1.6.L153.B0', // Main L5.1
        'hvc1.1.6.L156.B0', // Main L5.2
        'hvc1.1.6.L120.B0', // Main L4.0
      ];
}

async function findSupportedVideoConfig(
  candidates: string[],
  base: Omit<ExtendedVideoEncoderConfig, 'codec'>,
  extra?: Partial<ExtendedVideoEncoderConfig>
): Promise<ExtendedVideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return null;
  }

  const hwModes: HardwareAcceleration[] = ['prefer-hardware', 'no-preference'];

  for (const codec of candidates) {
    for (const hardwareAcceleration of hwModes) {
      const cfg: ExtendedVideoEncoderConfig = {
        ...base,
        ...extra,
        codec,
        hardwareAcceleration,
      };
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) {
          return {
            ...cfg,
            ...(res.config || {}),
            ...(extra || {}),
          };
        }
      } catch {
        // try next candidate
      }
    }
  }
  return null;
}

export async function resolveWebCodecsVideoProfile(params: {
  codecId: string;
  width: number;
  height: number;
  fps: 30 | 60 | 120;
  quality: RecordingQuality;
}): Promise<ResolvedWebCodecsVideoProfile | null> {
  const evenW = Math.max(2, Math.round(params.width / 2) * 2);
  const evenH = Math.max(2, Math.round(params.height / 2) * 2);
  const family = getCodecFamilyFromMimeOrId(params.codecId);
  const bitrate = computeTargetBitrate({
    width: evenW,
    height: evenH,
    fps: params.fps,
    quality: params.quality,
    codecKind: family,
  });

  // Use realtime latencyMode so WebCodecs outputs strict monotonic CFR IPPP frames (zero B-frame DTS/PTS shifts)
  const commonBase: Omit<ExtendedVideoEncoderConfig, 'codec'> = {
    width: evenW,
    height: evenH,
    bitrate,
    framerate: params.fps,
    bitrateMode: 'variable',
    latencyMode: 'realtime',
  };

  if (family === 'hevc') {
    const cfg = await findSupportedVideoConfig(
      getHevcCandidateStrings(evenW, evenH, params.fps),
      commonBase,
      { hevc: { format: 'hevc' } }
    );
    if (cfg) {
      return {
        codecId: 'mp4-hevc',
        extension: 'mp4',
        muxerCodec: 'hevc',
        encoderConfig: cfg,
      };
    }
  }

  if (family === 'h264' || family === 'hevc') {
    const cfg = await findSupportedVideoConfig(
      getH264CandidateStrings(evenW, evenH, params.fps),
      commonBase,
      { avc: { format: 'avc' } }
    );
    if (cfg) {
      return {
        codecId: 'mp4-h264',
        extension: 'mp4',
        muxerCodec: 'avc',
        encoderConfig: cfg,
      };
    }
  }

  if (family === 'vp9') {
    const cfg = await findSupportedVideoConfig(
      ['vp09.00.51.08', 'vp09.00.41.08', 'vp09.00.40.08', 'vp09.00.31.08'],
      commonBase
    );
    if (cfg) {
      return {
        codecId: 'webm-vp9',
        extension: 'webm',
        muxerCodec: 'V_VP9',
        encoderConfig: cfg,
      };
    }
  }

  if (family === 'vp8') {
    const cfg = await findSupportedVideoConfig(['vp8'], commonBase);
    if (cfg) {
      return {
        codecId: 'webm-vp8',
        extension: 'webm',
        muxerCodec: 'V_VP8',
        encoderConfig: cfg,
      };
    }
  }

  // Fallback chain: try H.264 -> VP9 -> VP8
  const h264Fallback = await findSupportedVideoConfig(
    getH264CandidateStrings(evenW, evenH, params.fps),
    commonBase,
    { avc: { format: 'avc' } }
  );
  if (h264Fallback) {
    return {
      codecId: 'mp4-h264',
      extension: 'mp4',
      muxerCodec: 'avc',
      encoderConfig: h264Fallback,
    };
  }

  const vp9Fallback = await findSupportedVideoConfig(
    ['vp09.00.51.08', 'vp09.00.41.08', 'vp09.00.31.08'],
    commonBase
  );
  if (vp9Fallback) {
    return {
      codecId: 'webm-vp9',
      extension: 'webm',
      muxerCodec: 'V_VP9',
      encoderConfig: vp9Fallback,
    };
  }

  const vp8Fallback = await findSupportedVideoConfig(['vp8'], commonBase);
  if (vp8Fallback) {
    return {
      codecId: 'webm-vp8',
      extension: 'webm',
      muxerCodec: 'V_VP8',
      encoderConfig: vp8Fallback,
    };
  }

  return null;
}

export async function resolveWebCodecsAudioProfile(
  extension: 'mp4' | 'webm',
  quality: RecordingQuality,
  sampleRate = 48000,
  numberOfChannels = 2
): Promise<ResolvedWebCodecsAudioProfile | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioEncoder.isConfigSupported !== 'function') {
    return null;
  }

  const bitrate = getTargetAudioBitrate(quality);

  if (extension === 'mp4') {
    const aacCfg: AudioEncoderConfig = {
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels,
      bitrate,
    };
    try {
      const support = await AudioEncoder.isConfigSupported(aacCfg);
      if (support.supported) {
        return {
          muxerCodec: 'aac',
          encoderConfig: { ...aacCfg, ...(support.config || {}) },
        };
      }
    } catch {
      // ignore
    }
    const opusMp4Cfg: AudioEncoderConfig = {
      codec: 'opus',
      sampleRate,
      numberOfChannels,
      bitrate,
    };
    try {
      const support = await AudioEncoder.isConfigSupported(opusMp4Cfg);
      if (support.supported) {
        return {
          muxerCodec: 'opus',
          encoderConfig: { ...opusMp4Cfg, ...(support.config || {}) },
        };
      }
    } catch {
      // ignore
    }
    return null;
  }

  const opusWebmCfg: AudioEncoderConfig = {
    codec: 'opus',
    sampleRate,
    numberOfChannels,
    bitrate,
  };
  try {
    const support = await AudioEncoder.isConfigSupported(opusWebmCfg);
    if (support.supported) {
      return {
        muxerCodec: 'A_OPUS',
        encoderConfig: { ...opusWebmCfg, ...(support.config || {}) },
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export async function probeWebCodecsExportCodecs(params: {
  width: number;
  height: number;
  fps: 30 | 60 | 120;
  quality: RecordingQuality;
}): Promise<ExportCodecOption[]> {
  if (typeof VideoEncoder === 'undefined') {
    return getSupportedExportCodecs();
  }

  const [h264, hevc, vp9, vp8] = await Promise.all([
    resolveWebCodecsVideoProfile({ ...params, codecId: 'mp4-h264' }),
    resolveWebCodecsVideoProfile({ ...params, codecId: 'mp4-hevc' }),
    resolveWebCodecsVideoProfile({ ...params, codecId: 'webm-vp9' }),
    resolveWebCodecsVideoProfile({ ...params, codecId: 'webm-vp8' }),
  ]);

  const hevcExact = hevc && hevc.codecId === 'mp4-hevc' ? hevc : null;
  const h264Exact = h264 && h264.codecId === 'mp4-h264' ? h264 : null;
  const vp9Exact = vp9 && vp9.codecId === 'webm-vp9' ? vp9 : null;
  const vp8Exact = vp8 && vp8.codecId === 'webm-vp8' ? vp8 : null;

  return [
    {
      id: 'mp4-h264',
      label: 'MP4 · H.264',
      mimeType: `video/mp4;codecs=${h264Exact?.encoderConfig.codec || 'avc1.640034'},mp4a.40.2`,
      extension: 'mp4',
      supported: Boolean(h264Exact),
      codecString: h264Exact?.encoderConfig.codec,
    },
    {
      id: 'mp4-hevc',
      label: 'MP4 · H.265 (HEVC)',
      mimeType: `video/mp4;codecs=${hevcExact?.encoderConfig.codec || 'hvc1.1.6.L153.B0'},mp4a.40.2`,
      extension: 'mp4',
      supported: Boolean(hevcExact),
      codecString: hevcExact?.encoderConfig.codec,
    },
    {
      id: 'webm-vp9',
      label: 'WebM · VP9 (Web)',
      mimeType: `video/webm;codecs=${vp9Exact?.encoderConfig.codec || 'vp09.00.51.08'},opus`,
      extension: 'webm',
      supported: Boolean(vp9Exact),
      codecString: vp9Exact?.encoderConfig.codec,
    },
    {
      id: 'webm-vp8',
      label: 'WebM · VP8',
      mimeType: 'video/webm;codecs=vp8,opus',
      extension: 'webm',
      supported: Boolean(vp8Exact),
      codecString: vp8Exact?.encoderConfig.codec,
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
  if (codecId === 'mp4-h264' || codecId === 'mp4-hevc') {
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
): ExportResolutionTier {
  if (!isPro) return '720p';
  const maxEdge = Math.max(source.width || 0, source.height || 0);
  if (maxEdge > 2200) {
    return '4k';
  }
  return '1080p';
}

const QUALITY_RANK: Record<RecordingQuality, number> = {
  medium: 1,
  good: 2,
  excellent: 3,
};

export function resolveExportQuality(
  resolution: ExportResolutionTier,
  sourceCapturedQuality?: RecordingQuality,
  explicitQuality?: RecordingQuality
): RecordingQuality {
  if (explicitQuality) return explicitQuality;
  const resTier: RecordingQuality =
    resolution === '4k' || resolution === 'source'
      ? 'excellent'
      : 'good';
  if (!sourceCapturedQuality) return resTier;
  return QUALITY_RANK[sourceCapturedQuality] > QUALITY_RANK[resTier] && resolution !== '720p'
    ? sourceCapturedQuality
    : resTier;
}
