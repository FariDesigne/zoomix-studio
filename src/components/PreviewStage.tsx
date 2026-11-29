import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Crosshair,
  Volume2,
  VolumeX,
  MousePointerClick,
  Circle,
  Square,
  RectangleHorizontal,
  Trash2,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  BackgroundConfig,
  CursorConfig,
  FrameConfig,
  OverlayEffectSegment,
  OverlayShapeType,
  VideoSource,
  ZoomSegment,
} from '../types/studio';
import {
  canvasPointToSourceNormalized,
  computeCardLayout,
  computeOverlayRectInCard,
  renderStudioFrame,
} from '../utils/canvasRenderer';
import { playClickSoundEffect } from '../utils/clickSound';
import { computeCameraStateAtTime } from '../utils/easing';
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
  editedDuration: number;
  currentTime: number;
  sourceTime: number;
  isPlaying: boolean;
  playbackRate: number;
  isMuted: boolean;
  zoomSegments: ZoomSegment[];
  selectedSegment: ZoomSegment | null;
  overlaySegments: OverlayEffectSegment[];
  selectedOverlay: OverlayEffectSegment | null;
  background: BackgroundConfig;
  frame: FrameConfig;
  cursor: CursorConfig;
  bgImageElement: HTMLImageElement | null;
  isPickingFocus: boolean;
  isTracingCursor: boolean;
  videoFrameVersion: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onChangePlaybackRate: (rate: number) => void;
  onToggleMute: () => void;
  onTogglePickFocus: () => void;
  onPickFocusCoordinates: (x: number, y: number) => void;
  onToggleTraceCursor: () => void;
  onTraceCursorPoint: (x: number, y: number, isClick: boolean) => void;
  onSelectOverlay: (id: string | null) => void;
  onUpdateOverlay: (id: string, patch: Partial<OverlayEffectSegment>) => void;
  onDeleteOverlay: (id: string) => void;
}

type OverlayHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = (safe % 60).toFixed(1).padStart(4, '0');
  return `${String(m).padStart(2, '0')}:${s}`;
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  t,
  source,
  editedDuration,
  currentTime,
  sourceTime,
  isPlaying,
  playbackRate,
  isMuted,
  zoomSegments,
  selectedSegment,
  overlaySegments,
  selectedOverlay,
  background,
  frame,
  cursor,
  bgImageElement,
  isPickingFocus,
  isTracingCursor,
  videoFrameVersion,
  videoRef,
  onTogglePlay,
  onSeek,
  onChangePlaybackRate,
  onToggleMute,
  onTogglePickFocus,
  onPickFocusCoordinates,
  onToggleTraceCursor,
  onTraceCursorPoint,
  onSelectOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
}) => {
  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastTraceEmitRef = useRef<number>(0);
  const [viewportBox, setViewportBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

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

  const [isHoveringReticle, setIsHoveringReticle] = useState(false);

  const dims = getOutputDimensions(
    frame.aspectRatio,
    source.width,
    source.height,
    '720p'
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
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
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

    const showReticle =
      Boolean(selectedSegment) &&
      !isTracingCursor &&
      (isPickingFocus || !isPlaying);

    renderStudioFrame({
      ctx,
      canvasWidth: dims.width,
      canvasHeight: dims.height,
      video: drawable,
      videoWidth: source.width,
      videoHeight: source.height,
      currentTime,
      cursorTime: sourceTime,
      zoomSegments,
      overlaySegments,
      background,
      frame,
      cursor,
      cursorTrack: source.cursorTrack,
      bgImageElement,
      showFocusGuide: showReticle,
      selectedSegment,
    });
  }, [
    dims.width,
    dims.height,
    source,
    currentTime,
    sourceTime,
    zoomSegments,
    overlaySegments,
    background,
    frame,
    cursor,
    bgImageElement,
    isPickingFocus,
    isTracingCursor,
    isPlaying,
    selectedSegment,
    videoFrameVersion,
    videoRef,
  ]);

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
      camera.cardOffsetY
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

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isTracingCursor) {
      const target = mapClientToSource(e.clientX, e.clientY);
      if (target) {
        onTraceCursorPoint(target.x, target.y, true);
        if (cursor.clickSound) {
          playClickSoundEffect();
        }
      }
      return;
    }

    if (selectedSegment) {
      const info = getReticleScreenInfo();
      if (info) {
        const distToReticle = Math.hypot(
          e.clientX - info.reticleClientX,
          e.clientY - info.reticleClientY
        );
        const canDirectGrab = !isPlaying && distToReticle <= 34;
        if (isPickingFocus || canDirectGrab) {
          let startFocusX = selectedSegment.focusX;
          let startFocusY = selectedSegment.focusY;

          if (isPickingFocus) {
            const target = mapClientToSource(e.clientX, e.clientY);
            if (target) {
              startFocusX = Number(target.x.toFixed(3));
              startFocusY = Number(target.y.toFixed(3));
              onPickFocusCoordinates(startFocusX, startFocusY);
            }
          }

          e.currentTarget.setPointerCapture(e.pointerId);
          focusDragRef.current = {
            startClientX: e.clientX,
            startClientY: e.clientY,
            startFocusX,
            startFocusY,
            drawnDisplayW: info.drawnDisplayW,
            drawnDisplayH: info.drawnDisplayH,
          };
          return;
        }
      }
    }

    // Allow clicking directly on any active overlay effect on the canvas to select it
    if (!isPlaying && !isPickingFocus) {
      const pt = mapClientToSource(e.clientX, e.clientY);
      if (pt) {
        const { layout } = getCurrentFrameLayout();
        const ptCanvasX = layout.drawX + pt.x * layout.drawW;
        const ptCanvasY = layout.drawY + pt.y * layout.drawH;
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
          if (
            ptCanvasX >= r.x &&
            ptCanvasX <= r.x + r.w &&
            ptCanvasY >= r.y &&
            ptCanvasY <= r.y + r.h
          ) {
            onSelectOverlay(seg.id);
            return;
          }
        }
      }
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (focusDragRef.current) {
      const drag = focusDragRef.current;
      const dx = (e.clientX - drag.startClientX) / drag.drawnDisplayW;
      const dy = (e.clientY - drag.startClientY) / drag.drawnDisplayH;
      const nextX = Math.max(0.02, Math.min(0.98, drag.startFocusX + dx));
      const nextY = Math.max(0.02, Math.min(0.98, drag.startFocusY + dy));
      onPickFocusCoordinates(Number(nextX.toFixed(3)), Number(nextY.toFixed(3)));
      return;
    }

    if (isTracingCursor) {
      if (!isPlaying && e.buttons !== 1) return;
      const now = performance.now();
      if (now - lastTraceEmitRef.current < 40) return;
      lastTraceEmitRef.current = now;
      const target = mapClientToSource(e.clientX, e.clientY);
      if (target) {
        onTraceCursorPoint(target.x, target.y, false);
      }
      return;
    }

    if (!isPlaying && selectedSegment && !isPickingFocus) {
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
    !isPickingFocus &&
    !isTracingCursor &&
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

  const originText =
    source.origin === 'recorded'
      ? t.originRecorded
      : source.origin === 'uploaded'
      ? t.originUploaded
      : t.originSample;

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[#0B0D12]">
      {/* Canvas Stage */}
      <div className="flex-1 min-h-0 p-4 md:p-6 relative overflow-hidden">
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
              className={`block w-full h-full rounded-lg shadow-2xl ring-1 ring-[#222733] touch-none ${
                isPickingFocus || isTracingCursor
                  ? 'cursor-crosshair ring-2 ring-[#4F6EF7]'
                  : isHoveringReticle
                  ? 'cursor-grab active:cursor-grabbing'
                  : ''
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
                className={`absolute left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[#0E1118]/95 backdrop-blur-sm border border-[#2D3548] shadow-xl whitespace-nowrap z-30 ${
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
                      : 'text-[#98A2B8] hover:text-white hover:bg-[#1B2130]'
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
                      : 'text-[#98A2B8] hover:text-white hover:bg-[#1B2130]'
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
                      : 'text-[#98A2B8] hover:text-white hover:bg-[#1B2130]'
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
                    className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-[#161B26] hover:bg-[#22293A] text-[#CBD5E1] border border-[#2B3447] cursor-pointer"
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
                  className="p-1 rounded text-[#FCA5A5] hover:text-[#F87171] hover:bg-[#2A1B22] cursor-pointer"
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

          {(isPickingFocus || isTracingCursor) && (
            <div className="absolute top-3 inset-x-0 flex justify-center pointer-events-none">
              <div className="bg-[#0E1118]/90 backdrop-blur-sm border border-[#4F6EF7]/60 text-[#E2E8F0] px-3.5 py-1.5 rounded-lg text-xs font-medium shadow-lg">
                {isPickingFocus ? t.pickingFocusHint : t.tracingCursorHint}
              </div>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Transport & Quick Action Bar */}
      <div className="border-t border-[#222733] bg-[#0E1118] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? t.pauseLabel : t.playLabel}
            className="w-9 h-9 rounded-lg bg-[#1B202C] hover:bg-[#252B3B] text-[#F1F3F8] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>

          <span className="text-xs font-mono-tabular text-[#E2E8F0] whitespace-nowrap shrink-0">
            {formatTimecode(currentTime)}{' '}
            <span className="text-[#6B748A]">/ {formatTimecode(editedDuration)}</span>
          </span>

          <input
            type="range"
            min={0}
            max={Math.max(0.1, editedDuration)}
            step={0.05}
            value={Math.min(currentTime, editedDuration)}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            dir="ltr"
            aria-label="Seek timeline"
            className="studio-slider flex-1 min-w-[100px]"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {/* Speed selector */}
          <div className="flex items-center bg-[#141822] border border-[#222733] rounded-lg p-0.5">
            {[0.5, 1, 1.5].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onChangePlaybackRate(rate)}
                className={`px-2 py-1 text-[11px] font-mono-tabular rounded-md transition-colors cursor-pointer ${
                  playbackRate === rate
                    ? 'bg-[#252B3B] text-[#F1F3F8]'
                    : 'text-[#7E889F] hover:text-[#E2E8F0]'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>

          {source.origin !== 'sample' && source.hasAudio && (
            <button
              type="button"
              onClick={onToggleMute}
              title={isMuted ? t.unmutePreview : t.mutePreview}
              aria-label={isMuted ? t.unmutePreview : t.mutePreview}
              className="w-8 h-8 rounded-lg bg-[#141822] hover:bg-[#1E2432] border border-[#222733] text-[#CBD5E1] flex items-center justify-center transition-colors cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          )}

          {(isTracingCursor || !source.cursorTrack?.length) && (
            <button
              type="button"
              onClick={onToggleTraceCursor}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isTracingCursor
                  ? 'bg-[#4F6EF7] text-white border-[#4F6EF7]'
                  : 'bg-[#141822] hover:bg-[#1E2432] text-[#E2E8F0] border-[#222733]'
              }`}
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              <span>{t.traceCursorBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onTogglePickFocus}
            disabled={!selectedSegment}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isPickingFocus
                ? 'bg-[#4F6EF7] text-white border-[#4F6EF7]'
                : 'bg-[#141822] hover:bg-[#1E2432] text-[#E2E8F0] border-[#222733]'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{t.pickFocusPoint}</span>
          </button>

          <span className="hidden xl:inline text-xs text-[#7E889F] font-mono-tabular whitespace-nowrap ps-2 border-s border-[#222733]">
            {t.sourceMeta(source.width, source.height, originText)}
          </span>
        </div>
      </div>
    </div>
  );
};
