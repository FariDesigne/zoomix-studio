import {
  AspectRatioPreset,
  AudioConfig,
  BackgroundConfig,
  CursorConfig,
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
  resolutionTier: '720p' | '1080p' | 'source' = '1080p'
): { width: number; height: number } {
  const safeSrcW = Math.max(320, sourceWidth || 1920);
  const safeSrcH = Math.max(240, sourceHeight || 1080);

  const scaleFactor = resolutionTier === '720p' ? 0.6667 : 1;

  let width = 1920;
  let height = 1080;

  switch (aspectRatio) {
    case '16:9':
      width = 1920;
      height = 1080;
      break;
    case '9:16':
      width = 1080;
      height = 1920;
      break;
    case '1:1':
      width = 1080;
      height = 1080;
      break;
    case '4:3':
      width = 1440;
      height = 1080;
      break;
    case 'auto': {
      if (resolutionTier === 'source') {
        width = Math.min(3840, safeSrcW);
        height = Math.round((width * safeSrcH) / safeSrcW);
      } else {
        if (safeSrcW >= safeSrcH) {
          const maxW = resolutionTier === '720p' ? 1280 : 1920;
          const maxH = resolutionTier === '720p' ? 720 : 1080;
          const ratio = Math.min(maxW / safeSrcW, maxH / safeSrcH);
          width = Math.round(safeSrcW * ratio);
          height = Math.round(safeSrcH * ratio);
        } else {
          const maxW = resolutionTier === '720p' ? 720 : 1080;
          const maxH = resolutionTier === '720p' ? 1280 : 1920;
          const ratio = Math.min(maxW / safeSrcW, maxH / safeSrcH);
          width = Math.round(safeSrcW * ratio);
          height = Math.round(safeSrcH * ratio);
        }
      }
      // Ensure even dimensions for video encoders
      width = Math.round(width / 2) * 2;
      height = Math.round(height / 2) * 2;
      return { width, height };
    }
  }

  if (resolutionTier === 'source' && safeSrcW > 1920 && aspectRatio === '16:9') {
    width = Math.min(3840, Math.round(safeSrcW / 2) * 2);
    height = Math.round((width * 9) / 16 / 2) * 2;
    return { width, height };
  }

  width = Math.round((width * scaleFactor) / 2) * 2;
  height = Math.round((height * scaleFactor) / 2) * 2;
  return { width, height };
}
