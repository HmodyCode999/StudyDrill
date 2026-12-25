/**
 * Procedural Web Audio API feedback engine for StudyDrill.
 * Synthesizes warm, low-latency tactile audio cues (including living flame streak whooshes)
 * with zero external audio assets. Safe in headless/test environments.
 */

export interface SoundConfig {
  enabled: boolean;
  volume: number; // 0..1
}

export type SoundCue =
  | 'correct'
  | 'wrong'
  | 'streak'
  | 'streakBreak'
  | 'select'
  | 'complete'
  | 'override';

type AudioContextCtor = typeof AudioContext;

let sharedCtx: AudioContext | null = null;
let currentConfig: SoundConfig = {
  enabled: true,
  volume: 0.7,
};

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const ctor: AudioContextCtor | undefined =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!ctor) return null;

  if (!sharedCtx) {
    try {
      sharedCtx = new ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {
      // Ignore autoplay restrictions before first gesture
    });
  }
  return sharedCtx;
}

export function configureSoundEngine(next: Partial<SoundConfig>): void {
  if (typeof next.enabled === 'boolean') {
    currentConfig.enabled = next.enabled;
  }
  if (typeof next.volume === 'number' && Number.isFinite(next.volume)) {
    currentConfig.volume = Math.max(0, Math.min(1, next.volume));
  }
}

export function getSoundEngineConfig(): SoundConfig {
  return { ...currentConfig };
}

function semitoneRatio(semitones: number): number {
  return Math.pow(2, semitones / 12);
}

interface ToneSpec {
  freq: number;
  startOffset: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
  freqEnd?: number;
  lowpassHz?: number;
}

function scheduleTones(tones: ToneSpec[], forcePlay = false): boolean {
  if (!forcePlay && (!currentConfig.enabled || currentConfig.volume <= 0.01)) {
    return false;
  }
  const ctx = getAudioContext();
  if (!ctx) return false;

  const masterVol = Math.max(0.05, currentConfig.volume) * 0.4;
  const now = ctx.currentTime + 0.004;

  for (const spec of tones) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = spec.type ?? 'triangle';
    const startAt = now + spec.startOffset;
    const endAt = startAt + spec.duration;

    osc.frequency.setValueAtTime(spec.freq, startAt);
    if (spec.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, spec.freqEnd), endAt);
    }

    const peak = Math.max(0.0005, spec.gain * masterVol);
    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.linearRampToValueAtTime(peak, startAt + Math.min(0.014, spec.duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, endAt);

    if (spec.lowpassHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(spec.lowpassHz, startAt);
      osc.connect(filter);
      filter.connect(env);
    } else {
      osc.connect(env);
    }

    env.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(endAt + 0.02);
  }

  return true;
}

interface FlameSweepOptions {
  startHz?: number;
  endHz?: number;
  duration?: number;
  q?: number;
  delaySec?: number;
}

/** Synthesize a rising (or extinguishing downward) flame noise sweep. */
function scheduleFlameWhoosh(
  intensity = 1,
  forcePlay = false,
  opts: FlameSweepOptions = {}
): void {
  if (!forcePlay && (!currentConfig.enabled || currentConfig.volume <= 0.01)) {
    return;
  }
  const ctx = getAudioContext();
  if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') {
    return;
  }

  try {
    const duration = opts.duration ?? 0.3;
    const startHz = opts.startHz ?? 340;
    const endHz = opts.endHz ?? 1950;
    const q = opts.q ?? 1.4;
    const delaySec = opts.delaySec ?? 0;

    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.085 * white) / 1.085;
      data[i] = last * 2.5;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const now = ctx.currentTime + 0.004 + delaySec;
    filter.frequency.setValueAtTime(startHz, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, endHz), now + duration * 0.88);
    filter.Q.setValueAtTime(q, now);

    const env = ctx.createGain();
    const peak = Math.max(0.001, currentConfig.volume * 0.24 * intensity);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + Math.min(0.09, duration * 0.26));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);
    source.start(now);
    source.stop(now + duration + 0.02);
  } catch {
    // Graceful no-op in partial AudioContext mocks
  }
}

interface NoiseTransientOptions {
  duration: number;
  filterType: BiquadFilterType;
  freqStart: number;
  freqEnd?: number;
  q?: number;
  gain: number;
  delaySec?: number;
  decayRate?: number;
}

