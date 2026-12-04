import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CursorConfig,
  CursorPoint,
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
  shouldSnap1to1Draw,
} from '../utils/encodingProfile';
import { playClickSoundEffect, warmUpClickSoundAudio } from '../utils/clickSound';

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
  | 'iframeBlockedNotice';

export interface RecordedWebcamClip {
  url: string;
  width: number;
  height: number;
}

export interface ScreenRecorderCallbacks {
  onComplete: (source: VideoSource, recordedWebcam?: RecordedWebcamClip | null) => void;
  onNotice: (tone: 'warning' | 'error' | 'info', messageKey: RecorderNoticeKey) => void;
}

function checkDisplayCaptureBlockedByPolicy(): boolean {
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
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const pausedAccumRef = useRef<number>(0);
  const pauseStartedRef = useRef<number>(0);
  const isCancellingRef = useRef<boolean>(false);
  const elapsedSecondsRef = useRef<number>(0);
  const cropIntervalRef = useRef<number | null>(null);
  const cropRvfcRef = useRef<{ video: HTMLVideoElement; id: number } | null>(null);
  const cropPollIntervalRef = useRef<number | null>(null);
  const cropVideoRef = useRef<HTMLVideoElement | null>(null);
  const cropStreamRef = useRef<MediaStream | null>(null);
  const liveCursorConfigRef = useRef<CursorConfig | undefined>(undefined);

  const updateLiveCursorConfig = useCallback((cfg?: CursorConfig) => {
    liveCursorConfigRef.current = cfg;
    if (cfg?.clickSound) {
      warmUpClickSoundAudio();
    }
  }, []);

  const isSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) &&
    typeof MediaRecorder !== 'undefined';

  const cleanupStreams = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (cropIntervalRef.current !== null) {
      window.clearInterval(cropIntervalRef.current);
      cropIntervalRef.current = null;
    }
    if (cropRvfcRef.current) {
      const rvfc = cropRvfcRef.current;
      const vidWithRvfc = rvfc.video as HTMLVideoElement & {
        cancelVideoFrameCallback?: (handle: number) => void;
      };
      vidWithRvfc.cancelVideoFrameCallback?.(rvfc.id);
      cropRvfcRef.current = null;
    }
    if (cropPollIntervalRef.current !== null) {
      window.clearInterval(cropPollIntervalRef.current);
      cropPollIntervalRef.current = null;
    }
    if (cropVideoRef.current) {
      cropVideoRef.current.pause();
      cropVideoRef.current.srcObject = null;
      cropVideoRef.current = null;
    }
    cropStreamRef.current?.getTracks().forEach((t) => t.stop());
    cropStreamRef.current = null;
    webcamRecStreamRef.current?.getTracks().forEach((t) => t.stop());
    webcamRecStreamRef.current = null;
    webcamRecorderRef.current = null;
    displayStreamRef.current?.getTracks().forEach((t) => t.stop());
    displayStreamRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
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

  const startRecording = useCallback(
    async (options: RecorderOptions) => {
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
      const useWindowPopupComposite = Boolean(
        options.desktopTarget && !options.desktopTarget.isScreen && options.includeWindowPopups
      );

      const videoConstraints = buildDisplayCaptureConstraints(
        quality,
        options.fps,
        Boolean(options.hideSystemCursor),
        useWindowPopupComposite
      );

      const kadrDesktopBridge = (window as unknown as {
        kadrDesktop?: {
          prepareCaptureTarget?: (target: {
            sourceId: string;
            targetTitle: string;
            isScreen: boolean;
            displayId: string;
            includeSystemAudio: boolean;
            includeWindowPopups?: boolean;
          } | null) => Promise<boolean>;
          getWindowCrop?: () => Promise<{
            x: number;
            y: number;
            width: number;
            height: number;
            pixelWidth: number;
            pixelHeight: number;
          } | null>;
          getCursorNormalized?: () => Promise<{ x: number; y: number; leftDown?: boolean }>;
          startCursorTracker?: (cfg?: CursorConfig) => Promise<boolean>;
          setCursorTrackerPaused?: (paused: boolean) => Promise<boolean>;
          stopCursorTracker?: () => Promise<boolean>;
          beginScreenSharePrompt?: () => Promise<boolean>;
          finishScreenSharePrompt?: (activeCapture?: boolean) => Promise<boolean>;
        };
      }).kadrDesktop;

      if (options.desktopTarget && kadrDesktopBridge?.prepareCaptureTarget) {
        await kadrDesktopBridge
          .prepareCaptureTarget({
            sourceId: options.desktopTarget.id,
            targetTitle: options.desktopTarget.name,
            isScreen: options.desktopTarget.isScreen,
            displayId: options.desktopTarget.displayId,
            includeSystemAudio: options.includeSystemAudio,
            includeWindowPopups: Boolean(options.includeWindowPopups),
          })
          .catch(() => {});
      }

      // Fire synchronously (no await) so getDisplayMedia keeps user-activation privilege
      kadrDesktopBridge?.beginScreenSharePrompt?.().catch(() => {});

      let displayStream: MediaStream;
      let acquiredDisplayStream = false;
      try {
        try {
          displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: videoConstraints,
            audio: options.includeSystemAudio,
          });
          acquiredDisplayStream = true;
        } catch (firstErr) {
          const errName = firstErr instanceof DOMException ? firstErr.name : '';
          const errMsg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';

          // Detect iframe permissions-policy denial
          if (
            errMsg.includes('permissions policy') ||
            errMsg.includes('disallowed') ||
            errMsg.includes('feature policy')
          ) {
            setIsPolicyBlocked(true);
            onNotice('warning', 'iframeBlockedNotice');
            return;
          }

          // Some browsers/OS reject resizeMode, width/height caps, frameRate, or audio:true;
          // drop only resizeMode first (keeping fps + cursor), then simplify video constraints.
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
              acquiredDisplayStream = true;
            } catch {
              try {
                displayStream = await navigator.mediaDevices.getDisplayMedia({
                  video: {
                    frameRate: { ideal: options.fps },
                    cursor: options.hideSystemCursor ? 'never' : 'always',
                  } as MediaTrackConstraints,
                  audio: options.includeSystemAudio,
                });
                acquiredDisplayStream = true;
              } catch {
                displayStream = await navigator.mediaDevices.getDisplayMedia({
                  video: true,
                  audio: false,
                });
                acquiredDisplayStream = true;
              }
            }
          } else {
            throw firstErr;
          }
        }
      } catch (err) {
        kadrDesktopBridge?.prepareCaptureTarget?.(null).catch(() => {});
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
      } finally {
        kadrDesktopBridge?.finishScreenSharePrompt?.(acquiredDisplayStream).catch(() => {});
      }

      displayStreamRef.current = displayStream;

      // Hint encoder to preserve razor-sharp UI/text details in screen captures across all quality levels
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

      // Verify whether system audio was actually granted
      const systemAudioTracks = displayStream.getAudioTracks();
      if (options.includeSystemAudio && systemAudioTracks.length === 0) {
        onNotice('warning', 'systemAudioMissingNotice');
      }

      // Optional microphone stream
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

      // Build combined MediaStream (Video + Mixed Audio if any)
      const combinedStream = new MediaStream();
      let recordedVideoTrack: MediaStreamTrack | null = displayStream.getVideoTracks()[0] || null;

      let recordedCrop: { x: number; y: number; width: number; height: number } | null = null;
      let windowCropPollId: number | null = null;

      if (useWindowPopupComposite && kadrDesktopBridge?.getWindowCrop && recordedVideoTrack) {
        try {
          const initialCrop = await kadrDesktopBridge.getWindowCrop();
          if (initialCrop) {
            recordedCrop = initialCrop;
            const cropVideo = document.createElement('video');
            cropVideo.muted = true;
            cropVideo.playsInline = true;
            cropVideo.srcObject = new MediaStream([recordedVideoTrack]);
            cropVideoRef.current = cropVideo;

            await new Promise<void>((resolve) => {
              if (cropVideo.readyState >= 1 && cropVideo.videoWidth > 0) {
                resolve();
                return;
              }
              const timer = window.setTimeout(() => resolve(), 800);
              cropVideo.onloadedmetadata = () => {
                window.clearTimeout(timer);
                resolve();
              };
            });
            await cropVideo.play().catch(() => {});

            let outW = initialCrop.pixelWidth;
            let outH = initialCrop.pixelHeight;
            if (quality !== 'excellent') {
              const isPortraitCrop = outH > outW;
              const capW = quality === 'good' ? (isPortraitCrop ? 1080 : 1920) : isPortraitCrop ? 720 : 1280;
              const capH = quality === 'good' ? (isPortraitCrop ? 1920 : 1080) : isPortraitCrop ? 1280 : 720;
              const scale = Math.min(1, capW / Math.max(1, outW), capH / Math.max(1, outH));
              outW = Math.round(outW * scale);
              outH = Math.round(outH * scale);
            }
            outW = Math.max(2, outW & ~1);
            outH = Math.max(2, outH & ~1);

            const cropCanvas = document.createElement('canvas');
            cropCanvas.width = outW;
            cropCanvas.height = outH;
            const cropCtx = getCrisp2DContext(cropCanvas, { alpha: false });

            if (cropCtx) {
              let activeCrop = initialCrop;
              let fetchingCrop = false;

              let croppedStream = cropCanvas.captureStream(0);
              let croppedTrack = croppedStream.getVideoTracks()[0] as
                | (MediaStreamTrack & { requestFrame?: () => void })
                | undefined;
              const supportsRequestFrame = Boolean(
                croppedTrack && typeof croppedTrack.requestFrame === 'function'
              );
              if (!supportsRequestFrame) {
                croppedStream.getTracks().forEach((t) => t.stop());
                croppedStream = cropCanvas.captureStream(options.fps);
                croppedTrack = croppedStream.getVideoTracks()[0] as
                  | (MediaStreamTrack & { requestFrame?: () => void })
                  | undefined;
              }
              cropStreamRef.current = croppedStream;

              if (croppedTrack) {
                try {
                  if ('contentHint' in croppedTrack) {
                    croppedTrack.contentHint = 'detail';
                  }
                } catch {
                  // ignore contentHint error
                }
                recordedVideoTrack = croppedTrack;
              }

              const drawCropFrame = () => {
                if (mediaRecorderRef.current?.state === 'paused') return;
                const vw = cropVideo.videoWidth;
                const vh = cropVideo.videoHeight;
                if (vw <= 0 || vh <= 0) return;

                const sx = Math.max(0, Math.min(vw - 2, Math.round(activeCrop.x * vw)));
                const sy = Math.max(0, Math.min(vh - 2, Math.round(activeCrop.y * vh)));
                const sw = Math.max(2, Math.min(vw - sx, Math.round(activeCrop.width * vw)));
                const sh = Math.max(2, Math.min(vh - sy, Math.round(activeCrop.height * vh)));

                const snap = shouldSnap1to1Draw(0, 0, outW, outH, sw, sh);
                if (snap.snapped) {
                  cropCtx.imageSmoothingEnabled = false;
                } else {
                  cropCtx.imageSmoothingEnabled = true;
                  cropCtx.imageSmoothingQuality = 'high';
                }
                cropCtx.drawImage(cropVideo, sx, sy, sw, sh, 0, 0, outW, outH);
                if (supportsRequestFrame) {
                  croppedTrack?.requestFrame?.();
                }
              };

              drawCropFrame();

              const cropVidRvfc = cropVideo as HTMLVideoElement & {
                requestVideoFrameCallback?: (
                  cb: (now: DOMHighResTimeStamp, metadata: unknown) => void
                ) => number;
              };
              if (typeof cropVidRvfc.requestVideoFrameCallback === 'function') {
                const minFrameGapMs = 1000 / options.fps;
                let lastPushTime = 0;
                const onCropFrame = (now: DOMHighResTimeStamp) => {
                  if (!cropVideoRef.current || cropVideoRef.current !== cropVideo) return;
                  if (now - lastPushTime >= minFrameGapMs * 0.8) {
                    drawCropFrame();
                    lastPushTime = now;
                  }
                  const nextId = cropVidRvfc.requestVideoFrameCallback!(onCropFrame);
                  cropRvfcRef.current = { video: cropVideo, id: nextId };
                };
                const firstId = cropVidRvfc.requestVideoFrameCallback(onCropFrame);
                cropRvfcRef.current = { video: cropVideo, id: firstId };
              } else {
                cropIntervalRef.current = window.setInterval(
                  drawCropFrame,
                  Math.max(8, Math.round(1000 / options.fps))
                );
              }

              cropPollIntervalRef.current = window.setInterval(() => {
                if (fetchingCrop || !kadrDesktopBridge.getWindowCrop) return;
                fetchingCrop = true;
                kadrDesktopBridge
                  .getWindowCrop()
                  .then((next) => {
                    if (next) {
                      activeCrop = next;
                      recordedCrop = next;
                    }
                  })
                  .catch(() => {})
                  .finally(() => {
                    fetchingCrop = false;
                  });
              }, 50);
            }
          }
        } catch {
          // Fallback silently to raw displayStream video track
        }
      } else if (
        options.desktopTarget &&
        !options.desktopTarget.isScreen &&
        kadrDesktopBridge?.getWindowCrop
      ) {
        try {
          const initialCrop = await kadrDesktopBridge.getWindowCrop();
          if (initialCrop) {
            recordedCrop = initialCrop;
            let fetchingWinCrop = false;
            windowCropPollId = window.setInterval(() => {
              if (fetchingWinCrop || !kadrDesktopBridge.getWindowCrop) return;
              fetchingWinCrop = true;
              kadrDesktopBridge
                .getWindowCrop()
                .then((next) => {
                  if (next) recordedCrop = next;
                })
                .catch(() => {})
                .finally(() => {
                  fetchingWinCrop = false;
                });
            }, 60);
          }
        } catch {
          // Ignore window crop polling fallback
        }
      }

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

      // Short 3-2-1 countdown so user can focus target window
      for (let c = 3; c >= 1; c--) {
        if (isCancellingRef.current) {
          kadrDesktopBridge?.finishScreenSharePrompt?.(false).catch(() => {});
          kadrDesktopBridge?.prepareCaptureTarget?.(null).catch(() => {});
          cleanupStreams();
          setCountdown(null);
          return;
        }
        setCountdown(c);
        await new Promise((res) => window.setTimeout(res, 650));
      }
      setCountdown(null);

      // Select highest supported codec profile & proportional quality/FPS/resolution bitrate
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
      const kadrDesktop = kadrDesktopBridge;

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
            }
            const liveElapsedSec = Math.max(
              0,
              (sampleTimeMs - startTimeRef.current - pausedAccumRef.current) / 1000
            );
            let nx = pt.x;
            let ny = pt.y;
            if (recordedCrop && recordedCrop.width > 0.005 && recordedCrop.height > 0.005) {
              nx = Math.max(0, Math.min(1, (pt.x - recordedCrop.x) / recordedCrop.width));
              ny = Math.max(0, Math.min(1, (pt.y - recordedCrop.y) / recordedCrop.height));
            }
            recordedCursorTrack.push({
              time: Number(liveElapsedSec.toFixed(3)),
              x: Number(nx.toFixed(4)),
              y: Number(ny.toFixed(4)),
              ...(justClicked ? { isClick: true } : {}),
            });
          } catch {
            // Ignore transient cursor read error
          } finally {
            cursorPollInFlight = false;
          }
        }, cursorPollIntervalMs);
      }

      // Optional concurrent webcam video-only recorder using cloned video track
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
        if (windowCropPollId !== null) {
          window.clearInterval(windowCropPollId);
          windowCropPollId = null;
        }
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
        kadrDesktop?.finishScreenSharePrompt?.(false).catch(() => {});
        kadrDesktop?.prepareCaptureTarget?.(null).catch(() => {});
        const wasCancelled = isCancellingRef.current;
        const webcamChunksSnapshot = [...webcamChunksRef.current];
        const webcamMimeSnapshot = webcamRecorder?.mimeType || 'video/webm';
        cleanupStreams();
        setIsRecording(false);
        setIsPaused(false);

        if (wasCancelled || chunksRef.current.length === 0) {
          setElapsedSeconds(0);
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

        const probed = await probeVideoMetadata(url, Math.max(1, elapsedSecondsRef.current));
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
          },
          recordedWebcam
        );
        setElapsedSeconds(0);
      };

      // Handle user stopping screen share from browser native bar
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
    [cleanupStreams, isSupported, onComplete, onNotice]
  );

  const stopRecording = useCallback(() => {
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
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    const camRec = webcamRecorderRef.current;
    const kadrDesktop = (window as unknown as {
      kadrDesktop?: { setCursorTrackerPaused?: (paused: boolean) => Promise<boolean> };
    }).kadrDesktop;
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
    v.src = url;

    const cleanup = () => {
      v.onloadedmetadata = null;
      v.onerror = null;
      v.ontimeupdate = null;
    };

    v.onerror = () => {
      cleanup();
      reject(new Error('VIDEO_DECODE_ERROR'));
    };

    v.onloadedmetadata = () => {
      const width = v.videoWidth || 1280;
      const height = v.videoHeight || 720;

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

      if (Number.isFinite(v.duration) && v.duration > 0) {
        const dur = v.duration;
        cleanup();
        resolve({ width, height, duration: dur, hasAudio: checkAudio() });
      } else {
        v.currentTime = 1e10;
        v.ontimeupdate = () => {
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
