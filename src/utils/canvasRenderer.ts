import {
  BackgroundConfig,
  CursorConfig,
  CursorPoint,
  FrameConfig,
  OverlayEffectSegment,
  OverlayShapeType,
  ZoomSegment,
} from '../types/studio';
import {
  CameraState,
  computeCameraStateAtTime,
  getCursorPositionAtTime,
} from './easing';
import { drawCursorEffectsOnCanvas, drawCustomCursorOnCanvas } from './cursorRenderer';
import {
  compositeCardIn3DPerspective,
  drawProjected3DShadow,
  Perspective3DParams,
  unprojectCanvasPointToCardLocal,
} from './perspective3d';
import { GRADIENT_PRESETS } from './presets';

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  canvasHeight: number;
  video: HTMLVideoElement | HTMLCanvasElement;
  videoWidth: number;
  videoHeight: number;
  currentTime: number;
  cursorTime?: number;
  zoomSegments: ZoomSegment[];
  overlaySegments?: OverlayEffectSegment[];
  background: BackgroundConfig;
  frame: FrameConfig;
  cursor: CursorConfig;
  cursorTrack?: CursorPoint[];
  bgImageElement?: HTMLImageElement | null;
  showFocusGuide?: boolean;
  selectedSegment?: ZoomSegment | null;
  showCustomCursorArrow?: boolean;
}

export interface OverlayRect {
  cx: number;
  cy: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function computeOverlayRectInCard(
  seg: OverlayEffectSegment,
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number
): OverlayRect {
  const cx = drawX + seg.x * drawW;
  const cy = drawY + seg.y * drawH;
  const minSide = Math.min(drawW, drawH);
  const w =
    seg.shape === 'rectangle'
      ? Math.max(4, seg.width * drawW)
      : Math.max(4, seg.width * minSide);
  const h = seg.shape === 'rectangle' ? Math.max(4, seg.height * drawH) : w;
  return {
    cx,
    cy,
    x: cx - w / 2,
    y: cy - h / 2,
    w,
    h,
  };
}

function insetOverlayRect(rect: OverlayRect, insetPx: number): OverlayRect {
  if (insetPx <= 0.25) return rect;
  const maxInsetX = Math.max(0, (rect.w - 2) * 0.5);
  const maxInsetY = Math.max(0, (rect.h - 2) * 0.5);
  const ix = Math.min(insetPx, maxInsetX);
  const iy = Math.min(insetPx, maxInsetY);
  const w = Math.max(2, rect.w - ix * 2);
  const h = Math.max(2, rect.h - iy * 2);
  return {
    cx: rect.cx,
    cy: rect.cy,
    x: rect.cx - w / 2,
    y: rect.cy - h / 2,
    w,
    h,
  };
}

export interface CardLayout {
  cardX: number;
  cardY: number;
  cardW: number;
  cardH: number;
  barHeight: number;
  videoX: number;
  videoY: number;
  videoW: number;
  videoH: number;
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
}

let sharedCardCanvas: HTMLCanvasElement | null = null;
let sharedOverlayCanvas: HTMLCanvasElement | null = null;

function getOffscreenCardCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!sharedCardCanvas) {
    sharedCardCanvas = document.createElement('canvas');
  }
  const targetW = Math.max(2, Math.round(width));
  const targetH = Math.max(2, Math.round(height));
  if (sharedCardCanvas.width !== targetW || sharedCardCanvas.height !== targetH) {
    sharedCardCanvas.width = targetW;
    sharedCardCanvas.height = targetH;
  }
  return sharedCardCanvas;
}

function getScratchOverlayCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!sharedOverlayCanvas) {
    sharedOverlayCanvas = document.createElement('canvas');
  }
  const targetW = Math.max(2, Math.round(width));
  const targetH = Math.max(2, Math.round(height));
  if (sharedOverlayCanvas.width !== targetW || sharedOverlayCanvas.height !== targetH) {
    sharedOverlayCanvas.width = targetW;
    sharedOverlayCanvas.height = targetH;
  }
  return sharedOverlayCanvas;
}

