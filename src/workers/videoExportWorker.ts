import * as Mp4Muxer from 'mp4-muxer';
import * as WebmMuxer from 'webm-muxer';

export interface ExportWorkerInitPayload {
  extension: 'mp4' | 'webm';
  muxerVideoCodec: 'avc' | 'hevc' | 'V_VP9' | 'V_VP8';
  videoConfig: VideoEncoderConfig;
  fps: number;
  gopIntervalFrames: number;
  audio?: {
    muxerCodec: 'aac' | 'opus' | 'A_OPUS';
    encoderConfig: AudioEncoderConfig;
    sampleRate: number;
    numberOfChannels: number;
  };
}

export type ExportWorkerInboundMessage =
  | { type: 'init'; payload: ExportWorkerInitPayload }
  | {
      type: 'frame';
      frameIndex: number;
      frame: VideoFrame | ImageBitmap;
      timestampUs: number;
      durationUs: number;
      keyFrame: boolean;
    }
  | {
      type: 'audio-pcm';
      channels: Float32Array[];
      sampleRate: number;
      numberOfFrames: number;
      timestampUs: number;
    }
  | { type: 'finalize' }
  | { type: 'cancel' };

export type ExportWorkerOutboundMessage =
  | { type: 'ready' }
  | { type: 'credit' }
  | { type: 'encoded-progress'; encodedFrames: number }
  | { type: 'complete'; buffer: ArrayBuffer; byteLength: number }
  | { type: 'error'; message: string };

const MAX_VIDEO_ENCODE_QUEUE = 3;
const MAX_AUDIO_ENCODE_QUEUE = 12;

let cancelled = false;
let fatalError: Error | null = null;
let fpsValue = 30;
let gopFrames = 60;
let encodedVideoFrames = 0;

let mp4Muxer: Mp4Muxer.Muxer<Mp4Muxer.ArrayBufferTarget> | null = null;
let webmMuxer: WebmMuxer.Muxer<WebmMuxer.ArrayBufferTarget> | null = null;
let mp4Target: Mp4Muxer.ArrayBufferTarget | null = null;
let webmTarget: WebmMuxer.ArrayBufferTarget | null = null;

let videoEncoder: VideoEncoder | null = null;
let audioEncoder: AudioEncoder | null = null;

let videoDrainWaiters: (() => void)[] = [];
let audioDrainWaiters: (() => void)[] = [];

// Serialize inbound commands so init -> frames/audio -> finalize run in deterministic order
let workQueue: Promise<void> = Promise.resolve();

function postMsg(msg: ExportWorkerOutboundMessage, transfer?: Transferable[]) {
  if (transfer && transfer.length > 0) {
    (self as unknown as Worker).postMessage(msg, transfer);
  } else {
    (self as unknown as Worker).postMessage(msg);
  }
}

function wakeWaiters(waiters: (() => void)[]) {
  while (waiters.length > 0) {
    const fn = waiters.shift();
    if (fn) fn();
  }
}

function failWorker(err: unknown) {
  const errorObj = err instanceof Error ? err : new Error(String(err || 'Worker encoding error'));
  if (!fatalError) {
    fatalError = errorObj;
    wakeWaiters(videoDrainWaiters);
    wakeWaiters(audioDrainWaiters);
    if (!cancelled) {
      postMsg({ type: 'error', message: errorObj.message });
    }
  }
}

function cleanupWorkerResources() {
  wakeWaiters(videoDrainWaiters);
  wakeWaiters(audioDrainWaiters);
  try {
    if (videoEncoder && videoEncoder.state !== 'closed') {
      videoEncoder.close();
    }
  } catch {
    // ignore close error
  }
  try {
    if (audioEncoder && audioEncoder.state !== 'closed') {
      audioEncoder.close();
    }
  } catch {
    // ignore close error
  }
  videoEncoder = null;
  audioEncoder = null;
}

async function waitForVideoEncoderRoom(): Promise<void> {
  while (
    !cancelled &&
    !fatalError &&
    videoEncoder &&
    videoEncoder.state === 'configured' &&
    videoEncoder.encodeQueueSize >= MAX_VIDEO_ENCODE_QUEUE
  ) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 25);
      videoDrainWaiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

async function waitForAudioEncoderRoom(): Promise<void> {
  while (
    !cancelled &&
    !fatalError &&
    audioEncoder &&
    audioEncoder.state === 'configured' &&
    audioEncoder.encodeQueueSize >= MAX_AUDIO_ENCODE_QUEUE
  ) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 20);
      audioDrainWaiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

