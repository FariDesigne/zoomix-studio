import { useCallback, useEffect, useRef, useState } from 'react';
import * as Mp4Muxer from 'mp4-muxer';
import * as WebmMuxer from 'webm-muxer';
import {
  CursorConfig,
  CursorPoint,
  CursorShape,
  DesktopCaptureSource,
  RecordingQuality,
  VideoSource,
} from '../types/studio';
import {
  buildDisplayCaptureConstraints,
  computeTargetBitrate,
  getCodecFamilyFromMimeOrId,
  getCrisp2DContext,
  getPhysicalDisplayBounds,
  getTargetAudioBitrate,
  selectPreferredRecordingMime,
} from '../utils/encodingProfile';
import { playClickSoundEffect, warmUpClickSoundAudio } from '../utils/clickSound';
import {
  DesktopBridgeApi,
  NativeCaptureInfo,
  NativeRecordingResult,
} from '../utils/tauriBridge';

const VALID_CURSOR_SHAPES = new Set<CursorShape>([
  'arrow',
  'hand',
  'ibeam',
  'crosshair',
  'ew-resize',
  'ns-resize',
  'nwse-resize',
  'nesw-resize',
  'move',
  'wait',
  'not-allowed',
]);

function normalizeCursorShape(raw?: string): CursorShape | undefined {
  if (!raw || raw === 'arrow') return undefined;
  return VALID_CURSOR_SHAPES.has(raw as CursorShape) ? (raw as CursorShape) : undefined;
}

export interface RecorderOptions {
  includeSystemAudio: boolean;
  includeMicAudio: boolean;
  fps: 30 | 60 | 120;
  quality: RecordingQuality;
  hideSystemCursor?: boolean;
  includeWindowPopups?: boolean;
  cursorConfig?: CursorConfig;
  desktopTarget?: DesktopCaptureSource;
  webcamStream?: MediaStream | null;
  maxDurationSeconds?: number;
  onMaxDurationReached?: () => void;
}

export type RecorderNoticeKey =
  | 'browserNoScreenCapture'
  | 'systemAudioMissingNotice'
  | 'micDeniedNotice'
  | 'screenDeniedNotice'
  | 'iframeBlockedNotice'
  | 'fileDecodeError';

export interface RecordedWebcamClip {
  url: string;
  width: number;
  height: number;
}

export interface ScreenRecorderCallbacks {
  onComplete: (source: VideoSource, recordedWebcam?: RecordedWebcamClip | null) => void;
  onNotice: (tone: 'warning' | 'error' | 'info', messageKey: RecorderNoticeKey) => void;
}

function getDesktopBridge(): DesktopBridgeApi | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { kadrDesktop?: DesktopBridgeApi }).kadrDesktop;
}

function checkDisplayCaptureBlockedByPolicy(): boolean {
  if (getDesktopBridge()?.startNativeCapture) return false;
  try {
    const doc = document as Document & {
      permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
      featurePolicy?: { allowsFeature?: (feature: string) => boolean };
    };
    if (doc.permissionsPolicy?.allowsFeature) {
      return !doc.permissionsPolicy.allowsFeature('display-capture');
    }
    if (doc.featurePolicy?.allowsFeature) {
      return !doc.featurePolicy.allowsFeature('display-capture');
    }
  } catch {
    // Ignore feature detection error
  }
  return false;
}

function toUint8Array(raw: ArrayBuffer | Uint8Array | number[]): Uint8Array {
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  return new Uint8Array(raw);
}

interface NegotiatedWebCodecsProfile {
  container: 'mp4' | 'webm';
  mimeType: string;
  videoCodec: string;
  muxerVideoCodec: 'avc' | 'V_VP9' | 'V_VP8';
  hardwareAcceleration: HardwareAcceleration;
  audioCodec?: string;
  muxerAudioCodec?: 'aac' | 'opus' | 'A_OPUS';
}

async function negotiateWebCodecsProfile(params: {
  width: number;
  height: number;
  fps: number;
  quality: RecordingQuality;
  hasAudio: boolean;
  sampleRate: number;
  audioBitrate: number;
}): Promise<NegotiatedWebCodecsProfile | null> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof VideoEncoder.isConfigSupported !== 'function'
  ) {
    return null;
  }

  const audioSupported = async (codec: string): Promise<boolean> => {
    if (!params.hasAudio) return true;
    if (
      typeof AudioEncoder === 'undefined' ||
      typeof AudioData === 'undefined' ||
      typeof AudioEncoder.isConfigSupported !== 'function'
    ) {
      return false;
    }
    try {
      const res = await AudioEncoder.isConfigSupported({
        codec,
        sampleRate: params.sampleRate,
        numberOfChannels: 2,
        bitrate: params.audioBitrate,
      });
      return Boolean(res.supported);
    } catch {
      return false;
    }
  };

  const testVideo = async (
    codec: string,
    codecKind: 'h264' | 'vp9' | 'vp8',
    hardwareAcceleration: HardwareAcceleration,
    extra?: Partial<VideoEncoderConfig>
  ): Promise<boolean> => {
    try {
      const bitrate = computeTargetBitrate({
        width: params.width,
        height: params.height,
        fps: params.fps as 30 | 60 | 120,
        quality: params.quality,
        codecKind,
      });
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width: params.width,
        height: params.height,
        bitrate,
        framerate: params.fps,
        latencyMode: 'realtime',
        hardwareAcceleration,
        ...extra,
      });
      return Boolean(res.supported);
    } catch {
      return false;
    }
  };

  const hwModes: HardwareAcceleration[] = ['prefer-hardware', 'no-preference'];

  // 1. Prefer MP4 H.264 (+ AAC-LC when audio is present), trying Hardware Encoders across all levels first
  const aacOk = await audioSupported('mp4a.40.2');
  if (!params.hasAudio || aacOk) {
    const highResOrHighFps = params.width * params.height > 2_500_000 || params.fps >= 120;
    const h264Candidates = highResOrHighFps
      ? [
          'avc1.64003D',
          'avc1.64003C',
          'avc1.640034',
          'avc1.640033',
          'avc1.64002A',
          'avc1.640028',
          'avc1.4D4034',
          'avc1.4D402A',
          'avc1.42E01F',
          'avc1.42E01E',
        ]
      : [
          'avc1.64002A',
          'avc1.640033',
          'avc1.640034',
          'avc1.640028',
          'avc1.4D402A',
          'avc1.42E01F',
          'avc1.42E01E',
          'avc1.42001E',
        ];
    for (const hw of hwModes) {
      for (const c of h264Candidates) {
        if (await testVideo(c, 'h264', hw, { avc: { format: 'avc' } } as Partial<VideoEncoderConfig>)) {
          return {
            container: 'mp4',
            mimeType: params.hasAudio ? `video/mp4;codecs=${c},mp4a.40.2` : `video/mp4;codecs=${c}`,
            videoCodec: c,
            muxerVideoCodec: 'avc',
            hardwareAcceleration: hw,
            ...(params.hasAudio ? { audioCodec: 'mp4a.40.2', muxerAudioCodec: 'aac' as const } : {}),
          };
        }
      }
    }
  }

  // 2. Fallback to WebM VP9/VP8 (+ Opus when audio is present)
  const opusOk = await audioSupported('opus');
  if (!params.hasAudio || opusOk) {
    for (const hw of hwModes) {
      for (const c of ['vp09.00.51.08', 'vp09.00.41.08', 'vp09.00.31.08']) {
        if (await testVideo(c, 'vp9', hw)) {
          return {
            container: 'webm',
            mimeType: params.hasAudio ? `video/webm;codecs=${c},opus` : `video/webm;codecs=${c}`,
            videoCodec: c,
            muxerVideoCodec: 'V_VP9',
            hardwareAcceleration: hw,
            ...(params.hasAudio ? { audioCodec: 'opus', muxerAudioCodec: 'A_OPUS' as const } : {}),
          };
        }
      }
    }
    for (const hw of hwModes) {
      if (await testVideo('vp8', 'vp8', hw)) {
        return {
          container: 'webm',
          mimeType: params.hasAudio ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8',
          videoCodec: 'vp8',
          muxerVideoCodec: 'V_VP8',
          hardwareAcceleration: hw,
          ...(params.hasAudio ? { audioCodec: 'opus', muxerAudioCodec: 'A_OPUS' as const } : {}),
        };
      }
    }
  }

  return null;
}

