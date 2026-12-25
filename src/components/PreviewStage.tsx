import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Circle,
  Square,
  RectangleHorizontal,
  Trash2,
  FlipHorizontal2,
  Maximize2,
  Minimize2,
  Keyboard,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  BackgroundConfig,
  CalloutLayer,
  CursorConfig,
  FrameConfig,
  MediaOverlayLayer,
  OverlayEffectSegment,
  OverlayShapeType,
  VideoClipSegment,
  VideoSource,
  ZoomSegment,
} from '../types/studio';
import {
  canvasPointToSourceNormalized,
  computeCalloutBoundsInCard,
  computeCardLayout,
  computeFloatingTextCalloutMetrics,
  computeMediaOverlayRect,
  computeOverlayRectInCard,
  computeTimedFade,
  followOptionsFromCamera,
  renderStudioFrame,
} from '../utils/canvasRenderer';
import { computeCameraStateAtTime } from '../utils/easing';
import { getCrisp2DContext } from '../utils/encodingProfile';
import { projectCardCornerToCanvas } from '../utils/perspective3d';
import { getOutputDimensions } from '../utils/presets';
import {
  renderSampleFrameToCanvas,
  SAMPLE_HEIGHT,
  SAMPLE_WIDTH,
} from '../utils/sampleGenerator';
import {
  captureVideoFrameToCache,
  getCachedVideoFrame,
} from '../utils/videoFrameCache';

interface PreviewStageProps {
  t: Translations;
  source: VideoSource;
  clipSegments: VideoClipSegment[];
  editedDuration: number;
  currentTime: number;
  sourceTime: number;
  isPlaying: boolean;
  playbackRate: number;
  isMuted: boolean;
  hasAnyAudio?: boolean;
  zoomSegments: ZoomSegment[];
  selectedSegment: ZoomSegment | null;
  overlaySegments: OverlayEffectSegment[];
  selectedOverlay: OverlayEffectSegment | null;
  calloutLayers: CalloutLayer[];
  selectedCallout: CalloutLayer | null;
  background: BackgroundConfig;
  frame: FrameConfig;
  cursor: CursorConfig;
  bgImageElement: HTMLImageElement | null;
  mediaOverlays: MediaOverlayLayer[];
  selectedMediaOverlayId: string | null;
  mediaOverlayDrawables: Record<string, HTMLImageElement | HTMLVideoElement | null>;
  hasLiveMediaOverlay: boolean;
  mediaVersion: number;
  videoFrameVersion: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  fullscreenToggleRef?: React.MutableRefObject<(() => void) | null>;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
  onChangePlaybackRate: (rate: number) => void;
  onToggleMute: () => void;
  onPickFocusCoordinates: (x: number, y: number) => void;
  onSelectOverlay: (id: string | null) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayEffectSegment>) => void;
  onDeleteOverlay: (id: string) => void;
  onSelectCallout: (id: string | null) => void;
  onUpdateCallout: (id: string, patch: Partial<CalloutLayer>) => void;
  onDeleteCallout: (id: string) => void;
  onSelectMediaOverlay: (id: string | null) => void;
  onUpdateMediaOverlay: (id: string, patch: Partial<MediaOverlayLayer>) => void;
  onDeleteMediaOverlay: (id: string) => void;
  onClearSelection?: () => void;
  onOpenShortcuts?: () => void;
}

type OverlayHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type CalloutHandle = OverlayHandle | 'arrow-tail' | 'arrow-tip';

