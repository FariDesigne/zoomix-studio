import { WhooshSoundType } from '../types/studio';

const CINEMATIC_WHOOSH_URL = '/assets/aistudio/ksjsbwuil-whoosh-1-2-513911_46c13d16.mp3';

let sharedAudioCtx: AudioContext | null = null;
const rawBytesPromises = new Map<string, Promise<ArrayBuffer | null>>();
const cachedRawBytes = new Map<string, ArrayBuffer>();

interface DecodedSampleBuffers {
  forward: AudioBuffer;
  reverse: AudioBuffer;
}

const decodedPerCtx = new WeakMap<BaseAudioContext, Map<string, DecodedSampleBuffers>>();
const decodingPerCtx = new WeakMap<BaseAudioContext, Map<string, Promise<DecodedSampleBuffers | null>>>();

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function fetchAudioBytes(url: string): Promise<ArrayBuffer | null> {
  if (!url) return Promise.resolve(null);
  const hit = cachedRawBytes.get(url);
  if (hit) {
    return Promise.resolve(hit);
  }
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }
  let inflight = rawBytesPromises.get(url);
  if (!inflight) {
    inflight = fetch(url)
      .then((res) => {
        if (!res.ok) return null;
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (buf && buf.byteLength > 0) {
          if (cachedRawBytes.size > 24) {
            const firstKey = cachedRawBytes.keys().next().value;
            if (firstKey && firstKey !== CINEMATIC_WHOOSH_URL) {
              cachedRawBytes.delete(firstKey);
              rawBytesPromises.delete(firstKey);
            }
          }
          cachedRawBytes.set(url, buf);
          return buf;
        }
        return null;
      })
      .catch(() => null);
    rawBytesPromises.set(url, inflight);
  }
  return inflight;
}

function buildTrimmedAndReversedBuffers(
  ctx: BaseAudioContext,
  decoded: AudioBuffer
): DecodedSampleBuffers {
  const numChannels = Math.max(1, decoded.numberOfChannels);
  const sampleRate = decoded.sampleRate;
  const totalLen = decoded.length;
  const threshold = 0.004;

  let firstIdx = 0;
  let lastIdx = totalLen - 1;

  for (let i = 0; i < totalLen; i++) {
    let peak = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const v = Math.abs(decoded.getChannelData(ch)[i]);
      if (v > peak) peak = v;
    }
    if (peak > threshold) {
      firstIdx = Math.max(0, i - Math.round(sampleRate * 0.008));
      break;
    }
  }

  for (let i = totalLen - 1; i >= firstIdx; i--) {
    let peak = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const v = Math.abs(decoded.getChannelData(ch)[i]);
      if (v > peak) peak = v;
    }
    if (peak > threshold) {
      lastIdx = Math.min(totalLen - 1, i + Math.round(sampleRate * 0.015));
      break;
    }
  }

  const trimmedLen = Math.max(256, lastIdx - firstIdx + 1);
  const forward = ctx.createBuffer(numChannels, trimmedLen, sampleRate);
  const reverse = ctx.createBuffer(numChannels, trimmedLen, sampleRate);

  const fadeInSamples = Math.min(Math.round(sampleRate * 0.012), Math.floor(trimmedLen * 0.15));
  const fadeOutSamples = Math.min(Math.round(sampleRate * 0.028), Math.floor(trimmedLen * 0.2));

  for (let ch = 0; ch < numChannels; ch++) {
    const src = decoded.getChannelData(ch);
    const fwd = forward.getChannelData(ch);
    const rev = reverse.getChannelData(ch);

    for (let i = 0; i < trimmedLen; i++) {
      const sample = src[firstIdx + i];
      let env = 1;
      if (i < fadeInSamples) {
        env *= i / Math.max(1, fadeInSamples);
      }
      if (i >= trimmedLen - fadeOutSamples) {
        env *= (trimmedLen - 1 - i) / Math.max(1, fadeOutSamples);
      }
      const clean = sample * env;
      fwd[i] = clean;
      rev[trimmedLen - 1 - i] = clean;
    }
  }

  return { forward, reverse };
}

function getContextDecodedMap(ctx: BaseAudioContext): Map<string, DecodedSampleBuffers> {
  let map = decodedPerCtx.get(ctx);
  if (!map) {
    map = new Map<string, DecodedSampleBuffers>();
    decodedPerCtx.set(ctx, map);
  }
  return map;
}