export function computeCardLayout(
  canvasWidth: number,
  canvasHeight: number,
  videoWidth: number,
  videoHeight: number,
  frame: FrameConfig,
  scale: number,
  focusX: number,
  focusY: number,
  cardScale = 1,
  cardOffsetX = 0,
  cardOffsetY = 0
): CardLayout {
  const safeSrcW = Math.max(1, videoWidth || 1920);
  const safeSrcH = Math.max(1, videoHeight || 1080);

  const minDim = Math.min(canvasWidth, canvasHeight);
  const padPx = Math.round(minDim * frame.padding);
  const availW = Math.max(60, canvasWidth - padPx * 2);
  const availH = Math.max(60, canvasHeight - padPx * 2);

  const barHeightRatio = frame.showWindowBar ? 0.032 : 0;
  const estBarH = Math.round(minDim * barHeightRatio);

  const videoAvailH = Math.max(40, availH - estBarH);
  const fitRatio = Math.min(availW / safeSrcW, videoAvailH / safeSrcH);

  const outerScale = Math.max(0.5, cardScale);

  const baseVideoW = Math.round(safeSrcW * fitRatio * outerScale);
  const baseVideoH = Math.round(safeSrcH * fitRatio * outerScale);
  const baseBarHeight = frame.showWindowBar
    ? Math.max(14, Math.round(minDim * 0.03 * outerScale))
    : 0;

  const cardW = baseVideoW;
  const cardH = baseVideoH + baseBarHeight;

  // Keep the focused region (1 / scale) visible inside the canvas when cardScale overflows
  const visibleCardW = Math.min(baseVideoW, canvasWidth);
  const visibleCardH = Math.min(baseVideoH, canvasHeight);
  const fitScaleX = (visibleCardW / Math.max(1, baseVideoW)) * scale;
  const fitScaleY = (visibleCardH / Math.max(1, baseVideoH)) * scale;
  const effectiveScale =
    scale <= 1 ? scale : Math.max(1, Math.min(scale, fitScaleX, fitScaleY));

  // Frame tab zoom stays strictly inside the outer rounded card:
  // - < 1x shrinks the entire window (video + top window bar together) inside the frosted glass card
  // - >= 1x keeps the window full-frame and zooms the video centered at (0.5, 0.5)
  const frameZoom = Math.max(0.25, frame.freeScale ?? 1);
  const windowScale = Math.min(1, frameZoom);
  const contentFrameZoom = Math.max(1, frameZoom);

  const videoW = baseVideoW * windowScale;
  const videoH = baseVideoH * windowScale;
  const barHeight = baseBarHeight * windowScale;
  const winTotalH = videoH + barHeight;

  let relWinX = 0;
  let relWinY = 0;
  if (windowScale < 0.999) {
    const gapX = cardW - videoW;
    const gapY = cardH - winTotalH;
    relWinX = Math.max(
      0,
      Math.min(gapX, gapX * 0.5 + (frame.freeOffsetX ?? 0) * (gapX * 0.5))
    );
    relWinY = Math.max(
      0,
      Math.min(gapY, gapY * 0.5 + (frame.freeOffsetY ?? 0) * (gapY * 0.5))
    );
  }

  const totalContentScale = effectiveScale * contentFrameZoom;
  const drawW = videoW * totalContentScale;
  const drawH = videoH * totalContentScale;

  const effFocusX = effectiveScale > 1.001 ? focusX : 0.5;
  const effFocusY = effectiveScale > 1.001 ? focusY : 0.5;
  const panInViewportX = windowScale < 0.999 ? 0 : frame.freeOffsetX ?? 0;
  const panInViewportY = windowScale < 0.999 ? 0 : frame.freeOffsetY ?? 0;

  const slackX = Math.max(0, drawW - videoW);
  const slackY = Math.max(0, drawH - videoH);
  const relDrawX = Math.max(
    -slackX,
    Math.min(0, videoW * 0.5 - effFocusX * drawW + panInViewportX * (slackX * 0.5))
  );
  const relDrawY = Math.max(
    -slackY,
    Math.min(0, videoH * 0.5 - effFocusY * drawH + panInViewportY * (slackY * 0.5))
  );

  // Track the active focus coordinate in the canvas when cardScale overflows the viewport
  const focusInCardX = relWinX + relDrawX + effFocusX * drawW;
  const focusInCardY = relWinY + barHeight + relDrawY + effFocusY * drawH;

  let trackedCardX = (canvasWidth - cardW) / 2;
  if (cardW > canvasWidth) {
    const desiredCardX = canvasWidth * 0.5 - focusInCardX;
    trackedCardX = Math.max(canvasWidth - cardW, Math.min(0, desiredCardX));
  }

  let trackedCardY = (canvasHeight - cardH) / 2;
  if (cardH > canvasHeight) {
    const desiredCardY = canvasHeight * 0.5 - focusInCardY;
    trackedCardY = Math.max(canvasHeight - cardH, Math.min(0, desiredCardY));
  }

  const panSpanX = Math.max(canvasWidth * 0.65, cardW * 0.45);
  const panSpanY = Math.max(canvasHeight * 0.65, cardH * 0.45);
  const panOffsetX = cardOffsetX * panSpanX;
  const panOffsetY = cardOffsetY * panSpanY;
  const cardX = Math.round(trackedCardX + panOffsetX);
  const cardY = Math.round(trackedCardY + panOffsetY);
  const videoX = cardX + relWinX;
  const videoY = cardY + relWinY + barHeight;
  const drawX = videoX + relDrawX;
  const drawY = videoY + relDrawY;

  return {
    cardX,
    cardY,
    cardW,
    cardH,
    barHeight,
    videoX,
    videoY,
    videoW,
    videoH,
    drawX,
    drawY,
    drawW,
    drawH,
  };
}

