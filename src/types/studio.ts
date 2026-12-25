export type Language = 'ar' | 'en';

export type ThemeMode = 'dark' | 'light';

export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | '4:3' | 'auto';

export type EasingType = 'cubic' | 'expo' | 'spring' | 'linear';

export type BackgroundType = 'gradient' | 'solid' | 'image';

export type RecordingQuality = 'medium' | 'good' | 'excellent';

export type InspectorTab = 'zoom' | 'effects' | 'overlay' | 'audio' | 'frame' | 'background';

export type OverlayShapeType = 'circle' | 'square' | 'rectangle';

export type MediaOverlayKind = 'webcam' | 'image' | 'video';

export type BlurTargetMode = 'inside' | 'outside';

export type ZoomTransitionType =
  | 'none'
  | 'zoom-in-punch'
  | 'zoom-out-reveal'
  | 'zoom-whip-pan'
  | 'zoom-tilt-spin'
  | 'zoom-portal-blur';

export interface ZoomTransitionConfig {
  type: ZoomTransitionType;
  duration: number; // 0.25..1.5 seconds
}

export interface VideoClipSegment {
  id: string;
  sourceStart: number; // seconds in raw source video
  sourceEnd: number;   // seconds in raw source video
  transitionIn?: ZoomTransitionConfig;
  transitionOut?: ZoomTransitionConfig;
}

export type CalloutKind = 'text' | 'arrow' | 'box';

export interface CalloutLayer {
  id: string;
  kind: CalloutKind;
  startTime: number; // edited timeline seconds
  endTime: number;   // edited timeline seconds
  transitionDuration: number; // fade/pop duration seconds
  x: number; // normalized 0..1 on video
  y: number; // normalized 0..1 on video
  width: number;  // normalized 0.04..0.95 (for box)
  height: number; // normalized 0.04..0.95 (for box)
  targetX?: number; // normalized 0..1 arrow tip X
  targetY?: number; // normalized 0..1 arrow tip Y
  text?: string;
  fontSize?: number; // 14..180 px in 1080p ref space
  color: string;
  bgColor?: string;
  bgOpacity?: number; // 0..1
  strokeWidth?: number; // 2..14 px in 1080p ref space
  borderRadius?: number; // 0..220 px (clamped to half-height for pill shape)
}

export interface AudioConfig {
  sourceVolume: number; // 0..1.5 (1.0 = 100%)
  fadeInDuration: number; // 0..5 seconds
  fadeOutDuration: number; // 0..5 seconds
  bgmUrl: string | null;
  bgmName: string | null;
  bgmVolume: number; // 0..1
  bgmReplaceOriginal: boolean;
  bgmLoop: boolean;
}

export type ShortcutActionId =
  | 'playPause'
  | 'splitClip'
  | 'addZoom'
  | 'prevFrame'
  | 'nextFrame'
  | 'toggleMute'
  | 'toggleFullscreen';

export type ShortcutMap = Record<ShortcutActionId, string>;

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

export interface MediaOverlayLayer {
  id: string;
  kind: MediaOverlayKind;
  name: string;
  url: string | null; // blob/data URL for image/video/recorded webcam; null when live webcam stream
  deviceId?: string;
  visible: boolean;
  shape: OverlayShapeType;
  x: number; // 0..1 center X on output canvas
  y: number; // 0..1 center Y on output canvas
  size: number; // 0.08..0.85 ratio of shorter output canvas side
  rectAspect?: number; // height / width ratio in rectangle mode (default 0.625)
  borderRadius: number; // 0..48 px (in 1080p ref space) for square/rectangle
  borderWidth: number; // 0..12 px
  borderColor: string;
  shadowIntensity: number; // 0..1
  opacity: number; // 0.1..1.0
  mirror: boolean;
  muted?: boolean;
  loop?: boolean;
  alwaysVisible?: boolean;
  startTime?: number;
  endTime?: number;
  sourceOffset?: number;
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

export type WhooshSoundType = 'none' | 'soft' | 'cinematic' | 'modern' | 'custom';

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
  whooshVolume?: number; // 0.01..1.0
  whooshCustomUrl?: string | null;
  whooshCustomName?: string | null;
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
  gradientAngle?: number;
  solidColor: string;
  imageUrl: string | null;
  imageBlur: number; // 0..30 px
  imageDim: number; // 0..0.7 opacity of dark overlay
}

export interface FrameConfig {
  aspectRatio: AspectRatioPreset;
  padding: number; // 0..0.22 ratio of shorter canvas dimension
  borderRadius: number; // 0..64 px (in 1080p reference space)
  shadowIntensity: number; // 0..1
  shadowOffsetX?: number; // -1..1 (left to right)
  shadowOffsetY?: number; // -1..1 (top to bottom)
  showWindowBar: boolean;
  windowBarTheme: 'dark' | 'light';
  freeScale?: number; // 0.3..4.0 independent video/frame zoom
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

export type CursorShape =
  | 'arrow'
  | 'hand'
  | 'ibeam'
  | 'crosshair'
  | 'ew-resize'
  | 'ns-resize'
  | 'nwse-resize'
  | 'nesw-resize'
  | 'move'
  | 'wait'
  | 'not-allowed';

export interface CursorPoint {
  time: number;
  x: number; // 0..1
  y: number; // 0..1
  isClick?: boolean;
  shape?: CursorShape;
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
  clickEffectSpeed?: number; // 0.4..2.5 speed multiplier (default 1.0)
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
  capturedQuality?: RecordingQuality;
  capturedFps?: 30 | 60 | 120;
  clickSoundBakedIn?: boolean;
  cursorBakedIn?: boolean;
}

export interface DesktopCaptureSource {
  id: string;
  name: string;
  displayId: string;
  isScreen: boolean;
  width?: number;
  height?: number;
  thumbnailDataUrl: string;
  appIconDataUrl: string | null;
}

export interface StudioNotification {
  id: string;
  tone: 'info' | 'warning' | 'error' | 'success';
  message: string;
}

export type ExportResolutionTier = '720p' | '1080p' | 'source' | '4k';

export interface ExportCodecOption {
  id: string;
  label: string;
  mimeType: string;
  extension: 'webm' | 'mp4' | 'gif';
  supported: boolean;
  codecString?: string;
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
    capturedQuality?: RecordingQuality;
    capturedFps?: 30 | 60 | 120;
    clickSoundBakedIn?: boolean;
    cursorBakedIn?: boolean;
  };
  frame: FrameConfig;
  background: BackgroundConfig;
  cursor: CursorConfig;
  zoomSegments: ZoomSegment[];
  clipSegments?: VideoClipSegment[];
  overlaySegments?: OverlayEffectSegment[];
  calloutLayers?: CalloutLayer[];
  mediaOverlays?: MediaOverlayLayer[];
  audio?: AudioConfig;
}

export interface SavedProjectMedia {
  id: string;
  videoBlob: Blob | null;
  bgImageBlob: Blob | null;
  bgmBlob?: Blob | null;
  overlayBlobs?: Record<string, Blob>;
}