async function handleInit(payload: ExportWorkerInitPayload): Promise<void> {
  cancelled = false;
  fatalError = null;
  fpsValue = Math.max(1, Math.round(payload.fps || 30));
  gopFrames = Math.max(1, Math.round(payload.gopIntervalFrames || fpsValue * 2));
  encodedVideoFrames = 0;

  const evenWidth = Math.max(2, Math.round((payload.videoConfig.width || 1920) / 2) * 2);
  const evenHeight = Math.max(2, Math.round((payload.videoConfig.height || 1080) / 2) * 2);

  if (payload.extension === 'mp4') {
    mp4Target = new Mp4Muxer.ArrayBufferTarget();
    const mp4VideoCodec = payload.muxerVideoCodec === 'hevc' ? 'hevc' : 'avc';
    mp4Muxer = new Mp4Muxer.Muxer({
      target: mp4Target,
      video: {
        codec: mp4VideoCodec,
        width: evenWidth,
        height: evenHeight,
        frameRate: fpsValue,
      },
      ...(payload.audio
        ? {
            audio: {
              codec: payload.audio.muxerCodec === 'opus' ? 'opus' : 'aac',
              numberOfChannels: payload.audio.numberOfChannels,
              sampleRate: payload.audio.sampleRate,
            },
          }
        : {}),
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
    webmMuxer = null;
    webmTarget = null;
  } else {
    webmTarget = new WebmMuxer.ArrayBufferTarget();
    webmMuxer = new WebmMuxer.Muxer({
      target: webmTarget,
      video: {
        codec: payload.muxerVideoCodec === 'V_VP8' ? 'V_VP8' : 'V_VP9',
        width: evenWidth,
        height: evenHeight,
        frameRate: fpsValue,
      },
      ...(payload.audio
        ? {
            audio: {
              codec: 'A_OPUS',
              numberOfChannels: payload.audio.numberOfChannels,
              sampleRate: payload.audio.sampleRate,
            },
          }
        : {}),
      firstTimestampBehavior: 'offset',
    });
    mp4Muxer = null;
    mp4Target = null;
  }

  let expectedChunkIndex = 0;

  videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (cancelled || fatalError) return;
      try {
        // Re-assert exact CFR presentation timestamp & duration for clean NLE stts tables
        const cfrPtsUs = Math.round((expectedChunkIndex * 1_000_000) / fpsValue);
        const safeTimestamp =
          Math.abs(chunk.timestamp - cfrPtsUs) <= Math.round(500_000 / fpsValue)
            ? chunk.timestamp
            : cfrPtsUs;
        expectedChunkIndex += 1;

        if (mp4Muxer) {
          mp4Muxer.addVideoChunk(chunk, meta, safeTimestamp);
        } else if (webmMuxer) {
          webmMuxer.addVideoChunk(chunk, meta, safeTimestamp);
        }

        encodedVideoFrames += 1;
        if (encodedVideoFrames % 6 === 0 || encodedVideoFrames === 1) {
          postMsg({ type: 'encoded-progress', encodedFrames: encodedVideoFrames });
        }
      } catch (err) {
        failWorker(err);
      }
    },
    error: (err) => {
      failWorker(err);
    },
  });

  if (typeof videoEncoder.addEventListener === 'function') {
    videoEncoder.addEventListener('dequeue', () => {
      if (!videoEncoder || videoEncoder.encodeQueueSize < MAX_VIDEO_ENCODE_QUEUE) {
        wakeWaiters(videoDrainWaiters);
      }
    });
  }

  videoEncoder.configure({
    ...payload.videoConfig,
    width: evenWidth,
    height: evenHeight,
    framerate: fpsValue,
  });

  if (payload.audio) {
    let lastAudioTimestampUs = Number.NEGATIVE_INFINITY;
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        if (cancelled || fatalError) return;
        try {
          let ts = chunk.timestamp;
          if (ts <= lastAudioTimestampUs) {
            ts = lastAudioTimestampUs + 1;
          }
          lastAudioTimestampUs = ts;

          if (mp4Muxer) {
            mp4Muxer.addAudioChunk(chunk, meta, ts);
          } else if (webmMuxer) {
            webmMuxer.addAudioChunk(chunk, meta, ts);
          }
        } catch (err) {
          failWorker(err);
        }
      },
      error: (err) => {
        failWorker(err);
      },
    });

    if (typeof audioEncoder.addEventListener === 'function') {
      audioEncoder.addEventListener('dequeue', () => {
        if (!audioEncoder || audioEncoder.encodeQueueSize < MAX_AUDIO_ENCODE_QUEUE) {
          wakeWaiters(audioDrainWaiters);
        }
      });
    }

    audioEncoder.configure(payload.audio.encoderConfig);
  }

  postMsg({ type: 'ready' });
}