export function useScreenRecorder({ onComplete, onNotice }: ScreenRecorderCallbacks) {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isPolicyBlocked, setIsPolicyBlocked] = useState<boolean>(() =>
    checkDisplayCaptureBlockedByPolicy()
  );

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const webcamRecorderRef = useRef<MediaRecorder | null>(null);
  const webcamRecStreamRef = useRef<MediaStream | null>(null);
  const webcamChunksRef = useRef<Blob[]>([]);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const scriptProcRef = useRef<ScriptProcessorNode | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const pausedAccumRef = useRef<number>(0);
  const pauseStartedRef = useRef<number>(0);
  const isCancellingRef = useRef<boolean>(false);
  const elapsedSecondsRef = useRef<number>(0);
  const liveCursorConfigRef = useRef<CursorConfig | undefined>(undefined);

  // Native capture session refs
  const nativeSessionActiveRef = useRef<boolean>(false);
  const nativePausedRef = useRef<boolean>(false);
  const nativeStopFnRef = useRef<(() => Promise<void>) | null>(null);

  const updateLiveCursorConfig = useCallback((cfg?: CursorConfig) => {
    liveCursorConfigRef.current = cfg;
    if (cfg?.clickSound) {
      warmUpClickSoundAudio();
    }
  }, []);

  const hasNativeBridge = Boolean(getDesktopBridge()?.startNativeCapture);
  const isSupported =
    hasNativeBridge ||
    (typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) &&
      typeof MediaRecorder !== 'undefined');

  const cleanupStreams = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    webcamRecStreamRef.current?.getTracks().forEach((t) => t.stop());
    webcamRecStreamRef.current = null;
    webcamRecorderRef.current = null;
    displayStreamRef.current?.getTracks().forEach((t) => t.stop());
    displayStreamRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    if (scriptProcRef.current) {
      try {
        scriptProcRef.current.disconnect();
      } catch {
        // ignore
      }
      scriptProcRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
  }, []);

  useEffect(() => {
    setIsPolicyBlocked(checkDisplayCaptureBlockedByPolicy());
    return () => {
      cleanupStreams();
    };
  }, [cleanupStreams]);

  const startNativeDesktopRecording = useCallback(
    async (options: RecorderOptions, kadrDesktop: DesktopBridgeApi) => {
      const target = options.desktopTarget;
      if (!target || !kadrDesktop.startNativeCapture) {
        onNotice('error', 'browserNoScreenCapture');
        return;
      }

      isCancellingRef.current = false;
      webcamChunksRef.current = [];
      chunksRef.current = [];
      liveCursorConfigRef.current = options.cursorConfig;
      if (options.cursorConfig?.clickSound) {
        warmUpClickSoundAudio();
      }

      const quality: RecordingQuality = options.quality || 'excellent';
      const frameDurUs = Math.max(1000, Math.round(1_000_000 / Math.max(1, options.fps)));

      const desktopPlatform = kadrDesktop.getDesktopPlatform
        ? await kadrDesktop.getDesktopPlatform().catch(() => '')
        : '';
      const useNativeRustMic = desktopPlatform === 'windows';

      // Create & unlock AudioContext only when JS handles microphone/WebCodecs audio mixing (e.g. macOS)
      let audioCtx: AudioContext | null = null;
      if (!useNativeRustMic && (options.includeSystemAudio || options.includeMicAudio)) {
        try {
          try {
            audioCtx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
          } catch {
            audioCtx = new AudioContext();
          }
          audioCtxRef.current = audioCtx;
          void audioCtx.resume().catch(() => {});
        } catch {
          audioCtx = null;
        }
      }

      // Acquire microphone in JS only when Rust does not capture mic directly
      let micStream: MediaStream | null = null;
      if (!useNativeRustMic && options.includeMicAudio && navigator.mediaDevices?.getUserMedia) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
          micStreamRef.current = micStream;
        } catch {
          onNotice('warning', 'micDeniedNotice');
        }
      }

      // Short 3-2-1 countdown so user can focus the chosen screen/window
      for (let c = 3; c >= 1; c--) {
        if (isCancellingRef.current) {
          cleanupStreams();
          setCountdown(null);
          return;
        }
        setCountdown(c);
        await new Promise((res) => window.setTimeout(res, 650));
      }
      setCountdown(null);

      if (isCancellingRef.current) {
        cleanupStreams();
        return;
      }

      const wantSeparateCustomCursor =
        !options.hideSystemCursor &&
        Boolean(options.cursorConfig?.cursorStyle && options.cursorConfig.cursorStyle !== 'system');

      let captureInfo: NativeCaptureInfo;
      try {
        captureInfo = await kadrDesktop.startNativeCapture({
          sourceId: target.id,
          isScreen: target.isScreen,
          fps: options.fps,
          quality,
          includeCursor: !options.hideSystemCursor && !wantSeparateCustomCursor,
          includeSystemAudio: options.includeSystemAudio,
          includeMicAudio: options.includeMicAudio,
          includeWindowPopups: Boolean(options.includeWindowPopups),
        });
      } catch {
        cleanupStreams();
        onNotice('warning', 'screenDeniedNotice');
        return;
      }

      const isDirectToDisk = Boolean(captureInfo.directToDisk);
      if (isDirectToDisk) {
        // Rust Media Foundation handles both video & audio directly to disk
        if (micStream) {
          micStream.getTracks().forEach((t) => t.stop());
          micStream = null;
          micStreamRef.current = null;
        }
        if (audioCtx && audioCtx.state !== 'closed') {
          audioCtx.close().catch(() => {});
          audioCtx = null;
          audioCtxRef.current = null;
        }

        if (options.includeSystemAudio && !captureInfo.hasSystemAudio) {
          onNotice('warning', 'systemAudioMissingNotice');
        }
        if (options.includeMicAudio && captureInfo.hasMicAudio === false) {
          onNotice('warning', 'micDeniedNotice');
        }

        // Optional concurrent webcam overlay recording
        let webcamRecorder: MediaRecorder | null = null;
        let webcamStopPromise: Promise<void> | null = null;
        const sourceCamTrack = options.webcamStream
          ?.getVideoTracks()
          .find((t) => t.readyState === 'live');
        if (sourceCamTrack) {
          try {
            const clonedCamTrack = sourceCamTrack.clone();
            const camRecStream = new MediaStream([clonedCamTrack]);
            webcamRecStreamRef.current = camRecStream;
            const camMime = [
              'video/webm;codecs=vp9',
              'video/webm;codecs=vp8',
              'video/webm',
              'video/mp4',
            ].find((m) => MediaRecorder.isTypeSupported(m));
            webcamRecorder = camMime
              ? new MediaRecorder(camRecStream, { mimeType: camMime, videoBitsPerSecond: 1_800_000 })
              : new MediaRecorder(camRecStream, { videoBitsPerSecond: 1_800_000 });
            webcamRecorderRef.current = webcamRecorder;
            webcamRecorder.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) {
                webcamChunksRef.current.push(ev.data);
              }
            };
            webcamStopPromise = new Promise<void>((resolve) => {
              if (!webcamRecorder) return resolve();
              webcamRecorder.onstop = () => resolve();
            });
          } catch {
            webcamRecorder = null;
            webcamStopPromise = null;
            webcamRecStreamRef.current?.getTracks().forEach((t) => t.stop());
            webcamRecStreamRef.current = null;
          }
        }

        const rawCursorSamples: Array<{
          timeUs: number | null;
          fallbackMs: number;
          x: number;
          y: number;
          isClick?: boolean;
          shape?: CursorShape;
        }> = [];
        let cursorPollId: number | null = null;
        let cursorPollInFlight = false;
        let prevLeftDown = false;
        let liveClickSoundPlayed = false;

        if (kadrDesktop.getCursorNormalized) {
          await Promise.race([
            kadrDesktop.startCursorTracker?.(options.cursorConfig).catch(() => {}),
            new Promise<void>((resolve) => window.setTimeout(resolve, 120)),
          ]);
          const cursorPollIntervalMs = options.fps >= 120 ? 8 : 14;
          cursorPollId = window.setInterval(async () => {
            if (cursorPollInFlight || !nativeSessionActiveRef.current || nativePausedRef.current) {
              return;
            }
            cursorPollInFlight = true;
            try {
              const reqTimeMs = performance.now();
              const pt = await kadrDesktop.getCursorNormalized!();
              const ackTimeMs = performance.now();
              const sampleTimeMs = (reqTimeMs + ackTimeMs) * 0.5;
              const isLeftDown = Boolean(pt.leftDown);
              const justClicked = isLeftDown && !prevLeftDown;
              prevLeftDown = isLeftDown;
              if (justClicked && liveCursorConfigRef.current?.clickSound) {
                playClickSoundEffect();
                liveClickSoundPlayed = true;
              }
              const shape = normalizeCursorShape(pt.shape);
              rawCursorSamples.push({
                timeUs:
                  typeof pt.timeUs === 'number' && Number.isFinite(pt.timeUs) ? pt.timeUs : null,
                fallbackMs: Math.max(
                  0,
                  sampleTimeMs - startTimeRef.current - pausedAccumRef.current
                ),
                x: Number(pt.x.toFixed(4)),
                y: Number(pt.y.toFixed(4)),
                ...(justClicked ? { isClick: true } : {}),
                ...(shape ? { shape } : {}),
              });
            } catch {
              // Ignore transient cursor read error
            } finally {
              cursorPollInFlight = false;
            }
          }, cursorPollIntervalMs);
        }

        if (webcamRecorder) {
          try {
            webcamRecorder.start(1000);
          } catch {
            // Ignore secondary webcam recorder failure
          }
        }

        nativeSessionActiveRef.current = true;
        nativePausedRef.current = false;
        pausedAccumRef.current = 0;
        startTimeRef.current = performance.now();
        setIsRecording(true);
        setIsPaused(false);
        setElapsedSeconds(0);

        let finalizingDirect = false;
        const finalizeDirectSession = async () => {
          if (finalizingDirect) return;
          finalizingDirect = true;
          nativeSessionActiveRef.current = false;
          nativePausedRef.current = false;
          nativeStopFnRef.current = null;

          if (cursorPollId !== null) {
            window.clearInterval(cursorPollId);
            cursorPollId = null;
          }
          if (timerRef.current !== null) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }

          if (webcamRecorder && webcamRecorder.state !== 'inactive') {
            try {
              webcamRecorder.stop();
            } catch {
              // ignore
            }
            if (webcamStopPromise) {
              await Promise.race([
                webcamStopPromise,
                new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
              ]);
            }
          }

          const wasCancelled = isCancellingRef.current;
          let nativeResult: NativeRecordingResult | null = null;
          try {
            const stopped = await kadrDesktop.stopNativeCapture?.();
            if (stopped && typeof stopped === 'object' && 'streamUrl' in stopped) {
              nativeResult = stopped as NativeRecordingResult;
            }
          } catch {
            nativeResult = null;
          }
          kadrDesktop.stopCursorTracker?.().catch(() => {});

          const webcamChunksSnapshot = [...webcamChunksRef.current];
          const webcamMimeSnapshot = webcamRecorder?.mimeType || 'video/webm';
          cleanupStreams();
          setIsRecording(false);
          setIsPaused(false);

          if (wasCancelled) {
            setElapsedSeconds(0);
            return;
          }

          if (!nativeResult || !nativeResult.streamUrl) {
            setElapsedSeconds(0);
            onNotice('error', 'fileDecodeError');
            return;
          }

          let recordedWebcam: RecordedWebcamClip | null = null;
          if (webcamChunksSnapshot.length > 0) {
            try {
              const camBlob = new Blob(webcamChunksSnapshot, { type: webcamMimeSnapshot });
              const camUrl = URL.createObjectURL(camBlob);
              const camMeta = await probeVideoMetadata(
                camUrl,
                Math.max(1, nativeResult.durationSec || elapsedSecondsRef.current)
              );
              recordedWebcam = {
                url: camUrl,
                width: camMeta.width,
                height: camMeta.height,
              };
            } catch {
              recordedWebcam = null;
            }
          }

          let probed: { width: number; height: number; duration: number; hasAudio: boolean };
          try {
            probed = await probeVideoMetadata(
              nativeResult.streamUrl,
              Math.max(0.5, nativeResult.durationSec || elapsedSecondsRef.current)
            );
          } catch {
            probed = {
              width: nativeResult.width || captureInfo.width,
              height: nativeResult.height || captureInfo.height,
              duration: Math.max(0.5, nativeResult.durationSec || elapsedSecondsRef.current),
              hasAudio: nativeResult.hasAudio,
            };
          }

          const videoOriginUs = nativeResult.firstVideoTsUs ?? 0;
          const recordedCursorTrack: CursorPoint[] = [];
          for (const sample of rawCursorSamples) {
            const sec =
              sample.timeUs !== null
                ? Math.max(0, (sample.timeUs - videoOriginUs) / 1_000_000)
                : Math.max(0, sample.fallbackMs / 1000);
            const roundedSec = Number(sec.toFixed(3));
            const last = recordedCursorTrack[recordedCursorTrack.length - 1];
            if (last && roundedSec <= last.time) {
              last.x = sample.x;
              last.y = sample.y;
              if (sample.isClick) {
                last.isClick = true;
              }
              if (sample.shape) {
                last.shape = sample.shape;
              } else {
                delete last.shape;
              }
              continue;
            }
            recordedCursorTrack.push({
              time: roundedSec,
              x: sample.x,
              y: sample.y,
              ...(sample.isClick ? { isClick: true } : {}),
              ...(sample.shape ? { shape: sample.shape } : {}),
            });
          }

          onComplete(
            {
              url: nativeResult.streamUrl,
              name: `screen-recording-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.mp4`,
              width: probed.width || nativeResult.width || captureInfo.width,
              height: probed.height || nativeResult.height || captureInfo.height,
              duration:
                Number.isFinite(probed.duration) && probed.duration > 0
                  ? probed.duration
                  : Math.max(0.5, nativeResult.durationSec),
              hasAudio: Boolean(nativeResult.hasAudio),
              origin: 'recorded',
              cursorTrack: recordedCursorTrack.length > 0 ? recordedCursorTrack : undefined,
              capturedQuality: quality,
              capturedFps: options.fps,
              clickSoundBakedIn: Boolean(captureInfo.hasSystemAudio && liveClickSoundPlayed),
              cursorBakedIn: !wantSeparateCustomCursor,
            },
            recordedWebcam
          );
          setElapsedSeconds(0);
        };

        nativeStopFnRef.current = finalizeDirectSession;

        let maxDurationReached = false;
        let closedPollTick = 0;
        let closedCheckInFlight = false;
        timerRef.current = window.setInterval(() => {
          if (!nativeSessionActiveRef.current || nativePausedRef.current) return;
          const sec = (performance.now() - startTimeRef.current - pausedAccumRef.current) / 1000;
          const clampedSec = Math.max(0, sec);
          setElapsedSeconds(clampedSec);
          elapsedSecondsRef.current = clampedSec;

          if (
            options.maxDurationSeconds &&
            !maxDurationReached &&
            clampedSec >= options.maxDurationSeconds
          ) {
            maxDurationReached = true;
            options.onMaxDurationReached?.();
            void finalizeDirectSession();
            return;
          }

          closedPollTick += 1;
          if (
            !target.isScreen &&
            closedPollTick % 2 === 0 &&
            !closedCheckInFlight &&
            kadrDesktop.pollNativeCaptureFrame
          ) {
            closedCheckInFlight = true;
            void kadrDesktop
              .pollNativeCaptureFrame(0xffffffff)
              .then((raw) => {
                const bytes = toUint8Array(raw);
                if (bytes.byteLength >= 24 && (bytes[21] & 1) !== 0) {
                  void finalizeDirectSession();
                }
              })
              .catch(() => {})
              .finally(() => {
                closedCheckInFlight = false;
              });
          }
        }, 200);

        return;
      }

      if (!kadrDesktop.pollNativeCaptureFrame) {
        await kadrDesktop.stopNativeCapture?.().catch(() => {});
        cleanupStreams();
        onNotice('error', 'browserNoScreenCapture');
        return;
      }

      const hasSysAudio = Boolean(captureInfo.hasSystemAudio);
      if (options.includeSystemAudio && !hasSysAudio) {
        onNotice('warning', 'systemAudioMissingNotice');
      }
      const hasMicAudio = Boolean(micStream && micStream.getAudioTracks().length > 0);
      const hasAnyAudio = hasSysAudio || hasMicAudio;

      // Setup direct clock-aligned stereo PCM mixer (eliminates WebAudio buffer boundary crackle)
      let mixerGain: GainNode | null = null;
      let silentSink: GainNode | null = null;
      let audioPollTimer: number | null = null;
      let audioWorkletNode: AudioWorkletNode | null = null;
      let audioWorkletUrl: string | null = null;
      let fallbackAudioReady = false;
      let nextFallbackAudioTime = 0;
      const audioSampleRate = hasMicAudio && audioCtx?.sampleRate ? audioCtx.sampleRate : 48000;

      if (hasMicAudio && audioCtx) {
        try {
          await audioCtx.resume().catch(() => {});
          mixerGain = audioCtx.createGain();
          mixerGain.gain.value = 1;
          silentSink = audioCtx.createGain();
          silentSink.gain.value = 0;
          silentSink.connect(audioCtx.destination);
          const micNode = audioCtx.createMediaStreamSource(micStream!);
          micNode.connect(mixerGain);
        } catch {
          mixerGain = null;
        }
      } else if (audioCtx && audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
        audioCtx = null;
        audioCtxRef.current = null;
      }

      const targetAudioBps = getTargetAudioBitrate(quality);
      const webCodecsProfile = await negotiateWebCodecsProfile({
        width: captureInfo.width,
        height: captureInfo.height,
        fps: options.fps,
        quality,
        hasAudio: hasAnyAudio,
        sampleRate: audioSampleRate,
        audioBitrate: targetAudioBps,
      });

      // Setup optional concurrent webcam recorder
      let webcamRecorder: MediaRecorder | null = null;
      let webcamStopPromise: Promise<void> | null = null;
      const sourceCamTrack = options.webcamStream?.getVideoTracks().find((t) => t.readyState === 'live');
      if (sourceCamTrack) {
        try {
          const clonedCamTrack = sourceCamTrack.clone();
          const camRecStream = new MediaStream([clonedCamTrack]);
          webcamRecStreamRef.current = camRecStream;
          const camMime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(
            (m) => MediaRecorder.isTypeSupported(m)
          );
          webcamRecorder = camMime
            ? new MediaRecorder(camRecStream, { mimeType: camMime, videoBitsPerSecond: 1_800_000 })
            : new MediaRecorder(camRecStream, { videoBitsPerSecond: 1_800_000 });
          webcamRecorderRef.current = webcamRecorder;
          webcamRecorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              webcamChunksRef.current.push(ev.data);
            }
          };
          webcamStopPromise = new Promise<void>((resolve) => {
            if (!webcamRecorder) return resolve();
            webcamRecorder.onstop = () => resolve();
          });
        } catch {
          webcamRecorder = null;
          webcamStopPromise = null;
          webcamRecStreamRef.current?.getTracks().forEach((t) => t.stop());
          webcamRecStreamRef.current = null;
        }
      }

      // Setup cursor tracker & synchronized cursor polling (shared Rust monotonic clock)
      const rawCursorSamples: Array<{
        timeUs: number | null;
        fallbackMs: number;
        x: number;
        y: number;
        isClick?: boolean;
        shape?: CursorShape;
      }> = [];
      let cursorPollId: number | null = null;
      let cursorPollInFlight = false;
      let prevLeftDown = false;
      let liveClickSoundPlayed = false;

      if (kadrDesktop.getCursorNormalized) {
        await Promise.race([
          kadrDesktop.startCursorTracker?.(options.cursorConfig).catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, 120)),
        ]);
        const cursorPollIntervalMs = options.fps >= 120 ? 8 : 14;
        cursorPollId = window.setInterval(async () => {
          if (cursorPollInFlight || !nativeSessionActiveRef.current || nativePausedRef.current) {
            return;
          }
          cursorPollInFlight = true;
          try {
            const reqTimeMs = performance.now();
            const pt = await kadrDesktop.getCursorNormalized!();
            const ackTimeMs = performance.now();
            const sampleTimeMs = (reqTimeMs + ackTimeMs) * 0.5;
            const isLeftDown = Boolean(pt.leftDown);
            const justClicked = isLeftDown && !prevLeftDown;
            prevLeftDown = isLeftDown;
            if (justClicked && liveCursorConfigRef.current?.clickSound) {
              playClickSoundEffect();
              liveClickSoundPlayed = true;
            }
            const shape = normalizeCursorShape(pt.shape);
            rawCursorSamples.push({
              timeUs:
                typeof pt.timeUs === 'number' && Number.isFinite(pt.timeUs) ? pt.timeUs : null,
              fallbackMs: Math.max(
                0,
                sampleTimeMs - startTimeRef.current - pausedAccumRef.current
              ),
              x: Number(pt.x.toFixed(4)),
              y: Number(pt.y.toFixed(4)),
              ...(justClicked ? { isClick: true } : {}),
              ...(shape ? { shape } : {}),
            });
          } catch {
            // Ignore transient cursor read error
          } finally {
            cursorPollInFlight = false;
          }
        }, cursorPollIntervalMs);
      }

      // Configure video + audio sink (WebCodecs muxer preferred; canvas MediaRecorder fallback / live recovery)
      let mp4Muxer: Mp4Muxer.Muxer<Mp4Muxer.ArrayBufferTarget> | null = null;
      let webmMuxer: WebmMuxer.Muxer<WebmMuxer.ArrayBufferTarget> | null = null;
      let videoEncoder: VideoEncoder | null = null;
      let audioEncoder: AudioEncoder | null = null;
      let scriptProc: ScriptProcessorNode | null = null;
      let totalAudioFrames = 0;
      let encodedAudioChunksInput = 0;

      let webCodecsBroken = false;
      let muxedVideoChunkCount = 0;
      let muxedAudioChunkCount = 0;
      let hasVideoDecoderConfig = false;
      let firstVideoTsUs: number | null = null;
      let firstVideoPerfMs: number | null = null;
      let lastEncodedVideoTsUs = -1;
      let lastMuxedVideoTsUs = -1;
      let lastMuxedAudioTsUs = -1;
      let latestFrameSnapshot: {
        w: number;
        h: number;
        fmtByte: number;
        pixels: Uint8Array;
      } | null = null;

      let fallbackCanvas: HTMLCanvasElement | null = null;
      let fallbackCtx: CanvasRenderingContext2D | null = null;
      let fallbackImageData: ImageData | null = null;
      let fallbackStream: MediaStream | null = null;
      let fallbackTrack: (MediaStreamTrack & { requestFrame?: () => void }) | null = null;
      let fallbackSupportsRequestFrame = false;
      let fallbackRecorder: MediaRecorder | null = null;
      let fallbackStopPromise: Promise<void> | null = null;
      const fallbackMime = selectPreferredRecordingMime(hasAnyAudio, quality) || 'video/webm';

      const outputMime =
        webCodecsProfile?.mimeType || fallbackMime;

      const ensureFallbackRecorder = (w: number, h: number) => {
        if (fallbackRecorder) return;
        const targetW = Math.max(2, w || captureInfo.width);
        const targetH = Math.max(2, h || captureInfo.height);
        fallbackCanvas = document.createElement('canvas');
        fallbackCanvas.width = targetW;
        fallbackCanvas.height = targetH;
        fallbackCtx = getCrisp2DContext(fallbackCanvas, { alpha: false });
        if (fallbackCtx) {
          fallbackImageData = fallbackCtx.createImageData(targetW, targetH);
        }
        fallbackStream = fallbackCanvas.captureStream(0);
        fallbackTrack =
          (fallbackStream.getVideoTracks()[0] as
            | (MediaStreamTrack & { requestFrame?: () => void })
            | undefined) ?? null;
        fallbackSupportsRequestFrame = Boolean(
          fallbackTrack && typeof fallbackTrack.requestFrame === 'function'
        );
        if (!fallbackSupportsRequestFrame) {
          fallbackStream.getTracks().forEach((t) => t.stop());
          fallbackStream = fallbackCanvas.captureStream(options.fps);
          fallbackTrack =
            (fallbackStream.getVideoTracks()[0] as
              | (MediaStreamTrack & { requestFrame?: () => void })
              | undefined) ?? null;
        }
        if (hasAnyAudio) {
          try {
            if (!audioCtx || audioCtx.state === 'closed') {
              audioCtx = new AudioContext({ sampleRate: audioSampleRate });
              audioCtxRef.current = audioCtx;
            }
            if (!mixerGain) {
              mixerGain = audioCtx.createGain();
              mixerGain.gain.value = 1;
            }
            if (!silentSink) {
              silentSink = audioCtx.createGain();
              silentSink.gain.value = 0;
              silentSink.connect(audioCtx.destination);
            }
            const dest = audioCtx.createMediaStreamDestination();
            mixerGain.connect(dest);
            dest.stream.getAudioTracks().forEach((t) => fallbackStream?.addTrack(t));
            fallbackAudioReady = true;
          } catch {
            // Ignore secondary fallback audio wiring error
          }
        }

        const targetVideoBps = computeTargetBitrate({
          width: targetW,
          height: targetH,
          fps: options.fps,
          quality,
          codecKind: getCodecFamilyFromMimeOrId(fallbackMime),
        });
        try {
          fallbackRecorder = new MediaRecorder(fallbackStream, {
            videoBitsPerSecond: targetVideoBps,
            ...(hasAnyAudio ? { audioBitsPerSecond: targetAudioBps } : {}),
            ...(fallbackMime ? { mimeType: fallbackMime } : {}),
          });
        } catch {
          fallbackRecorder = new MediaRecorder(fallbackStream);
        }
        mediaRecorderRef.current = fallbackRecorder;
        fallbackRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };
        fallbackStopPromise = new Promise<void>((resolve) => {
          if (!fallbackRecorder) return resolve();
          fallbackRecorder.onstop = () => resolve();
        });
        fallbackRecorder.start(250);
      };

      const paintRawFrameToFallbackCanvas = (
        pixels: Uint8Array,
        w: number,
        h: number,
        fmtByte: number
      ) => {
        ensureFallbackRecorder(w, h);
        if (!fallbackCanvas || !fallbackCtx) return;
        if (fallbackCanvas.width !== w || fallbackCanvas.height !== h) {
          fallbackCanvas.width = w;
          fallbackCanvas.height = h;
          fallbackImageData = fallbackCtx.createImageData(w, h);
        }
        if (!fallbackImageData) {
          fallbackImageData = fallbackCtx.createImageData(w, h);
        }
        const needed = w * h * 4;
        const dst = fallbackImageData.data;
        if (fmtByte === 1) {
          if (pixels.byteOffset % 4 === 0 && dst.byteOffset % 4 === 0) {
            const pixelCount = w * h;
            const src32 = new Uint32Array(pixels.buffer, pixels.byteOffset, pixelCount);
            const dst32 = new Uint32Array(dst.buffer, dst.byteOffset, pixelCount);
            for (let i = 0; i < pixelCount; i += 1) {
              const p = src32[i];
              dst32[i] = ((p >> 16) & 0xff) | (p & 0x0000ff00) | ((p & 0xff) << 16) | 0xff000000;
            }
          } else {
            for (let i = 0; i < needed; i += 4) {
              dst[i] = pixels[i + 2];
              dst[i + 1] = pixels[i + 1];
              dst[i + 2] = pixels[i];
              dst[i + 3] = 255;
            }
          }
        } else {
          dst.set(pixels.subarray(0, needed));
        }
        fallbackCtx.putImageData(fallbackImageData, 0, 0);
        if (fallbackSupportsRequestFrame) {
          fallbackTrack?.requestFrame?.();
        }
      };

      const AUDIO_BLOCK_FRAMES = 1024;
      const sysFifoL: number[] = [];
      const sysFifoR: number[] = [];
      const micFifoL: number[] = [];
      const micFifoR: number[] = [];
      const pendingSysChunks: Array<{
        sr: number;
        ch: number;
        startTsUs: number;
        samples: Float32Array;
      }> = [];
      let sysAudioStartAligned = false;
      let sysPushedSamplesAtTargetSr = 0;
      let sysAudioInFlight = false;
      const sysResampler = {
        srcSr: 0,
        phase: 0,
        prevL: 0,
        prevR: 0,
        hasPrev: false,
      };

      const resampleInterleavedToStereo = (
        samples: Float32Array,
        startFrame: number,
        srcSr: number,
        chCount: number,
        dstL: number[],
        dstR: number[]
      ): number => {
        const totalFrames = Math.floor(samples.length / chCount);
        if (startFrame >= totalFrames) return 0;

        if (srcSr === audioSampleRate) {
          let pushed = 0;
          for (let f = startFrame; f < totalFrames; f += 1) {
            const base = f * chCount;
            const l = samples[base];
            const r = chCount > 1 ? samples[base + 1] : l;
            dstL.push(l);
            dstR.push(r);
            pushed += 1;
          }
          const lastBase = (totalFrames - 1) * chCount;
          sysResampler.srcSr = srcSr;
          sysResampler.phase = 0;
          sysResampler.prevL = samples[lastBase];
          sysResampler.prevR = chCount > 1 ? samples[lastBase + 1] : samples[lastBase];
          sysResampler.hasPrev = true;
          return pushed;
        }

        if (sysResampler.srcSr !== srcSr) {
          sysResampler.srcSr = srcSr;
          sysResampler.phase = 0;
          sysResampler.hasPrev = false;
        }

        const step = srcSr / audioSampleRate;
        let phase = sysResampler.phase;
        let pushed = 0;
        const avail = totalFrames - startFrame;

        // If continuous from previous chunk, allow negative fractional phase [-1, 0) using prevL/prevR
        while (phase < avail - 1) {
          const i0 = Math.floor(phase);
          const frac = phase - i0;
          let l0: number;
          let r0: number;
          if (i0 < 0) {
            l0 = sysResampler.hasPrev ? sysResampler.prevL : samples[startFrame * chCount];
            r0 = sysResampler.hasPrev
              ? sysResampler.prevR
              : chCount > 1
              ? samples[startFrame * chCount + 1]
              : l0;
          } else {
            const b0 = (startFrame + i0) * chCount;
            l0 = samples[b0];
            r0 = chCount > 1 ? samples[b0 + 1] : l0;
          }
          const i1 = i0 + 1;
          const b1 = (startFrame + Math.min(avail - 1, Math.max(0, i1))) * chCount;
          const l1 = samples[b1];
          const r1 = chCount > 1 ? samples[b1 + 1] : l1;

          dstL.push(l0 + (l1 - l0) * frac);
          dstR.push(r0 + (r1 - r0) * frac);
          pushed += 1;
          phase += step;
        }

        const lastBase = (totalFrames - 1) * chCount;
        sysResampler.prevL = samples[lastBase];
        sysResampler.prevR = chCount > 1 ? samples[lastBase + 1] : samples[lastBase];
        sysResampler.hasPrev = true;
        sysResampler.phase = phase - avail;
        return pushed;
      };

      const softMixSample = (a: number, b: number): number => {
        const sum = a + b;
        return sum > 0.98 || sum < -0.98 ? Math.tanh(sum * 0.92) : sum;
      };

      const drainEncodeAudioBlocks = (flushTail: boolean) => {
        if (webCodecsBroken || !audioEncoder || audioEncoder.state !== 'configured') return;
        if (!hasAnyAudio) return;

        // Keep FIFO memory bounded even if encoder stalls momentarily
        const maxQueuedSamples = audioSampleRate * 4;
        if (sysFifoL.length > maxQueuedSamples) {
          const trim = sysFifoL.length - maxQueuedSamples;
          sysFifoL.splice(0, trim);
          sysFifoR.splice(0, trim);
        }
        if (micFifoL.length > maxQueuedSamples) {
          const trim = micFifoL.length - maxQueuedSamples;
          micFifoL.splice(0, trim);
          micFifoR.splice(0, trim);
        }

        if (hasSysAudio && hasMicAudio) {
          if (!flushTail) {
            // If mic builds lead while system loopback is silent/stalled, pad sys FIFO so dual-track clock stays locked
            while (micFifoL.length >= AUDIO_BLOCK_FRAMES * 4 && sysFifoL.length < AUDIO_BLOCK_FRAMES) {
              for (let i = 0; i < AUDIO_BLOCK_FRAMES; i += 1) {
                sysFifoL.push(0);
                sysFifoR.push(0);
              }
              sysAudioStartAligned = true;
              sysPushedSamplesAtTargetSr += AUDIO_BLOCK_FRAMES;
              sysResampler.hasPrev = false;
            }
            while (sysFifoL.length >= AUDIO_BLOCK_FRAMES * 4 && micFifoL.length < AUDIO_BLOCK_FRAMES) {
              for (let i = 0; i < AUDIO_BLOCK_FRAMES; i += 1) {
                micFifoL.push(0);
                micFifoR.push(0);
              }
            }
          } else {
            const targetLen = Math.max(sysFifoL.length, micFifoL.length);
            while (sysFifoL.length < targetLen) {
              sysFifoL.push(0);
              sysFifoR.push(0);
            }
            while (micFifoL.length < targetLen) {
              micFifoL.push(0);
              micFifoR.push(0);
            }
          }
        }

        while (true) {
          const available =
            hasSysAudio && hasMicAudio
              ? Math.min(sysFifoL.length, micFifoL.length)
              : hasSysAudio
              ? sysFifoL.length
              : micFifoL.length;

          if (available <= 0) break;
          if (!flushTail && available < AUDIO_BLOCK_FRAMES) break;

          const n = flushTail ? Math.min(AUDIO_BLOCK_FRAMES, available) : AUDIO_BLOCK_FRAMES;
          const planar = new Float32Array(n * 2);

          if (hasSysAudio && hasMicAudio) {
            for (let i = 0; i < n; i += 1) {
              planar[i] = softMixSample(sysFifoL[i], micFifoL[i]);
              planar[n + i] = softMixSample(sysFifoR[i], micFifoR[i]);
            }
            sysFifoL.splice(0, n);
            sysFifoR.splice(0, n);
            micFifoL.splice(0, n);
            micFifoR.splice(0, n);
          } else if (hasSysAudio) {
            for (let i = 0; i < n; i += 1) {
              planar[i] = sysFifoL[i];
              planar[n + i] = sysFifoR[i];
            }
            sysFifoL.splice(0, n);
            sysFifoR.splice(0, n);
          } else {
            for (let i = 0; i < n; i += 1) {
              planar[i] = micFifoL[i];
              planar[n + i] = micFifoR[i];
            }
            micFifoL.splice(0, n);
            micFifoR.splice(0, n);
          }

          const tsUs = Math.round((totalAudioFrames / audioSampleRate) * 1_000_000);
          totalAudioFrames += n;
          let audioData: AudioData | null = null;
          try {
            audioData = new AudioData({
              format: 'f32-planar',
              sampleRate: audioSampleRate,
              numberOfFrames: n,
              numberOfChannels: 2,
              timestamp: tsUs,
              data: planar,
            });
            audioEncoder.encode(audioData);
            encodedAudioChunksInput += 1;
          } catch {
            // Ignore transient audio encode error
          } finally {
            audioData?.close();
          }
        }
      };

      const appendAlignedSystemChunk = (
        sr: number,
        ch: number,
        startTsUs: number,
        samples: Float32Array
      ) => {
        const chCount = Math.max(1, ch);
        const totalSrcFrames = Math.floor(samples.length / chCount);
        if (totalSrcFrames <= 0 || sr <= 0) return;

        if (firstVideoTsUs === null) {
          pendingSysChunks.push({ sr, ch: chCount, startTsUs, samples: new Float32Array(samples) });
          // Cap queued pre-video audio to ~400ms
          while (pendingSysChunks.length > 24) {
            pendingSysChunks.shift();
          }
          return;
        }

        let startFrame = 0;
        if (!sysAudioStartAligned) {
          sysAudioStartAligned = true;
          const offsetUs = startTsUs - firstVideoTsUs;
          if (offsetUs > 12_000) {
            const padFrames = Math.min(
              audioSampleRate * 2,
              Math.round((offsetUs / 1_000_000) * audioSampleRate)
            );
            for (let i = 0; i < padFrames; i += 1) {
              sysFifoL.push(0);
              sysFifoR.push(0);
            }
            sysPushedSamplesAtTargetSr += padFrames;
            sysResampler.hasPrev = false;
          } else if (offsetUs < -12_000) {
            const skipSrcFrames = Math.round(((-offsetUs) / 1_000_000) * sr);
            if (skipSrcFrames >= totalSrcFrames) {
              return;
            }
            startFrame = Math.max(0, skipSrcFrames);
          }
        } else {
          const expectedTsUs =
            firstVideoTsUs + Math.round((sysPushedSamplesAtTargetSr / audioSampleRate) * 1_000_000);
          const gapUs = startTsUs - expectedTsUs;
          if (gapUs > 45_000) {
            const padFrames = Math.min(
              audioSampleRate * 2,
              Math.round((gapUs / 1_000_000) * audioSampleRate)
            );
            for (let i = 0; i < padFrames; i += 1) {
              sysFifoL.push(0);
              sysFifoR.push(0);
            }
            sysPushedSamplesAtTargetSr += padFrames;
            sysResampler.hasPrev = false;
          } else if (gapUs < -45_000) {
            const skipSrcFrames = Math.round(((-gapUs) / 1_000_000) * sr);
            if (skipSrcFrames >= totalSrcFrames) {
              return;
            }
            startFrame = Math.max(0, skipSrcFrames);
            sysResampler.hasPrev = false;
          }
        }

        const pushed = resampleInterleavedToStereo(
          samples,
          startFrame,
          sr,
          chCount,
          sysFifoL,
          sysFifoR
        );
        sysPushedSamplesAtTargetSr += pushed;
      };

      const flushPendingSysChunksOnVideoOrigin = () => {
        if (pendingSysChunks.length === 0 || firstVideoTsUs === null) return;
        const queued = pendingSysChunks.splice(0, pendingSysChunks.length);
        for (const item of queued) {
          appendAlignedSystemChunk(item.sr, item.ch, item.startTsUs, item.samples);
        }
        drainEncodeAudioBlocks(false);
      };

      const routeSystemAudioToFallbackGraph = (
        sr: number,
        ch: number,
        samples: Float32Array
      ) => {
        if (!fallbackAudioReady || !audioCtx || !mixerGain) return;
        const chCount = Math.max(1, ch);
        const frames = Math.floor(samples.length / chCount);
        if (frames <= 0 || sr <= 0) return;

        try {
          if (audioCtx.state === 'suspended') {
            void audioCtx.resume().catch(() => {});
          }
          const buf = audioCtx.createBuffer(Math.min(2, chCount), frames, sr);
          if (chCount === 1) {
            buf.getChannelData(0).set(samples.subarray(0, frames));
          } else {
            const c0 = buf.getChannelData(0);
            const c1 = buf.getChannelData(1);
            for (let i = 0; i < frames; i += 1) {
              const base = i * chCount;
              c0[i] = samples[base];
              c1[i] = samples[base + 1];
            }
          }
          const srcNode = audioCtx.createBufferSource();
          srcNode.buffer = buf;
          srcNode.connect(mixerGain);
          const now = audioCtx.currentTime;
          if (nextFallbackAudioTime < now - 0.12 || nextFallbackAudioTime > now + 0.45) {
            nextFallbackAudioTime = now + 0.02;
          }
          const startAt = Math.max(now + 0.004, nextFallbackAudioTime);
          srcNode.start(startAt);
          nextFallbackAudioTime = startAt + frames / sr;
        } catch {
          // Ignore secondary fallback audio scheduling error
        }
      };

      const pollSystemAudioOnce = async () => {
        if (
          sysAudioInFlight ||
          !hasSysAudio ||
          !kadrDesktop.pollNativeAudioChunk ||
          !nativeSessionActiveRef.current ||
          nativePausedRef.current
        ) {
          return;
        }
        sysAudioInFlight = true;
        try {
          const raw = await kadrDesktop.pollNativeAudioChunk();
          const bytes = toUint8Array(raw);
          if (bytes.byteLength < 20) return;
          const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          const sr = dv.getUint32(0, true);
          const ch = dv.getUint32(4, true);
          const tsLo = dv.getUint32(8, true);
          const tsHi = dv.getUint32(12, true);
          const startTsUs = tsHi * 4294967296 + tsLo;
          const sampleBytes = bytes.byteLength - 16;
          const floatCount = Math.floor(sampleBytes / 4);
          if (sr <= 0 || ch <= 0 || floatCount <= 0) return;

          const samples = new Float32Array(floatCount);
          if ((bytes.byteOffset + 16) % 4 === 0) {
            samples.set(new Float32Array(bytes.buffer, bytes.byteOffset + 16, floatCount));
          } else {
            for (let i = 0; i < floatCount; i += 1) {
              samples[i] = dv.getFloat32(16 + i * 4, true);
            }
          }

          if (!webCodecsBroken && webCodecsProfile) {
            appendAlignedSystemChunk(sr, ch, startTsUs, samples);
            drainEncodeAudioBlocks(false);
          } else {
            routeSystemAudioToFallbackGraph(sr, ch, samples);
          }
        } catch {
          // Ignore transient audio poll error
        } finally {
          sysAudioInFlight = false;
        }
      };

      if (webCodecsProfile) {
        const targetVideoBps = computeTargetBitrate({
          width: captureInfo.width,
          height: captureInfo.height,
          fps: options.fps,
          quality,
          codecKind: getCodecFamilyFromMimeOrId(webCodecsProfile.videoCodec),
        });

        if (webCodecsProfile.container === 'mp4') {
          const target = new Mp4Muxer.ArrayBufferTarget();
          mp4Muxer = new Mp4Muxer.Muxer({
            target,
            video: {
              codec: 'avc',
              width: captureInfo.width,
              height: captureInfo.height,
              frameRate: options.fps,
            },
            ...(webCodecsProfile.audioCodec
              ? {
                  audio: {
                    codec: 'aac',
                    numberOfChannels: 2,
                    sampleRate: audioSampleRate,
                  },
                }
              : {}),
            fastStart: 'in-memory',
            firstTimestampBehavior: 'offset',
          });
        } else {
          const target = new WebmMuxer.ArrayBufferTarget();
          webmMuxer = new WebmMuxer.Muxer({
            target,
            video: {
              codec: webCodecsProfile.muxerVideoCodec,
              width: captureInfo.width,
              height: captureInfo.height,
              frameRate: options.fps,
            },
            ...(webCodecsProfile.audioCodec
              ? {
                  audio: {
                    codec: 'A_OPUS',
                    numberOfChannels: 2,
                    sampleRate: audioSampleRate,
                  },
                }
              : {}),
            firstTimestampBehavior: 'offset',
          });
        }

        const defaultAudioDurUs = Math.max(
          1000,
          Math.round((AUDIO_BLOCK_FRAMES / audioSampleRate) * 1_000_000)
        );

        videoEncoder = new VideoEncoder({
          output: (chunk, meta) => {
            if (webCodecsBroken) return;
            try {
              const data = new Uint8Array(chunk.byteLength);
              chunk.copyTo(data);
              const rawTs = Number.isFinite(chunk.timestamp) && chunk.timestamp >= 0 ? chunk.timestamp : 0;
              const muxTs = rawTs > lastMuxedVideoTsUs ? rawTs : lastMuxedVideoTsUs + frameDurUs;
              lastMuxedVideoTsUs = muxTs;
              const rawDur = chunk.duration;
              const safeDur =
                typeof rawDur === 'number' && Number.isFinite(rawDur) && rawDur > 0
                  ? rawDur
                  : frameDurUs;
              if (meta?.decoderConfig) {
                hasVideoDecoderConfig = true;
              }
              if (mp4Muxer) {
                mp4Muxer.addVideoChunkRaw(data, chunk.type, muxTs, safeDur, meta);
                muxedVideoChunkCount += 1;
              } else if (webmMuxer) {
                webmMuxer.addVideoChunkRaw(data, chunk.type, muxTs, meta);
                muxedVideoChunkCount += 1;
              }
            } catch {
              webCodecsBroken = true;
            }
          },
          error: () => {
            webCodecsBroken = true;
          },
        });

        try {
          videoEncoder.configure({
            codec: webCodecsProfile.videoCodec,
            width: captureInfo.width,
            height: captureInfo.height,
            bitrate: targetVideoBps,
            framerate: options.fps,
            latencyMode: 'realtime',
            hardwareAcceleration: webCodecsProfile.hardwareAcceleration,
            ...(webCodecsProfile.container === 'mp4'
              ? ({ avc: { format: 'avc' } } as Partial<VideoEncoderConfig>)
              : {}),
          });
        } catch {
          try {
            videoEncoder.configure({
              codec: webCodecsProfile.videoCodec,
              width: captureInfo.width,
              height: captureInfo.height,
              bitrate: targetVideoBps,
              framerate: options.fps,
              hardwareAcceleration: 'no-preference',
              ...(webCodecsProfile.container === 'mp4'
                ? ({ avc: { format: 'avc' } } as Partial<VideoEncoderConfig>)
                : {}),
            });
          } catch {
            webCodecsBroken = true;
          }
        }

        if (!webCodecsBroken && webCodecsProfile.audioCodec && hasAnyAudio) {
          audioEncoder = new AudioEncoder({
            output: (chunk, meta) => {
              if (webCodecsBroken) return;
              try {
                const data = new Uint8Array(chunk.byteLength);
                chunk.copyTo(data);
                const rawTs =
                  Number.isFinite(chunk.timestamp) && chunk.timestamp >= 0 ? chunk.timestamp : 0;
                const muxTs =
                  rawTs > lastMuxedAudioTsUs ? rawTs : lastMuxedAudioTsUs + defaultAudioDurUs;
                lastMuxedAudioTsUs = muxTs;
                const rawDur = chunk.duration;
                const safeDur =
                  typeof rawDur === 'number' && Number.isFinite(rawDur) && rawDur > 0
                    ? rawDur
                    : defaultAudioDurUs;
                if (mp4Muxer) {
                  mp4Muxer.addAudioChunkRaw(data, chunk.type, muxTs, safeDur, meta);
                  muxedAudioChunkCount += 1;
                } else if (webmMuxer) {
                  webmMuxer.addAudioChunkRaw(data, chunk.type, muxTs, meta);
                  muxedAudioChunkCount += 1;
                }
              } catch {
                // Ignore transient mux audio chunk error
              }
            },
            error: () => {
              // Handled in finalizeSession if 0 audio chunks were muxed
            },
          });
          audioEncoder.configure({
            codec: webCodecsProfile.audioCodec,
            sampleRate: audioSampleRate,
            numberOfChannels: 2,
            bitrate: targetAudioBps,
          });

          if (hasMicAudio && audioCtx && mixerGain && silentSink) {
            const attachMicScriptFallback = () => {
              if (!audioCtx || !mixerGain || !silentSink || scriptProc || !nativeSessionActiveRef.current) {
                return;
              }
              scriptProc = audioCtx.createScriptProcessor(1024, 2, 2);
              scriptProcRef.current = scriptProc;
              scriptProc.onaudioprocess = (ev) => {
                if (
                  !nativeSessionActiveRef.current ||
                  nativePausedRef.current ||
                  !audioEncoder ||
                  audioEncoder.state !== 'configured' ||
                  firstVideoTsUs === null
                ) {
                  return;
                }
                const inBuf = ev.inputBuffer;
                const n = inBuf.length;
                const chCount = Math.min(2, inBuf.numberOfChannels);
                const l = inBuf.getChannelData(0);
                const r = chCount > 1 ? inBuf.getChannelData(1) : l;
                for (let i = 0; i < n; i += 1) {
                  micFifoL.push(l[i]);
                  micFifoR.push(r[i]);
                }
                drainEncodeAudioBlocks(false);
              };
              mixerGain.connect(scriptProc);
              scriptProc.connect(silentSink);
            };

            if (typeof AudioWorkletNode !== 'undefined' && audioCtx.audioWorklet) {
              const workletCode = `
                class ZoomixMicPcmProcessor extends AudioWorkletProcessor {
                  process(inputs) {
                    const input = inputs[0];
                    if (input && input.length > 0 && input[0] && input[0].length > 0) {
                      const left = new Float32Array(input[0]);
                      const right = input.length > 1 && input[1] ? new Float32Array(input[1]) : new Float32Array(left);
                      this.port.postMessage({ l: left, r: right }, [left.buffer, right.buffer]);
                    }
                    return true;
                  }
                }
                registerProcessor('zoomix-mic-pcm', ZoomixMicPcmProcessor);
              `;
              audioWorkletUrl = URL.createObjectURL(
                new Blob([workletCode], { type: 'application/javascript' })
              );
              void audioCtx.audioWorklet
                .addModule(audioWorkletUrl)
                .then(() => {
                  if (!nativeSessionActiveRef.current || !audioCtx || !mixerGain || !silentSink) {
                    return;
                  }
                  const node = new AudioWorkletNode(audioCtx, 'zoomix-mic-pcm', {
                    numberOfInputs: 1,
                    numberOfOutputs: 1,
                    channelCount: 2,
                    channelCountMode: 'explicit',
                  });
                  node.port.onmessage = (ev: MessageEvent<{ l: Float32Array; r: Float32Array }>) => {
                    if (
                      !nativeSessionActiveRef.current ||
                      nativePausedRef.current ||
                      !audioEncoder ||
                      audioEncoder.state !== 'configured' ||
                      firstVideoTsUs === null
                    ) {
                      return;
                    }
                    const { l, r } = ev.data || {};
                    if (!l || l.length === 0) return;
                    for (let i = 0; i < l.length; i += 1) {
                      micFifoL.push(l[i]);
                      micFifoR.push(r && r.length === l.length ? r[i] : l[i]);
                    }
                    drainEncodeAudioBlocks(false);
                  };
                  mixerGain.connect(node);
                  node.connect(silentSink);
                  audioWorkletNode = node;
                })
                .catch(() => {
                  attachMicScriptFallback();
                });
            } else {
              attachMicScriptFallback();
            }
          }
        }

        if (webCodecsBroken) {
          ensureFallbackRecorder(captureInfo.width, captureInfo.height);
        }
      } else {
        ensureFallbackRecorder(captureInfo.width, captureInfo.height);
      }

      if (hasSysAudio && kadrDesktop.pollNativeAudioChunk) {
        audioPollTimer = window.setInterval(() => {
          void pollSystemAudioOnce();
        }, 18);
      }

      if (webcamRecorder) {
        try {
          webcamRecorder.start(1000);
        } catch {
          // Ignore secondary webcam recorder failure
        }
      }

      nativeSessionActiveRef.current = true;
      nativePausedRef.current = false;
      pausedAccumRef.current = 0;
      startTimeRef.current = performance.now();
      setIsRecording(true);
      setIsPaused(false);
      setElapsedSeconds(0);

      let frameLoopStopped = false;
      let framePollTimer: number | null = null;
      let frameInFlight = false;
      let lastSeq = 0;
      let encodedFrameCount = 0;
      let finalizing = false;
      const maxEncodeQueue = options.fps >= 120 ? 12 : options.fps >= 60 ? 10 : 8;

      const processCapturedFrameBytes = (bytes: Uint8Array): boolean => {
        if (bytes.byteLength < 24) return false;
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const seq = dv.getUint32(0, true);
        const w = dv.getUint32(4, true);
        const h = dv.getUint32(8, true);
        const tsLo = dv.getUint32(12, true);
        const tsHi = dv.getUint32(16, true);
        const tsUs = tsHi * 4294967296 + tsLo;
        const fmtByte = bytes[20];
        const isClosed = (bytes[21] & 1) !== 0;

        if (isClosed) {
          return true;
        }

        const needed = w * h * 4;
        if (seq > lastSeq && w > 0 && h > 0 && bytes.byteLength >= 24 + needed) {
          lastSeq = seq;
          const pixels = bytes.subarray(24, 24 + needed);

          // Avoid copying multi-megabyte snapshots on every frame once WebCodecs is actively encoding
          if (encodedFrameCount === 0 || webCodecsBroken || !webCodecsProfile) {
            if (!latestFrameSnapshot || latestFrameSnapshot.pixels.byteLength !== needed) {
              latestFrameSnapshot = { w, h, fmtByte, pixels: new Uint8Array(needed) };
            } else {
              latestFrameSnapshot.w = w;
              latestFrameSnapshot.h = h;
              latestFrameSnapshot.fmtByte = fmtByte;
            }
            latestFrameSnapshot.pixels.set(pixels);
          }

          if (firstVideoTsUs === null) {
            firstVideoTsUs = tsUs;
            firstVideoPerfMs = Math.max(
              0,
              performance.now() - startTimeRef.current - pausedAccumRef.current
            );
            flushPendingSysChunksOnVideoOrigin();
          }
          const relVideoTsUs = Math.max(0, tsUs - firstVideoTsUs);

          if (!webCodecsBroken && videoEncoder && videoEncoder.state === 'configured') {
            if (videoEncoder.encodeQueueSize < maxEncodeQueue) {
              const safeVideoTsUs =
                relVideoTsUs > lastEncodedVideoTsUs
                  ? relVideoTsUs
                  : lastEncodedVideoTsUs + frameDurUs;
              lastEncodedVideoTsUs = safeVideoTsUs;
              let vf: VideoFrame | null = null;
              try {
                vf = new VideoFrame(pixels, {
                  format: fmtByte === 1 ? 'BGRA' : 'RGBA',
                  codedWidth: w,
                  codedHeight: h,
                  timestamp: safeVideoTsUs,
                  duration: frameDurUs,
                });
                const isKey = encodedFrameCount % (options.fps * 2) === 0;
                videoEncoder.encode(vf, { keyFrame: isKey });
                encodedFrameCount += 1;
              } catch {
                webCodecsBroken = true;
                paintRawFrameToFallbackCanvas(pixels, w, h, fmtByte);
                encodedFrameCount += 1;
              } finally {
                vf?.close();
              }
            }
          } else {
            paintRawFrameToFallbackCanvas(pixels, w, h, fmtByte);
            encodedFrameCount += 1;
          }
        }
        return false;
      };

      const finalizeSession = async () => {
        if (finalizing) return;
        finalizing = true;
        frameLoopStopped = true;
        nativeSessionActiveRef.current = false;
        nativePausedRef.current = false;
        nativeStopFnRef.current = null;

        if (framePollTimer !== null) {
          window.clearTimeout(framePollTimer);
          framePollTimer = null;
        }
        if (audioPollTimer !== null) {
          window.clearInterval(audioPollTimer);
          audioPollTimer = null;
        }
        if (cursorPollId !== null) {
          window.clearInterval(cursorPollId);
          cursorPollId = null;
        }
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }

        // Wait briefly for any in-flight frame poll to settle and ensure at least 1 frame on ultra-short recordings
        if (frameInFlight) {
          for (let i = 0; i < 8 && frameInFlight; i += 1) {
            await new Promise((r) => window.setTimeout(r, 15));
          }
        }
        if (!isCancellingRef.current && lastSeq === 0 && kadrDesktop.pollNativeCaptureFrame) {
          try {
            const raw = await kadrDesktop.pollNativeCaptureFrame(lastSeq);
            processCapturedFrameBytes(toUint8Array(raw));
          } catch {
            // ignore
          }
        }

        if (!isCancellingRef.current && hasSysAudio && kadrDesktop.pollNativeAudioChunk) {
          try {
            await pollSystemAudioOnce();
          } catch {
            // ignore
          }
        }
        if (!isCancellingRef.current && !webCodecsBroken && webCodecsProfile) {
          drainEncodeAudioBlocks(true);
        }

        if (audioWorkletNode) {
          try {
            audioWorkletNode.port.onmessage = null;
            audioWorkletNode.disconnect();
          } catch {
            // ignore
          }
          audioWorkletNode = null;
        }
        if (audioWorkletUrl) {
          URL.revokeObjectURL(audioWorkletUrl);
          audioWorkletUrl = null;
        }
        if (scriptProc) {
          try {
            scriptProc.disconnect();
          } catch {
            // ignore
          }
          scriptProc = null;
          scriptProcRef.current = null;
        }

        await kadrDesktop.stopNativeCapture?.().catch(() => {});
        kadrDesktop.stopCursorTracker?.().catch(() => {});

        if (webcamRecorder && webcamRecorder.state !== 'inactive') {
          try {
            webcamRecorder.stop();
          } catch {
            // ignore
          }
          if (webcamStopPromise) {
            await Promise.race([
              webcamStopPromise,
              new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
            ]);
          }
        }

        const wasCancelled = isCancellingRef.current;
        const webcamChunksSnapshot = [...webcamChunksRef.current];
        const webcamMimeSnapshot = webcamRecorder?.mimeType || 'video/webm';

        let outputBlob: Blob | null = null;
        let finalMime = outputMime;

        if (!wasCancelled && webCodecsProfile && !webCodecsBroken && (mp4Muxer || webmMuxer)) {
          try {
            if (videoEncoder && videoEncoder.state === 'configured') {
              await videoEncoder.flush();
              videoEncoder.close();
            }
          } catch {
            // ignore flush error
          }
          // Guarantee MP4 audio track receives at least 1 silent AAC frame with decoderConfig when audio was declared
          if (
            mp4Muxer &&
            webCodecsProfile.audioCodec &&
            audioEncoder &&
            audioEncoder.state === 'configured' &&
            encodedAudioChunksInput === 0
          ) {
            try {
              const silentSamples = 1024;
              const silentData = new AudioData({
                format: 'f32-planar',
                sampleRate: audioSampleRate,
                numberOfFrames: silentSamples,
                numberOfChannels: 2,
                timestamp: 0,
                data: new Float32Array(silentSamples * 2),
              });
              try {
                audioEncoder.encode(silentData);
                encodedAudioChunksInput += 1;
              } finally {
                silentData.close();
              }
            } catch {
              // ignore silent seed error
            }
          }
          try {
            if (audioEncoder && audioEncoder.state === 'configured') {
              await audioEncoder.flush();
              audioEncoder.close();
            }
          } catch {
            // ignore flush error
          }

          try {
            const mp4AudioReady =
              !webCodecsProfile.audioCodec || muxedAudioChunkCount > 0;
            if (mp4Muxer && muxedVideoChunkCount > 0 && hasVideoDecoderConfig && mp4AudioReady) {
              mp4Muxer.finalize();
              if (mp4Muxer.target.buffer.byteLength > 0) {
                outputBlob = new Blob([mp4Muxer.target.buffer], { type: 'video/mp4' });
                finalMime = 'video/mp4';
              }
            } else if (webmMuxer && muxedVideoChunkCount > 0) {
              webmMuxer.finalize();
              if (webmMuxer.target.buffer.byteLength > 0) {
                outputBlob = new Blob([webmMuxer.target.buffer], { type: 'video/webm' });
                finalMime = 'video/webm';
              }
            }
          } catch {
            outputBlob = null;
          }
        } else {
          try {
            if (videoEncoder && videoEncoder.state === 'configured') {
              videoEncoder.close();
            }
          } catch {
            // ignore
          }
          try {
            if (audioEncoder && audioEncoder.state === 'configured') {
              audioEncoder.close();
            }
          } catch {
            // ignore
          }
        }

        // Last-resort recovery: if WebCodecs produced no usable output, synthesize from MediaRecorder + latest frame
        if (!wasCancelled && (!outputBlob || outputBlob.size === 0) && !fallbackRecorder && latestFrameSnapshot) {
          try {
            paintRawFrameToFallbackCanvas(
              latestFrameSnapshot.pixels,
              latestFrameSnapshot.w,
              latestFrameSnapshot.h,
              latestFrameSnapshot.fmtByte
            );
            await new Promise((r) => window.setTimeout(r, 180));
            if (latestFrameSnapshot) {
              paintRawFrameToFallbackCanvas(
                latestFrameSnapshot.pixels,
                latestFrameSnapshot.w,
                latestFrameSnapshot.h,
                latestFrameSnapshot.fmtByte
              );
            }
          } catch {
            // ignore recovery error
          }
        }

        if ((!outputBlob || outputBlob.size === 0) && fallbackRecorder) {
          if (fallbackRecorder.state !== 'inactive') {
            try {
              fallbackRecorder.requestData?.();
            } catch {
              // ignore
            }
            try {
              fallbackRecorder.stop();
            } catch {
              // ignore
            }
          }
          if (fallbackStopPromise) {
            await Promise.race([
              fallbackStopPromise,
              new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
            ]);
          }
          fallbackStream?.getTracks().forEach((t) => t.stop());
          finalMime = fallbackRecorder.mimeType || fallbackMime || 'video/webm';
          if (!wasCancelled && chunksRef.current.length > 0) {
            outputBlob = new Blob(chunksRef.current, { type: finalMime });
          }
        } else if (fallbackRecorder) {
          if (fallbackRecorder.state !== 'inactive') {
            try {
              fallbackRecorder.stop();
            } catch {
              // ignore
            }
          }
          fallbackStream?.getTracks().forEach((t) => t.stop());
        }

        mediaRecorderRef.current = null;
        cleanupStreams();
        setIsRecording(false);
        setIsPaused(false);

        if (wasCancelled) {
          setElapsedSeconds(0);
          return;
        }

        if (!outputBlob || outputBlob.size === 0) {
          setElapsedSeconds(0);
          onNotice('error', 'fileDecodeError');
          return;
        }

        const url = URL.createObjectURL(outputBlob);

        let recordedWebcam: RecordedWebcamClip | null = null;
        if (webcamChunksSnapshot.length > 0) {
          try {
            const camBlob = new Blob(webcamChunksSnapshot, { type: webcamMimeSnapshot });
            const camUrl = URL.createObjectURL(camBlob);
            const camMeta = await probeVideoMetadata(camUrl, Math.max(1, elapsedSecondsRef.current));
            recordedWebcam = {
              url: camUrl,
              width: camMeta.width,
              height: camMeta.height,
            };
          } catch {
            recordedWebcam = null;
          }
        }

        let probed: { width: number; height: number; duration: number; hasAudio: boolean };
        try {
          probed = await probeVideoMetadata(url, Math.max(1, elapsedSecondsRef.current));
        } catch {
          probed = {
            width: captureInfo.width,
            height: captureInfo.height,
            duration: Math.max(1, elapsedSecondsRef.current),
            hasAudio: hasAnyAudio,
          };
        }

        const recordedCursorTrack: CursorPoint[] = [];
        const videoOriginUs = firstVideoTsUs;
        const fallbackOriginMs = firstVideoPerfMs ?? 0;
        for (const sample of rawCursorSamples) {
          let sec: number;
          if (videoOriginUs !== null && sample.timeUs !== null) {
            sec = Math.max(0, (sample.timeUs - videoOriginUs) / 1_000_000);
          } else {
            sec = Math.max(0, (sample.fallbackMs - fallbackOriginMs) / 1000);
          }
          const roundedSec = Number(sec.toFixed(3));
          const last = recordedCursorTrack[recordedCursorTrack.length - 1];
          if (last && roundedSec <= last.time) {
            last.x = sample.x;
            last.y = sample.y;
            if (sample.isClick) {
              last.isClick = true;
            }
            if (sample.shape) {
              last.shape = sample.shape;
            } else {
              delete last.shape;
            }
            continue;
          }
          recordedCursorTrack.push({
            time: roundedSec,
            x: sample.x,
            y: sample.y,
            ...(sample.isClick ? { isClick: true } : {}),
            ...(sample.shape ? { shape: sample.shape } : {}),
          });
        }

        const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
        onComplete(
          {
            url,
            name: `screen-recording-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`,
            width: probed.width || captureInfo.width,
            height: probed.height || captureInfo.height,
            duration: probed.duration,
            hasAudio: hasAnyAudio,
            origin: 'recorded',
            cursorTrack: recordedCursorTrack.length > 0 ? recordedCursorTrack : undefined,
            capturedQuality: quality,
            capturedFps: options.fps,
            clickSoundBakedIn: Boolean(hasSysAudio && liveClickSoundPlayed),
            cursorBakedIn: !wantSeparateCustomCursor,
          },
          recordedWebcam
        );
        setElapsedSeconds(0);
      };

      nativeStopFnRef.current = finalizeSession;

      const targetFrameIntervalMs = Math.max(2, Math.floor(1000 / (Math.max(15, options.fps) * 1.6)));
      const tickFrameLoop = async () => {
        if (frameLoopStopped || !nativeSessionActiveRef.current) return;
        const loopStarted = performance.now();
        if (!nativePausedRef.current && !frameInFlight) {
          frameInFlight = true;
          try {
            const raw = await kadrDesktop.pollNativeCaptureFrame!(lastSeq);
            const shouldStop = processCapturedFrameBytes(toUint8Array(raw));
            if (shouldStop) {
              void finalizeSession();
              return;
            }
          } catch {
            // Ignore transient frame poll error
          } finally {
            frameInFlight = false;
          }
        }

        if (!frameLoopStopped) {
          const elapsedMs = performance.now() - loopStarted;
          const nextDelayMs = Math.max(1, Math.round(targetFrameIntervalMs - elapsedMs));
          framePollTimer = window.setTimeout(tickFrameLoop, nextDelayMs);
        }
      };

      framePollTimer = window.setTimeout(tickFrameLoop, 0);

      let maxDurationReached = false;
      timerRef.current = window.setInterval(() => {
        if (!nativeSessionActiveRef.current || nativePausedRef.current) return;
        const sec = (performance.now() - startTimeRef.current - pausedAccumRef.current) / 1000;
        const clampedSec = Math.max(0, sec);
        setElapsedSeconds(clampedSec);
        elapsedSecondsRef.current = clampedSec;

        if (
          options.maxDurationSeconds &&
          !maxDurationReached &&
          clampedSec >= options.maxDurationSeconds
        ) {
          maxDurationReached = true;
          options.onMaxDurationReached?.();
          void finalizeSession();
        }
      }, 200);
    },
    [cleanupStreams, onComplete, onNotice]
  );

  const startRecording = useCallback(
    async (options: RecorderOptions) => {
      const kadrDesktop = getDesktopBridge();

      // Desktop Tauri native capture path (zero Chromium getDisplayMedia popup)
      if (options.desktopTarget && kadrDesktop?.startNativeCapture) {
        await startNativeDesktopRecording(options, kadrDesktop);
        return;
      }

      if (!isSupported) {
        onNotice('error', 'browserNoScreenCapture');
        return;
      }

      if (checkDisplayCaptureBlockedByPolicy()) {
        setIsPolicyBlocked(true);
        onNotice('warning', 'iframeBlockedNotice');
        return;
      }

      isCancellingRef.current = false;
      chunksRef.current = [];
      webcamChunksRef.current = [];
      liveCursorConfigRef.current = options.cursorConfig;
      if (options.cursorConfig?.clickSound) {
        warmUpClickSoundAudio();
      }

      const quality: RecordingQuality = options.quality || 'excellent';
      const videoConstraints = buildDisplayCaptureConstraints(
        quality,
        options.fps,
        Boolean(options.hideSystemCursor),
        false
      );

      let displayStream: MediaStream;
      try {
        try {
          displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: videoConstraints,
            audio: options.includeSystemAudio,
          });
        } catch (firstErr) {
          const errName = firstErr instanceof DOMException ? firstErr.name : '';
          const errMsg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';

          if (
            errMsg.includes('permissions policy') ||
            errMsg.includes('disallowed') ||
            errMsg.includes('feature policy')
          ) {
            setIsPolicyBlocked(true);
            onNotice('warning', 'iframeBlockedNotice');
            return;
          }

          if (
            errName === 'NotSupportedError' ||
            errName === 'OverconstrainedError' ||
            errName === 'TypeError'
          ) {
            try {
              const { resizeMode: _dropResize, ...withoutResize } = videoConstraints;
              displayStream = await navigator.mediaDevices.getDisplayMedia({
                video: withoutResize,
                audio: options.includeSystemAudio,
              });
            } catch {
              try {
                displayStream = await navigator.mediaDevices.getDisplayMedia({
                  video: {
                    frameRate: { ideal: options.fps },
                    cursor: options.hideSystemCursor ? 'never' : 'always',
                  } as MediaTrackConstraints,
                  audio: options.includeSystemAudio,
                });
              } catch {
                displayStream = await navigator.mediaDevices.getDisplayMedia({
                  video: true,
                  audio: false,
                });
              }
            }
          } else {
            throw firstErr;
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (
          msg.includes('permissions policy') ||
          msg.includes('disallowed') ||
          msg.includes('feature policy')
        ) {
          setIsPolicyBlocked(true);
          onNotice('warning', 'iframeBlockedNotice');
        } else {
          onNotice('warning', 'screenDeniedNotice');
        }
        return;
      }

      displayStreamRef.current = displayStream;

      const videoTrack = displayStream.getVideoTracks()[0];
      if (videoTrack) {
        try {
          if ('contentHint' in videoTrack) {
            videoTrack.contentHint = 'detail';
          }
        } catch {
          // Ignore unsupported contentHint assignment
        }
      }

      const systemAudioTracks = displayStream.getAudioTracks();
      if (options.includeSystemAudio && systemAudioTracks.length === 0) {
        onNotice('warning', 'systemAudioMissingNotice');
      }

      let micStream: MediaStream | null = null;
      if (options.includeMicAudio && navigator.mediaDevices.getUserMedia) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
          micStreamRef.current = micStream;
        } catch {
          onNotice('warning', 'micDeniedNotice');
        }
      }

      const combinedStream = new MediaStream();
      const recordedVideoTrack: MediaStreamTrack | null = displayStream.getVideoTracks()[0] || null;
      if (recordedVideoTrack) {
        combinedStream.addTrack(recordedVideoTrack);
      }

      const hasSysAudio = systemAudioTracks.length > 0;
      const hasMicAudio = Boolean(micStream && micStream.getAudioTracks().length > 0);
      const hasAnyAudio = hasSysAudio || hasMicAudio;

      if (hasSysAudio && hasMicAudio && micStream) {
        try {
          const audioCtx = new AudioContext();
          audioCtxRef.current = audioCtx;
          const dest = audioCtx.createMediaStreamDestination();

          const sysSource = audioCtx.createMediaStreamSource(new MediaStream(systemAudioTracks));
          const micSource = audioCtx.createMediaStreamSource(micStream);
          sysSource.connect(dest);
          micSource.connect(dest);

          dest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
        } catch {
          systemAudioTracks.forEach((t) => combinedStream.addTrack(t));
        }
      } else if (hasSysAudio) {
        systemAudioTracks.forEach((t) => combinedStream.addTrack(t));
      } else if (hasMicAudio && micStream) {
        micStream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
      }

      for (let c = 3; c >= 1; c--) {
        if (isCancellingRef.current) {
          cleanupStreams();
          setCountdown(null);
          return;
        }
        setCountdown(c);
        await new Promise((res) => window.setTimeout(res, 650));
      }
      setCountdown(null);

      const selectedMime = selectPreferredRecordingMime(hasAnyAudio, quality);
      const trackSettings = recordedVideoTrack?.getSettings?.();
      const physBounds = getPhysicalDisplayBounds();
      const recWidth = Number(trackSettings?.width) || physBounds.physicalWidth;
      const recHeight = Number(trackSettings?.height) || physBounds.physicalHeight;
      const targetVideoBps = computeTargetBitrate({
        width: recWidth,
        height: recHeight,
        fps: options.fps,
        quality,
        codecKind: getCodecFamilyFromMimeOrId(selectedMime || ''),
      });
      const targetAudioBps = getTargetAudioBitrate(quality);

      const recorderOptions: MediaRecorderOptions = {
        videoBitsPerSecond: targetVideoBps,
        ...(hasAnyAudio ? { audioBitsPerSecond: targetAudioBps } : {}),
        ...(selectedMime ? { mimeType: selectedMime } : {}),
      };

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(combinedStream, recorderOptions);
      } catch {
        recorder = selectedMime
          ? new MediaRecorder(combinedStream, { mimeType: selectedMime })
          : new MediaRecorder(combinedStream);
      }

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      const recordedCursorTrack: CursorPoint[] = [];
      let cursorPollId: number | null = null;
      let cursorPollInFlight = false;
      let prevLeftDown = false;
      let liveClickSoundPlayed = false;

      if (kadrDesktop?.getCursorNormalized) {
        await Promise.race([
          kadrDesktop.startCursorTracker?.(options.cursorConfig).catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, 120)),
        ]);
        const cursorPollIntervalMs = options.fps >= 120 ? 8 : options.fps >= 60 ? 14 : 25;
        cursorPollId = window.setInterval(async () => {
          if (
            cursorPollInFlight ||
            !mediaRecorderRef.current ||
            mediaRecorderRef.current.state !== 'recording'
          ) {
            return;
          }
          cursorPollInFlight = true;
          try {
            const sampleTimeMs = performance.now();
            const pt = await kadrDesktop.getCursorNormalized!();
            const isLeftDown = Boolean(pt.leftDown);
            const justClicked = isLeftDown && !prevLeftDown;
            prevLeftDown = isLeftDown;
            if (justClicked && liveCursorConfigRef.current?.clickSound) {
              playClickSoundEffect();
              liveClickSoundPlayed = true;
            }
            const liveElapsedSec = Math.max(
              0,
              (sampleTimeMs - startTimeRef.current - pausedAccumRef.current) / 1000
            );
            const shape = normalizeCursorShape(pt.shape);
            recordedCursorTrack.push({
              time: Number(liveElapsedSec.toFixed(3)),
              x: Number(pt.x.toFixed(4)),
              y: Number(pt.y.toFixed(4)),
              ...(justClicked ? { isClick: true } : {}),
              ...(shape ? { shape } : {}),
            });
          } catch {
            // Ignore transient cursor read error
          } finally {
            cursorPollInFlight = false;
          }
        }, cursorPollIntervalMs);
      }

      let webcamRecorder: MediaRecorder | null = null;
      let webcamStopPromise: Promise<void> | null = null;
      const sourceCamTrack = options.webcamStream?.getVideoTracks().find((t) => t.readyState === 'live');
      if (sourceCamTrack) {
        try {
          const clonedCamTrack = sourceCamTrack.clone();
          const camRecStream = new MediaStream([clonedCamTrack]);
          webcamRecStreamRef.current = camRecStream;
          const camMime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(
            (m) => MediaRecorder.isTypeSupported(m)
          );
          webcamRecorder = camMime
            ? new MediaRecorder(camRecStream, { mimeType: camMime, videoBitsPerSecond: 1_800_000 })
            : new MediaRecorder(camRecStream, { videoBitsPerSecond: 1_800_000 });
          webcamRecorderRef.current = webcamRecorder;
          webcamRecorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              webcamChunksRef.current.push(ev.data);
            }
          };
          webcamStopPromise = new Promise<void>((resolve) => {
            if (!webcamRecorder) return resolve();
            webcamRecorder.onstop = () => resolve();
          });
        } catch {
          webcamRecorder = null;
          webcamStopPromise = null;
          webcamRecStreamRef.current?.getTracks().forEach((t) => t.stop());
          webcamRecStreamRef.current = null;
        }
      }

      recorder.onstop = async () => {
        if (cursorPollId !== null) {
          window.clearInterval(cursorPollId);
          cursorPollId = null;
        }
        if (webcamRecorder && webcamRecorder.state !== 'inactive') {
          try {
            webcamRecorder.stop();
          } catch {
            // ignore
          }
          if (webcamStopPromise) {
            await Promise.race([
              webcamStopPromise,
              new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
            ]);
          }
        }
        kadrDesktop?.stopCursorTracker?.().catch(() => {});
        const wasCancelled = isCancellingRef.current;
        const webcamChunksSnapshot = [...webcamChunksRef.current];
        const webcamMimeSnapshot = webcamRecorder?.mimeType || 'video/webm';
        cleanupStreams();
        setIsRecording(false);
        setIsPaused(false);

        if (wasCancelled) {
          setElapsedSeconds(0);
          return;
        }

        if (chunksRef.current.length === 0) {
          setElapsedSeconds(0);
          onNotice('error', 'fileDecodeError');
          return;
        }

        const mime = recorder.mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        const url = URL.createObjectURL(blob);

        let recordedWebcam: RecordedWebcamClip | null = null;
        if (webcamChunksSnapshot.length > 0) {
          try {
            const camBlob = new Blob(webcamChunksSnapshot, { type: webcamMimeSnapshot });
            const camUrl = URL.createObjectURL(camBlob);
            const camMeta = await probeVideoMetadata(camUrl, Math.max(1, elapsedSecondsRef.current));
            recordedWebcam = {
              url: camUrl,
              width: camMeta.width,
              height: camMeta.height,
            };
          } catch {
            recordedWebcam = null;
          }
        }

        let probed: { width: number; height: number; duration: number; hasAudio: boolean };
        try {
          probed = await probeVideoMetadata(url, Math.max(1, elapsedSecondsRef.current));
        } catch {
          const fallbackBounds = getPhysicalDisplayBounds();
          probed = {
            width: Number(trackSettings?.width) || fallbackBounds.physicalWidth,
            height: Number(trackSettings?.height) || fallbackBounds.physicalHeight,
            duration: Math.max(1, elapsedSecondsRef.current),
            hasAudio: hasAnyAudio,
          };
        }
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        onComplete(
          {
            url,
            name: `screen-recording-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`,
            width: probed.width,
            height: probed.height,
            duration: probed.duration,
            hasAudio: hasAnyAudio,
            origin: 'recorded',
            cursorTrack: recordedCursorTrack.length > 0 ? recordedCursorTrack : undefined,
            capturedQuality: quality,
            capturedFps: options.fps,
            clickSoundBakedIn: Boolean(hasSysAudio && liveClickSoundPlayed),
            cursorBakedIn: true,
          },
          recordedWebcam
        );
        setElapsedSeconds(0);
      };

      displayStream.getVideoTracks()[0].onended = () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      };

      if (webcamRecorder) {
        try {
          webcamRecorder.start(1000);
        } catch {
          // Ignore secondary webcam recorder failure
        }
      }
      pausedAccumRef.current = 0;
      startTimeRef.current = performance.now();
      recorder.start(1000);
      setIsRecording(true);
      setIsPaused(false);
      setElapsedSeconds(0);

      let maxDurationReached = false;
      timerRef.current = window.setInterval(() => {
        if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'paused') return;
        const sec = (performance.now() - startTimeRef.current - pausedAccumRef.current) / 1000;
        const clampedSec = Math.max(0, sec);
        setElapsedSeconds(clampedSec);
        elapsedSecondsRef.current = clampedSec;

        if (
          options.maxDurationSeconds &&
          !maxDurationReached &&
          clampedSec >= options.maxDurationSeconds
        ) {
          maxDurationReached = true;
          options.onMaxDurationReached?.();
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        }
      }, 200);
    },
    [cleanupStreams, isSupported, onComplete, onNotice, startNativeDesktopRecording]
  );

  const stopRecording = useCallback(() => {
    if (nativeSessionActiveRef.current && nativeStopFnRef.current) {
      void nativeStopFnRef.current();
      return;
    }
    if (webcamRecorderRef.current && webcamRecorderRef.current.state !== 'inactive') {
      try {
        webcamRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const cancelRecording = useCallback(() => {
    isCancellingRef.current = true;
    setCountdown(null);
    if (nativeSessionActiveRef.current && nativeStopFnRef.current) {
      void nativeStopFnRef.current();
      return;
    }
    if (webcamRecorderRef.current && webcamRecorderRef.current.state !== 'inactive') {
      try {
        webcamRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupStreams();
      setIsRecording(false);
      setIsPaused(false);
      setElapsedSeconds(0);
    }
  }, [cleanupStreams]);

  const togglePause = useCallback(() => {
    const kadrDesktop = getDesktopBridge();
    const camRec = webcamRecorderRef.current;

    if (nativeSessionActiveRef.current) {
      const nextPaused = !nativePausedRef.current;
      nativePausedRef.current = nextPaused;
      if (nextPaused) {
        if (mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.pause();
        }
        if (camRec && camRec.state === 'recording') camRec.pause();
        pauseStartedRef.current = performance.now();
        setIsPaused(true);
      } else {
        pausedAccumRef.current += performance.now() - pauseStartedRef.current;
        if (mediaRecorderRef.current?.state === 'paused') {
          mediaRecorderRef.current.resume();
        }
        if (camRec && camRec.state === 'paused') camRec.resume();
        setIsPaused(false);
      }
      kadrDesktop?.pauseNativeCapture?.(nextPaused).catch(() => {});
      kadrDesktop?.setCursorTrackerPaused?.(nextPaused).catch(() => {});
      return;
    }

    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      if (camRec && camRec.state === 'recording') camRec.pause();
      pauseStartedRef.current = performance.now();
      setIsPaused(true);
      kadrDesktop?.setCursorTrackerPaused?.(true).catch(() => {});
    } else if (rec.state === 'paused') {
      pausedAccumRef.current += performance.now() - pauseStartedRef.current;
      rec.resume();
      if (camRec && camRec.state === 'paused') camRec.resume();
      setIsPaused(false);
      kadrDesktop?.setCursorTrackerPaused?.(false).catch(() => {});
    }
  }, []);

  return {
    isSupported,
    isPolicyBlocked,
    isRecording,
    isPaused,
    elapsedSeconds,
    countdown,
    startRecording,
    stopRecording,
    cancelRecording,
    togglePause,
    updateLiveCursorConfig,
  };
}

export async function probeVideoMetadata(
  url: string,
  fallbackDuration = 5
): Promise<{ width: number; height: number; duration: number; hasAudio: boolean }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.playsInline = true;
    if (url.startsWith('http://') || url.startsWith('https://')) {
      v.crossOrigin = 'anonymous';
    }
    v.src = url;

    let settled = false;
    let probeTimeoutId: number | null = null;

    const cleanup = () => {
      if (probeTimeoutId !== null) {
        window.clearTimeout(probeTimeoutId);
        probeTimeoutId = null;
      }
      v.onloadedmetadata = null;
      v.onerror = null;
      v.ontimeupdate = null;
    };

    const checkAudio = () => {
      const anyVid = v as HTMLVideoElement & {
        mozHasAudio?: boolean;
        webkitAudioDecodedByteCount?: number;
        audioTracks?: { length: number };
      };
      if (typeof anyVid.mozHasAudio === 'boolean') return anyVid.mozHasAudio;
      if (typeof anyVid.audioTracks?.length === 'number') return anyVid.audioTracks.length > 0;
      if (typeof anyVid.webkitAudioDecodedByteCount === 'number' && anyVid.webkitAudioDecodedByteCount > 0) {
        return true;
      }
      return true;
    };

    probeTimeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      const width = v.videoWidth || 1280;
      const height = v.videoHeight || 720;
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : fallbackDuration;
      cleanup();
      resolve({ width, height, duration: dur, hasAudio: checkAudio() });
    }, 4000);

    v.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('VIDEO_DECODE_ERROR'));
    };

    v.onloadedmetadata = () => {
      if (settled) return;
      const width = v.videoWidth || 1280;
      const height = v.videoHeight || 720;

      if (Number.isFinite(v.duration) && v.duration > 0) {
        settled = true;
        const dur = v.duration;
        cleanup();
        resolve({ width, height, duration: dur, hasAudio: checkAudio() });
      } else {
        v.currentTime = 1e10;
        v.ontimeupdate = () => {
          if (settled) return;
          settled = true;
          v.ontimeupdate = null;
          const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : fallbackDuration;
          v.currentTime = 0;
          cleanup();
          resolve({ width, height, duration: dur, hasAudio: checkAudio() });
        };
      }
    };
  });
}
