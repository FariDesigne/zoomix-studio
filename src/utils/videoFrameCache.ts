let cachedSourceUrl: string | null = null;
let cachedCanvas: HTMLCanvasElement | null = null;

/**
 * Captures the currently decoded <video> frame into an offscreen canvas
 * so scrubbing/seeking never flashes a black frame while readyState drops or seeking is active.
 */
export function captureVideoFrameToCache(
  video: HTMLVideoElement | null,
  sourceUrl: string | null | undefined
): HTMLCanvasElement | null {
  if (
    typeof document === 'undefined' ||
    !video ||
    !sourceUrl ||
    video.readyState < 2 ||
    video.videoWidth <= 0 ||
    video.videoHeight <= 0
  ) {
    return null;
  }

  if (!cachedCanvas) {
    cachedCanvas = document.createElement('canvas');
  }

  // Cap preview cache at 1280px max edge for fast blitting while scrubbing
  const maxEdge = 1280;
  const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
  const targetW = Math.max(2, Math.round(video.videoWidth * scale));
  const targetH = Math.max(2, Math.round(video.videoHeight * scale));

  if (cachedCanvas.width !== targetW || cachedCanvas.height !== targetH) {
    cachedCanvas.width = targetW;
    cachedCanvas.height = targetH;
  }

  const ctx = cachedCanvas.getContext('2d');
  if (!ctx) return null;

  try {
    ctx.drawImage(video, 0, 0, targetW, targetH);
    cachedSourceUrl = sourceUrl;
    return cachedCanvas;
  } catch {
    return null;
  }
}

export function getCachedVideoFrame(sourceUrl: string | null | undefined): HTMLCanvasElement | null {
  if (!sourceUrl || cachedSourceUrl !== sourceUrl || !cachedCanvas) {
    return null;
  }
  if (cachedCanvas.width <= 0 || cachedCanvas.height <= 0) {
    return null;
  }
  return cachedCanvas;
}

export function clearCachedVideoFrame(sourceUrl?: string | null): void {
  if (!sourceUrl || cachedSourceUrl === sourceUrl) {
    cachedSourceUrl = null;
    if (cachedCanvas) {
      const ctx = cachedCanvas.getContext('2d');
      ctx?.clearRect(0, 0, cachedCanvas.width, cachedCanvas.height);
    }
  }
}
