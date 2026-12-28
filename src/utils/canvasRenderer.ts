import {
  BackgroundConfig,
  CalloutLayer,
  CursorConfig,
  CursorPoint,
  FrameConfig,
  MediaOverlayLayer,
  OverlayEffectSegment,
  OverlayShapeType,
  VideoClipSegment,
  ZoomSegment,
  ZoomTransitionType,
} from '../types/studio';
import {
  CameraState,
  computeCameraStateAtTime,
  getCursorPositionAtTime,
} from './easing';
import { drawCursorEffectsOnCanvas, drawCustomCursorOnCanvas } from './cursorRenderer';
import { getCrisp2DContext, shouldSnap1to1Draw } from './encodingProfile';
import {
  compositeCardIn3DPerspective,
  drawProjected3DShadow,
  getMax3DTextureEdge,
  Perspective3DParams,
  projectCardCornerToCanvas,
  unprojectCanvasPointToCardLocal,
} from './perspective3d';
import { GRADIENT_PRESETS } from './presets';
import {
  buildEditedClipSpans,
  getClipTransitionBounds,
  getEditedDuration,
} from './timelineClips';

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
  clipSegments?: VideoClipSegment[];
  overlaySegments?: OverlayEffectSegment[];
  calloutLayers?: CalloutLayer[];
  background: BackgroundConfig;
  frame: FrameConfig;
  cursor: CursorConfig;
  cursorTrack?: CursorPoint[];
  bgImageElement?: HTMLImageElement | null;
  mediaOverlays?: MediaOverlayLayer[];
  mediaOverlayDrawables?: Record<string, HTMLImageElement | HTMLVideoElement | null>;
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

