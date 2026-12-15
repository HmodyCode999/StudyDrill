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

/** Check whether a streak count hits a 3-tier power milestone (5, 10, 15, 20...). */
export function isStreakMilestone(streak: number): boolean {
  return streak >= 5 && streak % 5 === 0;
}

/** Play crisp ascending harmonic chime on correct answer; rises gently with streak. */
export function playCorrectSound(streak = 1, forcePlay = false): boolean {
  const lift = Math.min(6, Math.max(0, streak - 1));
  const mult = semitoneRatio(lift);
  const isHot = streak >= 5;

  const tones: ToneSpec[] = [
    { freq: 523.25 * mult, startOffset: 0, duration: 0.14, gain: isHot ? 0.72 : 0.65, type: 'triangle', lowpassHz: 3400 },
    { freq: 659.25 * mult, startOffset: 0.048, duration: 0.18, gain: isHot ? 0.78 : 0.72, type: 'triangle', lowpassHz: 3600 },
    { freq: 783.99 * mult, startOffset: 0.095, duration: 0.22, gain: isHot ? 0.7 : 0.58, type: 'sine' },
    { freq: 1046.5 * mult, startOffset: 0.105, duration: 0.2, gain: isHot ? 0.34 : 0.2, type: 'sine' },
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
 * Play dedicated escalating 3-tier REAL FIRE ignition & crackle sound (triggered on its own beat
 * right after the question's correct chime finishes — pure flame whoosh, deep hearth roar,
 * ember crackles, and low ignition pressure thump; zero musical bells/points chimes):
 * - Tier 1 (5): Crisp torch-catch ignition whoosh + warm flame tail + light ember crackles
 * - Tier 2 (10): Fuller bonfire surge + deeper hearth body + lively crackle cascade
 * - Tier 3 (15+): Dual-surge roaring blaze + intense crackling ember storm
 */
export function playStreakMilestoneSound(streak = 5, forcePlay = false): boolean {
  if (streak >= 15) {
    scheduleFireBlaze(
      {
        duration: 0.92,
        whooshPeakHz: 2500,
        roarCutoffHz: 250,
        crackleCount: 16,
        intensity: 1.35,
        secondSurgeDelaySec: 0.16,
      },
      forcePlay
    );
    // Deep sub-ignition air pressure "foomp!" (non-melodic low rumble)
    return scheduleTones(
      [
        { freq: 88, freqEnd: 42, startOffset: 0, duration: 0.26, gain: 0.62, type: 'sine', lowpassHz: 180 },
        { freq: 124, freqEnd: 52, startOffset: 0.16, duration: 0.34, gain: 0.56, type: 'sine', lowpassHz: 210 },
        { freq: 68, freqEnd: 40, startOffset: 0.04, duration: 0.48, gain: 0.45, type: 'triangle', lowpassHz: 150 },
      ],
      forcePlay
    );
  }

  if (streak >= 10) {
    scheduleFireBlaze(
      {
        duration: 0.74,
        whooshPeakHz: 2100,
        roarCutoffHz: 220,
        crackleCount: 11,
        intensity: 1.15,
      },
      forcePlay
    );
    return scheduleTones(
      [
        { freq: 84, freqEnd: 42, startOffset: 0, duration: 0.24, gain: 0.56, type: 'sine', lowpassHz: 170 },
        { freq: 112, freqEnd: 50, startOffset: 0.05, duration: 0.32, gain: 0.42, type: 'triangle', lowpassHz: 190 },
        { freq: 64, freqEnd: 40, startOffset: 0.08, duration: 0.38, gain: 0.36, type: 'sine', lowpassHz: 140 },
      ],
      forcePlay
    );
  }

  // Tier 1 (5)
  scheduleFireBlaze(
    {
      duration: 0.56,
      whooshPeakHz: 1650,
      roarCutoffHz: 195,
      crackleCount: 7,
      intensity: 1.0,
    },
    forcePlay
  );
  return scheduleTones(
    [
      { freq: 82, freqEnd: 42, startOffset: 0, duration: 0.2, gain: 0.52, type: 'sine', lowpassHz: 165 },
      { freq: 108, freqEnd: 48, startOffset: 0.04, duration: 0.26, gain: 0.34, type: 'triangle', lowpassHz: 180 },
    ],
    forcePlay
  );
}

/**
 * Play unmistakable "streak shattered / flame extinguished" loss sound:
 * crisp crystalline crack pings + downward flame-hiss extinguish sweep + descending loss drop.
 * Deeper and more dramatic when losing a tiered streak (5+ or 10+).
 */
export function playStreakBreakSound(lostStreak = 2, forcePlay = false): boolean {
  const heavy = lostStreak >= 5;
  const dramatic = lostStreak >= 10;

  // Downward flame extinguish hiss (fire snuffing out)
  scheduleFlameWhoosh(dramatic ? 1.15 : heavy ? 0.92 : 0.68, forcePlay, {
    startHz: dramatic ? 2600 : 2100,
    endHz: 190,
    duration: dramatic ? 0.44 : 0.34,
    q: 1.8,
    delaySec: 0.04,
  });

  const tones: ToneSpec[] = [
    // Sharp fracture / shatter shards (brief high detuned crystalline ticks)
    { freq: 1480, freqEnd: 920, startOffset: 0, duration: 0.055, gain: heavy ? 0.48 : 0.36, type: 'triangle', lowpassHz: 3800 },
    { freq: 1120, freqEnd: 640, startOffset: 0.032, duration: 0.065, gain: heavy ? 0.44 : 0.32, type: 'triangle', lowpassHz: 3200 },
    // Mournful descending loss drop (distinct "lost momentum" feel)
    { freq: 329.63, freqEnd: 246.94, startOffset: 0.05, duration: 0.18, gain: heavy ? 0.68 : 0.56, type: 'triangle', lowpassHz: 950 },
    { freq: 246.94, freqEnd: 164.81, startOffset: 0.16, duration: 0.26, gain: heavy ? 0.72 : 0.58, type: 'sine', lowpassHz: 680 },
  ];

  if (heavy) {
    tones.push(
      { freq: 1760, freqEnd: 980, startOffset: 0.058, duration: 0.06, gain: 0.34, type: 'sine', lowpassHz: 4000 },
      { freq: 146.83, freqEnd: 98.0, startOffset: 0.22, duration: 0.32, gain: dramatic ? 0.62 : 0.46, type: 'sine', lowpassHz: 420 }
    );
  }

  return scheduleTones(tones, forcePlay);
}

/** Play soft, muted downward wooden cue on incorrect answer (clear yet non-harsh). */
export function playWrongSound(forcePlay = false): boolean {
  return scheduleTones(
    [
      { freq: 235, freqEnd: 196, startOffset: 0, duration: 0.15, gain: 0.72, type: 'triangle', lowpassHz: 620 },
      { freq: 185, freqEnd: 146.8, startOffset: 0.085, duration: 0.2, gain: 0.68, type: 'sine', lowpassHz: 520 },
    ],
    forcePlay
  );
}

/** Play ultra-subtle tactile tick when toggling options, cards, or switches. */
export function playSelectSound(forcePlay = false): boolean {
  return scheduleTones(
    [
      { freq: 640, freqEnd: 480, startOffset: 0, duration: 0.045, gain: 0.26, type: 'sine', lowpassHz: 2200 },
    ],
    forcePlay
  );
}

/** Play warm resolution chord on completing a drill session or mock exam. */
export function playSessionCompleteSound(accuracy = 100, forcePlay = false): boolean {
  if (accuracy >= 60) {
    scheduleFlameWhoosh(0.9, forcePlay);
    return scheduleTones(
      [
        { freq: 523.25, startOffset: 0, duration: 0.2, gain: 0.64, type: 'triangle', lowpassHz: 3600 },
        { freq: 659.25, startOffset: 0.09, duration: 0.24, gain: 0.68, type: 'triangle', lowpassHz: 3600 },
        { freq: 783.99, startOffset: 0.18, duration: 0.3, gain: 0.72, type: 'triangle', lowpassHz: 3800 },
        { freq: 1046.5, startOffset: 0.28, duration: 0.48, gain: 0.78, type: 'sine' },
        { freq: 523.25, startOffset: 0.28, duration: 0.45, gain: 0.36, type: 'sine' },
      ],
      forcePlay
    );
  }
  return scheduleTones(
    [
      { freq: 440, startOffset: 0, duration: 0.2, gain: 0.5, type: 'triangle', lowpassHz: 2400 },
      { freq: 523.25, startOffset: 0.11, duration: 0.26, gain: 0.52, type: 'triangle', lowpassHz: 2400 },
      { freq: 659.25, startOffset: 0.22, duration: 0.34, gain: 0.54, type: 'sine' },
    ],
    forcePlay
  );
}

/** Play crisp upward confirmation ping for manual answer override. */
export function playOverrideSound(forcePlay = false): boolean {
  return scheduleTones(
    [
      { freq: 440, startOffset: 0, duration: 0.12, gain: 0.55, type: 'triangle', lowpassHz: 2800 },
      { freq: 587.33, startOffset: 0.07, duration: 0.2, gain: 0.62, type: 'sine' },
    ],
    forcePlay
  );
}
