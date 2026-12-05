import {
  AspectRatioPreset,
  AudioConfig,
  BackgroundConfig,
  CursorConfig,
  ExportResolutionTier,
  FrameConfig,
  GradientPreset,
  ShortcutMap,
} from '../types/studio';

export const GRADIENT_PRESETS: GradientPreset[] = [
  {
    id: 'obsidian-indigo',
    nameAr: 'نيلي ليلي',
    nameEn: 'Obsidian Indigo',
    angle: 135,
    stops: [
      { offset: 0, color: '#0F172A' },
      { offset: 0.52, color: '#1E1B4B' },
      { offset: 1, color: '#312E81' },
    ],
  },
  {
    id: 'midnight-teal',
    nameAr: 'أزرق محيطي',
    nameEn: 'Midnight Teal',
    angle: 140,
    stops: [
      { offset: 0, color: '#042F2E' },
      { offset: 0.5, color: '#0F172A' },
      { offset: 1, color: '#164E63' },
    ],
  },
  {
    id: 'warm-amber',
    nameAr: 'شفق دافئ',
    nameEn: 'Warm Dusk',
    angle: 130,
    stops: [
      { offset: 0, color: '#18181B' },
      { offset: 0.55, color: '#451A03' },
      { offset: 1, color: '#9A3412' },
    ],
  },
  {
    id: 'emerald-slate',
    nameAr: 'زمردي داكن',
    nameEn: 'Emerald Slate',
    angle: 150,
    stops: [
      { offset: 0, color: '#09090B' },
      { offset: 0.5, color: '#064E3B' },
      { offset: 1, color: '#0F766E' },
    ],
  },
  {
    id: 'cobalt-horizon',
    nameAr: 'أفق كوبالت',
    nameEn: 'Cobalt Horizon',
    angle: 125,
    stops: [
      { offset: 0, color: '#1E3A8A' },
      { offset: 0.5, color: '#2563EB' },
      { offset: 1, color: '#0EA5E9' },
    ],
  },
  {
    id: 'nordic-mist',
    nameAr: 'ضباب شمالي',
    nameEn: 'Nordic Mist',
    angle: 135,
    stops: [
      { offset: 0, color: '#E2E8F0' },
      { offset: 0.5, color: '#CBD5E1' },
      { offset: 1, color: '#94A3B8' },
    ],
  },
];

export const SOLID_COLOR_SWATCHES = [
  '#0B0D12',
  '#111827',
  '#1E293B',
  '#1E1B4B',
  '#064E3B',
  '#450A0A',
  '#E2E8F0',
  '#F8FAFC',
];

export const DEFAULT_BACKGROUND_CONFIG: BackgroundConfig = {
  type: 'gradient',
  gradientId: 'obsidian-indigo',
  solidColor: '#111827',
  imageUrl: null,
  imageBlur: 0,
  imageDim: 0.15,
};

export const DEFAULT_FRAME_CONFIG: FrameConfig = {
  aspectRatio: '16:9',
  padding: 0.09,
  borderRadius: 18,
  shadowIntensity: 0.65,
  shadowOffsetX: 0,
  shadowOffsetY: 0.5,
  showWindowBar: true,
  windowBarTheme: 'dark',
  freeScale: 1,
  freeOffsetX: 0,
  freeOffsetY: 0,
};

export const CURSOR_COLOR_SWATCHES = [
  '#FFFFFF',
  '#FACC15',
  '#FB923C',
  '#4ADE80',
  '#3B82F6',
  '#F43F5E',
];

export const DEFAULT_CURSOR_CONFIG: CursorConfig = {
  cursorSize: 2.0,
  cursorStyle: 'arrow-dark-outline',
  cursorCategory: 'classic',
  hideWhenIdle: false,
  clickSound: false,
  clickEffectMode: 'ripple',
  clickEffectVariant: 'ring',
  showSpotlight: true,
  showClickRipple: true,
  spotlightColor: '#FACC15',
  spotlightSize: 28,
  spotlightOpacity: 0.75,
  clickEffectSpeed: 1.0,
};

export const DEFAULT_AUDIO_CONFIG: AudioConfig = {
  sourceVolume: 1,
  fadeInDuration: 0,
  fadeOutDuration: 0,
  bgmUrl: null,
  bgmName: null,
  bgmVolume: 0.25,
  bgmReplaceOriginal: false,
  bgmLoop: true,
};

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  playPause: 'Space',
  splitClip: 'KeyS',
  addZoom: 'KeyZ',
  prevFrame: 'ArrowLeft',
  nextFrame: 'ArrowRight',
  toggleMute: 'KeyM',
  toggleFullscreen: 'KeyF',
};

export function formatShortcutCode(code: string): string {
  if (!code) return '—';
  if (code === 'Space') return 'Space';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return code.replace('Numpad', 'Num');
  return code;
}

export function getAudioFadeMultiplier(
  time: number,
  totalDuration: number,
  fadeInDuration: number,
  fadeOutDuration: number
): number {
  let mult = 1;
  if (fadeInDuration > 0.02 && time < fadeInDuration) {
    mult = Math.min(mult, Math.max(0, time / fadeInDuration));
  }
  if (fadeOutDuration > 0.02 && totalDuration > 0.05 && time > totalDuration - fadeOutDuration) {
    mult = Math.min(mult, Math.max(0, (totalDuration - time) / fadeOutDuration));
  }
  return Math.max(0, Math.min(1, mult));
}