export function canvasPointToSourceNormalized(
  normCanvasX: number,
  normCanvasY: number,
  canvasWidth: number,
  canvasHeight: number,
  videoWidth: number,
  videoHeight: number,
  frame: FrameConfig,
  currentTime: number,
  zoomSegments: ZoomSegment[],
  cursorTrack?: CursorPoint[],
  cursorTime?: number
): { x: number; y: number } {
  const camera = computeCameraStateAtTime(currentTime, zoomSegments, cursorTrack, cursorTime);
  const layout = computeCardLayout(
    canvasWidth,
    canvasHeight,
    videoWidth,
    videoHeight,
    frame,
    camera.scale,
    camera.focusX,
    camera.focusY,
    camera.cardScale,
    camera.cardOffsetX,
    camera.cardOffsetY
  );

  let px = normCanvasX * canvasWidth;
  let py = normCanvasY * canvasHeight;

  const is3DActive =
    Math.abs(camera.rotateX) > 0.05 ||
    Math.abs(camera.rotateY) > 0.05 ||
    Math.abs(camera.rotateZ) > 0.05;

  if (is3DActive) {
    const centerX = layout.cardX + layout.cardW / 2;
    const centerY = layout.cardY + layout.cardH / 2;
    const { localX, localY } = unprojectCanvasPointToCardLocal(px, py, {
      cardCenterX: centerX,
      cardCenterY: centerY,
      cardWidth: layout.cardW,
      cardHeight: layout.cardH,
      rotateXDeg: camera.rotateX,
      rotateYDeg: camera.rotateY,
      rotateZDeg: camera.rotateZ,
      perspectiveIntensity: camera.perspective,
    });
    px = centerX + localX;
    py = centerY + localY;
  }

  const relX = (px - layout.drawX) / Math.max(1, layout.drawW);
  const relY = (py - layout.drawY) / Math.max(1, layout.drawH);

  return {
    x: Math.max(0.02, Math.min(0.98, relX)),
    y: Math.max(0.02, Math.min(0.98, relY)),
  };
}

function traceRoundedRectSubpath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  traceRoundedRectSubpath(ctx, x, y, w, h, r);
}

