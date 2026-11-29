import { WhooshSoundType } from '../types/studio';

let sharedAudioCtx: AudioContext | null = null;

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

/**
 * Generates warm pink-weighted noise (Paul Kellet approximation)
 * so whoosh sweeps sound airy and cinematic rather than harsh white static.
 */
function createWarmNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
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

export interface WhooshPlayParams {
  type: WhooshSoundType;
  direction: 'in' | 'out';
  durationSec: number;
  volume?: number;
  externalCtx?: AudioContext | null;
  externalDest?: AudioNode | null;
}

/**
 * Synthesizes a studio-grade zoom whoosh synchronized to the exact zoom transition duration.
 * Supports 3 distinct characters: 'soft', 'cinematic', and 'modern'.
 */
export function playWhooshSoundEffect(params: WhooshPlayParams): void {
  const { type, direction, durationSec, volume = 0.65, externalCtx, externalDest } = params;
  if (!type || type === 'none') return;

  try {
    const ctx = externalCtx || getSharedAudioContext();
    if (!ctx) return;

    const target = externalDest || ctx.destination;
    const now = ctx.currentTime;
    const dur = Math.max(0.14, Math.min(1.8, durationSec));
    const vol = Math.max(0.05, Math.min(1, volume));
    const isIn = direction === 'in';

    const masterGain = ctx.createGain();
    masterGain.connect(target);

    // Noise source shared by all whoosh characters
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
      const peakGain = 0.42 * vol;
      masterGain.gain.setValueAtTime(0.0001, now);
      masterGain.gain.linearRampToValueAtTime(peakGain, peakTime);
      masterGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      noise.connect(bp);
      bp.connect(lp);
      lp.connect(masterGain);
      noise.start(now);
      noise.stop(now + dur + 0.04);
      return;
    }

    if (type === 'cinematic') {
      // 2. Cinematic Deep Whoosh: sub-bass weight + lush swept air body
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

      const airGain = ctx.createGain();
      airGain.gain.setValueAtTime(0.0001, now);
      airGain.gain.linearRampToValueAtTime(0.46 * vol, peakTime);
      airGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      noise.connect(lp);
      lp.connect(airGain);
      airGain.connect(masterGain);

      // Sub swell layer for theater weight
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

      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.0001, now);
      subGain.gain.linearRampToValueAtTime(0.24 * vol, peakTime);
      subGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      sub.connect(subGain);
      subGain.connect(masterGain);

      masterGain.gain.setValueAtTime(1, now);

      noise.start(now);
      noise.stop(now + dur + 0.04);
      sub.start(now);
      sub.stop(now + dur + 0.04);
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

    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.0001, now);
    airGain.gain.linearRampToValueAtTime(0.48 * vol, peakTime);
    airGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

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

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.0001, now);
    shimmerGain.gain.linearRampToValueAtTime(0.065 * vol, peakTime);
    shimmerGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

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
