import { useCallback, useMemo, useRef, useState } from 'react';
import {
  AudioConfig,
  BackgroundConfig,
  CalloutLayer,
  CursorConfig,
  FrameConfig,
  MediaOverlayLayer,
  OverlayEffectSegment,
  RecordingQuality,
  VideoClipSegment,
  VideoSource,
  WhooshSoundType,
  ZoomSegment,
} from '../types/studio';
import { isMediaOverlayActiveAtTime } from './useMediaOverlays';
import { renderStudioFrame } from '../utils/canvasRenderer';
import { playClickSoundEffect } from '../utils/clickSound';
import {
  computeTargetBitrate,
  getCodecFamilyFromMimeOrId,
  getCrisp2DContext,
  getSupportedExportCodecs,
  getTargetAudioBitrate,
  resolveExportMimeType,
  resolveExportQuality,
} from '../utils/encodingProfile';
import {
  DEFAULT_AUDIO_CONFIG,
  getAudioFadeMultiplier,
  getOutputDimensions,
} from '../utils/presets';
import { renderSampleFrameToCanvas, SAMPLE_HEIGHT, SAMPLE_WIDTH } from '../utils/sampleGenerator';
import {
  buildEditedClipSpans,
  createInitialClipSegments,
  editedTimeToSourceTime,
  getEditedDuration,
} from '../utils/timelineClips';
import {
  playWhooshSoundEffect,
  preloadCinematicWhoosh,
  preloadCustomWhoosh,
} from '../utils/whooshSound';

export { getSupportedExportCodecs };

export interface ExportConfig {
  resolution: '720p' | '1080p' | 'source';
  fps: 30 | 60 | 120;
  codecId: string;
  quality?: RecordingQuality;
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

function seekVideoSafe(
  video: HTMLVideoElement,
  targetTime: number,
  timeoutMs = 550
): Promise<void> {
  return new Promise((resolve) => {
    const clampedTarget = Math.max(0, targetTime);
    if (!video.seeking && Math.abs(video.currentTime - clampedTarget) <= 0.008) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    video.addEventListener('seeked', finish, { once: true });
    try {
      video.currentTime = clampedTarget;
    } catch {
      finish();
    }
  });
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
  const schedulerTimerRef = useRef<number | null>(null);
  const msgChannelRef = useRef<MessageChannel | null>(null);

  const codecOptions = useMemo(() => getSupportedExportCodecs(), []);

  const clearScheduler = useCallback(() => {
    if (schedulerTimerRef.current !== null) {
      window.clearTimeout(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
    if (msgChannelRef.current) {
      try {
        msgChannelRef.current.port1.onmessage = null;
        msgChannelRef.current.port1.close();
        msgChannelRef.current.port2.close();
      } catch {
        // ignore channel close error
      }
      msgChannelRef.current = null;
    }
  }, []);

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
    clearScheduler();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsExporting(false);
  }, [clearScheduler]);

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
      calloutLayers?: CalloutLayer[];
      mediaOverlays?: MediaOverlayLayer[];
      liveWebcamVideo?: HTMLVideoElement | null;
      audioConfig?: AudioConfig;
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
        calloutLayers = [],
        mediaOverlays = [],
        liveWebcamVideo = null,
        audioConfig = DEFAULT_AUDIO_CONFIG,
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
        effectiveResolution,
        frame
      );

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outW;
      exportCanvas.height = outH;
      const exportCtx = getCrisp2DContext(exportCanvas, { alpha: false });

      if (!exportCtx) {
        setExportError('Canvas 2D context unavailable');
        setIsExporting(false);
        return;
      }

      // Prepare source drawable (either isolated export <video> or virtual sample canvas)
      let exportVideo: HTMLVideoElement | null = null;
      let sampleCanvas: HTMLCanvasElement | null = null;
      let bgmAudio: HTMLAudioElement | null = null;
      let sourceGainNode: GainNode | null = null;
      let bgmGainNode: GainNode | null = null;
      const audioHolder: {
        ctx: AudioContext | null;
        dest: MediaStreamAudioDestinationNode | null;
      } = { ctx: null, dest: null };

