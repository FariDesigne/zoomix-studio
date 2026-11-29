import { CursorPoint, ZoomSegment } from '../types/studio';

export interface MotionAnalysisResult {
  cursorTrack: CursorPoint[];
  suggestedZooms: ZoomSegment[];
}

/**
 * Analyzes frame-to-frame pixel changes in a recorded or uploaded video
 * to locate cursor movement and UI click hotspots automatically.
 */
export async function analyzeVideoCursorMotion(
  videoUrl: string,
  duration: number
): Promise<MotionAnalysisResult> {
  const safeDur = Math.max(0.5, duration);
  const sampleW = 128;
  const sampleH = 72;

  const video = document.createElement('video');
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error('Failed to load video for motion analysis'));
  });

  const canvas = document.createElement('canvas');
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { cursorTrack: [], suggestedZooms: [] };

  const totalSamples = Math.min(56, Math.max(12, Math.round(safeDur * 4)));
  const step = safeDur / totalSamples;

  let prevLuma: Float32Array | null = null;
  const rawPoints: CursorPoint[] = [];

  let smoothX = 0.5;
  let smoothY = 0.5;

  for (let i = 0; i <= totalSamples; i++) {
    const t = Math.min(safeDur - 0.02, i * step);
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked);
      video.currentTime = t;
      // Failsafe timeout in case seeked doesn't fire on identical timestamp
      window.setTimeout(() => {
        video.removeEventListener('seeked', onSeeked);
        resolve();
      }, 180);
    });

    ctx.drawImage(video, 0, 0, sampleW, sampleH);
    const img = ctx.getImageData(0, 0, sampleW, sampleH).data;
    const luma = new Float32Array(sampleW * sampleH);

    for (let p = 0; p < luma.length; p++) {
      const idx = p * 4;
      luma[p] = img[idx] * 0.299 + img[idx + 1] * 0.587 + img[idx + 2] * 0.114;
    }

    if (prevLuma) {
      let weightedX = 0;
      let weightedY = 0;
      let totalWeight = 0;
      let changedPixels = 0;

      for (let y = 0; y < sampleH; y++) {
        for (let x = 0; x < sampleW; x++) {
          const p = y * sampleW + x;
          const diff = Math.abs(luma[p] - prevLuma[p]);
          if (diff > 16) {
            changedPixels++;
            const w = diff * diff;
            weightedX += (x / sampleW) * w;
            weightedY += (y / sampleH) * w;
            totalWeight += w;
          }
        }
      }

      const changedRatio = changedPixels / luma.length;
      // Ignore full-screen scene cuts (>45% changed), lock onto localized cursor/button activity
      if (totalWeight > 0 && changedRatio > 0.0005 && changedRatio < 0.45) {
        const cx = Math.max(0.05, Math.min(0.95, weightedX / totalWeight));
        const cy = Math.max(0.05, Math.min(0.95, weightedY / totalWeight));
        smoothX = smoothX * 0.45 + cx * 0.55;
        smoothY = smoothY * 0.45 + cy * 0.55;

        const isBurstClick = changedRatio > 0.015 && changedRatio < 0.18;
        rawPoints.push({
          time: Number(t.toFixed(2)),
          x: Number(smoothX.toFixed(3)),
          y: Number(smoothY.toFixed(3)),
          isClick: isBurstClick,
        });
      } else if (rawPoints.length > 0) {
        // Hold last steady cursor position
        const last = rawPoints[rawPoints.length - 1];
        rawPoints.push({
          time: Number(t.toFixed(2)),
          x: last.x,
          y: last.y,
        });
      }
    }

    prevLuma = luma;
  }

  video.src = '';

  if (rawPoints.length === 0) {
    rawPoints.push({ time: 0, x: 0.5, y: 0.5 }, { time: safeDur, x: 0.5, y: 0.5 });
  }

  // Pick up to 3 well-spaced click/activity hotspots for smart zoom suggestions
  const clicks = rawPoints.filter((p) => p.isClick);
  const candidates = clicks.length > 0 ? clicks : rawPoints.filter((_, idx) => idx % Math.max(1, Math.floor(rawPoints.length / 3)) === 0);

  const suggestedZooms: ZoomSegment[] = [];
  let lastZoomEnd = -1;

  for (const pt of candidates) {
    if (suggestedZooms.length >= 3) break;
    if (pt.time < lastZoomEnd + 0.6) continue;
    const start = Math.max(0, pt.time - 0.35);
    const end = Math.min(safeDur, start + Math.min(2.6, Math.max(1.4, safeDur * 0.25)));
    if (end - start < 0.8) continue;

    suggestedZooms.push({
      id: `zoom-tracked-${Date.now()}-${suggestedZooms.length}`,
      startTime: Number(start.toFixed(2)),
      endTime: Number(end.toFixed(2)),
      scale: 1.85,
      focusX: pt.x,
      focusY: pt.y,
      transitionDuration: 0.55,
      easing: 'cubic',
      followCursor: true,
    });
    lastZoomEnd = end;
  }

  return { cursorTrack: rawPoints, suggestedZooms };
}