function drawStudioBackgroundLayer(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  background: BackgroundConfig,
  bgImageElement?: HTMLImageElement | null
) {
  if (background.type === 'solid') {
    ctx.fillStyle = background.solidColor;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  } else if (
    background.type === 'image' &&
    bgImageElement &&
    bgImageElement.complete &&
    bgImageElement.naturalWidth > 0
  ) {
    const imgW = bgImageElement.naturalWidth;
    const imgH = bgImageElement.naturalHeight;
    const coverScale = Math.max(canvasWidth / imgW, canvasHeight / imgH);
    const drawImgW = imgW * coverScale;
    const drawImgH = imgH * coverScale;
    const drawImgX = (canvasWidth - drawImgW) / 2;
    const drawImgY = (canvasHeight - drawImgH) / 2;

    ctx.save();
    if (background.imageBlur > 0) {
      const scaledBlur = (background.imageBlur / 1080) * Math.min(canvasWidth, canvasHeight);
      ctx.filter = `blur(${scaledBlur.toFixed(1)}px)`;
    }
    const overshoot = background.imageBlur > 0 ? 24 : 0;
    ctx.drawImage(
      bgImageElement,
      drawImgX - overshoot,
      drawImgY - overshoot,
      drawImgW + overshoot * 2,
      drawImgH + overshoot * 2
    );
    ctx.restore();

    if (background.imageDim > 0) {
      ctx.fillStyle = `rgba(6, 8, 12, ${background.imageDim})`;
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    }
  } else {
    const preset =
      GRADIENT_PRESETS.find((g) => g.id === background.gradientId) || GRADIENT_PRESETS[0];
    const rad = (preset.angle * Math.PI) / 180;
    const halfW = canvasWidth / 2;
    const halfH = canvasHeight / 2;
    const dist = Math.hypot(halfW, halfH);
    const x0 = halfW - Math.cos(rad) * dist;
    const y0 = halfH - Math.sin(rad) * dist;
    const x1 = halfW + Math.cos(rad) * dist;
    const y1 = halfH + Math.sin(rad) * dist;

    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const stop of preset.stops) {
      grad.addColorStop(stop.offset, stop.color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  }
}

function traceOverlayShapePath(
  ctx: CanvasRenderingContext2D,
  rect: OverlayRect,
  shape: OverlayShapeType,
  cornerRadius: number
) {
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(rect.cx, rect.cy, rect.w / 2, rect.h / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
  } else {
    drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, Math.max(0, cornerRadius));
  }
}

function drawTrimmedVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement | HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const rawW = video instanceof HTMLCanvasElement ? video.width : video.videoWidth;
  const rawH = video instanceof HTMLCanvasElement ? video.height : video.videoHeight;
  if (rawW > 64 && rawH > 64) {
    // Strip 1px left/top and 3px right/bottom to eliminate hardware YUV420 / DXGI green border artifacts
    const sx = 1;
    const sy = 1;
    const sw = rawW - 4;
    const sh = rawH - 4;
    ctx.drawImage(video, sx, sy, sw, sh, dx - 0.5, dy - 0.5, dw + 1, dh + 1);
  } else {
    ctx.drawImage(video, dx - 0.5, dy - 0.5, dw + 1, dh + 1);
  }
}

function computeOverlayFade(seg: OverlayEffectSegment, time: number): number {
  if (time < seg.startTime || time > seg.endTime) return 0;
  const dur = Math.max(0.05, seg.endTime - seg.startTime);
  const fade = Math.min(seg.transitionDuration ?? 0.25, dur * 0.45);
  if (fade <= 0.01) return 1;
  if (time < seg.startTime + fade) {
    return Math.max(0, Math.min(1, (time - seg.startTime) / fade));
  }
  if (time > seg.endTime - fade) {
    return Math.max(0, Math.min(1, (seg.endTime - time) / fade));
  }
  return 1;
}