      let stream = exportCanvas.captureStream(0);
      let canvasVideoTrack = stream.getVideoTracks()[0] as
        | (MediaStreamTrack & { requestFrame?: () => void })
        | undefined;
      const supportsRequestFrame = Boolean(
        canvasVideoTrack && typeof canvasVideoTrack.requestFrame === 'function'
      );
      if (!supportsRequestFrame) {
        stream.getTracks().forEach((t) => t.stop());
        stream = exportCanvas.captureStream(effectiveFps);
        canvasVideoTrack = stream.getVideoTracks()[0] as
          | (MediaStreamTrack & { requestFrame?: () => void })
          | undefined;
      }
      if (canvasVideoTrack) {
        try {
          if ('contentHint' in canvasVideoTrack) {
            canvasVideoTrack.contentHint = 'detail';
          }
        } catch {
          // Ignore unsupported contentHint assignment
        }
      }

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
      const hasBgm = Boolean(audioConfig.bgmUrl);
      const effectiveSourceGain =
        audioConfig.bgmUrl && audioConfig.bgmReplaceOriginal
          ? 0
          : Math.max(0, Math.min(1.5, audioConfig.sourceVolume ?? 1));
      const fadeInSec = Math.max(0, audioConfig.fadeInDuration ?? 0);
      const fadeOutSec = Math.max(0, audioConfig.fadeOutDuration ?? 0);
      const bgmTargetVol = Math.max(0, Math.min(1, audioConfig.bgmVolume ?? 0.25));

      const exportOverlayDrawables: Record<string, HTMLImageElement | HTMLVideoElement | null> = {};
      const exportOverlayVideos: { layer: MediaOverlayLayer; el: HTMLVideoElement }[] = [];