/** Synthesize a crisp physical foley transient (wood knock, flint spark, parchment snap, mallet tap). */
function scheduleNoiseTransient(opts: NoiseTransientOptions, forcePlay = false): boolean {
  if (!forcePlay && (!currentConfig.enabled || currentConfig.volume <= 0.01)) {
    return false;
  }
  const ctx = getAudioContext();
  if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') {
    return false;
  }

  try {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(16, Math.floor(sampleRate * opts.duration));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    const decayRate = opts.decayRate ?? 6.5;

    for (let i = 0; i < length; i += 1) {
      const u = i / length;
      const shape = Math.exp(-u * decayRate);
      data[i] = (Math.random() * 2 - 1) * shape;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    const now = ctx.currentTime + 0.004 + (opts.delaySec ?? 0);
    filter.frequency.setValueAtTime(opts.freqStart, now);
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), now + opts.duration);
    }
    if (opts.q !== undefined) {
      filter.Q.setValueAtTime(opts.q, now);
    }

    const env = ctx.createGain();
    const peak = Math.max(0.0005, currentConfig.volume * opts.gain);
    env.gain.setValueAtTime(peak, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(ctx.destination);
    src.start(now);
    src.stop(now + opts.duration + 0.02);
    return true;
  } catch {
    return false;
  }
}

/** Check whether a streak count hits a 4-tier power milestone (5, 10, 15, 20...). */
export function isStreakMilestone(streak: number): boolean {
  return streak >= 5 && streak % 5 === 0;
}

/**
 * Play acoustic hammered kalimba/marimba chime on correct answer:
 * brief woody mallet attack + warm resonant fifth that lifts smoothly with streak.
 */
export function playCorrectSound(streak = 1, forcePlay = false): boolean {
  const lift = Math.min(6, Math.max(0, streak - 1));
  const mult = semitoneRatio(lift);
  const isHot = streak >= 5;

  // Soft wooden mallet transient for tactile acoustic presence
  scheduleNoiseTransient(
    {
      duration: 0.022,
      filterType: 'bandpass',
      freqStart: 1850 * mult,
      q: 2.2,
      gain: 0.12,
      decayRate: 9,
    },
    forcePlay
  );

  const tones: ToneSpec[] = [
    { freq: 523.25 * mult, startOffset: 0, duration: 0.14, gain: isHot ? 0.68 : 0.62, type: 'triangle', lowpassHz: 3200 },
    { freq: 1046.5 * mult, startOffset: 0, duration: 0.06, gain: 0.22, type: 'sine', lowpassHz: 4200 },
    { freq: 783.99 * mult, startOffset: 0.055, duration: 0.22, gain: isHot ? 0.74 : 0.66, type: 'triangle', lowpassHz: 3400 },
    { freq: 1567.98 * mult, startOffset: 0.062, duration: 0.16, gain: isHot ? 0.26 : 0.14, type: 'sine' },
  ];

  return scheduleTones(tones, forcePlay);
}

interface FireBlazeOptions {
  /** Total burn duration in seconds. */
  duration: number;
  /** Peak bandpass frequency of the torch ignition whoosh (Hz). */
  whooshPeakHz: number;
  /** Sustained low-end hearth roar cutoff (Hz). */
  roarCutoffHz: number;
  /** Number of sharp ember/wood crackle pops scattered through the burn. */
  crackleCount: number;
  /** Overall intensity multiplier. */
  intensity: number;
  /** Optional second ignition surge offset (seconds) for apex tier. */
  secondSurgeDelaySec?: number;
}

/**
 * Synthesize a realistic, multi-layered procedural fire ignition & blaze sound:
 * 1. Torch ignition whoosh (bandpass-swept pink/brown noise catching & settling into flame)
 * 2. Deep turbulent hearth roar (low-passed flutter-modulated flame body)
 * 3. Crisp wood/ember crackles & pops (high-passed stochastic micro-impulses)
 */
