export type Language = 'ar' | 'en';

export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | '4:3' | 'auto';

export type EasingType = 'cubic' | 'expo' | 'spring' | 'linear';

export type BackgroundType = 'gradient' | 'solid' | 'image';

export type RecordingQuality = 'medium' | 'good' | 'excellent';

export type InspectorTab = 'zoom' | 'effects' | 'frame' | 'background' | 'cursor';

export type OverlayShapeType = 'circle' | 'square' | 'rectangle';

export type BlurTargetMode = 'inside' | 'outside';

export interface VideoClipSegment {
  id: string;
  sourceStart: number; // seconds in raw source video
  sourceEnd: number;   // seconds in raw source video
}

export interface OverlayEffectSegment {
  id: string;
  kind: 'spotlight' | 'blur';
  startTime: number; // edited timeline seconds
  endTime: number;   // edited timeline seconds
  shape: OverlayShapeType;
  x: number; // normalized 0..1 center X on video
  y: number; // normalized 0..1 center Y on video
  width: number;  // normalized 0.06..0.95
  height: number; // normalized 0.06..0.95 (used for rectangle; circle/square stay 1:1 visually)
  intensity: number; // spotlight dim opacity (0.2..0.92) or blur radius px (4..40)
  feather: number; // edge softness px (0..32)
  borderRadius: number; // corner radius for square/rectangle (0..40)
  blurTarget?: BlurTargetMode; // inside (censor) or outside (surround blur), default 'inside'
  transitionDuration: number; // fade in/out seconds
}

export type Zoom3DPreset =
  | 'flat'
  | 'dynamic-mouse'
  | 'tilt-left'
  | 'tilt-right'
  | 'tilt-up'
  | 'tilt-down'
  | 'cinematic-sweep'
  | 'custom';

export type WhooshSoundType = 'none' | 'soft' | 'cinematic' | 'modern';

export interface ZoomSegment {
  id: string;
  startTime: number; // seconds
  endTime: number; // seconds
  scale: number; // 1.15 - 3.5
  focusX: number; // normalized 0..1 across source video width
  focusY: number; // normalized 0..1 across source video height
  transitionDuration: number; // seconds (ease-in and ease-out ramp duration)
  easing: EasingType;
  followCursor?: boolean;
  whooshSound?: WhooshSoundType;
  whooshVolume?: number; // 0.1..1.0
  cardScale?: number; // 0.8..2.5 independent card scale during zoom (can overflow edges)
  cardOffsetX?: number; // -1..1 horizontal pan offset during zoom
  cardOffsetY?: number; // -1..1 vertical pan offset during zoom
  threeDPreset?: Zoom3DPreset;
  rotateX?: number; // pitch degrees (-28..28)
  rotateY?: number; // yaw degrees (-32..32)
  rotateZ?: number; // roll degrees (-15..15)
  perspective?: number; // 0.2..1.0 perspective depth intensity
}

export interface GradientPreset {
  id: string;
  nameAr: string;
  nameEn: string;
  angle: number;
  stops: { offset: number; color: string }[];
}

export interface BackgroundConfig {
  type: BackgroundType;
  gradientId: string;
  solidColor: string;
  imageUrl: string | null;
  imageBlur: number; // 0..30 px
  imageDim: number; // 0..0.7 opacity of dark overlay
}

export interface FrameConfig {
  aspectRatio: AspectRatioPreset;
  padding: number; // 0..0.22 ratio of shorter canvas dimension
  borderRadius: number; // 0..40 px (in 1080p reference space)
  shadowIntensity: number; // 0..1
  showWindowBar: boolean;
  windowBarTheme: 'dark' | 'light';
  freeScale?: number; // 0.5..4.5 independent video/frame zoom (can exceed canvas edges)
  freeOffsetX?: number; // -1..1 horizontal pan offset
  freeOffsetY?: number; // -1..1 vertical pan offset
}

export type CursorCategory = 'classic' | 'modern' | 'hand' | 'colored';

export type CursorStyleId =
  | 'system'
  | 'arrow-black'
  | 'arrow-dark-outline'
  | 'arrow-white'
  | 'arrow-hollow'
  | 'arrow-3d'
  | 'arrow-orange'
  | 'arrow-purple'
  | 'arrow-cyan'
  | 'modern-rounded'
  | 'modern-minimal'
  | 'modern-neon'
  | 'modern-gold'
  | 'hand-white'
  | 'hand-black'
  | 'hand-blue'
  | 'hand-amber'
  | 'dot-ring'
  | 'dot-solid'
  | 'dot-cross'
  | 'dot-halo';

export type ClickEffectMode = 'none' | 'default' | 'ripple';

export type ClickEffectVariant =
  | 'ring'
  | 'diffusion'
  | 'spotlight'
  | 'sparkle'
  | 'firework'
  | 'target';

export interface CursorPoint {
  time: number;
  x: number; // 0..1
  y: number; // 0..1
  isClick?: boolean;
}

export interface CursorConfig {
  cursorSize: number; // 1.0..4.0 multiplier
  cursorStyle: CursorStyleId;
  cursorCategory: CursorCategory;
  hideWhenIdle: boolean;
  clickSound: boolean;
  clickEffectMode: ClickEffectMode;
  clickEffectVariant: ClickEffectVariant;
  showSpotlight: boolean;
  showClickRipple: boolean;
  spotlightColor: string;
  spotlightSize: number; // 12..80 px in 1080p space
  spotlightOpacity: number; // 0.1..1.0
}

export interface VideoSource {
  url: string;
  name: string;
  width: number;
  height: number;
  duration: number;
  hasAudio: boolean;
  origin: 'recorded' | 'uploaded' | 'sample';
  cursorTrack?: CursorPoint[];
}

export interface DesktopCaptureSource {
  id: string;
  name: string;
  displayId: string;
  isScreen: boolean;
  thumbnailDataUrl: string;
  appIconDataUrl: string | null;
}

export interface StudioNotification {
  id: string;
  tone: 'info' | 'warning' | 'error' | 'success';
  message: string;
}

export interface ExportCodecOption {
  id: string;
  label: string;
  mimeType: string;
  extension: 'webm' | 'mp4';
  supported: boolean;
}

export interface SavedProjectSummary {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  thumbnailDataUrl: string | null;
  zoomCount: number;
  sourceMeta: {
    name: string;
    width: number;
    height: number;
    duration: number;
    hasAudio: boolean;
    origin: 'recorded' | 'uploaded' | 'sample';
    cursorTrack?: CursorPoint[];
  };
  frame: FrameConfig;
  background: BackgroundConfig;
  cursor: CursorConfig;
  zoomSegments: ZoomSegment[];
  clipSegments?: VideoClipSegment[];
  overlaySegments?: OverlayEffectSegment[];
}

export interface SavedProjectMedia {
  id: string;
  videoBlob: Blob | null;
  bgImageBlob: Blob | null;
}