      try {
        if (source.origin === 'sample') {
          sampleCanvas = document.createElement('canvas');
          sampleCanvas.width = SAMPLE_WIDTH;
          sampleCanvas.height = SAMPLE_HEIGHT;
          if (cursor.clickSound || hasWhooshSounds || hasBgm) {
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

          // Route audio track cleanly through GainNode into MediaRecorder stream without speaker echo
          if (source.hasAudio) {
            try {
              const { ctx: actx, dest: adest } = ensureExportAudio();
              if (actx && adest) {
                const mediaSource = actx.createMediaElementSource(exportVideo);
                sourceGainNode = actx.createGain();
                sourceGainNode.gain.value =
                  effectiveSourceGain * getAudioFadeMultiplier(0, duration, fadeInSec, fadeOutSec);
                mediaSource.connect(sourceGainNode);
                sourceGainNode.connect(adest);
              }
            } catch {
              exportVideo.muted = true;
            }
          } else {
            exportVideo.muted = true;
            if (cursor.clickSound || hasWhooshSounds || hasBgm) {
              ensureExportAudio();
            }
          }
        }

        // Load optional Background Music track into AudioContext
        if (audioConfig.bgmUrl) {
          bgmAudio = document.createElement('audio');
          bgmAudio.src = audioConfig.bgmUrl;
          bgmAudio.crossOrigin = 'anonymous';
          bgmAudio.preload = 'auto';
          bgmAudio.loop = audioConfig.bgmLoop !== false;
          await new Promise<void>((resolve) => {
            const timeout = window.setTimeout(resolve, 2500);
            if (!bgmAudio) {
              window.clearTimeout(timeout);
              resolve();
              return;
            }
            bgmAudio.onloadeddata = () => {
              window.clearTimeout(timeout);
              resolve();
            };
            bgmAudio.onerror = () => {
              window.clearTimeout(timeout);
              resolve();
            };
          });
          try {
            const { ctx: actx, dest: adest } = ensureExportAudio();
            if (actx && adest && bgmAudio) {
              const bgmSrc = actx.createMediaElementSource(bgmAudio);
              bgmGainNode = actx.createGain();
              bgmGainNode.gain.value =
                bgmTargetVol * getAudioFadeMultiplier(0, duration, fadeInSec, fadeOutSec);
              bgmSrc.connect(bgmGainNode);
              bgmGainNode.connect(adest);
            }
          } catch {
            bgmAudio = null;
          }
        }

        // Preload isolated media overlay images & videos for export
        for (const layer of mediaOverlays) {
          if (!layer.visible) continue;
          if (layer.kind === 'image' && layer.url) {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            await new Promise<void>((resolve) => {
              img.onload = () => resolve();
              img.onerror = () => resolve();
              img.src = layer.url!;
            });
            exportOverlayDrawables[layer.id] = img;
          } else if ((layer.kind === 'video' || (layer.kind === 'webcam' && layer.url)) && layer.url) {
            const vid = document.createElement('video');
            vid.src = layer.url;
            vid.playsInline = true;
            vid.crossOrigin = 'anonymous';
            vid.preload = 'auto';
            vid.loop = layer.loop !== false;
            vid.muted = layer.muted !== false;
            await new Promise<void>((resolve) => {
              const t = window.setTimeout(resolve, 2000);
              vid.onloadeddata = () => {
                window.clearTimeout(t);
                resolve();
              };
              vid.onerror = () => {
                window.clearTimeout(t);
                resolve();
              };
            });
            if (layer.muted === false) {
              try {
                const { ctx: actx, dest: adest } = ensureExportAudio();
                if (actx && adest) {
                  const mediaSrc = actx.createMediaElementSource(vid);
                  mediaSrc.connect(adest);
                }
              } catch {
                vid.muted = true;
              }
            }
            exportOverlayDrawables[layer.id] = vid;
            exportOverlayVideos.push({ layer, el: vid });
          } else if (layer.kind === 'webcam' && !layer.url) {
            exportOverlayDrawables[layer.id] = liveWebcamVideo;
          }
        }

        // Resolve highest supported MIME matching actual audio track presence + quality/FPS bitrate
        const hasExportAudio = stream.getAudioTracks().length > 0;
        const activeMime = resolveExportMimeType(chosenCodec.id, hasExportAudio);
        const effectiveQuality = resolveExportQuality(
          effectiveResolution,
          source.capturedQuality,
          config.quality
        );
        const exportBitrate = computeTargetBitrate({
          width: outW,
          height: outH,
          fps: effectiveFps,
          quality: effectiveQuality,
          codecKind: getCodecFamilyFromMimeOrId(activeMime || chosenCodec.id),
        });
        const exportAudioBitrate = getTargetAudioBitrate(effectiveQuality);

        const chunks: Blob[] = [];
        let recorder: MediaRecorder;
        const recorderOptions: MediaRecorderOptions = {
          ...(activeMime ? { mimeType: activeMime } : {}),
          videoBitsPerSecond: exportBitrate,
          ...(hasExportAudio ? { audioBitsPerSecond: exportAudioBitrate } : {}),
        };
        try {
          recorder = new MediaRecorder(stream, recorderOptions);
        } catch {
          recorder = activeMime
            ? new MediaRecorder(stream, { mimeType: activeMime })
            : new MediaRecorder(stream);
        }

        recorderRef.current = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        const cleanupResources = () => {
          clearScheduler();
          if (exportVideo) {
            exportVideo.pause();
            exportVideo.src = '';
          }
          if (bgmAudio) {
            bgmAudio.pause();
            bgmAudio.src = '';
          }
          for (const item of exportOverlayVideos) {
            item.el.pause();
            item.el.src = '';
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
          customUrl?: string | null;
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
            customUrl: seg.whooshCustomUrl,
          });
          whooshCues.push({
            id: `${seg.id}-out`,
            time: Math.max(seg.startTime, seg.endTime - ramp),
            direction: 'out',
            durationSec: ramp,
            type: seg.whooshSound,
            volume: vol,
            customUrl: seg.whooshCustomUrl,
          });
        }
        const playedWhooshIds = new Set<string>();

        let clipIdx = 0;

        if (audioHolder.ctx) {
          if (zoomSegments.some((seg) => seg.whooshSound === 'cinematic')) {
            await preloadCinematicWhoosh(audioHolder.ctx);
          }
          const customUrls = new Set(
            zoomSegments
              .map((seg) => (seg.whooshSound === 'custom' ? seg.whooshCustomUrl : null))
              .filter((u): u is string => Boolean(u))
          );
          for (const url of customUrls) {
            await preloadCustomWhoosh(url, audioHolder.ctx);
          }
        }

        // Pre-seek initial frame before starting MediaRecorder so frame 0 is accurate
        if (exportVideo) {
          await seekVideoSafe(exportVideo, spans[0]?.clip.sourceStart ?? 0);
        }

        const frameIntervalMs = 1000 / effectiveFps;
        let nextFrameDueMs = performance.now();
        let isClipTransitioning = false;
        let runStepRef: () => void = () => {};

        if (typeof MessageChannel !== 'undefined') {
          const channel = new MessageChannel();
          msgChannelRef.current = channel;
          channel.port1.onmessage = () => {
            if (!cancelFlagRef.current) {
              runStepRef();
            }
          };
        }

        const scheduleNextFrame = () => {
          if (cancelFlagRef.current) return;
          const now = performance.now();
          const remainingMs = nextFrameDueMs - now;
          if (remainingMs <= 1.5) {
            if (msgChannelRef.current) {
              msgChannelRef.current.port2.postMessage(null);
            } else {
              schedulerTimerRef.current = window.setTimeout(runStepRef, 0);
            }
          } else {
            schedulerTimerRef.current = window.setTimeout(
              runStepRef,
              Math.max(1, Math.floor(remainingMs - 1))
            );
          }
        };

        const syncExportOverlayVideos = (editedTime: number) => {
          for (const { layer, el } of exportOverlayVideos) {
            if (el.readyState < 1) continue;
            const visibleNow = isMediaOverlayActiveAtTime(layer, editedTime);
            if (!visibleNow) {
              if (!el.paused) el.pause();
              continue;
            }
            const clipStart = layer.alwaysVisible !== false ? 0 : layer.startTime ?? 0;
            const srcOffset = Math.max(0, layer.sourceOffset ?? 0);
            const rawLocal = Math.max(0, srcOffset + (editedTime - clipStart));
            const vidDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
            if (vidDur > 0) {
              const targetT =
                layer.loop !== false ? rawLocal % vidDur : Math.min(vidDur - 0.02, rawLocal);
              if (el.paused) {
                if (Math.abs(el.currentTime - targetT) > 0.15) {
                  el.currentTime = targetT;
                }
                el.play().catch(() => {});
              } else if (Math.abs(el.currentTime - targetT) > 0.35) {
                el.currentTime = targetT;
              }
            }
          }
        };

        const handleClipBoundarySeek = async (nextIndex: number) => {
          if (!exportVideo || isClipTransitioning || cancelFlagRef.current) return;
          isClipTransitioning = true;
          try {
            exportVideo.pause();
            if (bgmAudio && !bgmAudio.paused) bgmAudio.pause();
            for (const item of exportOverlayVideos) {
              if (!item.el.paused) item.el.pause();
            }
            if (recorder.state === 'recording' && typeof recorder.pause === 'function') {
              recorder.pause();
            }
            if (audioHolder.ctx && audioHolder.ctx.state === 'running') {
              await audioHolder.ctx.suspend().catch(() => {});
            }

            clipIdx = nextIndex;
            await seekVideoSafe(exportVideo, spans[clipIdx].clip.sourceStart, 600);
            if (cancelFlagRef.current) return;

            if (audioHolder.ctx && audioHolder.ctx.state === 'suspended') {
              await audioHolder.ctx.resume().catch(() => {});
            }
            if (recorder.state === 'paused' && typeof recorder.resume === 'function') {
              recorder.resume();
            }
            await exportVideo.play().catch(() => {});
            if (bgmAudio) {
              bgmAudio.play().catch(() => {});
            }
          } finally {
            isClipTransitioning = false;
            nextFrameDueMs = performance.now();
            if (!cancelFlagRef.current) {
              scheduleNextFrame();
            }
          }
        };

        const renderLoop = () => {
          if (cancelFlagRef.current || isClipTransitioning) return;

          const now = performance.now();
          if (nextFrameDueMs - now > 1.2) {
            scheduleNextFrame();
            return;
          }
          nextFrameDueMs = Math.max(now - frameIntervalMs * 2, nextFrameDueMs + frameIntervalMs);

          let editedT = 0;
          let sourceT = 0;
          let finished = false;
          let renderedFrame = false;

          if (source.origin === 'sample' && sampleCanvas) {
            editedT = Math.min(duration, (now - exportStartWall) / 1000);
            sourceT = editedTimeToSourceTime(editedT, effectiveClips, source.duration).sourceTime;
            syncExportOverlayVideos(editedT);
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
              clipSegments: effectiveClips,
              overlaySegments,
              calloutLayers,
              background,
              frame,
              cursor,
              cursorTrack: source.cursorTrack,
              bgImageElement,
              mediaOverlays,
              mediaOverlayDrawables: exportOverlayDrawables,
              showFocusGuide: false,
              showCustomCursorArrow: true,
            });
            renderedFrame = true;
            finished = editedT >= duration;
          } else if (exportVideo) {
            const activeSpan = spans[clipIdx] || spans[spans.length - 1];
            const rawVideoT = exportVideo.currentTime;

            if (rawVideoT >= activeSpan.clip.sourceEnd - 0.02) {
              if (clipIdx < spans.length - 1 && activeSpan.editedEnd < duration - 0.02) {
                void handleClipBoundarySeek(clipIdx + 1);
                return;
              } else {
                finished = true;
              }
            }

            if (exportVideo.seeking || exportVideo.readyState < 2) {
              scheduleNextFrame();
              return;
            }

            const localOffset = Math.max(
              0,
              Math.min(activeSpan.duration, rawVideoT - activeSpan.clip.sourceStart)
            );
            editedT = Math.min(duration, activeSpan.editedStart + localOffset);
            sourceT = rawVideoT;
            syncExportOverlayVideos(editedT);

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
              clipSegments: effectiveClips,
              overlaySegments,
              calloutLayers,
              background,
              frame,
              cursor,
              cursorTrack: source.cursorTrack,
              bgImageElement,
              mediaOverlays,
              mediaOverlayDrawables: exportOverlayDrawables,
              showFocusGuide: false,
              showCustomCursorArrow: false,
            });
            renderedFrame = true;

            if (exportVideo.ended || editedT >= duration - 0.02) {
              finished = true;
            }
          }

          const fadeEnv = getAudioFadeMultiplier(editedT, duration, fadeInSec, fadeOutSec);
          if (sourceGainNode) {
            sourceGainNode.gain.value = effectiveSourceGain * fadeEnv;
          }
          if (bgmGainNode) {
            bgmGainNode.gain.value = bgmTargetVol * fadeEnv;
          }

          if (!isPro && renderedFrame) {
            drawTrialWatermark(exportCtx, outW, outH);
          }

          if (renderedFrame && supportsRequestFrame) {
            canvasVideoTrack?.requestFrame?.();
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
                  customUrl: cue.customUrl,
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
            clearScheduler();
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
            return;
          }

          scheduleNextFrame();
        };

        runStepRef = renderLoop;

        if (exportVideo) {
          await exportVideo.play();
        }
        if (bgmAudio) {
          bgmAudio.currentTime = 0;
          bgmAudio.play().catch(() => {});
        }

        recorder.start(1000);
        nextFrameDueMs = performance.now();
        renderLoop();
      } catch (err) {
        clearScheduler();
        if (exportVideo) {
          exportVideo.pause();
          exportVideo.src = '';
        }
        if (bgmAudio) {
          bgmAudio.pause();
          bgmAudio.src = '';
        }
        for (const item of exportOverlayVideos) {
          item.el.pause();
          item.el.src = '';
        }
        if (audioHolder.ctx && audioHolder.ctx.state !== 'closed') {
          audioHolder.ctx.close().catch(() => {});
        }
        stream.getTracks().forEach((t) => t.stop());
        setExportError(err instanceof Error ? err.message : 'Export failed');
        setIsExporting(false);
      }
    },
    [clearScheduler, codecOptions, resetExportResult, triggerDownload]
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