function renderCardContents(opts: {
  ctx: CanvasRenderingContext2D;
  layout: CardLayout;
  cornerRadius: number;
  scaleToRef: number;
  frame: FrameConfig;
  background: BackgroundConfig;
  bgImageElement?: HTMLImageElement | null;
  canvasWidth: number;
  canvasHeight: number;
  video: HTMLVideoElement | HTMLCanvasElement;
  currentTime: number;
  cursorTime: number;
  camera: CameraState;
  cursor: CursorConfig;
  cursorTrack?: CursorPoint[];
  overlaySegments?: OverlayEffectSegment[];
  showFocusGuide?: boolean;
  selectedSegment?: ZoomSegment | null;
  showCustomCursorArrow?: boolean;
  is3DTexture?: boolean;
}) {
  const {
    ctx,
    layout,
    cornerRadius,
    scaleToRef,
    frame,
    background,
    bgImageElement,
    canvasWidth,
    canvasHeight,
    video,
    currentTime,
    cursorTime,
    camera,
    cursor,
    cursorTrack,
    overlaySegments,
    showFocusGuide,
    selectedSegment,
    showCustomCursorArrow = true,
    is3DTexture,
  } = opts;

  const isWindowShrunk =
    layout.videoW < layout.cardW - 1.5 ||
    layout.videoH + layout.barHeight < layout.cardH - 1.5;

  const winX = layout.videoX;
  const winY = layout.videoY - layout.barHeight;
  const winW = layout.videoW;
  const winH = layout.videoH + layout.barHeight;

  ctx.save();
  drawRoundedRectPath(ctx, layout.cardX, layout.cardY, layout.cardW, layout.cardH, cornerRadius);
  ctx.clip();

  // Translucent frosted white glass card backing when the inner window is shrunk inside the frame
  if (is3DTexture) {
    ctx.save();
    drawStudioBackgroundLayer(ctx, canvasWidth, canvasHeight, background, bgImageElement);
    ctx.restore();
  }
  if (isWindowShrunk) {
    if (background.type === 'image') {
      ctx.save();
      const frostPx = Math.max(8, Math.round(18 * scaleToRef));
      ctx.filter = `blur(${frostPx}px)`;
      drawStudioBackgroundLayer(ctx, canvasWidth, canvasHeight, background, bgImageElement);
      ctx.restore();
    }

    const glassGrad = ctx.createLinearGradient(
      layout.cardX,
      layout.cardY,
      layout.cardX + layout.cardW,
      layout.cardY + layout.cardH
    );
    glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    glassGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
    glassGrad.addColorStop(1, 'rgba(255, 255, 255, 0.13)');
    ctx.fillStyle = glassGrad;
    ctx.fillRect(layout.cardX, layout.cardY, layout.cardW, layout.cardH);

    // Subtle top specular sheen for translucent frosted white glass depth
    const sheenGrad = ctx.createLinearGradient(
      layout.cardX,
      layout.cardY,
      layout.cardX,
      layout.cardY + layout.cardH * 0.42
    );
    sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(layout.cardX, layout.cardY, layout.cardW, layout.cardH * 0.42);
  } else {
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(layout.cardX, layout.cardY, layout.cardW, layout.cardH);
  }

  const innerWinRadius = isWindowShrunk
    ? Math.max(
        4,
        Math.min(cornerRadius * 0.85, 16 * scaleToRef, winW * 0.15, winH * 0.15)
      )
    : 0;

  if (isWindowShrunk) {
    // Drop shadow behind the floating window (window bar + video together)
    ctx.save();
    drawRoundedRectPath(ctx, winX, winY, winW, winH, innerWinRadius);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = Math.round(28 * scaleToRef);
    ctx.shadowOffsetY = Math.round(10 * scaleToRef);
    ctx.fillStyle = '#0B0E14';
    ctx.fill();
    ctx.restore();

    // Clip the floating window (window bar + video) to its rounded rectangle
    ctx.save();
    drawRoundedRectPath(ctx, winX, winY, winW, winH, innerWinRadius);
    ctx.clip();
  }

  // Window header chrome attached directly to the video window
  if (frame.showWindowBar && layout.barHeight > 0) {
    const isDarkBar = frame.windowBarTheme === 'dark';
    ctx.fillStyle = isDarkBar ? '#161922' : '#E8ECF2';
    ctx.fillRect(winX, winY, winW, layout.barHeight);

    ctx.fillStyle = isDarkBar ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.08)';
    ctx.fillRect(winX, winY + layout.barHeight - 1, winW, 1);

    const dotRadius = Math.max(2, layout.barHeight * 0.16);
    const dotY = winY + layout.barHeight / 2;
    const firstDotX = winX + layout.barHeight * 0.65;
    const dotGap = dotRadius * 3.1;
    const dotColors = isDarkBar
      ? ['rgba(255,255,255,0.22)', 'rgba(255,255,255,0.22)', 'rgba(255,255,255,0.22)']
      : ['rgba(15,23,42,0.22)', 'rgba(15,23,42,0.22)', 'rgba(15,23,42,0.22)'];

    dotColors.forEach((col, idx) => {
      ctx.beginPath();
      ctx.arc(firstDotX + idx * dotGap, dotY, dotRadius, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    });
  }

  // Clip strictly to video viewport directly below window bar
  ctx.save();
  ctx.beginPath();
  ctx.rect(layout.videoX, layout.videoY, layout.videoW, layout.videoH);
  ctx.clip();

  const canDrawSource =
    video instanceof HTMLCanvasElement ? video.width > 0 && video.height > 0 : video.readyState >= 2;

  if (canDrawSource) {
    drawTrimmedVideo(ctx, video, layout.drawX, layout.drawY, layout.drawW, layout.drawH);

    // Blur overlay effects (inside region or outside surround)
    if (overlaySegments && overlaySegments.length > 0) {
      const activeBlurs = overlaySegments
        .filter((seg) => seg.kind === 'blur')
        .map((seg) => ({ seg, fade: computeOverlayFade(seg, currentTime) }))
        .filter((item) => item.fade > 0.01);

      for (const { seg, fade } of activeBlurs) {
        const blurPx = Math.max(1, seg.intensity * scaleToRef * fade);
        const rect = computeOverlayRectInCard(
          seg,
          layout.drawX,
          layout.drawY,
          layout.drawW,
          layout.drawH
        );
        const shapeRadius = seg.borderRadius * scaleToRef;

        if (seg.blurTarget === 'outside') {
          const scratch = getScratchOverlayCanvas(layout.videoW, layout.videoH);
          const oCtx = scratch?.getContext('2d');
          if (scratch && oCtx) {
            oCtx.save();
            oCtx.clearRect(0, 0, scratch.width, scratch.height);
            oCtx.filter = `blur(${blurPx.toFixed(1)}px)`;
            const over = Math.ceil(blurPx * 2);
            drawTrimmedVideo(
              oCtx,
              video,
              layout.drawX - layout.videoX,
              layout.drawY - layout.videoY,
              layout.drawW,
              layout.drawH
            );
            oCtx.filter = 'none';
            oCtx.globalCompositeOperation = 'destination-out';
            const localRect: OverlayRect = {
              cx: rect.cx - layout.videoX,
              cy: rect.cy - layout.videoY,
              x: rect.x - layout.videoX,
              y: rect.y - layout.videoY,
              w: rect.w,
              h: rect.h,
            };
            const featherPx = Math.max(0, seg.feather * scaleToRef);
            const effectiveFeather = Math.min(
              featherPx,
              Math.min(localRect.w, localRect.h) * 0.36
            );
            const drawRect = insetOverlayRect(localRect, effectiveFeather * 0.6);
            const radiusScale = drawRect.w / Math.max(1, localRect.w);
            if (effectiveFeather > 0.5) {
              oCtx.filter = `blur(${effectiveFeather.toFixed(1)}px)`;
            }
            traceOverlayShapePath(oCtx, drawRect, seg.shape, shapeRadius * radiusScale);
            oCtx.fillStyle = '#000';
            oCtx.fill();
            oCtx.restore();

            ctx.save();
            ctx.globalAlpha = fade;
            ctx.drawImage(scratch, layout.videoX, layout.videoY, layout.videoW, layout.videoH);
            ctx.restore();
            void over;
          }
        } else {
          ctx.save();
          traceOverlayShapePath(ctx, rect, seg.shape, shapeRadius);
          ctx.clip();
          ctx.globalAlpha = fade;
          ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
          drawTrimmedVideo(ctx, video, layout.drawX, layout.drawY, layout.drawW, layout.drawH);
          ctx.restore();
        }
      }
    }
  }

  // Cursor Effects & Custom Cursor Style
  const cursorPos = getCursorPositionAtTime(cursorTime, camera, cursorTrack);
  if (cursorPos.visible) {
    let cursorAlpha = 1;
    if (cursor.hideWhenIdle && cursorPos.idleSeconds > 1.8) {
      cursorAlpha = Math.max(0, 1 - (cursorPos.idleSeconds - 1.8) / 0.35);
    }

    if (cursorAlpha > 0.01) {
      const cx = layout.drawX + cursorPos.x * layout.drawW;
      const cy = layout.drawY + cursorPos.y * layout.drawH;

      drawCursorEffectsOnCanvas({
        ctx,
        cx,
        cy,
        scaleToRef,
        cursor,
        rippleProgress: camera.rippleProgress,
        alpha: cursorAlpha,
      });

      if (showCustomCursorArrow && cursor.cursorStyle && cursor.cursorStyle !== 'system') {
        drawCustomCursorOnCanvas(
          ctx,
          cx,
          cy,
          cursor.cursorStyle,
          cursor.cursorSize || 2.0,
          scaleToRef,
          cursorAlpha
        );
      }
    }
  }

  // Spotlight Dim Overlay (dims entire video while keeping spotlight shape clear)
  if (overlaySegments && overlaySegments.length > 0) {
    const activeSpotlights = overlaySegments
      .filter((seg) => seg.kind === 'spotlight')
      .map((seg) => ({ seg, fade: computeOverlayFade(seg, currentTime) }))
      .filter((item) => item.fade > 0.01);

    if (activeSpotlights.length > 0) {
      const scratch = getScratchOverlayCanvas(layout.videoW, layout.videoH);
      const oCtx = scratch?.getContext('2d');
      if (scratch && oCtx) {
        const maxDim = Math.max(
          ...activeSpotlights.map((item) => Math.max(0.1, Math.min(0.95, item.seg.intensity)) * item.fade)
        );
        oCtx.save();
        oCtx.clearRect(0, 0, scratch.width, scratch.height);
        oCtx.fillStyle = `rgba(4, 6, 12, ${maxDim.toFixed(3)})`;
        oCtx.fillRect(0, 0, scratch.width, scratch.height);

        oCtx.globalCompositeOperation = 'destination-out';
        for (const { seg, fade } of activeSpotlights) {
          const rect = computeOverlayRectInCard(
            seg,
            layout.drawX,
            layout.drawY,
            layout.drawW,
            layout.drawH
          );
          const localRect: OverlayRect = {
            cx: rect.cx - layout.videoX,
            cy: rect.cy - layout.videoY,
            x: rect.x - layout.videoX,
            y: rect.y - layout.videoY,
            w: rect.w,
            h: rect.h,
          };
          const featherPx = Math.max(0, seg.feather * scaleToRef);
          const effectiveFeather = Math.min(
            featherPx,
            Math.min(localRect.w, localRect.h) * 0.36
          );
          const drawRect = insetOverlayRect(localRect, effectiveFeather * 0.6);
          const radiusScale = drawRect.w / Math.max(1, localRect.w);
          oCtx.save();
          if (effectiveFeather > 0.5) {
            oCtx.filter = `blur(${effectiveFeather.toFixed(1)}px)`;
          }
          traceOverlayShapePath(
            oCtx,
            drawRect,
            seg.shape,
            seg.borderRadius * scaleToRef * radiusScale
          );
          oCtx.fillStyle = `rgba(0, 0, 0, ${fade.toFixed(3)})`;
          oCtx.fill();
          oCtx.restore();
        }
        oCtx.restore();

        ctx.drawImage(scratch, layout.videoX, layout.videoY, layout.videoW, layout.videoH);
      }
    }
  }

  // Interactive Focus Picker Reticle (Preview only, never shown during export)
  if (showFocusGuide && selectedSegment) {
    const gx = layout.drawX + selectedSegment.focusX * layout.drawW;
    const gy = layout.drawY + selectedSegment.focusY * layout.drawH;
    const r = 18 * scaleToRef;

    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.5, 2 * scaleToRef);
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 4;

    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(gx - r * 1.5, gy);
    ctx.lineTo(gx - r * 0.45, gy);
    ctx.moveTo(gx + r * 0.45, gy);
    ctx.lineTo(gx + r * 1.5, gy);
    ctx.moveTo(gx, gy - r * 1.5);
    ctx.lineTo(gx, gy - r * 0.45);
    ctx.moveTo(gx, gy + r * 0.45);
    ctx.lineTo(gx, gy + r * 1.5);
    ctx.stroke();

    ctx.fillStyle = '#4F6EF7';
    ctx.beginPath();
    ctx.arc(gx, gy, 4 * scaleToRef, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // end video viewport clip

  if (isWindowShrunk) {
    ctx.restore(); // end inner floating window clip

    drawRoundedRectPath(
      ctx,
      winX + 0.5,
      winY + 0.5,
      Math.max(1, winW - 1),
      Math.max(1, winH - 1),
      innerWinRadius
    );
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = Math.max(1, scaleToRef);
    ctx.stroke();
  }

  // Subtle frosted glass hairline border on outer card edge
  drawRoundedRectPath(
    ctx,
    layout.cardX + 0.5,
    layout.cardY + 0.5,
    layout.cardW - 1,
    layout.cardH - 1,
    cornerRadius
  );
  ctx.strokeStyle = isWindowShrunk ? 'rgba(255, 255, 255, 0.36)' : 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = Math.max(1, scaleToRef);
  ctx.stroke();

  ctx.restore(); // end card clip
}

export function renderStudioFrame(params: RenderFrameParams): void {
  const {
    ctx,
    canvasWidth,
    canvasHeight,
    video,
    videoWidth,
    videoHeight,
    currentTime,
    cursorTime,
    zoomSegments,
    overlaySegments,
    background,
    frame,
    cursor,
    cursorTrack,
    bgImageElement,
    showFocusGuide,
    selectedSegment,
    showCustomCursorArrow = true,
  } = params;

  const resolvedCursorTime = cursorTime ?? currentTime;

  ctx.save();
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  // 1. Background Layer
  drawStudioBackgroundLayer(ctx, canvasWidth, canvasHeight, background, bgImageElement);

  // 2. Camera State & Card Layout
  const camera = computeCameraStateAtTime(
    currentTime,
    zoomSegments,
    cursorTrack,
    resolvedCursorTime
  );
  const layout = computeCardLayout(
    canvasWidth,
    canvasHeight,
    videoWidth,
    videoHeight,
    frame,
    camera.scale,
    camera.focusX,
    camera.focusY,
    camera.cardScale,
    camera.cardOffsetX,
    camera.cardOffsetY
  );

  const scaleToRef = Math.min(canvasWidth, canvasHeight) / 1080;
  const cornerRadius = Math.max(0, frame.borderRadius * scaleToRef);
  const is3DActive =
    Math.abs(camera.rotateX) > 0.05 ||
    Math.abs(camera.rotateY) > 0.05 ||
    Math.abs(camera.rotateZ) > 0.05;

  if (is3DActive) {
    const maxTexEdge = 2048;
    const texRatio = Math.min(1, maxTexEdge / Math.max(1, layout.cardW, layout.cardH));
    const texW = Math.max(2, Math.round(layout.cardW * texRatio));
    const texH = Math.max(2, Math.round(layout.cardH * texRatio));
    const offscreen = getOffscreenCardCanvas(texW, texH);
    const offCtx = offscreen?.getContext('2d');
    if (offscreen && offCtx) {
      offCtx.clearRect(0, 0, offscreen.width, offscreen.height);
      offCtx.save();
      if (texRatio !== 1) {
        offCtx.scale(texRatio, texRatio);
      }
      offCtx.translate(-layout.cardX, -layout.cardY);
      renderCardContents({
        ctx: offCtx,
        layout,
        cornerRadius,
        scaleToRef,
        frame,
        background,
        bgImageElement,
        canvasWidth,
        canvasHeight,
        video,
        currentTime,
        cursorTime: resolvedCursorTime,
        camera,
        cursor,
        cursorTrack,
        overlaySegments,
        showFocusGuide,
        selectedSegment,
        showCustomCursorArrow,
        is3DTexture: true,
      });
      offCtx.restore();

      const params3D: Perspective3DParams = {
        cardCenterX: layout.cardX + layout.cardW / 2,
        cardCenterY: layout.cardY + layout.cardH / 2,
        cardWidth: layout.cardW,
        cardHeight: layout.cardH,
        rotateXDeg: camera.rotateX,
        rotateYDeg: camera.rotateY,
        rotateZDeg: camera.rotateZ,
        perspectiveIntensity: camera.perspective,
      };

      drawProjected3DShadow(ctx, params3D, frame.shadowIntensity, cornerRadius, scaleToRef);
      const rendered = compositeCardIn3DPerspective(
        ctx,
        offscreen,
        canvasWidth,
        canvasHeight,
        params3D
      );
      if (rendered) {
        ctx.restore();
        return;
      }
    }
  }

  // Standard flat 2D card render path — clip out the card interior so drop shadow
  // paints strictly outside the card, keeping the translucent white glass pure
  if (frame.shadowIntensity > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvasWidth, canvasHeight);
    traceRoundedRectSubpath(ctx, layout.cardX, layout.cardY, layout.cardW, layout.cardH, cornerRadius);
    ctx.clip('evenodd');

    ctx.shadowColor = `rgba(0, 0, 0, ${(0.62 * frame.shadowIntensity).toFixed(2)})`;
    ctx.shadowBlur = Math.round(58 * frame.shadowIntensity * scaleToRef);
    ctx.shadowOffsetY = Math.round(24 * frame.shadowIntensity * scaleToRef);
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(ctx, layout.cardX, layout.cardY, layout.cardW, layout.cardH, cornerRadius);
    ctx.fill();
    ctx.restore();
  }

  renderCardContents({
    ctx,
    layout,
    cornerRadius,
    scaleToRef,
    frame,
    background,
    bgImageElement,
    canvasWidth,
    canvasHeight,
    video,
    currentTime,
    cursorTime: resolvedCursorTime,
    camera,
    cursor,
    cursorTrack,
    overlaySegments,
    showFocusGuide,
    selectedSegment,
    showCustomCursorArrow,
  });

  ctx.restore();
}
