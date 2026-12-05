let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function warmUpClickSoundAudio(): void {
  try {
    const ctx = getSharedAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore audio context warmup restrictions
  }
}

/**
 * Synthesizes a crisp, subtle mouse click sound via Web Audio API.
 * Can play through the default speakers or route into an export MediaStreamAudioDestinationNode.
 */
export function playClickSoundEffect(
  externalCtx?: BaseAudioContext | null,
  externalDest?: AudioNode | null,
  atTime?: number
): void {
  try {
    const ctx = externalCtx || getSharedAudioContext();
    if (!ctx) return;

    const target = externalDest || ctx.destination;
    const now = typeof atTime === 'number' && Number.isFinite(atTime) ? Math.max(0, atTime) : ctx.currentTime;

    // 1. Short crisp transient pop
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.022);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.24, now + 0.002);
    oscGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.028);

    osc.connect(oscGain);
    oscGain.connect(target);
    osc.start(now);
    osc.stop(now + 0.032);

    // 2. Micro-tactile noise snap
    const sampleCount = Math.max(64, Math.floor(ctx.sampleRate * 0.012));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const env = 1 - i / sampleCount;
      data[i] = (Math.random() * 2 - 1) * env * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.Q.setValueAtTime(1.4, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.18, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.012);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(target);
    noise.start(now);
  } catch {
    // Ignore audio context restrictions
  }
}