async function handleFrame(msg: Extract<ExportWorkerInboundMessage, { type: 'frame' }>): Promise<void> {
  const inbound = msg.frame;
  let videoFrame: VideoFrame | null = null;
  try {
    if (cancelled || fatalError || !videoEncoder || videoEncoder.state !== 'configured') {
      return;
    }

    await waitForVideoEncoderRoom();
    if (cancelled || fatalError || !videoEncoder || videoEncoder.state !== 'configured') {
      return;
    }

    if (typeof VideoFrame !== 'undefined' && inbound instanceof VideoFrame) {
      videoFrame = inbound;
    } else {
      videoFrame = new VideoFrame(inbound as ImageBitmap, {
        timestamp: msg.timestampUs,
        duration: msg.durationUs,
      });
      try {
        (inbound as ImageBitmap).close();
      } catch {
        // ignore close error
      }
    }

    const isKey = msg.keyFrame || msg.frameIndex % gopFrames === 0;
    videoEncoder.encode(videoFrame, { keyFrame: isKey });
  } catch (err) {
    failWorker(err);
  } finally {
    try {
      videoFrame?.close();
    } catch {
      // ignore
    }
    try {
      if (inbound !== videoFrame && 'close' in inbound && typeof inbound.close === 'function') {
        inbound.close();
      }
    } catch {
      // ignore
    }
    if (!cancelled && !fatalError) {
      postMsg({ type: 'credit' });
    }
  }
}

async function handleAudioPcm(
  msg: Extract<ExportWorkerInboundMessage, { type: 'audio-pcm' }>
): Promise<void> {
  if (cancelled || fatalError || !audioEncoder || audioEncoder.state !== 'configured') {
    return;
  }

  await waitForAudioEncoderRoom();
  if (cancelled || fatalError || !audioEncoder || audioEncoder.state !== 'configured') {
    return;
  }

  const numCh = msg.channels.length;
  const numFrames = msg.numberOfFrames;
  if (numCh === 0 || numFrames <= 0) return;

  const planar = new Float32Array(numCh * numFrames);
  for (let ch = 0; ch < numCh; ch++) {
    planar.set(msg.channels[ch].subarray(0, numFrames), ch * numFrames);
  }

  let audioData: AudioData | null = null;
  try {
    audioData = new AudioData({
      format: 'f32-planar',
      sampleRate: msg.sampleRate,
      numberOfFrames: numFrames,
      numberOfChannels: numCh,
      timestamp: msg.timestampUs,
      data: planar,
    });
    audioEncoder.encode(audioData);
  } catch (err) {
    failWorker(err);
  } finally {
    try {
      audioData?.close();
    } catch {
      // ignore
    }
  }
}

async function handleFinalize(): Promise<void> {
  if (cancelled || fatalError) return;

  try {
    if (videoEncoder && videoEncoder.state === 'configured') {
      await videoEncoder.flush();
    }
    if (audioEncoder && audioEncoder.state === 'configured') {
      await audioEncoder.flush();
    }
    if (fatalError || cancelled) return;

    cleanupWorkerResources();

    if (mp4Muxer && mp4Target) {
      mp4Muxer.finalize();
      const buffer = mp4Target.buffer;
      postMsg({ type: 'complete', buffer, byteLength: buffer.byteLength }, [buffer]);
    } else if (webmMuxer && webmTarget) {
      webmMuxer.finalize();
      const buffer = webmTarget.buffer;
      postMsg({ type: 'complete', buffer, byteLength: buffer.byteLength }, [buffer]);
    } else {
      throw new Error('Muxer not initialized');
    }
  } catch (err) {
    failWorker(err);
  }
}

self.onmessage = (event: MessageEvent<ExportWorkerInboundMessage>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'cancel') {
    cancelled = true;
    // Close any transferred frames in flight gracefully on drain
    cleanupWorkerResources();
    return;
  }

  workQueue = workQueue
    .then(async () => {
      if (cancelled) {
        if (msg.type === 'frame') {
          try {
            msg.frame.close();
          } catch {
            // ignore
          }
        }
        return;
      }

      if (msg.type === 'init') {
        await handleInit(msg.payload);
      } else if (msg.type === 'frame') {
        await handleFrame(msg);
      } else if (msg.type === 'audio-pcm') {
        await handleAudioPcm(msg);
      } else if (msg.type === 'finalize') {
        await handleFinalize();
      }
    })
    .catch((err) => {
      failWorker(err);
    });
};