export function computeMediaOverlayRect(
  layer: MediaOverlayLayer,
  canvasWidth: number,
  canvasHeight: number
): OverlayRect {
  const minSide = Math.min(canvasWidth, canvasHeight);
  const w = Math.max(12, layer.size * minSide);
  const h =
    layer.shape === 'rectangle'
      ? Math.max(12, w * (layer.rectAspect ?? 0.625))
      : w;
  const cx = layer.x * canvasWidth;
  const cy = layer.y * canvasHeight;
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
let sharedBlurBaseCanvas: HTMLCanvasElement | null = null;
let sharedBlurPaddedCanvas: HTMLCanvasElement | null = null;
let sharedBlurOutCanvas: HTMLCanvasElement | null = null;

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

function ensureSizedCanvas(
  existing: HTMLCanvasElement | null,
  width: number,
  height: number
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = existing || document.createElement('canvas');
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round(height));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

function buildBlurredVideoBuffer(
  video: HTMLVideoElement | HTMLCanvasElement,
  layout: CardLayout,
  intensityPx: number
): HTMLCanvasElement | null {
  if (intensityPx <= 0.05) return null;

  const downScale = Math.max(0.065, 1 / (1 + intensityPx * 0.22));
  const downW = Math.max(12, Math.round(layout.videoW * downScale));
  const downH = Math.max(8, Math.round(layout.videoH * downScale));
  const localBlur = Math.max(0.6, Math.min(18, intensityPx * 0.28 + 0.5));
  const pad = Math.max(2, Math.ceil(localBlur * 1.5));

  sharedBlurBaseCanvas = ensureSizedCanvas(sharedBlurBaseCanvas, downW, downH);
  sharedBlurPaddedCanvas = ensureSizedCanvas(
    sharedBlurPaddedCanvas,
    downW + pad * 2,
    downH + pad * 2
  );
  sharedBlurOutCanvas = ensureSizedCanvas(sharedBlurOutCanvas, downW, downH);

  const baseCtx = sharedBlurBaseCanvas ? getCrisp2DContext(sharedBlurBaseCanvas) : null;
  const padCtx = sharedBlurPaddedCanvas ? getCrisp2DContext(sharedBlurPaddedCanvas) : null;
  const outCtx = sharedBlurOutCanvas ? getCrisp2DContext(sharedBlurOutCanvas) : null;
  if (
    !sharedBlurBaseCanvas ||
    !sharedBlurPaddedCanvas ||
    !sharedBlurOutCanvas ||
    !baseCtx ||
    !padCtx ||
    !outCtx
  ) {
    return null;
  }

  // 1. Draw the zoomed/positioned video into a downsampled base buffer
  baseCtx.save();
  baseCtx.clearRect(0, 0, downW, downH);
  baseCtx.imageSmoothingEnabled = true;
  baseCtx.imageSmoothingQuality = 'high';
  drawTrimmedVideo(
    baseCtx,
    video,
    (layout.drawX - layout.videoX) * downScale,
    (layout.drawY - layout.videoY) * downScale,
    layout.drawW * downScale,
    layout.drawH * downScale
  );
  baseCtx.restore();

  // 2. Clamp-pad all 4 borders so Gaussian blur never samples transparency at card edges
  const pw = downW + pad * 2;
  const ph = downH + pad * 2;
  padCtx.save();
  padCtx.clearRect(0, 0, pw, ph);
  padCtx.drawImage(sharedBlurBaseCanvas, 0, 0, downW, downH, 0, 0, pw, ph);
  padCtx.drawImage(sharedBlurBaseCanvas, 0, 0, downW, 1, pad, 0, downW, pad);
  padCtx.drawImage(sharedBlurBaseCanvas, 0, downH - 1, downW, 1, pad, pad + downH, downW, pad);
  padCtx.drawImage(sharedBlurBaseCanvas, 0, 0, 1, downH, 0, pad, pad, downH);
  padCtx.drawImage(sharedBlurBaseCanvas, downW - 1, 0, 1, downH, pad + downW, pad, pad, downH);
  padCtx.drawImage(sharedBlurBaseCanvas, 0, 0, downW, downH, pad, pad, downW, downH);
  padCtx.restore();

  // 3. Apply clean Gaussian blur on the padded buffer into the output buffer
  outCtx.save();
  outCtx.clearRect(0, 0, downW, downH);
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.filter = `blur(${localBlur.toFixed(1)}px)`;
  outCtx.drawImage(sharedBlurPaddedCanvas, -pad, -pad);
  outCtx.filter = 'none';
  outCtx.restore();

  return sharedBlurOutCanvas;
}

export interface FollowCardOptions {
  followCursorX: number;
  followCursorY: number;
  followCardBlend: number;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  perspective?: number;
}

export function followOptionsFromCamera(camera: CameraState): FollowCardOptions {
  return {
    followCursorX: camera.followCursorX,
    followCursorY: camera.followCursorY,
    followCardBlend: camera.followCardBlend,
    rotateX: camera.rotateX,
    rotateY: camera.rotateY,
    rotateZ: camera.rotateZ,
    perspective: camera.perspective,
  };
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
  cardOffsetY = 0,
  followOptions?: FollowCardOptions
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

  const baseVideoW = safeSrcW * fitRatio * outerScale;
  const baseVideoH = safeSrcH * fitRatio * outerScale;
  const baseBarHeight = frame.showWindowBar ? minDim * 0.03 * outerScale : 0;

  const cardW = baseVideoW;
  const cardH = baseVideoH + baseBarHeight;

  // Keep inner zoom & focus strictly invariant to cardScale so growing/shrinking the frame
  // never mutates the video crop or snaps focus coordinates at viewport thresholds.
  const effectiveScale = scale;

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

  // Anchor card steadily around its center + explicit user pan offsets so increasing/decreasing
  // cardScale never triggers sudden horizontal/vertical jumps when crossing canvas boundaries.
  const baseCardX = (canvasWidth - cardW) / 2;
  const baseCardY = (canvasHeight - cardH) / 2;
  const panSpanX = canvasWidth * 0.75;
  const panSpanY = canvasHeight * 0.75;
  const panOffsetX = cardOffsetX * panSpanX;
  const panOffsetY = cardOffsetY * panSpanY;
  let cardX = baseCardX + panOffsetX;
  let cardY = baseCardY + panOffsetY;

  // When Follow Cursor is enabled and the zoomed card (2D or tilted 3D) overflows a narrow
  // canvas (e.g., 16:9 video scaled up inside a 9:16 vertical frame), smoothly slide the card
  // within its exact projected bounds so hidden edges become visible as the cursor travels.
  const followBlend = followOptions
    ? Math.max(0, Math.min(1, followOptions.followCardBlend))
    : 0;
  if (followOptions && followBlend > 0.001) {
    const rxDeg = followOptions.rotateX ?? 0;
    const ryDeg = followOptions.rotateY ?? 0;
    const rzDeg = followOptions.rotateZ ?? 0;
    const persp = followOptions.perspective ?? 0.65;
    const use3D =
      Math.abs(rxDeg) > 0.05 || Math.abs(ryDeg) > 0.05 || Math.abs(rzDeg) > 0.05;

    const hw = cardW * 0.5;
    const hh = cardH * 0.5;
    const cursorLocalX = relWinX + relDrawX + followOptions.followCursorX * drawW - hw;
    const cursorLocalY = relWinY + barHeight + relDrawY + followOptions.followCursorY * drawH - hh;

    let offMinX = -hw;
    let offMaxX = hw;
    let offMinY = -hh;
    let offMaxY = hh;
    let curRelX = cursorLocalX;
    let curRelY = cursorLocalY;

    if (use3D) {
      const originParams: Perspective3DParams = {
        cardCenterX: 0,
        cardCenterY: 0,
        cardWidth: cardW,
        cardHeight: cardH,
        rotateXDeg: rxDeg,
        rotateYDeg: ryDeg,
        rotateZDeg: rzDeg,
        perspectiveIntensity: persp,
      };
      const c0 = projectCardCornerToCanvas(-hw, -hh, originParams);
      const c1 = projectCardCornerToCanvas(hw, -hh, originParams);
      const c2 = projectCardCornerToCanvas(hw, hh, originParams);
      const c3 = projectCardCornerToCanvas(-hw, hh, originParams);
      offMinX = Math.min(c0.x, c1.x, c2.x, c3.x);
      offMaxX = Math.max(c0.x, c1.x, c2.x, c3.x);
      offMinY = Math.min(c0.y, c1.y, c2.y, c3.y);
      offMaxY = Math.max(c0.y, c1.y, c2.y, c3.y);

      const cp = projectCardCornerToCanvas(cursorLocalX, cursorLocalY, originParams);
      curRelX = cp.x;
      curRelY = cp.y;
    }

    const baseCenterX = canvasWidth * 0.5 + panOffsetX;
    const baseCenterY = canvasHeight * 0.5 + panOffsetY;

    if (offMaxX - offMinX > canvasWidth + 1) {
      const maxCenterX = -offMinX;
      const minCenterX = canvasWidth - offMaxX;
      const desiredCenterX = canvasWidth * 0.5 - curRelX + panOffsetX;
      const targetCenterX = Math.max(minCenterX, Math.min(maxCenterX, desiredCenterX));
      cardX += (targetCenterX - baseCenterX) * followBlend;
    }

    if (offMaxY - offMinY > canvasHeight + 1) {
      const maxCenterY = -offMinY;
      const minCenterY = canvasHeight - offMaxY;
      const desiredCenterY = canvasHeight * 0.5 - curRelY + panOffsetY;
      const targetCenterY = Math.max(minCenterY, Math.min(maxCenterY, desiredCenterY));
      cardY += (targetCenterY - baseCenterY) * followBlend;
    }
  }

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
    camera.cardOffsetY,
    followOptionsFromCamera(camera)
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
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  if (radius <= 0.01) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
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

let cachedFullBgCanvas: HTMLCanvasElement | null = null;
let cachedFullBgKey = '';
let cachedFullBgImgRef: HTMLImageElement | null = null;

function drawStudioBackgroundLayer(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  background: BackgroundConfig,
  bgImageElement?: HTMLImageElement | null,
  bounds?: { x: number; y: number; w: number; h: number }
) {
  const bx = bounds?.x ?? 0;
  const by = bounds?.y ?? 0;
  const bw = bounds?.w ?? canvasWidth;
  const bh = bounds?.h ?? canvasHeight;

  if (background.type === 'solid') {
    ctx.fillStyle = background.solidColor;
    ctx.fillRect(bx, by, bw, bh);
    return;
  }

  const hasValidImg = Boolean(
    background.type === 'image' &&
      bgImageElement &&
      bgImageElement.complete &&
      bgImageElement.naturalWidth > 0
  );

  // Cache full-canvas gradient and blurred image backgrounds so export/playback avoid per-frame GPU blur passes
  if (!bounds && typeof document !== 'undefined') {
    const cacheKey = `${canvasWidth}x${canvasHeight}|${background.type}|${background.gradientId}|${
      background.gradientAngle ?? 'default'
    }|${background.imageUrl || ''}|${background.imageBlur}|${background.imageDim}|${
      hasValidImg && bgImageElement ? `${bgImageElement.naturalWidth}x${bgImageElement.naturalHeight}` : 'none'
    }`;

    if (
      cachedFullBgCanvas &&
      cachedFullBgKey === cacheKey &&
      cachedFullBgImgRef === (bgImageElement ?? null)
    ) {
      ctx.drawImage(cachedFullBgCanvas, 0, 0);
      return;
    }

    if (!cachedFullBgCanvas) {
      cachedFullBgCanvas = document.createElement('canvas');
    }
    if (cachedFullBgCanvas.width !== canvasWidth || cachedFullBgCanvas.height !== canvasHeight) {
      cachedFullBgCanvas.width = canvasWidth;
      cachedFullBgCanvas.height = canvasHeight;
    }
    const bgCtx = cachedFullBgCanvas.getContext('2d', { alpha: false });
    if (bgCtx) {
      drawStudioBackgroundUncached(bgCtx, canvasWidth, canvasHeight, background, bgImageElement, 0, 0, canvasWidth, canvasHeight);
      cachedFullBgKey = cacheKey;
      cachedFullBgImgRef = bgImageElement ?? null;
      ctx.drawImage(cachedFullBgCanvas, 0, 0);
      return;
    }
  }

  drawStudioBackgroundUncached(ctx, canvasWidth, canvasHeight, background, bgImageElement, bx, by, bw, bh);
}

function drawStudioBackgroundUncached(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  background: BackgroundConfig,
  bgImageElement: HTMLImageElement | null | undefined,
  bx: number,
  by: number,
  bw: number,
  bh: number
) {
  if (
    background.type === 'image' &&
    bgImageElement &&
    bgImageElement.complete &&
    bgImageElement.naturalWidth > 0
  ) {
    const imgW = bgImageElement.naturalWidth;
    const imgH = bgImageElement.naturalHeight;
    const coverScale = Math.max(bw / imgW, bh / imgH);
    const drawImgW = imgW * coverScale;
    const drawImgH = imgH * coverScale;
    const drawImgX = bx + (bw - drawImgW) / 2;
    const drawImgY = by + (bh - drawImgH) / 2;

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
      ctx.fillRect(bx, by, bw, bh);
    }
  } else {
    const preset =
      GRADIENT_PRESETS.find((g) => g.id === background.gradientId) || GRADIENT_PRESETS[0];
    const angleDeg = background.gradientAngle ?? preset.angle;
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    const halfW = bw / 2;
    const halfH = bh / 2;
    const cx = bx + halfW;
    const cy = by + halfH;
    const dist = Math.hypot(halfW, halfH);
    const x0 = cx - Math.cos(rad) * dist;
    const y0 = cy - Math.sin(rad) * dist;
    const x1 = cx + Math.cos(rad) * dist;
    const y1 = cy + Math.sin(rad) * dist;

    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const stop of preset.stops) {
      grad.addColorStop(stop.offset, stop.color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(bx, by, bw, bh);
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
  if (rawW <= 0 || rawH <= 0) return;

  const snap = shouldSnap1to1Draw(dx, dy, dw, dh, rawW, rawH);
  const prevSmooth = ctx.imageSmoothingEnabled;
  const prevQuality = ctx.imageSmoothingQuality;

  if (snap.snapped) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(video, 0, 0, rawW, rawH, snap.dx, snap.dy, snap.dw, snap.dh);
  } else {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(video, 0, 0, rawW, rawH, dx, dy, dw, dh);
  }

  ctx.imageSmoothingEnabled = prevSmooth;
  ctx.imageSmoothingQuality = prevQuality;
}

export function mapNormalizedVideoPointToCanvas(
  nx: number,
  ny: number,
  layout: CardLayout
): { x: number; y: number } {
  return {
    x: layout.drawX + nx * layout.drawW,
    y: layout.drawY + ny * layout.drawH,
  };
}

export function computeTimedFade(
  startTime: number,
  endTime: number,
  transitionDuration: number | undefined,
  time: number
): number {
  if (time < startTime || time > endTime) return 0;
  const dur = Math.max(0.05, endTime - startTime);
  const fade = Math.min(transitionDuration ?? 0.25, dur * 0.45);
  if (fade <= 0.01) return 1;
  if (time < startTime + fade) {
    return Math.max(0, Math.min(1, (time - startTime) / fade));
  }
  if (time > endTime - fade) {
    return Math.max(0, Math.min(1, (endTime - time) / fade));
  }
  return 1;
}

function computeOverlayFade(seg: OverlayEffectSegment, time: number): number {
  return computeTimedFade(seg.startTime, seg.endTime, seg.transitionDuration, time);
}

export interface ZoomTransitionState {
  scaleMultiplier: number;
  offsetX: number;
  offsetY: number;
  rotateX: number;
  rotateY: number;
  rotateZ: number;
  perspective: number;
  opacity: number;
  blurPx: number;
}

const NEUTRAL_TRANSITION: ZoomTransitionState = {
  scaleMultiplier: 1,
  offsetX: 0,
  offsetY: 0,
  rotateX: 0,
  rotateY: 0,
  rotateZ: 0,
  perspective: 0,
  opacity: 1,
  blurPx: 0,
};

function easeInOutQuad(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function evaluateTransitionEffect(
  type: ZoomTransitionType,
  direction: 'in' | 'out',
  intensity: number // 0 = settled, 1 = peak at boundary
): ZoomTransitionState {
  if (type === 'none' || intensity <= 0.002) return NEUTRAL_TRANSITION;
  const u = easeInOutQuad(intensity);

  switch (type) {
    case 'zoom-in-punch': {
      const scaleMultiplier = direction === 'in' ? 1 - 0.28 * u : 1 + 0.38 * u;
      return {
        ...NEUTRAL_TRANSITION,
        scaleMultiplier,
        opacity: Math.max(0, 1 - Math.pow(u, 1.1)),
        blurPx: u * 4,
      };
    }
    case 'zoom-out-reveal': {
      const scaleMultiplier = direction === 'in' ? 1 + 0.52 * u : 1 - 0.24 * u;
      return {
        ...NEUTRAL_TRANSITION,
        scaleMultiplier,
        opacity: Math.max(0, 1 - Math.pow(u, 1.1)),
        blurPx: u * 3.5,
      };
    }
    case 'zoom-whip-pan': {
      const slideDir = direction === 'in' ? 1 : -1;
      return {
        ...NEUTRAL_TRANSITION,
        scaleMultiplier: 1 + 0.24 * u,
        offsetX: slideDir * 0.34 * u,
        opacity: Math.max(0, 1 - Math.pow(u, 1.25)),
        blurPx: u * 14,
      };
    }
    case 'zoom-tilt-spin': {
      const dir = direction === 'in' ? 1 : -1;
      return {
        ...NEUTRAL_TRANSITION,
        scaleMultiplier: 1 + 0.3 * u,
        rotateX: 7 * u,
        rotateY: dir * 20 * u,
        rotateZ: dir * 6.5 * u,
        perspective: 0.72,
        opacity: Math.max(0, 1 - Math.pow(u, 1.15)),
        blurPx: u * 4,
      };
    }
    case 'zoom-portal-blur': {
      return {
        ...NEUTRAL_TRANSITION,
        scaleMultiplier: 1 + 0.46 * u,
        opacity: Math.max(0, 1 - Math.pow(u, 1.1)),
        blurPx: u * 22,
      };
    }
    default:
      return NEUTRAL_TRANSITION;
  }
}

export function computeZoomTransitionAtTime(
  currentTime: number,
  clipSegments?: VideoClipSegment[]
): ZoomTransitionState {
  if (!clipSegments || clipSegments.length === 0) return NEUTRAL_TRANSITION;
  const spans = buildEditedClipSpans(clipSegments);
  if (spans.length === 0) return NEUTRAL_TRANSITION;

  const first = spans[0];
  const last = spans[spans.length - 1];
  const totalDur = getEditedDuration(clipSegments, last.editedEnd);

  // 1. Cut seams between adjacent clips (stored on rightClip.transitionIn)
  for (let i = 1; i < spans.length; i++) {
    const nextSpan = spans[i];
    const seamConfig = nextSpan.clip.transitionIn;
    if (!seamConfig || seamConfig.type === 'none') continue;

    const bounds = getClipTransitionBounds(
      clipSegments,
      nextSpan.clip.id,
      'in',
      seamConfig.duration
    );
    const halfDur = Math.max(0.05, bounds.effectiveDuration * 0.5);
    const seamTime = bounds.anchorTime;

    if (currentTime >= seamTime - halfDur && currentTime <= seamTime) {
      const intensity = (currentTime - (seamTime - halfDur)) / halfDur;
      return evaluateTransitionEffect(seamConfig.type, 'out', intensity);
    }
    if (currentTime > seamTime && currentTime <= seamTime + halfDur) {
      const intensity = 1 - (currentTime - seamTime) / halfDur;
      return evaluateTransitionEffect(seamConfig.type, 'in', intensity);
    }
  }

  // 2. Opening transition at video start (clip 0 transitionIn)
  const intro = first.clip.transitionIn;
  if (intro && intro.type !== 'none') {
    const bounds = getClipTransitionBounds(
      clipSegments,
      first.clip.id,
      'in',
      intro.duration
    );
    const introDur = Math.max(0.1, bounds.effectiveDuration);
    if (currentTime >= 0 && currentTime <= introDur) {
      const intensity = 1 - currentTime / introDur;
      return evaluateTransitionEffect(intro.type, 'in', intensity);
    }
  }

  // 3. Closing transition at video end (last clip transitionOut)
  const outro = last.clip.transitionOut;
  if (outro && outro.type !== 'none') {
    const bounds = getClipTransitionBounds(
      clipSegments,
      last.clip.id,
      'out',
      outro.duration
    );
    const outroDur = Math.max(0.1, bounds.effectiveDuration);
    const outroStart = totalDur - outroDur;
    if (currentTime >= outroStart && currentTime <= totalDur + 0.01) {
      const intensity = Math.max(0, Math.min(1, (currentTime - outroStart) / outroDur));
      return evaluateTransitionEffect(outro.type, 'out', intensity);
    }
  }

  return NEUTRAL_TRANSITION;
}

let textMeasureScratchCtx: CanvasRenderingContext2D | null | undefined;

function getTextMeasureScratchCtx(): CanvasRenderingContext2D | null {
  if (textMeasureScratchCtx !== undefined) return textMeasureScratchCtx;
  if (typeof document === 'undefined') {
    textMeasureScratchCtx = null;
    return null;
  }
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  textMeasureScratchCtx = c.getContext('2d');
  return textMeasureScratchCtx;
}

export interface FloatingTextCalloutMetrics {
  cx: number;
  cy: number;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number;
  padX: number;
  padY: number;
  lineH: number;
  radius: number;
  lines: string[];
}

export function computeFloatingTextCalloutMetrics(
  callout: CalloutLayer,
  canvasWidth: number,
  canvasHeight: number,
  scaleToRef: number,
  explicitCtx?: CanvasRenderingContext2D | null
): FloatingTextCalloutMetrics {
  const cx = callout.x * canvasWidth;
  const cy = callout.y * canvasHeight;
  const text = (callout.text || 'النص').trim();
  const lines = text.split(/\r?\n/);
  const fontSize = Math.max(12, (callout.fontSize ?? 28) * scaleToRef);
  const measureCtx = explicitCtx || getTextMeasureScratchCtx();

  let maxLineW = 24;
  if (measureCtx) {
    measureCtx.save();
    measureCtx.font = `700 ${fontSize}px "Tajawal", "Inter", system-ui, sans-serif`;
    maxLineW = Math.max(24, ...lines.map((line) => measureCtx.measureText(line).width));
    measureCtx.restore();
  } else {
    const maxChars = Math.max(1, ...lines.map((l) => l.length));
    maxLineW = Math.max(24, maxChars * fontSize * 0.52);
  }

  const padX = fontSize * 0.72;
  const padY = fontSize * 0.42;
  const lineH = fontSize * 1.28;
  const w = maxLineW + padX * 2;
  const h = lines.length * lineH + padY * 2;
  const radius = Math.min(w / 2, h / 2, Math.max(0, (callout.borderRadius ?? 12) * scaleToRef));

  return {
    cx,
    cy,
    x: cx - w / 2,
    y: cy - h / 2,
    w,
    h,
    fontSize,
    padX,
    padY,
    lineH,
    radius,
    lines,
  };
}

export function computeCalloutBoundsInCard(
  callout: CalloutLayer,
  drawX: number,
  drawY: number,
  drawW: number,
  drawH: number,
  scaleToRef: number
): OverlayRect {
  const cx = drawX + callout.x * drawW;
  const cy = drawY + callout.y * drawH;
  if (callout.kind === 'box') {
    const w = Math.max(12, callout.width * drawW);
    const h = Math.max(12, callout.height * drawH);
    return { cx, cy, x: cx - w / 2, y: cy - h / 2, w, h };
  }
  if (callout.kind === 'arrow') {
    const tx = drawX + (callout.targetX ?? Math.min(0.95, callout.x + 0.14)) * drawW;
    const ty = drawY + (callout.targetY ?? Math.max(0.05, callout.y - 0.1)) * drawH;
    const minX = Math.min(cx, tx);
    const maxX = Math.max(cx, tx);
    const minY = Math.min(cy, ty);
    const maxY = Math.max(cy, ty);
    return {
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      x: minX,
      y: minY,
      w: Math.max(16, maxX - minX),
      h: Math.max(16, maxY - minY),
    };
  }
  const m = computeFloatingTextCalloutMetrics(callout, drawW, drawH, scaleToRef);
  return {
    cx,
    cy,
    x: cx - m.w / 2,
    y: cy - m.h / 2,
    w: m.w,
    h: m.h,
  };
}

function drawFloatingTextCalloutsOnCanvas(opts: {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  canvasHeight: number;
  currentTime: number;
  scaleToRef: number;
  calloutLayers?: CalloutLayer[];
}) {
  const { ctx, canvasWidth, canvasHeight, currentTime, scaleToRef, calloutLayers } = opts;
  if (!calloutLayers || calloutLayers.length === 0) return;

  for (const callout of calloutLayers) {
    if (callout.kind !== 'text') continue;
    const fade = computeTimedFade(
      callout.startTime,
      callout.endTime,
      callout.transitionDuration,
      currentTime
    );
    if (fade <= 0.01) continue;

    const animScale = 0.92 + 0.08 * fade;
    const m = computeFloatingTextCalloutMetrics(
      callout,
      canvasWidth,
      canvasHeight,
      scaleToRef,
      ctx
    );
    const bgAlpha = Math.max(0, Math.min(1, callout.bgOpacity ?? 0.88));

    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(m.cx, m.cy);
    ctx.scale(animScale, animScale);
    ctx.translate(-m.cx, -m.cy);

    if (bgAlpha > 0.01) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
      ctx.shadowBlur = Math.max(3, 14 * scaleToRef);
      ctx.shadowOffsetY = Math.max(1, 4 * scaleToRef);
      drawRoundedRectPath(ctx, m.x, m.y, m.w, m.h, m.radius);
      ctx.fillStyle = callout.bgColor || '#111827';
      ctx.globalAlpha = fade * bgAlpha;
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(
        ctx,
        m.x + 0.5,
        m.y + 0.5,
        Math.max(1, m.w - 1),
        Math.max(1, m.h - 1),
        m.radius
      );
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = Math.max(1, scaleToRef);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    if (bgAlpha <= 0.05) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
      ctx.shadowBlur = Math.max(2, 8 * scaleToRef);
      ctx.shadowOffsetY = Math.max(1, 2 * scaleToRef);
    }
    ctx.font = `700 ${m.fontSize}px "Tajawal", "Inter", system-ui, sans-serif`;
    ctx.fillStyle = callout.color || '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const firstLineY = m.y + m.padY + m.lineH * 0.5;
    m.lines.forEach((line, idx) => {
      ctx.fillText(line, m.cx, firstLineY + idx * m.lineH + m.fontSize * 0.04);
    });
    ctx.restore();

    ctx.restore();
  }
}

function drawCalloutLayersOnCanvas(opts: {
  ctx: CanvasRenderingContext2D;
  layout: CardLayout;
  scaleToRef: number;
  currentTime: number;
  calloutLayers?: CalloutLayer[];
}) {
  const { ctx, layout, scaleToRef, currentTime, calloutLayers } = opts;
  if (!calloutLayers || calloutLayers.length === 0) return;

  for (const callout of calloutLayers) {
    if (callout.kind === 'text') continue;
    const fade = computeTimedFade(
      callout.startTime,
      callout.endTime,
      callout.transitionDuration,
      currentTime
    );
    if (fade <= 0.01) continue;

    const animScale = 0.92 + 0.08 * fade;
    const cx = layout.drawX + callout.x * layout.drawW;
    const cy = layout.drawY + callout.y * layout.drawH;

    ctx.save();
    ctx.globalAlpha = fade;

    if (callout.kind === 'box') {
      const w = Math.max(12, callout.width * layout.drawW);
      const h = Math.max(12, callout.height * layout.drawH);
      const radius = Math.min(w / 2, h / 2, Math.max(0, (callout.borderRadius ?? 12) * scaleToRef));
      const strokeW = Math.max(1.5, (callout.strokeWidth ?? 4) * scaleToRef);
      const bgAlpha = Math.max(0, Math.min(0.85, callout.bgOpacity ?? 0.14));

      ctx.translate(cx, cy);
      ctx.scale(animScale, animScale);
      ctx.translate(-cx, -cy);

      const x = cx - w / 2;
      const y = cy - h / 2;

      if (bgAlpha > 0.005) {
        ctx.save();
        drawRoundedRectPath(ctx, x, y, w, h, radius);
        ctx.fillStyle = callout.bgColor || callout.color;
        ctx.globalAlpha = fade * bgAlpha;
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
      ctx.shadowBlur = Math.max(2, 10 * scaleToRef);
      ctx.shadowOffsetY = Math.max(1, 3 * scaleToRef);
      drawRoundedRectPath(ctx, x, y, w, h, radius);
      ctx.strokeStyle = callout.color || '#EF4444';
      ctx.lineWidth = strokeW;
      ctx.stroke();
      ctx.restore();

      const labelText = callout.text?.trim();
      if (labelText) {
        const fontSize = Math.max(11, Math.min(26, (callout.fontSize ?? 20) * 0.78) * scaleToRef);
        ctx.font = `700 ${fontSize}px "Tajawal", "Inter", system-ui, sans-serif`;
        const textWidth = ctx.measureText(labelText).width;
        const padX = fontSize * 0.55;
        const pillH = fontSize * 1.55;
        const pillW = textWidth + padX * 2;
        const pillX = x;
        const pillY = Math.max(layout.videoY + 4, y - pillH - 6 * scaleToRef);
        ctx.save();
        drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, Math.min(pillH / 2, 8 * scaleToRef));
        ctx.fillStyle = callout.color || '#EF4444';
        ctx.fill();
        ctx.fillStyle = '#0B0D12';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelText, pillX + pillW / 2, pillY + pillH / 2 + fontSize * 0.04);
        ctx.restore();
      }
    } else if (callout.kind === 'arrow') {
      const tx = layout.drawX + (callout.targetX ?? Math.min(0.95, callout.x + 0.14)) * layout.drawW;
      const ty = layout.drawY + (callout.targetY ?? Math.max(0.05, callout.y - 0.1)) * layout.drawH;
      const midX = (cx + tx) / 2;
      const midY = (cy + ty) / 2;

      ctx.translate(midX, midY);
      ctx.scale(animScale, animScale);
      ctx.translate(-midX, -midY);

      const dx = tx - cx;
      const dy = ty - cy;
      const len = Math.max(4, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);
      const strokeW = Math.max(2, (callout.strokeWidth ?? 5) * scaleToRef);
      const headLen = Math.min(len * 0.55, Math.max(strokeW * 3.1, 18 * scaleToRef));
      const headHalfW = headLen * 0.54;
      const lineEndX = tx - Math.cos(angle) * (headLen * 0.72);
      const lineEndY = ty - Math.sin(angle) * (headLen * 0.72);

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
      ctx.shadowBlur = Math.max(2, 10 * scaleToRef);
      ctx.shadowOffsetY = Math.max(1, 3 * scaleToRef);

      ctx.strokeStyle = callout.color || '#EF4444';
      ctx.fillStyle = callout.color || '#EF4444';
      ctx.lineWidth = strokeW;
      ctx.lineCap = 'round';

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(lineEndX, lineEndY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(
        tx - Math.cos(angle) * headLen + Math.sin(angle) * headHalfW,
        ty - Math.sin(angle) * headLen - Math.cos(angle) * headHalfW
      );
      ctx.lineTo(
        tx - Math.cos(angle) * headLen - Math.sin(angle) * headHalfW,
        ty - Math.sin(angle) * headLen + Math.cos(angle) * headHalfW
      );
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const labelText = callout.text?.trim();
      if (labelText) {
        const fontSize = Math.max(11, (callout.fontSize ?? 22) * scaleToRef);
        ctx.font = `700 ${fontSize}px "Tajawal", "Inter", system-ui, sans-serif`;
        const textWidth = ctx.measureText(labelText).width;
        const padX = fontSize * 0.6;
        const boxW = textWidth + padX * 2;
        const boxH = fontSize * 1.65;
        const boxR = Math.min(boxH / 2, Math.max(4, (callout.borderRadius ?? 10) * scaleToRef));
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
        ctx.shadowBlur = Math.max(2, 10 * scaleToRef);
        ctx.shadowOffsetY = Math.max(1, 3 * scaleToRef);
        drawRoundedRectPath(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, boxR);
        ctx.fillStyle = callout.bgColor || '#0F172A';
        ctx.globalAlpha = fade * (callout.bgOpacity ?? 0.9);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelText, cx, cy + fontSize * 0.04);
        ctx.restore();
      }
    } else {
      // 'text'
      const text = (callout.text || 'نص توضيحي').trim();
      const lines = text.split(/\r?\n/);
      const fontSize = Math.max(12, (callout.fontSize ?? 28) * scaleToRef);
      ctx.font = `700 ${fontSize}px "Tajawal", "Inter", system-ui, sans-serif`;

      const maxLineW = Math.max(24, ...lines.map((line) => ctx.measureText(line).width));
      const padX = fontSize * 0.72;
      const padY = fontSize * 0.42;
      const lineH = fontSize * 1.28;
      const boxW = maxLineW + padX * 2;
      const boxH = lines.length * lineH + padY * 2;
      const boxX = cx - boxW / 2;
      const boxY = cy - boxH / 2;
      const radius = Math.min(boxW / 2, boxH / 2, Math.max(0, (callout.borderRadius ?? 12) * scaleToRef));
      const bgAlpha = Math.max(0, Math.min(1, callout.bgOpacity ?? 0.88));

      ctx.translate(cx, cy);
      ctx.scale(animScale, animScale);
      ctx.translate(-cx, -cy);

      if (bgAlpha > 0.01) {
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
        ctx.shadowBlur = Math.max(3, 14 * scaleToRef);
        ctx.shadowOffsetY = Math.max(1, 4 * scaleToRef);
        drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, radius);
        ctx.fillStyle = callout.bgColor || '#111827';
        ctx.globalAlpha = fade * bgAlpha;
        ctx.fill();
        ctx.restore();

        ctx.save();
        drawRoundedRectPath(ctx, boxX + 0.5, boxY + 0.5, Math.max(1, boxW - 1), Math.max(1, boxH - 1), radius);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = Math.max(1, scaleToRef);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      if (bgAlpha <= 0.05) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
        ctx.shadowBlur = Math.max(2, 8 * scaleToRef);
        ctx.shadowOffsetY = Math.max(1, 2 * scaleToRef);
      }
      ctx.fillStyle = callout.color || '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const firstLineY = boxY + padY + lineH * 0.5;
      lines.forEach((line, idx) => {
        ctx.fillText(line, cx, firstLineY + idx * lineH + fontSize * 0.04);
      });
      ctx.restore();
    }

    ctx.restore();
  }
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
  calloutLayers?: CalloutLayer[];
  showFocusGuide?: boolean;
  selectedSegment?: ZoomSegment | null;
  showCustomCursorArrow?: boolean;
  is3DTexture?: boolean;
  spotlightBgDimAlpha?: number;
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
    calloutLayers,
    showFocusGuide,
    selectedSegment,
    showCustomCursorArrow = true,
    is3DTexture,
    spotlightBgDimAlpha = 0,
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
  const bgBounds = {
    x: Math.min(0, layout.cardX),
    y: Math.min(0, layout.cardY),
    w: Math.max(canvasWidth, layout.cardX + layout.cardW) - Math.min(0, layout.cardX),
    h: Math.max(canvasHeight, layout.cardY + layout.cardH) - Math.min(0, layout.cardY),
  };
  if (is3DTexture) {
    ctx.save();
    drawStudioBackgroundLayer(ctx, canvasWidth, canvasHeight, background, bgImageElement, bgBounds);
    if (spotlightBgDimAlpha > 0.005) {
      ctx.fillStyle = `rgba(4, 6, 12, ${spotlightBgDimAlpha.toFixed(3)})`;
      ctx.fillRect(bgBounds.x, bgBounds.y, bgBounds.w, bgBounds.h);
    }
    ctx.restore();
  }
  if (isWindowShrunk) {
    if (background.type === 'image') {
      ctx.save();
      const frostPx = Math.max(8, Math.round(18 * scaleToRef));
      ctx.filter = `blur(${frostPx}px)`;
      drawStudioBackgroundLayer(ctx, canvasWidth, canvasHeight, background, bgImageElement, bgBounds);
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

  const innerScaleRatio = Math.min(
    winW / Math.max(1, layout.cardW),
    winH / Math.max(1, layout.cardH)
  );
  const innerWinRadius =
    isWindowShrunk && cornerRadius > 0
      ? Math.min(
          cornerRadius * Math.max(0.45, Math.min(1, innerScaleRatio)),
          winW * 0.22,
          winH * 0.22
        )
      : 0;

  if (isWindowShrunk) {
    // Drop shadow behind the floating window (window bar + video together)
    ctx.save();
    drawRoundedRectPath(ctx, winX, winY, winW, winH, innerWinRadius);
    if (frame.shadowIntensity > 0) {
      const innerMaxOffset = 18 * frame.shadowIntensity * scaleToRef;
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.42 * frame.shadowIntensity).toFixed(2)})`;
      ctx.shadowBlur = Math.round(36 * frame.shadowIntensity * scaleToRef);
      ctx.shadowOffsetX = Math.round((frame.shadowOffsetX ?? 0) * innerMaxOffset);
      ctx.shadowOffsetY = Math.round((frame.shadowOffsetY ?? 0.5) * innerMaxOffset);
    }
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
        .filter((seg) => seg.kind === 'blur' && seg.intensity > 0.05)
        .map((seg) => ({ seg, fade: computeOverlayFade(seg, currentTime) }))
        .filter((item) => item.fade > 0.01);

      for (const { seg, fade } of activeBlurs) {
        const effectiveIntensity = Math.max(0, Math.min(50, seg.intensity)) * fade;
        if (effectiveIntensity <= 0.05) continue;

        const blurredBuffer = buildBlurredVideoBuffer(video, layout, effectiveIntensity);
        if (!blurredBuffer) continue;

        const scratch = getScratchOverlayCanvas(layout.videoW, layout.videoH);
        const oCtx = scratch ? getCrisp2DContext(scratch) : null;
        if (!scratch || !oCtx) continue;

        const rect = computeOverlayRectInCard(
          seg,
          layout.drawX,
          layout.drawY,
          layout.drawW,
          layout.drawH
        );
        const shapeRadius = seg.borderRadius * scaleToRef;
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

        oCtx.save();
        oCtx.clearRect(0, 0, scratch.width, scratch.height);
        oCtx.imageSmoothingEnabled = true;
        oCtx.imageSmoothingQuality = 'high';
        oCtx.drawImage(blurredBuffer, 0, 0, scratch.width, scratch.height);

        if (seg.blurTarget === 'outside') {
          oCtx.globalCompositeOperation = 'destination-out';
          const drawRect = insetOverlayRect(localRect, effectiveFeather * 0.6);
          const radiusScale = drawRect.w / Math.max(1, localRect.w);
          if (effectiveFeather > 0.5) {
            oCtx.filter = `blur(${effectiveFeather.toFixed(1)}px)`;
          }
          traceOverlayShapePath(oCtx, drawRect, seg.shape, shapeRadius * radiusScale);
          oCtx.fillStyle = '#000';
          oCtx.fill();
        } else {
          oCtx.globalCompositeOperation = 'destination-in';
          const drawRect =
            effectiveFeather > 0.5
              ? insetOverlayRect(localRect, effectiveFeather * 0.45)
              : localRect;
          const radiusScale = drawRect.w / Math.max(1, localRect.w);
          if (effectiveFeather > 0.5) {
            oCtx.filter = `blur(${effectiveFeather.toFixed(1)}px)`;
          }
          traceOverlayShapePath(oCtx, drawRect, seg.shape, shapeRadius * radiusScale);
          oCtx.fillStyle = '#000';
          oCtx.fill();
        }
        oCtx.restore();

        ctx.save();
        ctx.globalAlpha = fade;
        ctx.drawImage(scratch, layout.videoX, layout.videoY, layout.videoW, layout.videoH);
        ctx.restore();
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
      const mapped = mapNormalizedVideoPointToCanvas(cursorPos.x, cursorPos.y, layout);
      const cx = mapped.x;
      const cy = mapped.y;
      const effectiveZoom = layout.drawW / Math.max(1, layout.videoW);

      drawCursorEffectsOnCanvas({
        ctx,
        cx,
        cy,
        scaleToRef,
        cursor,
        rippleProgress: camera.rippleProgress,
        alpha: cursorAlpha,
        zoomScale: effectiveZoom,
      });

      if (showCustomCursorArrow && cursor.cursorStyle && cursor.cursorStyle !== 'system') {
        drawCustomCursorOnCanvas(
          ctx,
          cx,
          cy,
          cursor.cursorStyle,
          cursor.cursorSize || 2.0,
          scaleToRef,
          cursorAlpha,
          cursorPos.shape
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
      const oCtx = scratch ? getCrisp2DContext(scratch) : null;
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

  // Annotations & Callouts (Text labels, Arrows, Highlight Boxes)
  drawCalloutLayersOnCanvas({
    ctx,
    layout,
    scaleToRef,
    currentTime,
    calloutLayers,
  });

  // Interactive Focus Picker Reticle (Preview only, never shown during export)
  if (showFocusGuide && selectedSegment) {
    const mappedFocus = mapNormalizedVideoPointToCanvas(
      selectedSegment.focusX,
      selectedSegment.focusY,
      layout
    );
    const gx = mappedFocus.x;
    const gy = mappedFocus.y;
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

function traceMediaShapeSubpath(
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

export function drawMediaOverlaysOnCanvas(opts: {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  canvasHeight: number;
  currentTime: number;
  scaleToRef: number;
  mediaOverlays?: MediaOverlayLayer[];
  mediaOverlayDrawables?: Record<string, HTMLImageElement | HTMLVideoElement | null>;
}) {
  const {
    ctx,
    canvasWidth,
    canvasHeight,
    currentTime,
    scaleToRef,
    mediaOverlays,
    mediaOverlayDrawables,
  } = opts;

  if (!mediaOverlays || mediaOverlays.length === 0 || !mediaOverlayDrawables) return;

  for (const layer of mediaOverlays) {
    if (!layer.visible) continue;
    if (layer.alwaysVisible === false) {
      const start = layer.startTime ?? 0;
      const end = layer.endTime ?? Number.POSITIVE_INFINITY;
      if (currentTime < start || currentTime > end) continue;
    }

    const drawable = mediaOverlayDrawables[layer.id];
    if (!drawable) continue;

    let srcW = 0;
    let srcH = 0;
    if (drawable instanceof HTMLImageElement) {
      if (!drawable.complete || drawable.naturalWidth <= 0) continue;
      srcW = drawable.naturalWidth;
      srcH = drawable.naturalHeight;
    } else {
      if (drawable.readyState < 2 || drawable.videoWidth <= 0) continue;
      srcW = drawable.videoWidth;
      srcH = drawable.videoHeight;
    }

    const rect = computeMediaOverlayRect(layer, canvasWidth, canvasHeight);
    const cornerRadius = Math.min(
      rect.w * 0.5,
      rect.h * 0.5,
      Math.max(0, (layer.borderRadius ?? 20) * scaleToRef)
    );
    const opacity = Math.max(0.05, Math.min(1, layer.opacity ?? 1));
    const shadow = Math.max(0, Math.min(1, layer.shadowIntensity ?? 0));
    const borderPx = Math.max(0, (layer.borderWidth ?? 0) * scaleToRef);

    ctx.save();
    ctx.globalAlpha = opacity;

    const isTransparentLogoMode = layer.kind === 'image' && borderPx <= 0.25;

    // 1. Drop shadow behind shape (when solid/video/bordered)
    if (shadow > 0.01 && !isTransparentLogoMode) {
      ctx.save();
      traceMediaShapeSubpath(ctx, rect, layer.shape, cornerRadius);
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.52 * shadow).toFixed(2)})`;
      ctx.shadowBlur = Math.round(32 * shadow * scaleToRef);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.round(10 * shadow * scaleToRef);
      ctx.fillStyle = '#0B0E14';
      ctx.fill();
      ctx.restore();
    }

    // 2. Clipped media draw with object-fit: cover & optional horizontal mirror
    ctx.save();
    if (shadow > 0.01 && isTransparentLogoMode) {
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.5 * shadow).toFixed(2)})`;
      ctx.shadowBlur = Math.round(24 * shadow * scaleToRef);
      ctx.shadowOffsetY = Math.round(8 * shadow * scaleToRef);
    }
    traceMediaShapeSubpath(ctx, rect, layer.shape, cornerRadius);
    ctx.clip();

    const coverScale = Math.max(rect.w / srcW, rect.h / srcH);
    const drawW = srcW * coverScale;
    const drawH = srcH * coverScale;
    const drawX = rect.cx - drawW / 2;
    const drawY = rect.cy - drawH / 2;

    if (layer.mirror) {
      ctx.translate(rect.cx, 0);
      ctx.scale(-1, 1);
      ctx.translate(-rect.cx, 0);
    }
    ctx.drawImage(drawable, drawX, drawY, drawW, drawH);
    ctx.restore();

    // 3. Optional border stroke
    if (borderPx > 0.25) {
      ctx.save();
      traceMediaShapeSubpath(ctx, rect, layer.shape, cornerRadius);
      ctx.lineWidth = borderPx;
      ctx.strokeStyle = layer.borderColor || '#FFFFFF';
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }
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
    clipSegments,
    overlaySegments,
    calloutLayers,
    background,
    frame,
    cursor,
    cursorTrack,
    bgImageElement,
    mediaOverlays,
    mediaOverlayDrawables,
    showFocusGuide,
    selectedSegment,
    showCustomCursorArrow = true,
  } = params;

  const resolvedCursorTime = cursorTime ?? currentTime;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  // 1. Background Layer
  drawStudioBackgroundLayer(ctx, canvasWidth, canvasHeight, background, bgImageElement);

  // For vertical/narrow/square/non-16:9 aspect ratios, extend active Spotlight dimming across
  // the entire canvas background so bright or colored backgrounds never distract from focus.
  const isWidescreen16x9 =
    frame.aspectRatio === '16:9' ||
    (frame.aspectRatio === 'auto' &&
      Math.abs(canvasWidth / Math.max(1, canvasHeight) - 16 / 9) < 0.08);
  let spotlightBgDimAlpha = 0;
  if (!isWidescreen16x9 && overlaySegments && overlaySegments.length > 0) {
    for (const seg of overlaySegments) {
      if (seg.kind !== 'spotlight') continue;
      const fade = computeOverlayFade(seg, currentTime);
      if (fade > 0.01) {
        const a = Math.max(0.1, Math.min(0.95, seg.intensity)) * fade;
        if (a > spotlightBgDimAlpha) spotlightBgDimAlpha = a;
      }
    }
  }
  if (spotlightBgDimAlpha > 0.005) {
    ctx.save();
    ctx.fillStyle = `rgba(4, 6, 12, ${spotlightBgDimAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  }

  // 2. Camera State, Zoom Transitions & Card Layout
  const baseCamera = computeCameraStateAtTime(
    currentTime,
    zoomSegments,
    cursorTrack,
    resolvedCursorTime,
    cursor.clickEffectSpeed ?? 1
  );
  const transition = computeZoomTransitionAtTime(currentTime, clipSegments);
  const camera: CameraState = {
    ...baseCamera,
    cardScale: baseCamera.cardScale * transition.scaleMultiplier,
    cardOffsetX: baseCamera.cardOffsetX + transition.offsetX,
    cardOffsetY: baseCamera.cardOffsetY + transition.offsetY,
    rotateX: baseCamera.rotateX + transition.rotateX,
    rotateY: baseCamera.rotateY + transition.rotateY,
    rotateZ: baseCamera.rotateZ + transition.rotateZ,
    perspective: transition.perspective > 0 ? Math.max(baseCamera.perspective, transition.perspective) : baseCamera.perspective,
  };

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
    camera.cardOffsetY,
    followOptionsFromCamera(camera)
  );

  const scaleToRef = Math.min(canvasWidth, canvasHeight) / 1080;
  const cornerRadius = Math.max(0, frame.borderRadius * scaleToRef);
  const transOpacity = Math.max(0, Math.min(1, transition.opacity));
  const transBlurPx = Math.max(0, transition.blurPx * scaleToRef);
  const is3DActive =
    Math.abs(camera.rotateX) > 0.05 ||
    Math.abs(camera.rotateY) > 0.05 ||
    Math.abs(camera.rotateZ) > 0.05;

  if (is3DActive) {
    const maxTexEdge = getMax3DTextureEdge();
    const texRatio = Math.min(1, maxTexEdge / Math.max(1, layout.cardW, layout.cardH));
    const texW = Math.max(2, Math.round(layout.cardW * texRatio));
    const texH = Math.max(2, Math.round(layout.cardH * texRatio));
    const offscreen = getOffscreenCardCanvas(texW, texH);
    const offCtx = offscreen ? getCrisp2DContext(offscreen) : null;
    if (offscreen && offCtx) {
      offCtx.clearRect(0, 0, offscreen.width, offscreen.height);
      offCtx.save();
      offCtx.scale(texW / Math.max(1, layout.cardW), texH / Math.max(1, layout.cardH));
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
        calloutLayers,
        showFocusGuide,
        selectedSegment,
        showCustomCursorArrow,
        is3DTexture: true,
        spotlightBgDimAlpha,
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

      ctx.save();
      if (transOpacity < 0.998) {
        ctx.globalAlpha = transOpacity;
      }
      drawProjected3DShadow(
        ctx,
        params3D,
        frame.shadowIntensity,
        cornerRadius,
        scaleToRef,
        frame.shadowOffsetX ?? 0,
        frame.shadowOffsetY ?? 0.5,
        canvasWidth,
        canvasHeight
      );
      if (transBlurPx > 0.25) {
        ctx.filter = `blur(${transBlurPx.toFixed(1)}px)`;
      }
      const rendered = compositeCardIn3DPerspective(
        ctx,
        offscreen,
        canvasWidth,
        canvasHeight,
        params3D
      );
      ctx.restore();

      if (rendered) {
        drawFloatingTextCalloutsOnCanvas({
          ctx,
          canvasWidth,
          canvasHeight,
          currentTime,
          scaleToRef,
          calloutLayers,
        });
        drawMediaOverlaysOnCanvas({
          ctx,
          canvasWidth,
          canvasHeight,
          currentTime,
          scaleToRef,
          mediaOverlays,
          mediaOverlayDrawables,
        });
        ctx.restore();
        return;
      }
    }
  }

  // Standard flat 2D card render path — clip out the card interior so drop shadow
  // paints strictly outside the card, keeping the translucent white glass pure.
  if (frame.shadowIntensity > 0 && transOpacity > 0.02) {
    const maxOffset = 34 * frame.shadowIntensity * scaleToRef;
    const shadowX = Math.round((frame.shadowOffsetX ?? 0) * maxOffset);
    const shadowY = Math.round((frame.shadowOffsetY ?? 0.5) * maxOffset);
    const casterInset = Math.min(2, layout.cardW * 0.04, layout.cardH * 0.04);

    ctx.save();
    if (transOpacity < 0.998) {
      ctx.globalAlpha = transOpacity;
    }
    ctx.beginPath();
    ctx.rect(0, 0, canvasWidth, canvasHeight);
    traceRoundedRectSubpath(ctx, layout.cardX, layout.cardY, layout.cardW, layout.cardH, cornerRadius);
    ctx.clip('evenodd');

    ctx.fillStyle = '#000000';

    // Pass 1: Controlled outer ambient spread
    ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(0.88, 0.62 * frame.shadowIntensity).toFixed(2)})`;
    ctx.shadowBlur = Math.max(1, Math.round(52 * frame.shadowIntensity * scaleToRef));
    ctx.shadowOffsetX = shadowX;
    ctx.shadowOffsetY = shadowY;
    drawRoundedRectPath(
      ctx,
      layout.cardX + casterInset,
      layout.cardY + casterInset,
      Math.max(1, layout.cardW - casterInset * 2),
      Math.max(1, layout.cardH - casterInset * 2),
      Math.max(0, cornerRadius - casterInset)
    );
    ctx.fill();

    // Pass 2: Concentrated dark edge-hugging umbra around video card borders
    ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(0.95, 0.72 * frame.shadowIntensity).toFixed(2)})`;
    ctx.shadowBlur = Math.max(1, Math.round(16 * frame.shadowIntensity * scaleToRef));
    ctx.shadowOffsetX = Math.round(shadowX * 0.35);
    ctx.shadowOffsetY = Math.round(shadowY * 0.35);
    ctx.fill();

    ctx.restore();
  }

  if (transOpacity > 0.005) {
    const needsOffscreenTransition = transOpacity < 0.995 || transBlurPx > 0.25;
    if (needsOffscreenTransition) {
      const offscreen = getOffscreenCardCanvas(canvasWidth, canvasHeight);
      const offCtx = offscreen ? getCrisp2DContext(offscreen) : null;
      if (offscreen && offCtx) {
        offCtx.clearRect(0, 0, offscreen.width, offscreen.height);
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
          calloutLayers,
          showFocusGuide,
          selectedSegment,
          showCustomCursorArrow,
        });
        ctx.save();
        ctx.globalAlpha = transOpacity;
        if (transBlurPx > 0.25) {
          ctx.filter = `blur(${transBlurPx.toFixed(1)}px)`;
        }
        ctx.drawImage(offscreen, 0, 0, canvasWidth, canvasHeight);
        ctx.restore();
      } else {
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
          calloutLayers,
          showFocusGuide,
          selectedSegment,
          showCustomCursorArrow,
        });
      }
    } else {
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
        calloutLayers,
        showFocusGuide,
        selectedSegment,
        showCustomCursorArrow,
      });
    }
  }

  drawFloatingTextCalloutsOnCanvas({
    ctx,
    canvasWidth,
    canvasHeight,
    currentTime,
    scaleToRef,
    calloutLayers,
  });

  drawMediaOverlaysOnCanvas({
    ctx,
    canvasWidth,
    canvasHeight,
    currentTime,
    scaleToRef,
    mediaOverlays,
    mediaOverlayDrawables,
  });

  ctx.restore();
}
