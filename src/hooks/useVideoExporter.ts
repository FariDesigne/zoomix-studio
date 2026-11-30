import { useCallback, useMemo, useRef, useState } from 'react';
import {
  BackgroundConfig,
  CursorConfig,
  ExportCodecOption,
  FrameConfig,
  OverlayEffectSegment,
  VideoClipSegment,
  VideoSource,
  WhooshSoundType,
  ZoomSegment,
} from '../types/studio';
import { renderStudioFrame } from '../utils/canvasRenderer';
import { playClickSoundEffect } from '../utils/clickSound';
import { getOutputDimensions } from '../utils/presets';
import { renderSampleFrameToCanvas, SAMPLE_HEIGHT, SAMPLE_WIDTH } from '../utils/sampleGenerator';
import {
  buildEditedClipSpans,
  createInitialClipSegments,
  editedTimeToSourceTime,
  getEditedDuration,
} from '../utils/timelineClips';
import { playWhooshSoundEffect } from '../utils/whooshSound';

export interface ExportConfig {
  resolution: '720p' | '1080p' | 'source';
  fps: 30 | 60 | 120;
  codecId: string;
}

function drawTrialWatermark(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number
) {
  const text = 'Zoomix Studio';
  const fontSize = Math.max(14, Math.round(canvasWidth * 0.0165));
  const padX = Math.round(fontSize * 0.72);
  const padY = Math.round(fontSize * 0.42);
  const margin = Math.max(16, Math.round(canvasWidth * 0.02));

  ctx.save();
  ctx.font = `600 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const metrics = ctx.measureText(text);
  const boxW = metrics.width + padX * 2;
  const boxH = fontSize + padY * 2;
  const boxX = canvasWidth - margin - boxW;
  const boxY = canvasHeight - margin - boxH;
  const radius = Math.min(8, boxH / 2);

  // Subtle translucent frosted badge
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, radius);
  ctx.fillStyle = 'rgba(11, 13, 18, 0.42)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.stroke();

  ctx.fillStyle = 'rgba(241, 243, 248, 0.78)';
  ctx.fillText(text, boxX + padX, boxY + boxH / 2);
  ctx.restore();
}

export function getSupportedExportCodecs(): ExportCodecOption[] {
  const isSupported = (mime: string) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime);

  return [
    {
      id: 'webm-vp9',
      label: 'WebM · VP9 (High Quality)',
      mimeType: 'video/webm;codecs=vp9,opus',
      extension: 'webm',
      supported: isSupported('video/webm;codecs=vp9,opus') || isSupported('video/webm;codecs=vp9'),
    },
    {
      id: 'webm-vp8',
      label: 'WebM · VP8 (Universal)',
      mimeType: 'video/webm;codecs=vp8,opus',
      extension: 'webm',
      supported: isSupported('video/webm;codecs=vp8,opus') || isSupported('video/webm;codecs=vp8') || isSupported('video/webm'),
    },
    {
      id: 'mp4-h264',
      label: 'MP4 · H.264',
      mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      extension: 'mp4',
      supported:
        isSupported('video/mp4;codecs=avc1.42E01E,mp4a.40.2') || isSupported('video/mp4'),
    },
  ];
}

export function useVideoExporter() {
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [exportedUrl, setExportedUrl] = useState<string | null>(null);
  const [exportedFilename, setExportedFilename] = useState<string>('zoomix-studio-export.webm');
  const [exportError, setExportError] = useState<string | null>(null);

  const cancelFlagRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const rafRef = useRef<number | null>(null);

  const codecOptions = useMemo(() => getSupportedExportCodecs(), []);

  const resetExportResult = useCallback(() => {
    if (exportedUrl) {
      URL.revokeObjectURL(exportedUrl);
    }
    setExportedUrl(null);
    setExportError(null);
    setProgress(0);
    setRemainingSeconds(0);
  }, [exportedUrl]);

  const cancelExport = useCallback(() => {
    cancelFlagRef.current = true;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsExporting(false);
  }, []);

  const triggerDownload = useCallback((url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  const startExport = useCallback(
    async (params: {
      source: VideoSource;
      clipSegments?: VideoClipSegment[];
      zoomSegments: ZoomSegment[];
      overlaySegments?: OverlayEffectSegment[];
      background: BackgroundConfig;
      frame: FrameConfig;
      cursor: CursorConfig;
      bgImageElement: HTMLImageElement | null;
      config: ExportConfig;
      isPro: boolean;
    }) => {
      const {
        source,
        clipSegments,
        zoomSegments,
        overlaySegments = [],
        background,
        frame,
        cursor,
        bgImageElement,
        config,
        isPro,
      } = params;

      const effectiveClips =
        clipSegments && clipSegments.length > 0
          ? clipSegments
          : createInitialClipSegments(source.duration);
      const spans = buildEditedClipSpans(effectiveClips);

      const effectiveResolution = isPro ? config.resolution : '720p';
      const effectiveFps = isPro ? config.fps : 30;
      const rawDuration = getEditedDuration(effectiveClips, source.duration);
      const duration = isPro ? rawDuration : Math.min(rawDuration, 60);

      resetExportResult();
      cancelFlagRef.current = false;
      setIsExporting(true);
      setProgress(0);
      setRemainingSeconds(Math.ceil(duration));

      const chosenCodec =
        codecOptions.find((c) => c.id === config.codecId && c.supported) ||
        codecOptions.find((c) => c.supported) ||
        codecOptions[1];

      const { width: outW, height: outH } = getOutputDimensions(
        frame.aspectRatio,
        source.width,
        source.height,
        effectiveResolution
      );

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outW;
      exportCanvas.height = outH;
      const exportCtx = exportCanvas.getContext('2d');

      if (!exportCtx) {
        setExportError('Canvas 2D context unavailable');
        setIsExporting(false);
        return;
      }

      // Prepare source drawable (either isolated export <video> or virtual sample canvas)
      let exportVideo: HTMLVideoElement | null = null;
      let sampleCanvas: HTMLCanvasElement | null = null;
      const audioHolder: {
        ctx: AudioContext | null;
        dest: MediaStreamAudioDestinationNode | null;
      } = { ctx: null, dest: null };

      const stream = exportCanvas.captureStream(effectiveFps);

      const ensureExportAudio = () => {
        if (!audioHolder.ctx) {
          const ctx = new AudioContext();
          const dest = ctx.createMediaStreamDestination();
          dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
          audioHolder.ctx = ctx;
          audioHolder.dest = dest;
        }
        return audioHolder;
      };

      const hasWhooshSounds = zoomSegments.some(
        (seg) => seg.whooshSound && seg.whooshSound !== 'none'
      );

      try {
        if (source.origin === 'sample') {
          sampleCanvas = document.createElement('canvas');
          sampleCanvas.width = SAMPLE_WIDTH;
          sampleCanvas.height = SAMPLE_HEIGHT;
          if (cursor.clickSound || hasWhooshSounds) {
            ensureExportAudio();
          }
        } else {
          exportVideo = document.createElement('video');
          exportVideo.src = source.url;
          exportVideo.playsInline = true;
          exportVideo.crossOrigin = 'anonymous';
          exportVideo.preload = 'auto';

          await new Promise<void>((resolve, reject) => {
            if (!exportVideo) return reject(new Error('No video'));
            exportVideo.onloadeddata = () => resolve();
            exportVideo.onerror = () => reject(new Error('Failed to load video for export'));
          });

          // Route audio track cleanly into MediaRecorder stream without speaker echo
          if (source.hasAudio) {
            try {
              const { ctx: actx, dest: adest } = ensureExportAudio();
              if (actx && adest) {
                const mediaSource = actx.createMediaElementSource(exportVideo);
                mediaSource.connect(adest);
              }
            } catch {
              exportVideo.muted = true;
            }
          } else {
            exportVideo.muted = true;
            if (cursor.clickSound || hasWhooshSounds) {
              ensureExportAudio();
            }
          }
        }

        // Resolve usable mimeType
        const mimeCandidates = [
          chosenCodec.mimeType,
          chosenCodec.extension === 'mp4' ? 'video/mp4' : 'video/webm;codecs=vp9',
          'video/webm;codecs=vp8',
          'video/webm',
        ];
        const activeMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

        const baseExportBitrate =
          effectiveResolution === 'source'
            ? 22_000_000
            : effectiveResolution === '1080p'
            ? 12_000_000
            : 6_000_000;
        const exportBitrate = Math.round(
          baseExportBitrate * (effectiveFps === 120 ? 1.5 : effectiveFps === 60 ? 1.15 : 1)
        );

        const chunks: Blob[] = [];
        let recorder: MediaRecorder;
        try {
          recorder = activeMime
            ? new MediaRecorder(stream, { mimeType: activeMime, videoBitsPerSecond: exportBitrate })
            : new MediaRecorder(stream, { videoBitsPerSecond: exportBitrate });
        } catch {
          recorder = new MediaRecorder(stream);
        }

        recorderRef.current = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        const cleanupResources = () => {
          if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          if (exportVideo) {
            exportVideo.pause();
            exportVideo.src = '';
          }
          if (audioHolder.ctx && audioHolder.ctx.state !== 'closed') {
            audioHolder.ctx.close().catch(() => {});
          }
          stream.getTracks().forEach((t) => t.stop());
        };

        recorder.onstop = () => {
          cleanupResources();
          if (cancelFlagRef.current) {
            setIsExporting(false);
            return;
          }
          const finalMime = recorder.mimeType || activeMime || 'video/webm';
          const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
          const blob = new Blob(chunks, { type: finalMime });
          const url = URL.createObjectURL(blob);
          const filename = `zoomix-studio-${Date.now()}.${ext}`;
          setExportedUrl(url);
          setExportedFilename(filename);
          setProgress(100);
          setRemainingSeconds(0);
          setIsExporting(false);
          triggerDownload(url, filename);
        };

        const exportStartWall = performance.now();
        const clickTimes = (source.cursorTrack || [])
          .filter((pt) => pt.isClick)
          .map((pt) => pt.time);
        const playedClickIndices = new Set<number>();

        const whooshCues: {
          id: string;
          time: number;
          direction: 'in' | 'out';
          durationSec: number;
          type: WhooshSoundType;
          volume: number;
        }[] = [];

        for (const seg of zoomSegments) {
          if (!seg.whooshSound || seg.whooshSound === 'none') continue;
          const segLen = Math.max(0.1, seg.endTime - seg.startTime);
          const ramp = Math.min(seg.transitionDuration, segLen * 0.45);
          const vol = seg.whooshVolume ?? 0.65;
          whooshCues.push({
            id: `${seg.id}-in`,
            time: seg.startTime,
            direction: 'in',
            durationSec: ramp,
            type: seg.whooshSound,
            volume: vol,
          });
          whooshCues.push({
            id: `${seg.id}-out`,
            time: Math.max(seg.startTime, seg.endTime - ramp),
            direction: 'out',
            durationSec: ramp,
            type: seg.whooshSound,
            volume: vol,
          });
        }
        const playedWhooshIds = new Set<string>();

        let clipIdx = 0;

        if (exportVideo) {
          exportVideo.currentTime = spans[0]?.clip.sourceStart ?? 0;
          await exportVideo.play();
        }

        recorder.start(200);

        const renderLoop = () => {
          if (cancelFlagRef.current) return;

          let editedT = 0;
          let sourceT = 0;
          let finished = false;

          if (source.origin === 'sample' && sampleCanvas) {
            editedT = Math.min(duration, (performance.now() - exportStartWall) / 1000);
            sourceT = editedTimeToSourceTime(editedT, effectiveClips, source.duration).sourceTime;
            renderSampleFrameToCanvas(sampleCanvas, sourceT);
            renderStudioFrame({
              ctx: exportCtx,
              canvasWidth: outW,
              canvasHeight: outH,
              video: sampleCanvas,
              videoWidth: SAMPLE_WIDTH,
              videoHeight: SAMPLE_HEIGHT,
              currentTime: editedT,
              cursorTime: sourceT,
              zoomSegments,
              overlaySegments,
              background,
              frame,
              cursor,
              cursorTrack: source.cursorTrack,
              bgImageElement,
              showFocusGuide: false,
              showCustomCursorArrow: true,
            });
            finished = editedT >= duration;
          } else if (exportVideo) {
            const activeSpan = spans[clipIdx] || spans[spans.length - 1];
            const rawVideoT = exportVideo.currentTime;

            if (rawVideoT >= activeSpan.clip.sourceEnd - 0.025) {
              if (clipIdx < spans.length - 1 && activeSpan.editedEnd < duration - 0.02) {
                clipIdx += 1;
                exportVideo.currentTime = spans[clipIdx].clip.sourceStart;
                rafRef.current = requestAnimationFrame(renderLoop);
                return;
              } else {
                finished = true;
              }
            }

            if (exportVideo.seeking) {
              rafRef.current = requestAnimationFrame(renderLoop);
              return;
            }

            const localOffset = Math.max(
              0,
              Math.min(activeSpan.duration, rawVideoT - activeSpan.clip.sourceStart)
            );
            editedT = Math.min(duration, activeSpan.editedStart + localOffset);
            sourceT = rawVideoT;

            renderStudioFrame({
              ctx: exportCtx,
              canvasWidth: outW,
              canvasHeight: outH,
              video: exportVideo,
              videoWidth: source.width,
              videoHeight: source.height,
              currentTime: editedT,
              cursorTime: sourceT,
              zoomSegments,
              overlaySegments,
              background,
              frame,
              cursor,
              cursorTrack: source.cursorTrack,
              bgImageElement,
              showFocusGuide: false,
              showCustomCursorArrow: false,
            });

            if (exportVideo.ended || editedT >= duration - 0.025) {
              finished = true;
            }
          }

          if (!isPro) {
            drawTrialWatermark(exportCtx, outW, outH);
          }

          if (cursor.clickSound && audioHolder.ctx && audioHolder.dest) {
            for (let i = 0; i < clickTimes.length; i++) {
              if (
                !playedClickIndices.has(i) &&
                sourceT >= clickTimes[i] &&
                sourceT - clickTimes[i] <= 0.15
              ) {
                playedClickIndices.add(i);
                playClickSoundEffect(audioHolder.ctx, audioHolder.dest);
              }
            }
          }

          if (audioHolder.ctx && audioHolder.dest && whooshCues.length > 0) {
            for (const cue of whooshCues) {
              if (
                !playedWhooshIds.has(cue.id) &&
                editedT >= cue.time &&
                editedT - cue.time <= 0.18
              ) {
                playedWhooshIds.add(cue.id);
                playWhooshSoundEffect({
                  type: cue.type,
                  direction: cue.direction,
                  durationSec: cue.durationSec,
                  volume: cue.volume,
                  externalCtx: audioHolder.ctx,
                  externalDest: audioHolder.dest,
                });
              }
            }
          }

          const pct = Math.min(99, Math.round((editedT / duration) * 100));
          setProgress(pct);
          setRemainingSeconds(Math.max(0, Math.ceil(duration - editedT)));

          if (finished) {
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
            return;
          }

          rafRef.current = requestAnimationFrame(renderLoop);
        };

        rafRef.current = requestAnimationFrame(renderLoop);
      } catch (err) {
        if (exportVideo) {
          exportVideo.pause();
          exportVideo.src = '';
        }
        if (audioHolder.ctx && audioHolder.ctx.state !== 'closed') {
          audioHolder.ctx.close().catch(() => {});
        }
        stream.getTracks().forEach((t) => t.stop());
        setExportError(err instanceof Error ? err.message : 'Export failed');
        setIsExporting(false);
      }
    },
    [codecOptions, resetExportResult, triggerDownload]
  );

  return {
    codecOptions,
    isExporting,
    progress,
    remainingSeconds,
    exportedUrl,
    exportedFilename,
    exportError,
    startExport,
    cancelExport,
    resetExportResult,
    triggerDownload,
  };
}