export function getOutputDimensions(
  aspectRatio: AspectRatioPreset,
  sourceWidth: number,
  sourceHeight: number,
  resolutionTier: ExportResolutionTier = '1080p',
  frame?: Pick<FrameConfig, 'padding' | 'showWindowBar'>
): { width: number; height: number } {
  const safeSrcW = Math.max(320, sourceWidth || 1920);
  const safeSrcH = Math.max(240, sourceHeight || 1080);

  if (aspectRatio === 'auto') {
    let width = safeSrcW;
    let height = safeSrcH;
    if (resolutionTier === 'source') {
      let desiredScale = 1;
      if (frame && (frame.padding > 0 || frame.showWindowBar)) {
        const minBase = Math.min(safeSrcW, safeSrcH);
        const padRatio = Math.max(0, Math.min(0.4, frame.padding ?? 0));
        const barRatio = frame.showWindowBar ? 0.032 : 0;
        const unitAvailW = Math.max(1, safeSrcW - 2 * padRatio * minBase);
        const unitAvailH = Math.max(1, safeSrcH - (2 * padRatio + barRatio) * minBase);
        const unitFit = Math.min(unitAvailW / safeSrcW, unitAvailH / safeSrcH);
        desiredScale = Math.max(1, 1 / Math.max(0.2, unitFit));
      }
      const maxEdge = Math.max(safeSrcW, safeSrcH);
      const maxEdgeLimit = frame ? 3840 : 4096;
      const maxAllowedByEdge = maxEdgeLimit / maxEdge;
      const finalScale = Math.min(desiredScale, maxAllowedByEdge);
      width = Math.round(safeSrcW * finalScale);
      height = Math.round(safeSrcH * finalScale);
    } else if (resolutionTier === '4k') {
      const targetLong = 3840;
      const targetShort = 2160;
      const maxW = safeSrcW >= safeSrcH ? targetLong : targetShort;
      const maxH = safeSrcW >= safeSrcH ? targetShort : targetLong;
      const ratio = Math.min(maxW / safeSrcW, maxH / safeSrcH);
      width = Math.round(safeSrcW * ratio);
      height = Math.round(safeSrcH * ratio);
    } else {
      const maxW = resolutionTier === '720p' ? (safeSrcW >= safeSrcH ? 1280 : 720) : safeSrcW >= safeSrcH ? 1920 : 1080;
      const maxH = resolutionTier === '720p' ? (safeSrcW >= safeSrcH ? 720 : 1280) : safeSrcW >= safeSrcH ? 1080 : 1920;
      const ratio = Math.min(maxW / safeSrcW, maxH / safeSrcH);
      width = Math.round(safeSrcW * ratio);
      height = Math.round(safeSrcH * ratio);
    }
    return {
      width: Math.max(2, Math.round(width / 2) * 2),
      height: Math.max(2, Math.round(height / 2) * 2),
    };
  }

  const baseDims: Record<Exclude<AspectRatioPreset, 'auto'>, { w: number; h: number }> = {
    '16:9': { w: 1920, h: 1080 },
    '9:16': { w: 1080, h: 1920 },
    '1:1': { w: 1080, h: 1080 },
    '4:3': { w: 1440, h: 1080 },
  };
  const base = baseDims[aspectRatio];

  if (resolutionTier === '4k') {
    return {
      width: Math.max(2, Math.round((base.w * 2) / 2) * 2),
      height: Math.max(2, Math.round((base.h * 2) / 2) * 2),
    };
  }

  if (resolutionTier === 'source') {
    const maxBaseEdge = Math.max(base.w, base.h);
    const minBaseEdge = Math.min(base.w, base.h);
    let desiredScale: number;
    if (frame) {
      const padRatio = Math.max(0, Math.min(0.4, frame.padding ?? 0));
      const barRatio = frame.showWindowBar ? 0.032 : 0;
      const unitAvailW = Math.max(1, base.w - 2 * padRatio * minBaseEdge);
      const unitAvailH = Math.max(1, base.h - (2 * padRatio + barRatio) * minBaseEdge);
      const unitFit = Math.min(unitAvailW / safeSrcW, unitAvailH / safeSrcH);
      desiredScale = Math.max(1, 1 / Math.max(0.15, unitFit));
    } else {
      const minSrcEdge = Math.min(safeSrcW, safeSrcH);
      desiredScale = Math.max(
        1,
        minSrcEdge / minBaseEdge,
        Math.max(safeSrcW, safeSrcH) / maxBaseEdge
      );
    }
    const maxAllowedByEdge = 3840 / maxBaseEdge;
    const maxAllowedByPixels = Math.sqrt((3840 * 2160) / (base.w * base.h));
    const finalScale = Math.min(desiredScale, maxAllowedByEdge, maxAllowedByPixels);
    return {
      width: Math.max(2, Math.ceil((base.w * finalScale) / 2) * 2),
      height: Math.max(2, Math.ceil((base.h * finalScale) / 2) * 2),
    };
  }

  const scaleFactor = resolutionTier === '720p' ? 0.6667 : 1;
  return {
    width: Math.max(2, Math.round((base.w * scaleFactor) / 2) * 2),
    height: Math.max(2, Math.round((base.h * scaleFactor) / 2) * 2),
  };
}