function scheduleFireBlaze(opts: FireBlazeOptions, forcePlay = false): boolean {
  if (!forcePlay && (!currentConfig.enabled || currentConfig.volume <= 0.01)) {
    return false;
  }
  const ctx = getAudioContext();
  if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') {
    return false;
  }

  try {
    const sampleRate = ctx.sampleRate || 44100;
    const masterVol = Math.max(0.08, currentConfig.volume);
    const now = ctx.currentTime + 0.004;
    const length = Math.max(1, Math.floor(sampleRate * opts.duration));

    // Layer 1: Torch ignition whoosh + settling flame breath
    const whooshBuffer = ctx.createBuffer(1, length, sampleRate);
    const whooshData = whooshBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let flutter = 0.85;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      // Warm pink-ish noise
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      // Organic flame-lick amplitude turbulence
      if ((i & 63) === 0) {
        flutter = Math.max(0.45, Math.min(1.25, flutter + (Math.random() - 0.5) * 0.24));
      }
      whooshData[i] = (b0 + b1 + b2 + white * 0.14) * flutter * 2.2;
    }

    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = whooshBuffer;

    const whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = 'bandpass';
    whooshFilter.Q.setValueAtTime(1.15, now);
    whooshFilter.frequency.setValueAtTime(150, now);
    whooshFilter.frequency.exponentialRampToValueAtTime(opts.whooshPeakHz, now + Math.min(0.11, opts.duration * 0.22));
    whooshFilter.frequency.exponentialRampToValueAtTime(420, now + opts.duration * 0.92);

    const whooshEnv = ctx.createGain();
    const whooshPeak = Math.min(0.75, masterVol * 0.42 * opts.intensity);
    whooshEnv.gain.setValueAtTime(0.0001, now);
    whooshEnv.gain.linearRampToValueAtTime(whooshPeak, now + Math.min(0.055, opts.duration * 0.12));
    whooshEnv.gain.exponentialRampToValueAtTime(Math.max(0.001, whooshPeak * 0.42), now + opts.duration * 0.55);
    whooshEnv.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    whooshSrc.connect(whooshFilter);
    whooshFilter.connect(whooshEnv);
    whooshEnv.connect(ctx.destination);
    whooshSrc.start(now);
    whooshSrc.stop(now + opts.duration + 0.03);

    // Layer 2: Deep burning hearth roar (low-frequency turbulent fire body)
    const roarBuffer = ctx.createBuffer(1, length, sampleRate);
    const roarData = roarBuffer.getChannelData(0);
    let brown = 0;
    let lfo = 0.8;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      brown = (brown + 0.045 * white) / 1.045;
      if ((i & 127) === 0) {
        lfo = Math.max(0.5, Math.min(1.25, lfo + (Math.random() - 0.5) * 0.28));
      }
      roarData[i] = brown * lfo * 4.2;
    }

    const roarSrc = ctx.createBufferSource();
    roarSrc.buffer = roarBuffer;

    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.setValueAtTime(opts.roarCutoffHz, now);

    const roarEnv = ctx.createGain();
    const roarPeak = Math.min(0.8, masterVol * 0.48 * opts.intensity);
    roarEnv.gain.setValueAtTime(0.0001, now);
    roarEnv.gain.linearRampToValueAtTime(roarPeak, now + Math.min(0.075, opts.duration * 0.16));
    roarEnv.gain.exponentialRampToValueAtTime(Math.max(0.001, roarPeak * 0.48), now + opts.duration * 0.62);
    roarEnv.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    roarSrc.connect(roarFilter);
    roarFilter.connect(roarEnv);
    roarEnv.connect(ctx.destination);
    roarSrc.start(now);
    roarSrc.stop(now + opts.duration + 0.03);

    // Layer 3: Crisp wood/ember crackles & spark snaps
    const crackleBuffer = ctx.createBuffer(1, length, sampleRate);
    const crackleData = crackleBuffer.getChannelData(0);
    const popSamples = Math.max(12, Math.floor(sampleRate * 0.0032));
    for (let c = 0; c < opts.crackleCount; c += 1) {
      // Spread crackles organically from just after ignition to the ember tail
      const posRatio = 0.06 + (c / Math.max(1, opts.crackleCount)) * 0.8 + Math.random() * 0.08;
      const startIdx = Math.min(length - popSamples - 1, Math.max(0, Math.floor(posRatio * length)));
      const amp = 0.45 + Math.random() * 0.55;
      for (let k = 0; k < popSamples; k += 1) {
        const decay = Math.exp(-k / (popSamples * 0.24));
        crackleData[startIdx + k] = (Math.random() * 2 - 1) * amp * decay;
      }
    }

    const crackleSrc = ctx.createBufferSource();
    crackleSrc.buffer = crackleBuffer;

    const crackleFilter = ctx.createBiquadFilter();
    crackleFilter.type = 'highpass';
    crackleFilter.frequency.setValueAtTime(1900, now);

    const crackleEnv = ctx.createGain();
    const cracklePeak = Math.min(0.65, masterVol * 0.36 * opts.intensity);
    crackleEnv.gain.setValueAtTime(cracklePeak, now);
    crackleEnv.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    crackleSrc.connect(crackleFilter);
    crackleFilter.connect(crackleEnv);
    crackleEnv.connect(ctx.destination);
    crackleSrc.start(now);
    crackleSrc.stop(now + opts.duration + 0.03);

    // Optional second surging flame flare for Tier 3 (15+)
    if (opts.secondSurgeDelaySec !== undefined) {
      scheduleFlameWhoosh(opts.intensity * 1.15, forcePlay, {
        startHz: 260,
        endHz: 2600,
        duration: 0.44,
        q: 1.1,
        delaySec: opts.secondSurgeDelaySec,
      });
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Play dedicated escalating 4-tier REAL FIRE ignition & crackle sound (triggered on its own beat
 * right after the question's correct chime finishes):
 * - Tier 1 (5): Flint spark strike + crisp torch-catch ignition whoosh + light ember crackles
 * - Tier 2 (10): Deep hearth thump + fuller crimson bonfire surge + warm amber fifth resonance
 * - Tier 3 (15): Emerald wildfire twin surge + shimmering crystalline harmonic triad
 * - Tier 4 (20+): Legendary dragonfire apex roar + twin surges + golden horn & harp resolution
 */
export function playStreakMilestoneSound(streak = 5, forcePlay = false): boolean {
  if (streak >= 20) {
    scheduleFireBlaze(
      {
        duration: 1.15,
        whooshPeakHz: 2800,
        roarCutoffHz: 290,
        crackleCount: 22,
        intensity: 1.48,
        secondSurgeDelaySec: 0.14,
      },
      forcePlay
    );
    return scheduleTones(
      [
        { freq: 92, freqEnd: 40, startOffset: 0, duration: 0.32, gain: 0.68, type: 'sine', lowpassHz: 190 },
        { freq: 132, freqEnd: 54, startOffset: 0.14, duration: 0.4, gain: 0.6, type: 'sine', lowpassHz: 225 },
        // Heroic emerald-gold harmonic apex shimmer
        { freq: 261.63, startOffset: 0.08, duration: 0.58, gain: 0.32, type: 'triangle', lowpassHz: 1400 },
        { freq: 392.0, startOffset: 0.15, duration: 0.56, gain: 0.34, type: 'triangle', lowpassHz: 1800 },
        { freq: 523.25, startOffset: 0.22, duration: 0.62, gain: 0.36, type: 'sine', lowpassHz: 2600 },
        { freq: 659.25, startOffset: 0.29, duration: 0.64, gain: 0.32, type: 'sine', lowpassHz: 3200 },
      ],
      forcePlay
    );
  }

  if (streak >= 15) {
    scheduleFireBlaze(
      {
        duration: 0.94,
        whooshPeakHz: 2550,
        roarCutoffHz: 250,
        crackleCount: 16,
        intensity: 1.35,
        secondSurgeDelaySec: 0.16,
      },
      forcePlay
    );
    return scheduleTones(
      [
        { freq: 88, freqEnd: 42, startOffset: 0, duration: 0.28, gain: 0.62, type: 'sine', lowpassHz: 180 },
        { freq: 124, freqEnd: 52, startOffset: 0.16, duration: 0.34, gain: 0.54, type: 'sine', lowpassHz: 210 },
        // Emerald surge crystalline shimmer
        { freq: 659.25, startOffset: 0.12, duration: 0.44, gain: 0.26, type: 'sine', lowpassHz: 2800 },
        { freq: 987.77, startOffset: 0.19, duration: 0.48, gain: 0.24, type: 'sine', lowpassHz: 3600 },
      ],
      forcePlay
    );
  }

  if (streak >= 10) {
    scheduleFireBlaze(
      {
        duration: 0.76,
        whooshPeakHz: 2150,
        roarCutoffHz: 225,
        crackleCount: 12,
        intensity: 1.18,
      },
      forcePlay
    );
    return scheduleTones(
      [
        { freq: 84, freqEnd: 42, startOffset: 0, duration: 0.25, gain: 0.58, type: 'sine', lowpassHz: 170 },
        { freq: 112, freqEnd: 50, startOffset: 0.05, duration: 0.32, gain: 0.44, type: 'triangle', lowpassHz: 190 },
        // Warm amber hearth fifth
        { freq: 293.66, startOffset: 0.08, duration: 0.36, gain: 0.24, type: 'triangle', lowpassHz: 1500 },
        { freq: 440.0, startOffset: 0.14, duration: 0.38, gain: 0.22, type: 'sine', lowpassHz: 2000 },
      ],
      forcePlay
    );
  }

  // Tier 1 (5): Crisp flint-and-steel spark strike -> torch catch
  scheduleNoiseTransient(
    {
      duration: 0.032,
      filterType: 'highpass',
      freqStart: 3200,
      gain: 0.3,
      decayRate: 10,
    },
    forcePlay
  );
  scheduleFireBlaze(
    {
      duration: 0.56,
      whooshPeakHz: 1680,
      roarCutoffHz: 195,
      crackleCount: 8,
      intensity: 1.0,
    },
    forcePlay
  );
  return scheduleTones(
    [
      { freq: 82, freqEnd: 42, startOffset: 0.02, duration: 0.2, gain: 0.5, type: 'sine', lowpassHz: 165 },
      { freq: 108, freqEnd: 48, startOffset: 0.06, duration: 0.26, gain: 0.32, type: 'triangle', lowpassHz: 180 },
    ],
    forcePlay
  );
}

/**
 * Play unmistakable "streak shattered / flame extinguished" loss sound:
 * crisp dry brittle crack foley + downward cooling steam hiss + grounded low drop.
 * Deeper and more dramatic when losing a tiered streak (5+ or 10+).
 */
export function playStreakBreakSound(lostStreak = 2, forcePlay = false): boolean {
  const heavy = lostStreak >= 5;
  const dramatic = lostStreak >= 10;

  // Dry brittle crack foley (not a synth beep)
  scheduleNoiseTransient(
    {
      duration: 0.03,
      filterType: 'bandpass',
      freqStart: 2500,
      freqEnd: 950,
      q: 2.0,
      gain: heavy ? 0.38 : 0.28,
      decayRate: 9,
    },
    forcePlay
  );
  if (heavy) {
    scheduleNoiseTransient(
      {
        duration: 0.036,
        filterType: 'bandpass',
        freqStart: 1950,
        freqEnd: 680,
        q: 1.8,
        gain: 0.34,
        delaySec: 0.042,
        decayRate: 8,
      },
      forcePlay
    );
  }

  // Downward flame extinguish steam hiss (fire snuffing out)
  scheduleFlameWhoosh(dramatic ? 1.2 : heavy ? 0.96 : 0.72, forcePlay, {
    startHz: dramatic ? 2800 : 2200,
    endHz: 170,
    duration: dramatic ? 0.48 : 0.36,
    q: 1.7,
    delaySec: 0.045,
  });

  const tones: ToneSpec[] = [
    // Grounded dull low drop (clearly "momentum snuffed out")
    { freq: 277.18, freqEnd: 185.0, startOffset: 0.06, duration: 0.2, gain: heavy ? 0.62 : 0.5, type: 'triangle', lowpassHz: 720 },
    { freq: 185.0, freqEnd: 116.54, startOffset: 0.17, duration: 0.28, gain: heavy ? 0.66 : 0.52, type: 'sine', lowpassHz: 460 },
  ];

  if (heavy) {
    tones.push({
      freq: 130.81,
      freqEnd: 82.41,
      startOffset: 0.22,
      duration: 0.34,
      gain: dramatic ? 0.64 : 0.48,
      type: 'sine',
      lowpassHz: 340,
    });
  }

  return scheduleTones(tones, forcePlay);
}

/** Play warm muted woodblock/cello double-thud on incorrect answer (distinct from correct chime). */
export function playWrongSound(forcePlay = false): boolean {
  // Subtle hollow wooden knock attack
  scheduleNoiseTransient(
    {
      duration: 0.028,
      filterType: 'bandpass',
      freqStart: 420,
      freqEnd: 180,
      q: 2.6,
      gain: 0.22,
      decayRate: 8,
    },
    forcePlay
  );
  return scheduleTones(
    [
      { freq: 215, freqEnd: 162, startOffset: 0, duration: 0.14, gain: 0.68, type: 'triangle', lowpassHz: 480 },
      { freq: 162, freqEnd: 118, startOffset: 0.095, duration: 0.21, gain: 0.64, type: 'sine', lowpassHz: 380 },
    ],
    forcePlay
  );
}

/** Play crisp physical tactile key/parchment click when selecting options, cards, or toggles. */
export function playSelectSound(forcePlay = false): boolean {
  const click = scheduleNoiseTransient(
    {
      duration: 0.016,
      filterType: 'bandpass',
      freqStart: 2400,
      freqEnd: 900,
      q: 1.6,
      gain: 0.16,
      decayRate: 11,
    },
    forcePlay
  );
  const body = scheduleTones(
    [
      { freq: 720, freqEnd: 290, startOffset: 0, duration: 0.028, gain: 0.16, type: 'triangle', lowpassHz: 1400 },
    ],
    forcePlay
  );
  return click || body;
}

/**
 * Play score-tiered completion cadence on finishing a drill session or mock exam:
 * - >= 85%: High Distinction — radiant ascending harp/chime fanfare + warm wildfire shimmer
 * - >= 50%: Passed — bright uplifting celebratory major cadence (distinctly rewarding)
 * - <  50%: Below 50% — calm, warm, grounded encouraging cadence
 */
export function playSessionCompleteSound(accuracy = 100, forcePlay = false): boolean {
  if (accuracy >= 85) {
    scheduleFlameWhoosh(0.82, forcePlay, {
      startHz: 480,
      endHz: 2400,
      duration: 0.42,
      q: 1.3,
      delaySec: 0.04,
    });
    scheduleNoiseTransient(
      {
        duration: 0.024,
        filterType: 'bandpass',
        freqStart: 2200,
        q: 2.0,
        gain: 0.14,
        decayRate: 8,
      },
      forcePlay
    );
    return scheduleTones(
      [
        { freq: 523.25, startOffset: 0, duration: 0.22, gain: 0.6, type: 'triangle', lowpassHz: 3600 },
        { freq: 659.25, startOffset: 0.085, duration: 0.24, gain: 0.64, type: 'triangle', lowpassHz: 3800 },
        { freq: 783.99, startOffset: 0.17, duration: 0.28, gain: 0.68, type: 'triangle', lowpassHz: 4000 },
        { freq: 987.77, startOffset: 0.255, duration: 0.34, gain: 0.64, type: 'sine', lowpassHz: 4400 },
        { freq: 1046.5, startOffset: 0.34, duration: 0.62, gain: 0.78, type: 'sine' },
        // Warm grounded chord body underneath final apex
        { freq: 261.63, startOffset: 0.34, duration: 0.58, gain: 0.34, type: 'triangle', lowpassHz: 1400 },
        { freq: 392.0, startOffset: 0.34, duration: 0.58, gain: 0.32, type: 'sine', lowpassHz: 1800 },
      ],
      forcePlay
    );
  }

  if (accuracy >= 50) {
    scheduleNoiseTransient(
      {
        duration: 0.02,
        filterType: 'bandpass',
        freqStart: 1900,
        q: 2.0,
        gain: 0.12,
        decayRate: 8,
      },
      forcePlay
    );
    return scheduleTones(
      [
        { freq: 392.0, startOffset: 0, duration: 0.18, gain: 0.56, type: 'triangle', lowpassHz: 3000 },
        { freq: 493.88, startOffset: 0.095, duration: 0.22, gain: 0.6, type: 'triangle', lowpassHz: 3200 },
        { freq: 587.33, startOffset: 0.19, duration: 0.26, gain: 0.64, type: 'triangle', lowpassHz: 3400 },
        { freq: 783.99, startOffset: 0.29, duration: 0.48, gain: 0.7, type: 'sine' },
        { freq: 392.0, startOffset: 0.29, duration: 0.44, gain: 0.28, type: 'sine', lowpassHz: 1800 },
      ],
      forcePlay
    );
  }

  // Below 50%: calm, warm, encouraging wood-marimba cadence (dignified & distinct)
  return scheduleTones(
    [
      { freq: 329.63, startOffset: 0, duration: 0.22, gain: 0.46, type: 'triangle', lowpassHz: 1500 },
      { freq: 293.66, startOffset: 0.14, duration: 0.24, gain: 0.44, type: 'triangle', lowpassHz: 1350 },
      { freq: 261.63, startOffset: 0.28, duration: 0.38, gain: 0.48, type: 'sine', lowpassHz: 1200 },
    ],
    forcePlay
  );
}

/** Play tactile parchment-flip whoosh + crisp warm brass-bell confirmation for answer override. */
export function playOverrideSound(forcePlay = false): boolean {
  scheduleFlameWhoosh(0.45, forcePlay, {
    startHz: 900,
    endHz: 2400,
    duration: 0.09,
    q: 1.6,
    delaySec: 0,
  });
  return scheduleTones(
    [
      { freq: 587.33, startOffset: 0.03, duration: 0.13, gain: 0.52, type: 'triangle', lowpassHz: 2800 },
      { freq: 880.0, startOffset: 0.1, duration: 0.24, gain: 0.58, type: 'sine', lowpassHz: 3600 },
    ],
    forcePlay
  );
}

/**
 * Play deep emerald wildfire ignition when the beacon tower catches flame:
 * booming low-pressure brazier flare + rich rising whoosh + ember crackle cascade.
 */
export function playBeaconIgniteSound(forcePlay = false): boolean {
  const fireStarted = scheduleFireBlaze(
    {
      duration: 1.35,
      whooshPeakHz: 2350,
      roarCutoffHz: 310,
      crackleCount: 22,
      intensity: 1.4,
      secondSurgeDelaySec: 0.18,
    },
    forcePlay
  );
  const subStarted = scheduleTones(
    [
      { freq: 78, freqEnd: 38, startOffset: 0, duration: 0.36, gain: 0.7, type: 'sine', lowpassHz: 170 },
      { freq: 118, freqEnd: 52, startOffset: 0.16, duration: 0.44, gain: 0.52, type: 'triangle', lowpassHz: 230 },
      { freq: 293.66, startOffset: 0.12, duration: 0.58, gain: 0.2, type: 'sine', lowpassHz: 1400 },
      { freq: 440, startOffset: 0.22, duration: 0.62, gain: 0.18, type: 'sine', lowpassHz: 1600 },
    ],
    forcePlay
  );
  return fireStarted || subStarted;
}

/**
 * Synthesize an organic, feral dragon roar & heavy wing-flap whoosh using
 * noise-jittered glottal-pulse vocal-cord modeling (soft-clipped in-buffer),
 * three parallel vocal-tract formant filters, breath turbulence, and canyon echo.
 */
export function playDragonRoarSound(forcePlay = false): boolean {
  if (!forcePlay && !currentConfig.enabled) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    const now = ctx.currentTime + 0.015;
    const masterVol = Math.max(0.05, Math.min(1, currentConfig.volume));
    const sampleRate = ctx.sampleRate;

    // 1. Two deep leathery wingbeat air-pushes as the dragon surges forward
    scheduleFlameWhoosh(0.88, forcePlay, {
      startHz: 95,
      endHz: 320,
      duration: 0.3,
      q: 1.4,
      delaySec: 0,
    });
    scheduleFlameWhoosh(0.76, forcePlay, {
      startHz: 115,
      endHz: 380,
      duration: 0.32,
      q: 1.3,
      delaySec: 0.38,
    });

    // 2. Physical-model guttural beast vocal-cord + breath buffer (zero rigid synth pitch)
    const roarDur = 1.55;
    const roarLen = Math.max(1, Math.floor(sampleRate * roarDur));
    const vocalBuf = ctx.createBuffer(1, roarLen, sampleRate);
    const vocalData = vocalBuf.getChannelData(0);

    let phaseA = 0;
    let phaseB = 0;
    let jitter = 0;
    let pink0 = 0;
    let pink1 = 0;
    let brown = 0;

    for (let i = 0; i < roarLen; i += 1) {
      const t = i / sampleRate;
      const u = t / roarDur; // 0..1

      // Pitch contour: inhale snap -> fierce peak -> deep descending snarl
      const pitchEnv =
        u < 0.14
          ? 78 + (u / 0.14) * 58
          : u < 0.42
            ? 136 - ((u - 0.14) / 0.28) * 24
            : 112 * Math.pow(0.42, (u - 0.42) / 0.58);

      const white = Math.random() * 2 - 1;
      jitter = jitter * 0.96 + white * 0.04;
      const instFreq = Math.max(38, pitchEnv * (1 + jitter * 0.42));

      phaseA += (2 * Math.PI * instFreq) / sampleRate;
      phaseB += (2 * Math.PI * instFreq * 1.498) / sampleRate;

      // Glottal-like asymmetric pulse + sub-harmonic growl + 31Hz throat-flap modulation
      const glottal =
        Math.sin(phaseA) +
        0.58 * Math.sin(phaseA * 2 + 0.4) +
        0.34 * Math.sin(phaseB) +
        0.48 * Math.sin(phaseA * 0.5);
      const throatFlap = 0.62 + 0.38 * Math.sin(2 * Math.PI * (27 + 9 * (1 - u)) * t);

      pink0 = 0.992 * pink0 + white * 0.095;
      pink1 = 0.945 * pink1 + white * 0.21;
      brown = (brown + 0.04 * white) / 1.04;
      const breath = (pink0 + pink1 * 0.72 + white * 0.16) * 1.65;

      // Soft-clipping organic vocal distortion (raspy feral dragon roar)
      const raw = (glottal * throatFlap * 0.82 + breath * 0.65 + brown * 1.1) * 1.45;
      const saturated = Math.tanh(raw * 1.85);

      // Natural roar amplitude envelope with fierce attack & trailing rasp
      const env =
        u < 0.08
          ? u / 0.08
          : u < 0.58
            ? 1 - ((u - 0.08) / 0.5) * 0.24
            : 0.76 * Math.pow(1 - (u - 0.58) / 0.42, 1.55);

      vocalData[i] = saturated * env;
    }

    const scheduleFormantVoice = (
      delaySec: number,
      f0: number,
      fPeak: number,
      fEnd: number,
      q: number,
      gainScale: number
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = vocalBuf;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(q, now + delaySec);
      filter.frequency.setValueAtTime(f0, now + delaySec);
      filter.frequency.exponentialRampToValueAtTime(fPeak, now + delaySec + 0.22);
      filter.frequency.exponentialRampToValueAtTime(fEnd, now + delaySec + roarDur);

      const gain = ctx.createGain();
      const level = Math.min(0.75, masterVol * gainScale);
      gain.gain.setValueAtTime(level, now + delaySec);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delaySec + roarDur + 0.04);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now + delaySec);
      src.stop(now + delaySec + roarDur + 0.06);
    };

    // Three vocal-tract formants (chest boom + throat roar + reptilian shriek edge)
    scheduleFormantVoice(0.1, 210, 340, 145, 1.5, 0.56);
    scheduleFormantVoice(0.1, 560, 940, 310, 2.3, 0.48);
    scheduleFormantVoice(0.1, 1380, 2150, 690, 2.8, 0.24);
    // Distant coastal canyon echo tail
    scheduleFormantVoice(0.25, 360, 520, 190, 1.4, 0.2);

    return true;
  } catch {
    return false;
  }
}