function getContextDecodingMap(
  ctx: BaseAudioContext
): Map<string, Promise<DecodedSampleBuffers | null>> {
  let map = decodingPerCtx.get(ctx);
  if (!map) {
    map = new Map<string, Promise<DecodedSampleBuffers | null>>();
    decodingPerCtx.set(ctx, map);
  }
  return map;
}

async function ensureSampleDecodedForContext(
  ctx: BaseAudioContext,
  url: string
): Promise<DecodedSampleBuffers | null> {
  if (!url) return null;
  const decodedMap = getContextDecodedMap(ctx);
  const cached = decodedMap.get(url);
  if (cached) return cached;

  const inflightMap = getContextDecodingMap(ctx);
  const inflight = inflightMap.get(url);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const bytes = await fetchAudioBytes(url);
      if (!bytes) return null;
      const decoded = await ctx.decodeAudioData(bytes.slice(0));
      const pair = buildTrimmedAndReversedBuffers(ctx, decoded);
      decodedMap.set(url, pair);
      return pair;
    } catch {
      return null;
    }
  })();

  inflightMap.set(url, promise);
  return promise;
}

/**
 * Preloads and decodes the cinematic whoosh MP3 for zero-latency live preview and export.
 */
export async function preloadCinematicWhoosh(externalCtx?: BaseAudioContext | null): Promise<void> {
  const ctx = externalCtx || getSharedAudioContext();
  if (!ctx) {
    await fetchAudioBytes(CINEMATIC_WHOOSH_URL);
    return;
  }
  await ensureSampleDecodedForContext(ctx, CINEMATIC_WHOOSH_URL);
}

/**
 * Preloads and decodes any custom uploaded whoosh audio file for zero-latency playback and export.
 */
export async function preloadCustomWhoosh(
  url: string | null | undefined,
  externalCtx?: BaseAudioContext | null
): Promise<void> {
  if (!url) return;
  const ctx = externalCtx || getSharedAudioContext();
  if (!ctx) {
    await fetchAudioBytes(url);
    return;
  }
  await ensureSampleDecodedForContext(ctx, url);
}

/**
 * Generates warm pink-weighted noise (Paul Kellet approximation)
 * so whoosh sweeps sound airy rather than harsh white static.
 */
function createWarmNoiseBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const sampleCount = Math.max(256, Math.ceil(ctx.sampleRate * (durationSec + 0.08)));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const out = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < sampleCount; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
    out[i] = Math.max(-1, Math.min(1, pink));
  }

  return buffer;
}

function playDecodedSampleBuffer(
  ctx: BaseAudioContext,
  target: AudioNode,
  buffers: DecodedSampleBuffers,
  direction: 'in' | 'out',
  dur: number,
  perceptualVol: number,
  now: number
): void {
  const isIn = direction === 'in';
  const buf = isIn ? buffers.forward : buffers.reverse;
  const naturalDur = Math.max(0.1, buf.duration);

  const src = ctx.createBufferSource();
  src.buffer = buf;

  // Stretch or tighten sample duration smoothly to match the zoom transition duration.
  // For zoom-out return ('out'), apply a slightly deeper pitch factor & downward filter sweep.
  const baseRate = naturalDur / dur;
  const rate = isIn
    ? Math.max(0.32, Math.min(2.8, baseRate))
    : Math.max(0.3, Math.min(2.6, baseRate * 0.94));
  src.playbackRate.setValueAtTime(rate, now);

  const gain = ctx.createGain();
  const attack = Math.min(0.018, dur * 0.1);
  const releaseStart = Math.max(attack + 0.01, dur * (isIn ? 0.78 : 0.72));
  // Calibrated peak gain so mastered 0dBFS MP3/WAV samples respond accurately to volume slider
  const peakGain = Math.max(0.0001, (isIn ? 0.62 : 0.56) * perceptualVol);
  const tailFloor = Math.max(0.00001, peakGain * 0.005);

  gain.gain.setValueAtTime(0.00001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + attack);
  gain.gain.setValueAtTime(peakGain, now + releaseStart);
  gain.gain.exponentialRampToValueAtTime(tailFloor, now + dur);

  if (isIn) {
    src.connect(gain);
    gain.connect(target);
  } else {
    // Gentle return lowpass sweep to shape the reversed whoosh as a natural zoom-out tail
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(0.85, now);
    lp.frequency.setValueAtTime(5400, now);
    lp.frequency.exponentialRampToValueAtTime(620, now + dur);

    src.connect(lp);
    lp.connect(gain);
    gain.connect(target);
  }

  src.start(now);
  src.stop(now + dur + 0.04);
}