function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = (safe % 60).toFixed(1).padStart(4, '0');
  return `${String(m).padStart(2, '0')}:${s}`;
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  t,
  source,
  clipSegments,
  editedDuration,
  currentTime,
  sourceTime,
  isPlaying,
  playbackRate,
  isMuted,
  hasAnyAudio,
  zoomSegments,
  selectedSegment,
  overlaySegments,
  selectedOverlay,
  calloutLayers,
  selectedCallout,
  background,
  frame,
  cursor,
  bgImageElement,
  mediaOverlays,
  selectedMediaOverlayId,
  mediaOverlayDrawables,
  hasLiveMediaOverlay,
  mediaVersion,
  videoFrameVersion,
  videoRef,
  fullscreenToggleRef,
  onTogglePlay,
  onSeek,
  onScrubStart,
  onScrubEnd,
  onChangePlaybackRate,
  onToggleMute,
  onPickFocusCoordinates,
  onSelectOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  onSelectCallout,
  onUpdateCallout,
  onDeleteCallout,
  onSelectMediaOverlay,
  onUpdateMediaOverlay,
  onDeleteMediaOverlay,
  onClearSelection,
  onOpenShortcuts,
}) => {
  const stageShellRef = useRef<HTMLDivElement | null>(null);
  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewportBox, setViewportBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);

  const focusDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startFocusX: number;
    startFocusY: number;
    drawnDisplayW: number;
    drawnDisplayH: number;
  } | null>(null);

  const overlayDragRef = useRef<{
    segId: string;
    handle: OverlayHandle;
    shape: OverlayShapeType;
    startClientX: number;
    startClientY: number;
    initX: number;
    initY: number;
    initW: number;
    initH: number;
    drawnDisplayW: number;
    drawnDisplayH: number;
  } | null>(null);

  const mediaDragRef = useRef<{
    layerId: string;
    handle: OverlayHandle;
    shape: OverlayShapeType;
    startClientX: number;
    startClientY: number;
    initX: number;
    initY: number;
    initSize: number;
    initRectAspect: number;
    displayW: number;
    displayH: number;
  } | null>(null);

  const calloutDragRef = useRef<{
    calloutId: string;
    handle: CalloutHandle;
    startClientX: number;
    startClientY: number;
    initX: number;
    initY: number;
    initW: number;
    initH: number;
    initTargetX: number;
    initTargetY: number;
    drawnDisplayW: number;
    drawnDisplayH: number;
  } | null>(null);

  const [isHoveringReticle, setIsHoveringReticle] = useState(false);

  const toggleFullscreen = useCallback(() => {
    const el = stageShellRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      document.exitFullscreen().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (fullscreenToggleRef) {
      fullscreenToggleRef.current = toggleFullscreen;
    }
    return () => {
      if (fullscreenToggleRef) {
        fullscreenToggleRef.current = null;
      }
    };
  }, [fullscreenToggleRef, toggleFullscreen]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(stageShellRef.current && document.fullscreenElement === stageShellRef.current));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const previewTier: '1080p' | 'source' =
    isFullscreen || Math.max(source.width, source.height) <= 2560
      ? 'source'
      : '1080p';
  const dims = getOutputDimensions(
    frame.aspectRatio,
    source.width,
    source.height,
    previewTier,
    frame
  );

  // Measure available preview stage area and keep canvas wrapper locked to exact dims aspect ratio
  useEffect(() => {
    const el = stageViewportRef.current;
    if (!el) return;
    const updateSize = () => {
      setViewportBox({ w: el.clientWidth, h: el.clientHeight });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stageSize = React.useMemo(() => {
    if (viewportBox.w <= 0 || viewportBox.h <= 0) {
      return null;
    }
    const aspect = dims.width / Math.max(1, dims.height);
    let w = viewportBox.w;
    let h = w / aspect;
    if (h > viewportBox.h) {
      h = viewportBox.h;
      w = h * aspect;
    }
    return {
      width: Math.max(100, Math.floor(w)),
      height: Math.max(100, Math.floor(h)),
    };
  }, [viewportBox.w, viewportBox.h, dims.width, dims.height]);

  // Maintain virtual sample canvas if using interactive sample
  useEffect(() => {
    if (source.origin === 'sample' && !sampleCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = SAMPLE_WIDTH;
      c.height = SAMPLE_HEIGHT;
      sampleCanvasRef.current = c;
    }
  }, [source.origin]);

  // Draw live preview frame whenever state or currentTime changes
  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = getCrisp2DContext(canvas, { alpha: false });
    if (!ctx) return;

    if (canvas.width !== dims.width || canvas.height !== dims.height) {
      canvas.width = dims.width;
      canvas.height = dims.height;
    }

    let drawable: HTMLVideoElement | HTMLCanvasElement | null = null;
    if (source.origin === 'sample') {
      if (!sampleCanvasRef.current) {
        const c = document.createElement('canvas');
        c.width = SAMPLE_WIDTH;
        c.height = SAMPLE_HEIGHT;
        sampleCanvasRef.current = c;
      }
      renderSampleFrameToCanvas(sampleCanvasRef.current, sourceTime);
      drawable = sampleCanvasRef.current;
    } else {
      const videoEl = videoRef.current;
      if (videoEl && videoEl.readyState >= 2 && !videoEl.seeking) {
        if (!isPlaying) {
          captureVideoFrameToCache(videoEl, source.url);
        }
        drawable = videoEl;
      } else {
        drawable = getCachedVideoFrame(source.url) || videoEl;
      }
    }

    if (!drawable) return;

    const showReticle = Boolean(selectedSegment) && !isPlaying;

    const effectiveCursorTime =
      drawable instanceof HTMLVideoElement &&
      drawable.readyState >= 2 &&
      !drawable.seeking &&
      Number.isFinite(drawable.currentTime)
        ? drawable.currentTime
        : sourceTime;

    renderStudioFrame({
      ctx,
      canvasWidth: dims.width,
      canvasHeight: dims.height,
      video: drawable,
      videoWidth: source.width,
      videoHeight: source.height,
      currentTime,
      cursorTime: effectiveCursorTime,
      zoomSegments,
      clipSegments,
      overlaySegments,
      calloutLayers,
      background,
      frame,
      cursor,
      cursorTrack: source.cursorTrack,
      bgImageElement,
      mediaOverlays,
      mediaOverlayDrawables,
      showFocusGuide: showReticle,
      selectedSegment,
      showCustomCursorArrow:
        source.origin === 'sample' ||
        (source.origin === 'recorded' && source.cursorBakedIn === false),
    });
  }, [
    dims.width,
    dims.height,
    source,
    clipSegments,
    currentTime,
    sourceTime,
    zoomSegments,
    overlaySegments,
    calloutLayers,
    background,
    frame,
    cursor,
    bgImageElement,
    mediaOverlays,
    mediaOverlayDrawables,
    mediaVersion,
    isPlaying,
    selectedSegment,
    videoFrameVersion,
    videoRef,
  ]);

  useEffect(() => {
    drawFrame();
  }, [drawFrame]);

  // Keep live webcam / video overlays animating smoothly even while timeline is paused
  useEffect(() => {
    if (!hasLiveMediaOverlay || isPlaying) return;
    let rafId = 0;
    const tick = () => {
      drawFrame();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hasLiveMediaOverlay, isPlaying, drawFrame]);

  const mapClientToSource = (clientX: number, clientY: number) => {
    if (!canvasRef.current) return null;
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const normX = (clientX - rect.left) / rect.width;
    const normY = (clientY - rect.top) / rect.height;
    return canvasPointToSourceNormalized(
      normX,
      normY,
      dims.width,
      dims.height,
      source.width,
      source.height,
      frame,
      currentTime,
      zoomSegments,
      source.cursorTrack,
      sourceTime
    );
  };

  const getCurrentFrameLayout = () => {
    const camera = computeCameraStateAtTime(
      currentTime,
      zoomSegments,
      source.cursorTrack,
      sourceTime
    );
    const layout = computeCardLayout(
      dims.width,
      dims.height,
      source.width,
      source.height,
      frame,
      camera.scale,
      camera.focusX,
      camera.focusY,
      camera.cardScale,
      camera.cardOffsetX,
      camera.cardOffsetY,
      followOptionsFromCamera(camera)
    );
    return { camera, layout };
  };

  const getReticleScreenInfo = () => {
    if (!canvasRef.current || !selectedSegment) return null;
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const { camera, layout } = getCurrentFrameLayout();
    const scaleX = rect.width / dims.width;
    const scaleY = rect.height / dims.height;
    let reticleCanvasX = layout.drawX + selectedSegment.focusX * layout.drawW;
    let reticleCanvasY = layout.drawY + selectedSegment.focusY * layout.drawH;

    const is3DActive =
      Math.abs(camera.rotateX) > 0.05 ||
      Math.abs(camera.rotateY) > 0.05 ||
      Math.abs(camera.rotateZ) > 0.05;
    if (is3DActive) {
      const centerX = layout.cardX + layout.cardW / 2;
      const centerY = layout.cardY + layout.cardH / 2;
      const proj = projectCardCornerToCanvas(
        reticleCanvasX - centerX,
        reticleCanvasY - centerY,
        {
          cardCenterX: centerX,
          cardCenterY: centerY,
          cardWidth: layout.cardW,
          cardHeight: layout.cardH,
          rotateXDeg: camera.rotateX,
          rotateYDeg: camera.rotateY,
          rotateZDeg: camera.rotateZ,
          perspectiveIntensity: camera.perspective,
        }
      );
      reticleCanvasX = proj.x;
      reticleCanvasY = proj.y;
    }

    const reticleClientX = rect.left + reticleCanvasX * scaleX;
    const reticleClientY = rect.top + reticleCanvasY * scaleY;
    return {
      reticleClientX,
      reticleClientY,
      drawnDisplayW: Math.max(1, layout.drawW * scaleX),
      drawnDisplayH: Math.max(1, layout.drawH * scaleY),
    };
  };

  const clearAllSelections = () => {
    if (onClearSelection) {
      onClearSelection();
    } else {
      onSelectMediaOverlay(null);
      onSelectOverlay(null);
      onSelectCallout(null);
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // 1. Hit-test top-most visible MediaOverlayLayer first for instant select + drag
    if (canvasRef.current && mediaOverlays.length > 0) {
      const rect = canvasRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const ptX = ((e.clientX - rect.left) / rect.width) * dims.width;
        const ptY = ((e.clientY - rect.top) / rect.height) * dims.height;

        for (let i = mediaOverlays.length - 1; i >= 0; i--) {
          const layer = mediaOverlays[i];
          if (!layer.visible) continue;
          if (layer.alwaysVisible === false) {
            const start = layer.startTime ?? 0;
            const end = layer.endTime ?? Number.POSITIVE_INFINITY;
            if (currentTime < start || currentTime > end) continue;
          }
          const mRect = computeMediaOverlayRect(layer, dims.width, dims.height);
          const hitMedia =
            layer.shape === 'circle'
              ? Math.hypot(ptX - (mRect.x + mRect.w * 0.5), ptY - (mRect.y + mRect.h * 0.5)) <=
                Math.max(mRect.w, mRect.h) * 0.5
              : ptX >= mRect.x &&
                ptX <= mRect.x + mRect.w &&
                ptY >= mRect.y &&
                ptY <= mRect.y + mRect.h;

          if (hitMedia) {
            onSelectMediaOverlay(layer.id);
            e.currentTarget.setPointerCapture(e.pointerId);
            mediaDragRef.current = {
              layerId: layer.id,
              handle: 'move',
              shape: layer.shape,
              startClientX: e.clientX,
              startClientY: e.clientY,
              initX: layer.x,
              initY: layer.y,
              initSize: layer.size,
              initRectAspect: layer.rectAspect ?? 0.625,
              displayW: Math.max(1, rect.width),
              displayH: Math.max(1, rect.height),
            };
            return;
          }
        }
      }
    }

    if (selectedSegment) {
      const info = getReticleScreenInfo();
      if (info) {
        const distToReticle = Math.hypot(
          e.clientX - info.reticleClientX,
          e.clientY - info.reticleClientY
        );
        const canDirectGrab = !isPlaying && distToReticle <= 34;
        if (canDirectGrab) {
          e.currentTarget.setPointerCapture(e.pointerId);
          focusDragRef.current = {
            startClientX: e.clientX,
            startClientY: e.clientY,
            startFocusX: selectedSegment.focusX,
            startFocusY: selectedSegment.focusY,
            drawnDisplayW: info.drawnDisplayW,
            drawnDisplayH: info.drawnDisplayH,
          };
          return;
        }
      }
    }

    // 1.5 Hit-test floating text callouts across the entire canvas (above/below/over video)
    if (!isPlaying && canvasRef.current && calloutLayers.length > 0) {
      const rect = canvasRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const ptCanvasX = ((e.clientX - rect.left) / rect.width) * dims.width;
        const ptCanvasY = ((e.clientY - rect.top) / rect.height) * dims.height;
        const scaleToRef = Math.min(dims.width, dims.height) / 1080;
        const activeTextCallouts = calloutLayers.filter(
          (c) => c.kind === 'text' && currentTime >= c.startTime && currentTime <= c.endTime
        );
        for (let i = activeTextCallouts.length - 1; i >= 0; i--) {
          const callout = activeTextCallouts[i];
          const m = computeFloatingTextCalloutMetrics(
            callout,
            dims.width,
            dims.height,
            scaleToRef,
            canvasRef.current.getContext('2d')
          );
          const pad = 6 * scaleToRef;
          if (
            ptCanvasX >= m.x - pad &&
            ptCanvasX <= m.x + m.w + pad &&
            ptCanvasY >= m.y - pad &&
            ptCanvasY <= m.y + m.h + pad
          ) {
            onSelectCallout(callout.id);
            e.currentTarget.setPointerCapture(e.pointerId);
            calloutDragRef.current = {
              calloutId: callout.id,
              handle: 'move',
              startClientX: e.clientX,
              startClientY: e.clientY,
              initX: callout.x,
              initY: callout.y,
              initW: callout.width,
              initH: callout.height,
              initTargetX: callout.targetX ?? Math.min(0.95, callout.x + 0.14),
              initTargetY: callout.targetY ?? Math.max(0.05, callout.y - 0.1),
              drawnDisplayW: Math.max(1, rect.width),
              drawnDisplayH: Math.max(1, rect.height),
            };
            return;
          }
        }
      }
    }

    // 2. Allow clicking directly on any active Arrow/Box Callout / Spotlight / Blur overlay on the video card
    if (!isPlaying && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const pt = mapClientToSource(e.clientX, e.clientY);
      if (pt && rect.width > 0 && rect.height > 0) {
        const { layout } = getCurrentFrameLayout();
        const ptCanvasX = layout.drawX + pt.x * layout.drawW;
        const ptCanvasY = layout.drawY + pt.y * layout.drawH;
        const scaleToRef = Math.min(dims.width, dims.height) / 1080;
        const scaleX = rect.width / dims.width;
        const scaleY = rect.height / dims.height;

        const activeCallouts = calloutLayers.filter(
          (c) => c.kind !== 'text' && currentTime >= c.startTime && currentTime <= c.endTime
        );
        for (let i = activeCallouts.length - 1; i >= 0; i--) {
          const callout = activeCallouts[i];
          let hitCallout = false;
          if (callout.kind === 'arrow') {
            const tailX = layout.drawX + callout.x * layout.drawW;
            const tailY = layout.drawY + callout.y * layout.drawH;
            const tipX =
              layout.drawX +
              (callout.targetX ?? Math.min(0.95, callout.x + 0.14)) * layout.drawW;
            const tipY =
              layout.drawY +
              (callout.targetY ?? Math.max(0.05, callout.y - 0.1)) * layout.drawH;
            hitCallout =
              pointToSegmentDistance(ptCanvasX, ptCanvasY, tailX, tailY, tipX, tipY) <=
              20 * scaleToRef;
          } else {
            const b = computeCalloutBoundsInCard(
              callout,
              layout.drawX,
              layout.drawY,
              layout.drawW,
              layout.drawH,
              scaleToRef
            );
            const pad = 12 * scaleToRef;
            hitCallout =
              ptCanvasX >= b.x - pad &&
              ptCanvasX <= b.x + b.w + pad &&
              ptCanvasY >= b.y - pad &&
              ptCanvasY <= b.y + b.h + pad;
          }

          if (hitCallout) {
            onSelectCallout(callout.id);
            if (callout.kind !== 'arrow') {
              e.currentTarget.setPointerCapture(e.pointerId);
              calloutDragRef.current = {
                calloutId: callout.id,
                handle: 'move',
                startClientX: e.clientX,
                startClientY: e.clientY,
                initX: callout.x,
                initY: callout.y,
                initW: callout.width,
                initH: callout.height,
                initTargetX: callout.targetX ?? Math.min(0.95, callout.x + 0.14),
                initTargetY: callout.targetY ?? Math.max(0.05, callout.y - 0.1),
                drawnDisplayW: Math.max(1, layout.drawW * scaleX),
                drawnDisplayH: Math.max(1, layout.drawH * scaleY),
              };
            }
            return;
          }
        }

        const activeOverlays = overlaySegments.filter(
          (seg) => currentTime >= seg.startTime && currentTime <= seg.endTime
        );
        for (let i = activeOverlays.length - 1; i >= 0; i--) {
          const seg = activeOverlays[i];
          const r = computeOverlayRectInCard(
            seg,
            layout.drawX,
            layout.drawY,
            layout.drawW,
            layout.drawH
          );
          const hitOverlay =
            seg.shape === 'circle'
              ? ((ptCanvasX - r.cx) / Math.max(1, r.w * 0.5)) ** 2 +
                  ((ptCanvasY - r.cy) / Math.max(1, r.h * 0.5)) ** 2 <=
                1
              : ptCanvasX >= r.x &&
                ptCanvasX <= r.x + r.w &&
                ptCanvasY >= r.y &&
                ptCanvasY <= r.y + r.h;

          if (hitOverlay) {
            onSelectOverlay(seg.id);
            e.currentTarget.setPointerCapture(e.pointerId);
            overlayDragRef.current = {
              segId: seg.id,
              handle: 'move',
              shape: seg.shape,
              startClientX: e.clientX,
              startClientY: e.clientY,
              initX: seg.x,
              initY: seg.y,
              initW: seg.width,
              initH: seg.height,
              drawnDisplayW: Math.max(1, layout.drawW * scaleX),
              drawnDisplayH: Math.max(1, layout.drawH * scaleY),
            };
            return;
          }
        }
      }
    }

    // 3. Clicking empty video area clears active on-screen selection for clean preview
    clearAllSelections();
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mediaDragRef.current) {
      const drag = mediaDragRef.current;
      if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < 2) {
        return;
      }
      const dx = (e.clientX - drag.startClientX) / drag.displayW;
      const dy = (e.clientY - drag.startClientY) / drag.displayH;
      const nextX = Math.max(0.03, Math.min(0.97, drag.initX + dx));
      const nextY = Math.max(0.03, Math.min(0.97, drag.initY + dy));
      onUpdateMediaOverlay(drag.layerId, {
        x: Number(nextX.toFixed(3)),
        y: Number(nextY.toFixed(3)),
      });
      return;
    }

    if (calloutDragRef.current) {
      const drag = calloutDragRef.current;
      if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < 2) {
        return;
      }
      const dx = (e.clientX - drag.startClientX) / drag.drawnDisplayW;
      const dy = (e.clientY - drag.startClientY) / drag.drawnDisplayH;
      const nextX = Math.max(0.02, Math.min(0.98, drag.initX + dx));
      const nextY = Math.max(0.02, Math.min(0.98, drag.initY + dy));
      onUpdateCallout(drag.calloutId, {
        x: Number(nextX.toFixed(3)),
        y: Number(nextY.toFixed(3)),
      });
      return;
    }

    if (overlayDragRef.current) {
      const drag = overlayDragRef.current;
      if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < 2) {
        return;
      }
      const dx = (e.clientX - drag.startClientX) / drag.drawnDisplayW;
      const dy = (e.clientY - drag.startClientY) / drag.drawnDisplayH;
      const nextX = Math.max(0.02, Math.min(0.98, drag.initX + dx));
      const nextY = Math.max(0.02, Math.min(0.98, drag.initY + dy));
      onUpdateOverlay(drag.segId, {
        x: Number(nextX.toFixed(3)),
        y: Number(nextY.toFixed(3)),
      });
      return;
    }

    if (focusDragRef.current) {
      const drag = focusDragRef.current;
      const dx = (e.clientX - drag.startClientX) / drag.drawnDisplayW;
      const dy = (e.clientY - drag.startClientY) / drag.drawnDisplayH;
      const nextX = Math.max(0.02, Math.min(0.98, drag.startFocusX + dx));
      const nextY = Math.max(0.02, Math.min(0.98, drag.startFocusY + dy));
      onPickFocusCoordinates(Number(nextX.toFixed(3)), Number(nextY.toFixed(3)));
      return;
    }

    if (!isPlaying && selectedSegment) {
      const info = getReticleScreenInfo();
      if (info) {
        const dist = Math.hypot(
          e.clientX - info.reticleClientX,
          e.clientY - info.reticleClientY
        );
        setIsHoveringReticle(dist <= 34);
      } else {
        setIsHoveringReticle(false);
      }
    } else if (isHoveringReticle) {
      setIsHoveringReticle(false);
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mediaDragRef.current) {
      mediaDragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
    if (calloutDragRef.current) {
      calloutDragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
    if (overlayDragRef.current) {
      overlayDragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
    if (focusDragRef.current) {
      focusDragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  // Interactive Overlay Gizmo calculation (in canvas percentage coordinates)
  const activeSelectedOverlay =
    selectedOverlay &&
    !isPlaying &&
    currentTime >= selectedOverlay.startTime &&
    currentTime <= selectedOverlay.endTime
      ? selectedOverlay
      : null;

  let gizmoStyle: {
    leftPct: number;
    topPct: number;
    widthPct: number;
    heightPct: number;
    borderRadius: string;
    placeBarBelow: boolean;
  } | null = null;

  if (activeSelectedOverlay) {
    const { camera, layout } = getCurrentFrameLayout();
    const oRect = computeOverlayRectInCard(
      activeSelectedOverlay,
      layout.drawX,
      layout.drawY,
      layout.drawW,
      layout.drawH
    );

    let boxCx = oRect.cx;
    let boxCy = oRect.cy;
    const is3DActive =
      Math.abs(camera.rotateX) > 0.05 ||
      Math.abs(camera.rotateY) > 0.05 ||
      Math.abs(camera.rotateZ) > 0.05;

    if (is3DActive) {
      const centerX = layout.cardX + layout.cardW / 2;
      const centerY = layout.cardY + layout.cardH / 2;
      const proj = projectCardCornerToCanvas(
        oRect.cx - centerX,
        oRect.cy - centerY,
        {
          cardCenterX: centerX,
          cardCenterY: centerY,
          cardWidth: layout.cardW,
          cardHeight: layout.cardH,
          rotateXDeg: camera.rotateX,
          rotateYDeg: camera.rotateY,
          rotateZDeg: camera.rotateZ,
          perspectiveIntensity: camera.perspective,
        }
      );
      boxCx = proj.x;
      boxCy = proj.y;
    }

    const leftPct = ((boxCx - oRect.w / 2) / dims.width) * 100;
    const topPct = ((boxCy - oRect.h / 2) / dims.height) * 100;
    const widthPct = (oRect.w / dims.width) * 100;
    const heightPct = (oRect.h / dims.height) * 100;

    const displayScale = stageSize ? stageSize.width / dims.width : 1;
    const scaleToRef = Math.min(dims.width, dims.height) / 1080;
    const scaledCornerPx = Math.min(
      (oRect.w * displayScale) / 2,
      (oRect.h * displayScale) / 2,
      activeSelectedOverlay.borderRadius * scaleToRef * displayScale
    );

    gizmoStyle = {
      leftPct,
      topPct,
      widthPct,
      heightPct,
      borderRadius:
        activeSelectedOverlay.shape === 'circle'
          ? '9999px'
          : `${Math.max(0, scaledCornerPx).toFixed(1)}px`,
      placeBarBelow: topPct < 14,
    };
  }

  const startOverlayDrag = (
    e: React.PointerEvent<HTMLElement>,
    handle: OverlayHandle
  ) => {
    if (!activeSelectedOverlay || !canvasRef.current) return;
    e.stopPropagation();
    const rect = canvasRef.current.getBoundingClientRect();
    const { layout } = getCurrentFrameLayout();
    const scaleX = rect.width / dims.width;
    const scaleY = rect.height / dims.height;

    e.currentTarget.setPointerCapture(e.pointerId);
    overlayDragRef.current = {
      segId: activeSelectedOverlay.id,
      handle,
      shape: activeSelectedOverlay.shape,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initX: activeSelectedOverlay.x,
      initY: activeSelectedOverlay.y,
      initW: activeSelectedOverlay.width,
      initH: activeSelectedOverlay.height,
      drawnDisplayW: Math.max(1, layout.drawW * scaleX),
      drawnDisplayH: Math.max(1, layout.drawH * scaleY),
    };
  };

  const moveOverlayDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = overlayDragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const dx = (e.clientX - drag.startClientX) / drag.drawnDisplayW;
    const dy = (e.clientY - drag.startClientY) / drag.drawnDisplayH;

    if (drag.handle === 'move') {
      const nextX = Math.max(0.02, Math.min(0.98, drag.initX + dx));
      const nextY = Math.max(0.02, Math.min(0.98, drag.initY + dy));
      onUpdateOverlay(drag.segId, {
        x: Number(nextX.toFixed(3)),
        y: Number(nextY.toFixed(3)),
      });
      return;
    }

    if (drag.shape === 'circle' || drag.shape === 'square') {
      const minSidePx = Math.min(drag.drawnDisplayW, drag.drawnDisplayH);
      const sx = drag.handle.includes('w') ? -1 : 1;
      const sy = drag.handle.includes('n') ? -1 : 1;
      const deltaPx =
        ((e.clientX - drag.startClientX) * sx +
          (e.clientY - drag.startClientY) * sy) /
        Math.max(1, minSidePx);
      const nextW = Math.max(0.015, Math.min(0.96, drag.initW + deltaPx));
      onUpdateOverlay(drag.segId, {
        width: Number(nextW.toFixed(4)),
        height: Number(nextW.toFixed(4)),
      });
      return;
    }

    // Rectangle resizing (edge & corner handles)
    let left = drag.initX - drag.initW / 2;
    let right = drag.initX + drag.initW / 2;
    let top = drag.initY - drag.initH / 2;
    let bottom = drag.initY + drag.initH / 2;
    const minExtent = 0.012;

    if (drag.handle.includes('w')) {
      left = Math.min(right - minExtent, Math.max(0, left + dx));
    }
    if (drag.handle.includes('e')) {
      right = Math.max(left + minExtent, Math.min(1, right + dx));
    }
    if (drag.handle.includes('n')) {
      top = Math.min(bottom - minExtent, Math.max(0, top + dy));
    }
    if (drag.handle.includes('s')) {
      bottom = Math.max(top + minExtent, Math.min(1, bottom + dy));
    }

    onUpdateOverlay(drag.segId, {
      x: Number(((left + right) / 2).toFixed(4)),
      y: Number(((top + bottom) / 2).toFixed(4)),
      width: Number((right - left).toFixed(4)),
      height: Number((bottom - top).toFixed(4)),
    });
  };

  const endOverlayDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (overlayDragRef.current) {
      overlayDragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const switchOverlayShape = (nextShape: OverlayShapeType) => {
    if (!activeSelectedOverlay || activeSelectedOverlay.shape === nextShape) return;
    const minSide = Math.min(source.width, source.height);
    if (activeSelectedOverlay.shape !== 'rectangle' && nextShape === 'rectangle') {
      const nextW = Math.max(0.015, Math.min(0.95, (activeSelectedOverlay.width * minSide) / Math.max(1, source.width)));
      const nextH = Math.max(0.015, Math.min(0.95, (activeSelectedOverlay.width * minSide) / Math.max(1, source.height)));
      onUpdateOverlay(activeSelectedOverlay.id, {
        shape: nextShape,
        width: Number(nextW.toFixed(4)),
        height: Number(nextH.toFixed(4)),
      });
    } else if (activeSelectedOverlay.shape === 'rectangle' && nextShape !== 'rectangle') {
      const curPxW = activeSelectedOverlay.width * source.width;
      const curPxH = activeSelectedOverlay.height * source.height;
      const avgNorm = Math.max(0.015, Math.min(0.95, ((curPxW + curPxH) * 0.5) / Math.max(1, minSide)));
      onUpdateOverlay(activeSelectedOverlay.id, {
        shape: nextShape,
        width: Number(avgNorm.toFixed(4)),
        height: Number(avgNorm.toFixed(4)),
      });
    } else {
      onUpdateOverlay(activeSelectedOverlay.id, { shape: nextShape });
    }
  };

  const selectedMediaLayer =
    mediaOverlays.find((l) => l.id === selectedMediaOverlayId) || null;
  const isSelectedMediaVisible =
    selectedMediaLayer &&
    selectedMediaLayer.visible &&
    (selectedMediaLayer.alwaysVisible !== false ||
      (currentTime >= (selectedMediaLayer.startTime ?? 0) &&
        currentTime <= (selectedMediaLayer.endTime ?? Number.POSITIVE_INFINITY)))
      ? selectedMediaLayer
      : null;

  let mediaGizmoStyle: {
    leftPct: number;
    topPct: number;
    widthPct: number;
    heightPct: number;
    borderRadius: string;
    placeBarBelow: boolean;
  } | null = null;

  if (isSelectedMediaVisible) {
    const mRect = computeMediaOverlayRect(isSelectedMediaVisible, dims.width, dims.height);
    const leftPct = (mRect.x / dims.width) * 100;
    const topPct = (mRect.y / dims.height) * 100;
    const widthPct = (mRect.w / dims.width) * 100;
    const heightPct = (mRect.h / dims.height) * 100;

    const displayScale = stageSize ? stageSize.width / dims.width : 1;
    const scaleToRef = Math.min(dims.width, dims.height) / 1080;
    const scaledCornerPx = Math.min(
      (mRect.w * displayScale) / 2,
      (mRect.h * displayScale) / 2,
      (isSelectedMediaVisible.borderRadius ?? 20) * scaleToRef * displayScale
    );

    mediaGizmoStyle = {
      leftPct,
      topPct,
      widthPct,
      heightPct,
      borderRadius:
        isSelectedMediaVisible.shape === 'circle'
          ? '9999px'
          : `${Math.max(0, scaledCornerPx).toFixed(1)}px`,
      placeBarBelow: topPct < 14,
    };
  }

  const startMediaDrag = (
    e: React.PointerEvent<HTMLElement>,
    handle: OverlayHandle
  ) => {
    if (!isSelectedMediaVisible || !canvasRef.current) return;
    e.stopPropagation();
    const rect = canvasRef.current.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    mediaDragRef.current = {
      layerId: isSelectedMediaVisible.id,
      handle,
      shape: isSelectedMediaVisible.shape,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initX: isSelectedMediaVisible.x,
      initY: isSelectedMediaVisible.y,
      initSize: isSelectedMediaVisible.size,
      initRectAspect: isSelectedMediaVisible.rectAspect ?? 0.625,
      displayW: Math.max(1, rect.width),
      displayH: Math.max(1, rect.height),
    };
  };

  const moveMediaDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = mediaDragRef.current;
    if (!drag) return;
    e.stopPropagation();

    const dxPx = e.clientX - drag.startClientX;
    const dyPx = e.clientY - drag.startClientY;

    if (drag.handle === 'move') {
      const nextX = Math.max(0.03, Math.min(0.97, drag.initX + dxPx / drag.displayW));
      const nextY = Math.max(0.03, Math.min(0.97, drag.initY + dyPx / drag.displayH));
      onUpdateMediaOverlay(drag.layerId, {
        x: Number(nextX.toFixed(3)),
        y: Number(nextY.toFixed(3)),
      });
      return;
    }

    const minDisplaySide = Math.max(1, Math.min(drag.displayW, drag.displayH));
    if (drag.shape === 'rectangle' && (drag.handle === 'n' || drag.handle === 's')) {
      const sy = drag.handle === 'n' ? -1 : 1;
      const baseWpx = drag.initSize * minDisplaySide;
      const baseHpx = baseWpx * drag.initRectAspect;
      const nextHpx = Math.max(24, baseHpx + dyPx * sy * 2);
      const nextAspect = Math.max(0.32, Math.min(1.6, nextHpx / Math.max(1, baseWpx)));
      onUpdateMediaOverlay(drag.layerId, {
        rectAspect: Number(nextAspect.toFixed(3)),
      });
      return;
    }

    const sx = drag.handle.includes('w') ? -1 : drag.handle.includes('e') ? 1 : 0;
    const sy = drag.handle.includes('n') ? -1 : drag.handle.includes('s') ? 1 : 0;
    const deltaNorm =
      (drag.handle === 'e' || drag.handle === 'w'
        ? dxPx * sx * 2
        : (dxPx * sx + dyPx * sy)) / minDisplaySide;
    const nextSize = Math.max(0.08, Math.min(0.85, drag.initSize + deltaNorm));
    onUpdateMediaOverlay(drag.layerId, {
      size: Number(nextSize.toFixed(3)),
    });
  };

  const endMediaDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (mediaDragRef.current) {
      mediaDragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  // Interactive Callout Gizmo calculation
  const activeSelectedCallout =
    selectedCallout &&
    !isPlaying &&
    currentTime >= selectedCallout.startTime &&
    currentTime <= selectedCallout.endTime
      ? selectedCallout
      : null;

  let calloutGizmo:
    | {
        mode: 'box' | 'text';
        leftPct: number;
        topPct: number;
        widthPct: number;
        heightPct: number;
        borderRadiusPx?: number;
        placeBarBelow: boolean;
      }
    | {
        mode: 'arrow';
        tailLeftPct: number;
        tailTopPct: number;
        tipLeftPct: number;
        tipTopPct: number;
        midLeftPct: number;
        midTopPct: number;
      }
    | null = null;

  if (activeSelectedCallout) {
    const scaleToRef = Math.min(dims.width, dims.height) / 1080;

    if (activeSelectedCallout.kind === 'text') {
      const m = computeFloatingTextCalloutMetrics(
        activeSelectedCallout,
        dims.width,
        dims.height,
        scaleToRef,
        canvasRef.current?.getContext('2d')
      );
      const fade = computeTimedFade(
        activeSelectedCallout.startTime,
        activeSelectedCallout.endTime,
        activeSelectedCallout.transitionDuration,
        currentTime
      );
      const animScale = fade > 0.01 ? 0.92 + 0.08 * fade : 1;
      const w = m.w * animScale;
      const h = m.h * animScale;
      const displayScale = stageSize ? stageSize.width / dims.width : 1;
      const topPct = ((m.cy - h / 2) / dims.height) * 100;
      calloutGizmo = {
        mode: 'text',
        leftPct: ((m.cx - w / 2) / dims.width) * 100,
        topPct,
        widthPct: (w / dims.width) * 100,
        heightPct: (h / dims.height) * 100,
        borderRadiusPx: Math.max(0, m.radius * animScale * displayScale),
        placeBarBelow: topPct < 14,
      };
    } else {
      const { camera, layout } = getCurrentFrameLayout();
      const is3DActive =
        Math.abs(camera.rotateX) > 0.05 ||
        Math.abs(camera.rotateY) > 0.05 ||
        Math.abs(camera.rotateZ) > 0.05;

      const projectCanvasPt = (cx: number, cy: number) => {
        if (!is3DActive) return { x: cx, y: cy };
        const centerX = layout.cardX + layout.cardW / 2;
        const centerY = layout.cardY + layout.cardH / 2;
        return projectCardCornerToCanvas(cx - centerX, cy - centerY, {
          cardCenterX: centerX,
          cardCenterY: centerY,
          cardWidth: layout.cardW,
          cardHeight: layout.cardH,
          rotateXDeg: camera.rotateX,
          rotateYDeg: camera.rotateY,
          rotateZDeg: camera.rotateZ,
          perspectiveIntensity: camera.perspective,
        });
      };

      if (activeSelectedCallout.kind === 'arrow') {
        const tailRawX = layout.drawX + activeSelectedCallout.x * layout.drawW;
        const tailRawY = layout.drawY + activeSelectedCallout.y * layout.drawH;
        const tipRawX =
          layout.drawX + (activeSelectedCallout.targetX ?? Math.min(0.95, activeSelectedCallout.x + 0.14)) * layout.drawW;
        const tipRawY =
          layout.drawY + (activeSelectedCallout.targetY ?? Math.max(0.05, activeSelectedCallout.y - 0.1)) * layout.drawH;
        const tailProj = projectCanvasPt(tailRawX, tailRawY);
        const tipProj = projectCanvasPt(tipRawX, tipRawY);
        calloutGizmo = {
          mode: 'arrow',
          tailLeftPct: (tailProj.x / dims.width) * 100,
          tailTopPct: (tailProj.y / dims.height) * 100,
          tipLeftPct: (tipProj.x / dims.width) * 100,
          tipTopPct: (tipProj.y / dims.height) * 100,
          midLeftPct: (((tailProj.x + tipProj.x) * 0.5) / dims.width) * 100,
          midTopPct: (((tailProj.y + tipProj.y) * 0.5) / dims.height) * 100,
        };
      } else {
        const b = computeCalloutBoundsInCard(
          activeSelectedCallout,
          layout.drawX,
          layout.drawY,
          layout.drawW,
          layout.drawH,
          scaleToRef
        );
        const proj = projectCanvasPt(b.cx, b.cy);
        const topPct = ((proj.y - b.h / 2) / dims.height) * 100;
        const displayScale = stageSize ? stageSize.width / dims.width : 1;
        const rawRadius = Math.min(
          b.w / 2,
          b.h / 2,
          Math.max(0, (activeSelectedCallout.borderRadius ?? 12) * scaleToRef)
        );
        calloutGizmo = {
          mode: 'box',
          leftPct: ((proj.x - b.w / 2) / dims.width) * 100,
          topPct,
          widthPct: (b.w / dims.width) * 100,
          heightPct: (b.h / dims.height) * 100,
          borderRadiusPx: Math.max(0, rawRadius * displayScale),
          placeBarBelow: topPct < 14,
        };
      }
    }
  }

  const startCalloutDrag = (e: React.PointerEvent<HTMLElement>, handle: CalloutHandle) => {
    if (!activeSelectedCallout || !canvasRef.current) return;
    e.stopPropagation();
    const rect = canvasRef.current.getBoundingClientRect();
    const isFloatingText = activeSelectedCallout.kind === 'text';
    const { layout } = getCurrentFrameLayout();
    const scaleX = rect.width / dims.width;
    const scaleY = rect.height / dims.height;
    e.currentTarget.setPointerCapture(e.pointerId);
    calloutDragRef.current = {
      calloutId: activeSelectedCallout.id,
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initX: activeSelectedCallout.x,
      initY: activeSelectedCallout.y,
      initW: activeSelectedCallout.width,
      initH: activeSelectedCallout.height,
      initTargetX: activeSelectedCallout.targetX ?? Math.min(0.95, activeSelectedCallout.x + 0.14),
      initTargetY: activeSelectedCallout.targetY ?? Math.max(0.05, activeSelectedCallout.y - 0.1),
      drawnDisplayW: isFloatingText ? Math.max(1, rect.width) : Math.max(1, layout.drawW * scaleX),
      drawnDisplayH: isFloatingText ? Math.max(1, rect.height) : Math.max(1, layout.drawH * scaleY),
    };
  };

  const moveCalloutDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = calloutDragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const dx = (e.clientX - drag.startClientX) / drag.drawnDisplayW;
    const dy = (e.clientY - drag.startClientY) / drag.drawnDisplayH;

    if (drag.handle === 'arrow-tail') {
      onUpdateCallout(drag.calloutId, {
        x: Number(Math.max(0.02, Math.min(0.98, drag.initX + dx)).toFixed(3)),
        y: Number(Math.max(0.02, Math.min(0.98, drag.initY + dy)).toFixed(3)),
      });
      return;
    }

    if (drag.handle === 'arrow-tip') {
      onUpdateCallout(drag.calloutId, {
        targetX: Number(Math.max(0.02, Math.min(0.98, drag.initTargetX + dx)).toFixed(3)),
        targetY: Number(Math.max(0.02, Math.min(0.98, drag.initTargetY + dy)).toFixed(3)),
      });
      return;
    }

    if (drag.handle === 'move') {
      const nextX = Math.max(0.02, Math.min(0.98, drag.initX + dx));
      const nextY = Math.max(0.02, Math.min(0.98, drag.initY + dy));
      onUpdateCallout(drag.calloutId, {
        x: Number(nextX.toFixed(3)),
        y: Number(nextY.toFixed(3)),
      });
      return;
    }

    let left = drag.initX - drag.initW / 2;
    let right = drag.initX + drag.initW / 2;
    let top = drag.initY - drag.initH / 2;
    let bottom = drag.initY + drag.initH / 2;
    const minExtent = 0.03;

    if (drag.handle.includes('w')) left = Math.min(right - minExtent, Math.max(0, left + dx));
    if (drag.handle.includes('e')) right = Math.max(left + minExtent, Math.min(1, right + dx));
    if (drag.handle.includes('n')) top = Math.min(bottom - minExtent, Math.max(0, top + dy));
    if (drag.handle.includes('s')) bottom = Math.max(top + minExtent, Math.min(1, bottom + dy));

    onUpdateCallout(drag.calloutId, {
      x: Number(((left + right) / 2).toFixed(4)),
      y: Number(((top + bottom) / 2).toFixed(4)),
      width: Number((right - left).toFixed(4)),
      height: Number((bottom - top).toFixed(4)),
    });
  };

  const endCalloutDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (calloutDragRef.current) {
      calloutDragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const originText =
    source.origin === 'recorded'
      ? t.originRecorded
      : source.origin === 'uploaded'
      ? t.originUploaded
      : t.originSample;

  return (
    <div ref={stageShellRef} className="flex flex-col flex-1 min-h-0 bg-[#E8E4DB] dark:bg-[#07080D]">
      {/* Canvas Stage */}
      <div
        onPointerDown={(e) => {
          if (e.target === e.currentTarget || e.target === stageViewportRef.current) {
            clearAllSelections();
          }
        }}
        className="flex-1 min-h-0 p-4 md:p-6 relative overflow-hidden"
      >
        <div
          ref={stageViewportRef}
          className="w-full h-full flex items-center justify-center relative"
        >
          <div
            style={
              stageSize
                ? { width: `${stageSize.width}px`, height: `${stageSize.height}px` }
                : { aspectRatio: `${dims.width} / ${dims.height}`, maxWidth: '100%', maxHeight: '100%' }
            }
            className="relative shrink-0"
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              onPointerLeave={() => setIsHoveringReticle(false)}
              className={`block w-full h-full rounded-lg shadow-2xl ring-1 ring-[#D3CDC1] dark:ring-[#2C3752] touch-none ${
                isHoveringReticle ? 'cursor-grab active:cursor-grabbing' : ''
              }`}
            />

            {/* Interactive On-Screen Overlay Gizmo (Spotlight / Blur) */}
            {activeSelectedOverlay && gizmoStyle && (
              <div
                dir="ltr"
                style={{
                  left: `${gizmoStyle.leftPct}%`,
                  top: `${gizmoStyle.topPct}%`,
                  width: `${gizmoStyle.widthPct}%`,
                  height: `${gizmoStyle.heightPct}%`,
                  borderRadius: gizmoStyle.borderRadius,
                }}
                onPointerDown={(e) => startOverlayDrag(e, 'move')}
                onPointerMove={moveOverlayDrag}
                onPointerUp={endOverlayDrag}
                onPointerCancel={endOverlayDrag}
                className={`absolute z-20 cursor-move touch-none select-none border-2 border-dashed ${
                  activeSelectedOverlay.kind === 'spotlight'
                    ? 'border-[#FBBF24] shadow-[0_0_0_1px_rgba(0,0,0,0.5)]'
                    : 'border-[#22D3EE] shadow-[0_0_0_1px_rgba(0,0,0,0.5)]'
                }`}
              >
              {/* Floating Mini Shape Switcher & Controls */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className={`absolute left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[#F7F5F0]/95 border-[#D3CDC1] dark:bg-[#161D2E]/95 backdrop-blur-sm border dark:border-[#344263] shadow-xl whitespace-nowrap z-30 ${
                  gizmoStyle.placeBarBelow ? 'top-full mt-2' : 'bottom-full mb-2'
                }`}
              >
                <button
                  type="button"
                  title={t.shapeCircle}
                  onClick={() => switchOverlayShape('circle')}
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    activeSelectedOverlay.shape === 'circle'
                      ? 'bg-[#4F6EF7] text-white'
                      : 'text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-white dark:hover:bg-[#232D45]'
                  }`}
                >
                  <Circle className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title={t.shapeSquare}
                  onClick={() => switchOverlayShape('square')}
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    activeSelectedOverlay.shape === 'square'
                      ? 'bg-[#4F6EF7] text-white'
                      : 'text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-white dark:hover:bg-[#232D45]'
                  }`}
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title={t.shapeRectangle}
                  onClick={() => switchOverlayShape('rectangle')}
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    activeSelectedOverlay.shape === 'rectangle'
                      ? 'bg-[#4F6EF7] text-white'
                      : 'text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-white dark:hover:bg-[#232D45]'
                  }`}
                >
                  <RectangleHorizontal className="w-3.5 h-3.5" />
                </button>

                {activeSelectedOverlay.kind === 'blur' && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateOverlay(activeSelectedOverlay.id, {
                        blurTarget:
                          activeSelectedOverlay.blurTarget === 'outside' ? 'inside' : 'outside',
                      })
                    }
                    className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] border border-[#D3CDC1] dark:bg-[#1D263B] dark:hover:bg-[#26324E] dark:text-[#CBD5E1] dark:border-[#344263] cursor-pointer"
                  >
                    {activeSelectedOverlay.blurTarget === 'outside'
                      ? t.blurTargetOutside
                      : t.blurTargetInside}
                  </button>
                )}

                <button
                  type="button"
                  title={t.deleteSegment}
                  onClick={() => onDeleteOverlay(activeSelectedOverlay.id)}
                  className="p-1 rounded text-[#B91C1C] hover:bg-[#FEE2E2] dark:text-[#FCA5A5] dark:hover:text-[#F87171] dark:hover:bg-[#2A1B22] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* 4 Corner Resize Handles */}
              {(
                [
                  { h: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                  { h: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                  { h: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                  { h: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                ] as { h: OverlayHandle; cls: string }[]
              ).map((item) => (
                <div
                  key={item.h}
                  onPointerDown={(e) => startOverlayDrag(e, item.h)}
                  onPointerMove={moveOverlayDrag}
                  onPointerUp={endOverlayDrag}
                  onPointerCancel={endOverlayDrag}
                  className={`absolute w-2.5 h-2.5 rounded-full bg-white border-2 ${
                    activeSelectedOverlay.kind === 'spotlight'
                      ? 'border-[#F59E0B]'
                      : 'border-[#06B6D4]'
                  } shadow-md ${item.cls}`}
                />
              ))}

              {/* 4 Edge Handles when in Rectangle Mode */}
              {activeSelectedOverlay.shape === 'rectangle' &&
                (
                  [
                    { h: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { h: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { h: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize' },
                    { h: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' },
                  ] as { h: OverlayHandle; cls: string }[]
                ).map((item) => (
                  <div
                    key={item.h}
                    onPointerDown={(e) => startOverlayDrag(e, item.h)}
                    onPointerMove={moveOverlayDrag}
                    onPointerUp={endOverlayDrag}
                    onPointerCancel={endOverlayDrag}
                    className={`absolute w-2.5 h-2.5 rounded-sm bg-white border ${
                      activeSelectedOverlay.kind === 'spotlight'
                        ? 'border-[#F59E0B]'
                        : 'border-[#06B6D4]'
                    } shadow ${item.cls}`}
                  />
                ))}
            </div>
          )}

          {/* Interactive On-Screen Media Overlay Gizmo (Webcam / Image / Video) */}
          {isSelectedMediaVisible && mediaGizmoStyle && (
            <div
              dir="ltr"
              style={{
                left: `${mediaGizmoStyle.leftPct}%`,
                top: `${mediaGizmoStyle.topPct}%`,
                width: `${mediaGizmoStyle.widthPct}%`,
                height: `${mediaGizmoStyle.heightPct}%`,
                borderRadius: mediaGizmoStyle.borderRadius,
              }}
              onPointerDown={(e) => startMediaDrag(e, 'move')}
              onPointerMove={moveMediaDrag}
              onPointerUp={endMediaDrag}
              onPointerCancel={endMediaDrag}
              className="absolute z-20 cursor-move touch-none select-none border-2 border-dashed border-[#4F6EF7] shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
            >
              {/* Floating Mini Shape / Mirror / Delete Bar */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className={`absolute left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[#F7F5F0]/95 border-[#D3CDC1] dark:bg-[#161D2E]/95 backdrop-blur-sm border dark:border-[#344263] shadow-xl whitespace-nowrap z-30 ${
                  mediaGizmoStyle.placeBarBelow ? 'top-full mt-2' : 'bottom-full mb-2'
                }`}
              >
                <button
                  type="button"
                  title={t.shapeCircle}
                  onClick={() =>
                    onUpdateMediaOverlay(isSelectedMediaVisible.id, { shape: 'circle' })
                  }
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    isSelectedMediaVisible.shape === 'circle'
                      ? 'bg-[#4F6EF7] text-white'
                      : 'text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-white dark:hover:bg-[#232D45]'
                  }`}
                >
                  <Circle className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title={t.shapeSquare}
                  onClick={() =>
                    onUpdateMediaOverlay(isSelectedMediaVisible.id, { shape: 'square' })
                  }
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    isSelectedMediaVisible.shape === 'square'
                      ? 'bg-[#4F6EF7] text-white'
                      : 'text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-white dark:hover:bg-[#232D45]'
                  }`}
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title={t.shapeRectangle}
                  onClick={() =>
                    onUpdateMediaOverlay(isSelectedMediaVisible.id, { shape: 'rectangle' })
                  }
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    isSelectedMediaVisible.shape === 'rectangle'
                      ? 'bg-[#4F6EF7] text-white'
                      : 'text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-white dark:hover:bg-[#232D45]'
                  }`}
                >
                  <RectangleHorizontal className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  title={t.mediaOverlayMirrorLabel}
                  onClick={() =>
                    onUpdateMediaOverlay(isSelectedMediaVisible.id, {
                      mirror: !isSelectedMediaVisible.mirror,
                    })
                  }
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    isSelectedMediaVisible.mirror
                      ? 'bg-[#4F6EF7] text-white'
                      : 'text-[#5F6570] hover:text-[#1A1C20] hover:bg-[#EAE6DD] dark:text-[#98A2B8] dark:hover:text-white dark:hover:bg-[#232D45]'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  title={t.deleteSegment}
                  onClick={() => onDeleteMediaOverlay(isSelectedMediaVisible.id)}
                  className="p-1 rounded text-[#B91C1C] hover:bg-[#FEE2E2] dark:text-[#FCA5A5] dark:hover:text-[#F87171] dark:hover:bg-[#2A1B22] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* 4 Corner Resize Handles */}
              {(
                [
                  { h: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                  { h: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                  { h: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                  { h: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                ] as { h: OverlayHandle; cls: string }[]
              ).map((item) => (
                <div
                  key={item.h}
                  onPointerDown={(e) => startMediaDrag(e, item.h)}
                  onPointerMove={moveMediaDrag}
                  onPointerUp={endMediaDrag}
                  onPointerCancel={endMediaDrag}
                  className={`absolute w-2.5 h-2.5 rounded-full bg-white border-2 border-[#4F6EF7] shadow-md ${item.cls}`}
                />
              ))}

              {/* 4 Edge Handles when in Rectangle Mode */}
              {isSelectedMediaVisible.shape === 'rectangle' &&
                (
                  [
                    { h: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { h: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { h: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize' },
                    { h: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' },
                  ] as { h: OverlayHandle; cls: string }[]
                ).map((item) => (
                  <div
                    key={item.h}
                    onPointerDown={(e) => startMediaDrag(e, item.h)}
                    onPointerMove={moveMediaDrag}
                    onPointerUp={endMediaDrag}
                    onPointerCancel={endMediaDrag}
                    className={`absolute w-2.5 h-2.5 rounded-sm bg-white border border-[#4F6EF7] shadow ${item.cls}`}
                  />
                ))}
            </div>
          )}

          {/* Interactive On-Screen Callout Gizmo (Text / Highlight Box / Arrow) */}
          {activeSelectedCallout && calloutGizmo && calloutGizmo.mode !== 'arrow' && (
            <div
              dir="ltr"
              style={{
                left: `${calloutGizmo.leftPct}%`,
                top: `${calloutGizmo.topPct}%`,
                width: `${calloutGizmo.widthPct}%`,
                height: `${calloutGizmo.heightPct}%`,
                ...(calloutGizmo.borderRadiusPx !== undefined
                  ? { borderRadius: `${calloutGizmo.borderRadiusPx.toFixed(1)}px` }
                  : {}),
              }}
              onPointerDown={(e) => startCalloutDrag(e, 'move')}
              onPointerMove={moveCalloutDrag}
              onPointerUp={endCalloutDrag}
              onPointerCancel={endCalloutDrag}
              className={`absolute z-20 cursor-move touch-none select-none border-dashed border-[#A855F7] ${
                calloutGizmo.mode === 'text'
                  ? 'border-[1.5px]'
                  : 'border-2 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]'
              }`}
            >
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className={`absolute left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[#F7F5F0]/95 border-[#D3CDC1] dark:bg-[#161D2E]/95 backdrop-blur-sm border dark:border-[#344263] shadow-xl whitespace-nowrap z-30 ${
                  calloutGizmo.placeBarBelow ? 'top-full mt-2' : 'bottom-full mb-2'
                }`}
              >
                <span className="px-1.5 text-[10px] font-medium text-[#333740] dark:text-[#CBD5E1]">
                  {activeSelectedCallout.kind === 'box' ? t.calloutBoxTag : t.calloutTextTag}
                </span>
                <button
                  type="button"
                  title={t.deleteSegment}
                  onClick={() => onDeleteCallout(activeSelectedCallout.id)}
                  className="p-1 rounded text-[#B91C1C] hover:bg-[#FEE2E2] dark:text-[#FCA5A5] dark:hover:text-[#F87171] dark:hover:bg-[#2A1B22] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {calloutGizmo.mode === 'box' &&
                (
                  [
                    { h: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                    { h: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                    { h: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                    { h: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                    { h: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { h: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { h: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize' },
                    { h: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' },
                  ] as { h: CalloutHandle; cls: string }[]
                ).map((item) => (
                  <div
                    key={item.h}
                    onPointerDown={(e) => startCalloutDrag(e, item.h)}
                    onPointerMove={moveCalloutDrag}
                    onPointerUp={endCalloutDrag}
                    onPointerCancel={endCalloutDrag}
                    className={`absolute w-2.5 h-2.5 rounded-full bg-white border-2 border-[#A855F7] shadow-md ${item.cls}`}
                  />
                ))}
            </div>
          )}

          {activeSelectedCallout && calloutGizmo && calloutGizmo.mode === 'arrow' && (
            <>
              <div
                dir="ltr"
                style={{ left: `${calloutGizmo.tailLeftPct}%`, top: `${calloutGizmo.tailTopPct}%` }}
                onPointerDown={(e) => startCalloutDrag(e, 'arrow-tail')}
                onPointerMove={moveCalloutDrag}
                onPointerUp={endCalloutDrag}
                onPointerCancel={endCalloutDrag}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-30 w-4 h-4 rounded-full bg-white border-2 border-[#A855F7] shadow-lg cursor-grab active:cursor-grabbing touch-none"
              />
              <div
                dir="ltr"
                style={{ left: `${calloutGizmo.tipLeftPct}%`, top: `${calloutGizmo.tipTopPct}%` }}
                onPointerDown={(e) => startCalloutDrag(e, 'arrow-tip')}
                onPointerMove={moveCalloutDrag}
                onPointerUp={endCalloutDrag}
                onPointerCancel={endCalloutDrag}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-30 w-4 h-4 rounded-full bg-[#A855F7] border-2 border-white shadow-lg cursor-grab active:cursor-grabbing touch-none"
              />
              <button
                type="button"
                title={t.deleteSegment}
                style={{ left: `${calloutGizmo.midLeftPct}%`, top: `${calloutGizmo.midTopPct}%` }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onDeleteCallout(activeSelectedCallout.id)}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-30 p-1 rounded-md bg-[#F7F5F0]/95 border border-[#D3CDC1] text-[#B91C1C] dark:bg-[#161D2E]/95 dark:border-[#344263] dark:text-[#FCA5A5] shadow-md cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </>
          )}

          </div>
        </div>
      </div>

      {/* Transport & Quick Action Bar */}
      <div className="border-t border-[#DDD8CE] bg-[#F7F5F0] dark:border-[#2C3752] dark:bg-[#121725] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? t.pauseLabel : t.playLabel}
            className="w-9 h-9 rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] text-[#1A1C20] border border-[#D3CDC1] dark:border-[#344263] dark:bg-[#1D263B] dark:hover:bg-[#26324E] dark:text-[#F1F3F8] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>

          <span className="text-xs font-mono-tabular text-[#1A1C20] dark:text-[#E2E8F0] whitespace-nowrap shrink-0">
            {formatTimecode(currentTime)}{' '}
            <span className="text-[#5F6570] dark:text-[#6B748A]">/ {formatTimecode(editedDuration)}</span>
          </span>

          <input
            type="range"
            min={0}
            max={Math.max(0.1, editedDuration)}
            step={0.05}
            value={Math.min(currentTime, editedDuration)}
            onPointerDown={() => onScrubStart?.()}
            onPointerUp={() => onScrubEnd?.()}
            onPointerCancel={() => onScrubEnd?.()}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            dir="ltr"
            aria-label="Seek timeline"
            className="studio-slider flex-1 min-w-[100px]"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {/* Speed selector */}
          <div className="flex items-center bg-[#EAE6DD] border border-[#DDD8CE] dark:bg-[#0D101A] dark:border-[#2B354E] rounded-lg p-0.5">
            {[0.5, 1, 1.5].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onChangePlaybackRate(rate)}
                className={`px-2 py-1 text-[11px] font-mono-tabular rounded-md transition-colors cursor-pointer ${
                  playbackRate === rate
                    ? 'bg-[#F7F5F0] text-[#1A1C20] shadow-xs font-medium dark:bg-[#242E47] dark:text-[#F1F3F8]'
                    : 'text-[#5F6570] hover:text-[#1A1C20] dark:text-[#7E889F] dark:hover:text-[#E2E8F0]'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>

          {(hasAnyAudio ?? (source.origin !== 'sample' && source.hasAudio)) && (
            <button
              type="button"
              onClick={onToggleMute}
              title={isMuted ? t.unmutePreview : t.mutePreview}
              aria-label={isMuted ? t.unmutePreview : t.mutePreview}
              className="w-8 h-8 rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] text-[#333740] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] dark:text-[#CBD5E1] flex items-center justify-center transition-colors cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          )}

          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              title={t.shortcutsBtn}
              aria-label={t.shortcutsBtn}
              className="w-8 h-8 rounded-lg bg-[#EAE6DD] hover:bg-[#DFDAD0] border border-[#D3CDC1] text-[#333740] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] dark:text-[#CBD5E1] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? t.exitFullscreenBtn : t.fullscreenPreviewBtn}
            aria-label={isFullscreen ? t.exitFullscreenBtn : t.fullscreenPreviewBtn}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              isFullscreen
                ? 'bg-[#4F6EF7] text-white border-[#4F6EF7]'
                : 'bg-[#EAE6DD] hover:bg-[#DFDAD0] border-[#D3CDC1] text-[#333740] dark:bg-[#192032] dark:hover:bg-[#232D45] dark:border-[#2E3A56] dark:text-[#CBD5E1]'
            }`}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          <span className="hidden xl:inline text-xs text-[#5F6570] dark:text-[#7E889F] font-mono-tabular whitespace-nowrap ps-2 border-s border-[#DDD8CE] dark:border-[#2C3752]">
            {t.sourceMeta(source.width, source.height, originText)}
          </span>
        </div>
      </div>
    </div>
  );
};