/**
 * Play ferocious dragonfire jet blast when the dragon breathes fire across
 * the Red Keep: pressure pop + roaring flame jet + intense wildfire crackles.
 */
export function playDragonFireBreathSound(forcePlay = false): boolean {
  const mainBlaze = scheduleFireBlaze(
    {
      duration: 1.65,
      whooshPeakHz: 2650,
      roarCutoffHz: 340,
      crackleCount: 28,
      intensity: 1.5,
      secondSurgeDelaySec: 0.24,
    },
    forcePlay
  );
  // Secondary high-velocity jet whoosh for continuous flame stream feel
  scheduleFlameWhoosh(1.22, forcePlay, {
    startHz: 340,
    endHz: 1950,
    duration: 0.95,
    q: 0.95,
    delaySec: 0.42,
  });
  const subBoom = scheduleTones(
    [
      { freq: 86, freqEnd: 36, startOffset: 0, duration: 0.34, gain: 0.64, type: 'sine', lowpassHz: 165 },
      { freq: 112, freqEnd: 48, startOffset: 0.28, duration: 0.58, gain: 0.44, type: 'triangle', lowpassHz: 190 },
    ],
    forcePlay
  );
  return mainBlaze || subBoom;
}

/**
 * Play pure organic foley when the flame is returned from the lighthouse to the
 * StudyDrill emblem (zero synth beeps):
 * 1. Cooling ember steam hiss (sweeping downward with turbulent sizzle)
 * 2. Dying brazier coal crackles & tapering pops
 * 3. Hollow coastal wind exhale
 * 4. Soft warm hearth re-catch puff as the flame settles back on the emblem
 */