function playSynthesizedCinematicFallback(
  ctx: BaseAudioContext,
  target: AudioNode,
  direction: 'in' | 'out',
  dur: number,
  vol: number,
  now: number
): void {
  const isIn = direction === 'in';
  const masterGain = ctx.createGain();
  masterGain.connect(target);

  const noise = ctx.createBufferSource();
  noise.buffer = createWarmNoiseBuffer(ctx, dur);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.setValueAtTime(2.1, now);

  const peakTime = now + dur * (isIn ? 0.58 : 0.34);

  if (isIn) {
    lp.frequency.setValueAtTime(110, now);
    lp.frequency.exponentialRampToValueAtTime(2200, now + dur * 0.66);
    lp.frequency.exponentialRampToValueAtTime(620, now + dur);
  } else {
    lp.frequency.setValueAtTime(1850, now);
    lp.frequency.exponentialRampToValueAtTime(105, now + dur);
  }

  const airPeak = Math.max(0.0001, 0.46 * vol);
  const airGain = ctx.createGain();
  airGain.gain.setValueAtTime(0.00001, now);
  airGain.gain.linearRampToValueAtTime(airPeak, peakTime);
  airGain.gain.exponentialRampToValueAtTime(Math.max(0.00001, airPeak * 0.005), now + dur);

  noise.connect(lp);
  lp.connect(airGain);
  airGain.connect(masterGain);

  const sub = ctx.createOscillator();
  sub.type = 'sine';
  if (isIn) {
    sub.frequency.setValueAtTime(48, now);
    sub.frequency.exponentialRampToValueAtTime(112, now + dur * 0.72);
    sub.frequency.exponentialRampToValueAtTime(68, now + dur);
  } else {
    sub.frequency.setValueAtTime(106, now);
    sub.frequency.exponentialRampToValueAtTime(44, now + dur);
  }

  const subPeak = Math.max(0.0001, 0.24 * vol);
  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.00001, now);
  subGain.gain.linearRampToValueAtTime(subPeak, peakTime);
  subGain.gain.exponentialRampToValueAtTime(Math.max(0.00001, subPeak * 0.005), now + dur);

  sub.connect(subGain);
  subGain.connect(masterGain);
  masterGain.gain.setValueAtTime(1, now);

  noise.start(now);
  noise.stop(now + dur + 0.04);
  sub.start(now);
  sub.stop(now + dur + 0.04);
}

export interface WhooshPlayParams {
  type: WhooshSoundType;
  direction: 'in' | 'out';
  durationSec: number;
  volume?: number;
  customUrl?: string | null;
  externalCtx?: BaseAudioContext | null;
  externalDest?: AudioNode | null;
  atTime?: number;
}

/**
 * Plays a studio-grade zoom whoosh synchronized to the exact zoom transition duration.
 * - 'soft' and 'modern' are synthesized in real time.
 * - 'cinematic' uses the high-impact studio MP3 sample, time-stretched to durationSec
 *   with a dedicated reversed & filtered return sweep for zoom-out.
 * - 'custom' plays the user-uploaded audio sample with the same duration stretching & zoom-out return.
 */