export function playBeaconExtinguishSound(forcePlay = false): boolean {
  if (!forcePlay && (!currentConfig.enabled || currentConfig.volume <= 0.01)) {
    return false;
  }
  const ctx = getAudioContext();
  if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') {
    return false;
  }

  try {
    const sampleRate = ctx.sampleRate || 44100;
    const masterVol = Math.max(0.08, currentConfig.volume);
    const now = ctx.currentTime + 0.004;

    // Layer 1: Cooling ember steam hiss (turbulent white/pink noise sweeping down)
    const hissDur = 0.62;
    const hissLen = Math.max(1, Math.floor(sampleRate * hissDur));
    const hissBuf = ctx.createBuffer(1, hissLen, sampleRate);
    const hissData = hissBuf.getChannelData(0);
    let p0 = 0;
    let p1 = 0;
    let sputter = 1;
    for (let i = 0; i < hissLen; i += 1) {
      const white = Math.random() * 2 - 1;
      p0 = 0.96 * p0 + white * 0.14;
      p1 = 0.84 * p1 + white * 0.28;
      if ((i & 95) === 0) {
        sputter = Math.max(0.4, Math.min(1.25, sputter + (Math.random() - 0.5) * 0.36));
      }
      hissData[i] = (p0 + p1 + white * 0.35) * sputter;
    }

    const hissSrc = ctx.createBufferSource();
    hissSrc.buffer = hissBuf;

    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'bandpass';
    hissFilter.Q.setValueAtTime(1.35, now);
    hissFilter.frequency.setValueAtTime(2450, now);
    hissFilter.frequency.exponentialRampToValueAtTime(240, now + hissDur * 0.94);

    const hissEnv = ctx.createGain();
    const hissPeak = Math.min(0.6, masterVol * 0.34);
    hissEnv.gain.setValueAtTime(0.0001, now);
    hissEnv.gain.linearRampToValueAtTime(hissPeak, now + 0.045);
    hissEnv.gain.exponentialRampToValueAtTime(Math.max(0.001, hissPeak * 0.38), now + 0.3);
    hissEnv.gain.exponentialRampToValueAtTime(0.0001, now + hissDur);

    hissSrc.connect(hissFilter);
    hissFilter.connect(hissEnv);
    hissEnv.connect(ctx.destination);
    hissSrc.start(now);
    hissSrc.stop(now + hissDur + 0.03);

    // Layer 2: Dying coal snaps & tapering micro-crackles
    const crackleDur = 0.58;
    const crackleLen = Math.max(1, Math.floor(sampleRate * crackleDur));
    const crackleBuf = ctx.createBuffer(1, crackleLen, sampleRate);
    const crackleData = crackleBuf.getChannelData(0);
    const popSamples = Math.max(12, Math.floor(sampleRate * 0.003));
    for (let c = 0; c < 10; c += 1) {
      const ratio = 0.04 + (c / 10) * 0.78 + Math.random() * 0.06;
      const idx = Math.min(crackleLen - popSamples - 1, Math.max(0, Math.floor(ratio * crackleLen)));
      const amp = (0.35 + Math.random() * 0.55) * (1 - ratio * 0.55);
      for (let k = 0; k < popSamples; k += 1) {
        crackleData[idx + k] = (Math.random() * 2 - 1) * amp * Math.exp(-k / (popSamples * 0.22));
      }
    }

    const crackleSrc = ctx.createBufferSource();
    crackleSrc.buffer = crackleBuf;

    const crackleFilter = ctx.createBiquadFilter();
    crackleFilter.type = 'highpass';
    crackleFilter.frequency.setValueAtTime(2100, now);

    const crackleEnv = ctx.createGain();
    crackleEnv.gain.setValueAtTime(Math.min(0.55, masterVol * 0.3), now);
    crackleEnv.gain.exponentialRampToValueAtTime(0.0001, now + crackleDur);

    crackleSrc.connect(crackleFilter);
    crackleFilter.connect(crackleEnv);
    crackleEnv.connect(ctx.destination);
    crackleSrc.start(now);
    crackleSrc.stop(now + crackleDur + 0.03);

    // Layer 3: Soft hollow coastal wind exhale
    scheduleFlameWhoosh(0.68, forcePlay, {
      startHz: 390,
      endHz: 95,
      duration: 0.55,
      q: 1.05,
      delaySec: 0.03,
    });

    // Layer 4: Gentle warm hearth re-catch puff as flame lands back on StudyDrill emblem
    scheduleFlameWhoosh(0.58, forcePlay, {
      startHz: 260,
      endHz: 1180,
      duration: 0.25,
      q: 1.25,
      delaySec: 0.36,
    });

    return true;
  } catch {
    return false;
  }
}