export function playWhooshSoundEffect(params: WhooshPlayParams): void {
  const {
    type,
    direction,
    durationSec,
    volume = 0.65,
    customUrl,
    externalCtx,
    externalDest,
    atTime,
  } = params;
  if (!type || type === 'none') return;

  try {
    const rawVol = Math.max(0, Math.min(1, volume));
    if (rawVol <= 0.001) return;

    const ctx = externalCtx || getSharedAudioContext();
    if (!ctx) return;

    const target = externalDest || ctx.destination;
    const now = typeof atTime === 'number' && Number.isFinite(atTime) ? Math.max(0, atTime) : ctx.currentTime;
    const dur = Math.max(0.14, Math.min(3.0, durationSec));
    // Perceptual volume curve so 1%..100% scales smoothly to human hearing
    const vol = Math.pow(rawVol, 1.85);
    const isIn = direction === 'in';

    if (type === 'cinematic' || type === 'custom') {
      const sampleUrl = type === 'custom' ? customUrl || '' : CINEMATIC_WHOOSH_URL;
      if (!sampleUrl) return;

      const buffers = getContextDecodedMap(ctx).get(sampleUrl);
      if (buffers) {
        playDecodedSampleBuffer(ctx, target, buffers, direction, dur, vol, now);
        return;
      }

      void ensureSampleDecodedForContext(ctx, sampleUrl).then((loaded) => {
        if (ctx.state === 'closed') return;
        if (loaded) {
          playDecodedSampleBuffer(ctx, target, loaded, direction, dur, vol, now);
        } else if (type === 'cinematic') {
          playSynthesizedCinematicFallback(ctx, target, direction, dur, vol, now);
        }
      });
      return;
    }

    const masterGain = ctx.createGain();
    masterGain.connect(target);

    // Noise source shared by synthesized whoosh characters
    const noise = ctx.createBufferSource();
    noise.buffer = createWarmNoiseBuffer(ctx, dur);

    if (type === 'soft') {
      // 1. Soft Airy Whoosh: gentle silky breeze sweep
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.15, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(0.7, now);

      if (isIn) {
        bp.frequency.setValueAtTime(190, now);
        bp.frequency.exponentialRampToValueAtTime(1650, now + dur * 0.62);
        bp.frequency.exponentialRampToValueAtTime(880, now + dur);

        lp.frequency.setValueAtTime(900, now);
        lp.frequency.exponentialRampToValueAtTime(3400, now + dur * 0.65);
        lp.frequency.exponentialRampToValueAtTime(1400, now + dur);
      } else {
        bp.frequency.setValueAtTime(1400, now);
        bp.frequency.exponentialRampToValueAtTime(210, now + dur);

        lp.frequency.setValueAtTime(2900, now);
        lp.frequency.exponentialRampToValueAtTime(650, now + dur);
      }

      const peakTime = now + dur * (isIn ? 0.56 : 0.36);
      const peakGain = Math.max(0.0001, 0.52 * vol);
      masterGain.gain.setValueAtTime(0.00001, now);
      masterGain.gain.linearRampToValueAtTime(peakGain, peakTime);
      masterGain.gain.exponentialRampToValueAtTime(Math.max(0.00001, peakGain * 0.005), now + dur);

      noise.connect(bp);
      bp.connect(lp);
      lp.connect(masterGain);
      noise.start(now);
      noise.stop(now + dur + 0.04);
      return;
    }

    // 3. Modern Crisp Tech Swoosh: tight resonant mid-high sweep + clean harmonic shimmer
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(2.4, now);

    const peakTime = now + dur * (isIn ? 0.5 : 0.3);

    if (isIn) {
      bp.frequency.setValueAtTime(340, now);
      bp.frequency.exponentialRampToValueAtTime(3600, now + dur * 0.58);
      bp.frequency.exponentialRampToValueAtTime(1500, now + dur);
    } else {
      bp.frequency.setValueAtTime(3100, now);
      bp.frequency.exponentialRampToValueAtTime(320, now + dur);
    }

    const airPeak = Math.max(0.0001, 0.56 * vol);
    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.00001, now);
    airGain.gain.linearRampToValueAtTime(airPeak, peakTime);
    airGain.gain.exponentialRampToValueAtTime(Math.max(0.00001, airPeak * 0.005), now + dur);

    noise.connect(bp);
    bp.connect(airGain);
    airGain.connect(masterGain);

    // Subtle glass shimmer overtone
    const shimmer = ctx.createOscillator();
    shimmer.type = 'triangle';
    if (isIn) {
      shimmer.frequency.setValueAtTime(240, now);
      shimmer.frequency.exponentialRampToValueAtTime(640, now + dur * 0.7);
    } else {
      shimmer.frequency.setValueAtTime(590, now);
      shimmer.frequency.exponentialRampToValueAtTime(210, now + dur);
    }

    const shimmerFilter = ctx.createBiquadFilter();
    shimmerFilter.type = 'lowpass';
    shimmerFilter.frequency.setValueAtTime(950, now);

    const shimmerPeak = Math.max(0.0001, 0.075 * vol);
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.00001, now);
    shimmerGain.gain.linearRampToValueAtTime(shimmerPeak, peakTime);
    shimmerGain.gain.exponentialRampToValueAtTime(Math.max(0.00001, shimmerPeak * 0.005), now + dur);

    shimmer.connect(shimmerFilter);
    shimmerFilter.connect(shimmerGain);
    shimmerGain.connect(masterGain);

    masterGain.gain.setValueAtTime(1, now);

    noise.start(now);
    noise.stop(now + dur + 0.04);
    shimmer.start(now);
    shimmer.stop(now + dur + 0.04);
  } catch {
    // Ignore audio context restrictions
  }
}

if (typeof window !== 'undefined') {
  void fetchAudioBytes(CINEMATIC_WHOOSH_URL);
}
