import { memo, useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/engine/theme';
import { getStreakTier, StudyDrillFlame, type StreakTier } from '../StudyDrillFlame';
import { DragonBanner } from './DragonBanner';
import { FlameCastle } from './FlameCastle';
import { GoldenDragon } from './GoldenDragon';

export interface StreakHearthFrameProps {
  streak: number;
  animated?: boolean;
  /** Increments when an active streak breaks to trigger dramatic fire snuff-out & smoke collapse. */
  breakNonce?: number;
  lostStreak?: number;
  className?: string;
}

interface ArenaFirePalette {
  bedStart: string;
  bedMid: string;
  sideGlow: string;
  outerGrad: readonly [string, string];
  coreGrad: readonly [string, string];
  sparkColors: readonly [string, string];
  flankTonguePairs: number;
  horizonTongues: number;
  sparkCount: number;
  heightScale: number;
  opacity: number;
}

const ARENA_PALETTES: Record<StreakTier, ArenaFirePalette> = {
  // Streak 3-4: warm kindling glow + subtle lower outer flames & drifting embers
  0: {
    bedStart: '#b45309',
    bedMid: '#f59e0b',
    sideGlow: 'rgb(245 158 11 / 0.14)',
    outerGrad: ['#d97706', '#f59e0b'],
    coreGrad: ['#fde68a', '#fef3c7'],
    sparkColors: ['#f59e0b', '#fbbf24'],
    flankTonguePairs: 2,
    horizonTongues: 3,
    sparkCount: 6,
    heightScale: 0.48,
    opacity: 0.44,
  },
  // Tier 1 (5-9): Spark — crisp orange-red flames rising in the outer left/right flanks + bottom rim
  1: {
    bedStart: '#9a3412',
    bedMid: '#ea580c',
    sideGlow: 'rgb(234 88 12 / 0.22)',
    outerGrad: ['#dc2626', '#f97316'],
    coreGrad: ['#fbbf24', '#fef3c7'],
    sparkColors: ['#f97316', '#fde68a'],
    flankTonguePairs: 3,
    horizonTongues: 5,
    sparkCount: 10,
    heightScale: 0.68,
    opacity: 0.62,
  },
  // Tier 2 (10-14): Blaze — fuller crimson-amber flames climbing the outer flanks
  2: {
    bedStart: '#991b1b',
    bedMid: '#f97316',
    sideGlow: 'rgb(249 115 22 / 0.28)',
    outerGrad: ['#dc2626', '#f59e0b'],
    coreGrad: ['#fde047', '#ffffff'],
    sparkColors: ['#fb923c', '#fcd34d'],
    flankTonguePairs: 4,
    horizonTongues: 6,
    sparkCount: 14,
    heightScale: 0.84,
    opacity: 0.76,
  },
  // Tier 3 (15-19): Emerald Wildfire consuming the outer margins
  3: {
    bedStart: '#065f46',
    bedMid: '#10b981',
    sideGlow: 'rgb(16 185 129 / 0.3)',
    outerGrad: ['#059669', '#34d399'],
    coreGrad: ['#fde68a', '#ecfdf5'],
    sparkColors: ['#34d399', '#fbbf24'],
    flankTonguePairs: 5,
    horizonTongues: 7,
    sparkCount: 18,
    heightScale: 0.96,
    opacity: 0.84,
  },
  // Tier 4 (20+): Legendary Emerald x Burnished Gold Dragonfire Arena
  4: {
    bedStart: '#022c22',
    bedMid: '#10b981',
    sideGlow: 'rgb(16 185 129 / 0.36)',
    outerGrad: ['#047857', '#34d399'],
    coreGrad: ['#fcd34d', '#fef9c3'],
    sparkColors: ['#6ee7b7', '#fcd34d'],
    flankTonguePairs: 6,
    horizonTongues: 8,
    sparkCount: 22,
    heightScale: 1.12,
    opacity: 0.92,
  },
};

interface ArenaTongueSpec {
  x: number;
  scaleX: number;
  scaleY: number;
  variant: 1 | 2 | 3;
  delay: string;
}

const FLANK_TONGUE_PAIRS: readonly [ArenaTongueSpec, ArenaTongueSpec][] = [
  [
    { x: 96, scaleX: 1.55, scaleY: 1.48, variant: 1, delay: '0s' },
    { x: 1344, scaleX: 1.55, scaleY: 1.48, variant: 2, delay: '-0.42s' },
  ],
  [
    { x: 188, scaleX: 1.28, scaleY: 1.18, variant: 2, delay: '-0.25s' },
    { x: 1252, scaleX: 1.28, scaleY: 1.18, variant: 3, delay: '-0.66s' },
  ],
  [
    { x: 42, scaleX: 1.38, scaleY: 1.65, variant: 3, delay: '-0.55s' },
    { x: 1398, scaleX: 1.38, scaleY: 1.65, variant: 1, delay: '-0.18s' },
  ],
  [
    { x: 262, scaleX: 1.05, scaleY: 0.92, variant: 1, delay: '-0.82s' },
    { x: 1178, scaleX: 1.05, scaleY: 0.92, variant: 2, delay: '-0.38s' },
  ],
  [
    { x: 142, scaleX: 1.18, scaleY: 1.34, variant: 3, delay: '-0.12s' },
    { x: 1298, scaleX: 1.18, scaleY: 1.34, variant: 1, delay: '-0.74s' },
  ],
  [
    { x: 224, scaleX: 1.0, scaleY: 1.06, variant: 2, delay: '-0.95s' },
    { x: 1216, scaleX: 1.0, scaleY: 1.06, variant: 3, delay: '-0.49s' },
  ],
];

const HORIZON_TONGUES: readonly ArenaTongueSpec[] = [
  { x: 720, scaleX: 1.2, scaleY: 0.62, variant: 1, delay: '-0.15s' },
  { x: 480, scaleX: 1.1, scaleY: 0.58, variant: 2, delay: '-0.52s' },
  { x: 960, scaleX: 1.1, scaleY: 0.58, variant: 3, delay: '-0.84s' },
  { x: 372, scaleX: 1.0, scaleY: 0.68, variant: 1, delay: '-0.31s' },
  { x: 1068, scaleX: 1.0, scaleY: 0.68, variant: 2, delay: '-0.69s' },
  { x: 600, scaleX: 0.95, scaleY: 0.52, variant: 3, delay: '-0.44s' },
  { x: 840, scaleX: 0.95, scaleY: 0.52, variant: 1, delay: '-0.92s' },
  { x: 720, scaleX: 1.45, scaleY: 0.72, variant: 2, delay: '-0.61s' },
];

interface ArenaSparkSpec {
  cx: number;
  cy: number;
  r: number;
  delay: string;
}

const ARENA_SPARKS: readonly ArenaSparkSpec[] = [
  { cx: 82, cy: 215, r: 3.4, delay: '0.0s' },
  { cx: 1358, cy: 212, r: 3.4, delay: '-0.38s' },
  { cx: 164, cy: 222, r: 2.8, delay: '-0.72s' },
  { cx: 1276, cy: 220, r: 2.8, delay: '-1.08s' },
  { cx: 244, cy: 226, r: 2.4, delay: '-1.42s' },
  { cx: 1196, cy: 224, r: 2.4, delay: '-0.24s' },
  { cx: 52, cy: 205, r: 3.8, delay: '-0.61s' },
  { cx: 1388, cy: 204, r: 3.8, delay: '-0.94s' },
  { cx: 122, cy: 218, r: 3.0, delay: '-1.28s' },
  { cx: 1318, cy: 218, r: 3.0, delay: '-1.66s' },
  { cx: 208, cy: 216, r: 2.6, delay: '-0.47s' },
  { cx: 1232, cy: 214, r: 2.6, delay: '-0.85s' },
  { cx: 430, cy: 230, r: 2.2, delay: '-1.15s' },
  { cx: 1010, cy: 230, r: 2.2, delay: '-1.52s' },
  { cx: 68, cy: 192, r: 3.2, delay: '-0.19s' },
  { cx: 1372, cy: 192, r: 3.2, delay: '-0.77s' },
  { cx: 148, cy: 204, r: 2.9, delay: '-1.36s' },
  { cx: 1292, cy: 204, r: 2.9, delay: '-1.78s' },
  { cx: 282, cy: 226, r: 2.2, delay: '-0.53s' },
  { cx: 1158, cy: 226, r: 2.2, delay: '-1.02s' },
  { cx: 720, cy: 232, r: 2.5, delay: '-0.33s' },
  { cx: 104, cy: 186, r: 3.5, delay: '-1.21s' },
];

const COLLAPSE_SMOKE_PUFFS = [
  { x: 96, r: 46, delay: '0.04s' },
  { x: 1344, r: 48, delay: '0.06s' },
  { x: 196, r: 38, delay: '0.12s' },
  { x: 1244, r: 38, delay: '0.14s' },
  { x: 460, r: 32, delay: '0.18s' },
  { x: 980, r: 32, delay: '0.2s' },
  { x: 720, r: 40, delay: '0.16s' },
  { x: 52, r: 52, delay: '0.08s' },
  { x: 1388, r: 52, delay: '0.1s' },
  { x: 295, r: 36, delay: '0.22s' },
  { x: 1145, r: 36, delay: '0.24s' },
  { x: 590, r: 34, delay: '0.26s' },
  { x: 850, r: 34, delay: '0.28s' },
  { x: 140, r: 44, delay: '0.15s' },
];

const COLLAPSE_DURATION_MS = 1480;
const DRAGON_ARRIVAL_MS = 2800;
const DRAGON_EXIT_MS = 1350;

interface AshFlakeSpec {
  leftPct: number;
  size: number;
  duration: string;
  delay: string;
  kind: 'ash' | 'ember' | 'gold';
}

const ASHFALL_PARTICLES: readonly AshFlakeSpec[] = [
  { leftPct: 3.5, size: 5, duration: '6.8s', delay: '-0.4s', kind: 'ash' },
  { leftPct: 8.2, size: 3.5, duration: '5.6s', delay: '-2.1s', kind: 'ember' },
  { leftPct: 12.8, size: 6, duration: '7.4s', delay: '-3.8s', kind: 'ash' },
  { leftPct: 17.5, size: 3, duration: '6.1s', delay: '-1.3s', kind: 'ember' },
  { leftPct: 82.4, size: 5.5, duration: '7.1s', delay: '-0.9s', kind: 'ash' },
  { leftPct: 86.9, size: 3.5, duration: '5.9s', delay: '-2.8s', kind: 'ember' },
  { leftPct: 91.5, size: 6, duration: '7.6s', delay: '-4.2s', kind: 'ash' },
  { leftPct: 96.2, size: 4, duration: '6.3s', delay: '-1.7s', kind: 'ember' },
  { leftPct: 6.0, size: 4.5, duration: '8.2s', delay: '-5.0s', kind: 'ash' },
  { leftPct: 15.2, size: 5, duration: '6.9s', delay: '-3.2s', kind: 'ash' },
  { leftPct: 84.8, size: 4.5, duration: '7.9s', delay: '-4.6s', kind: 'ash' },
  { leftPct: 94.0, size: 5.5, duration: '6.5s', delay: '-2.4s', kind: 'ash' },
  // Extra legendary cinders & gold ash unlocked at 20+
  { leftPct: 10.6, size: 3.5, duration: '5.4s', delay: '-0.6s', kind: 'gold' },
  { leftPct: 21.0, size: 4.5, duration: '7.2s', delay: '-3.5s', kind: 'ash' },
  { leftPct: 79.0, size: 3.5, duration: '5.8s', delay: '-1.9s', kind: 'gold' },
  { leftPct: 89.2, size: 3, duration: '5.2s', delay: '-2.9s', kind: 'gold' },
  { leftPct: 4.8, size: 3, duration: '6.0s', delay: '-4.1s', kind: 'gold' },
  { leftPct: 95.1, size: 3.5, duration: '5.5s', delay: '-0.2s', kind: 'ember' },
];

type ArenaDragonPhase = 'hidden' | 'arriving' | 'patrol' | 'exiting';

/**
 * Full-viewport outer-margin heraldic arena backdrop for the active drill view.
 * - Left flank: wind-reactive DragonBanner (intensifies with streak).
 * - Right flank: embossed stone lighthouse whose brazier actively holds the vivid
 *   5-tier StudyDrillFlame reflecting the learner's live streak throughout the session.
 * - Outer U-zone: proportional living streak fire banks & rising sparks across the
 *   outer margins, which dramatically choke down into billowing cooling smoke when broken.
 */
export const StreakHearthFrame = memo(function StreakHearthFrame({
  streak,
  animated = true,
  breakNonce = 0,
  lostStreak = 0,
  className,
}: StreakHearthFrameProps) {
  const uid = useId().replace(/:/g, '');
  const [collapsing, setCollapsing] = useState<{
    nonce: number;
    lostTier: StreakTier;
  } | null>(null);
  const [dragonPhase, setDragonPhase] = useState<ArenaDragonPhase>(() =>
    streak >= 20 ? (animated ? 'arriving' : 'patrol') : 'hidden'
  );
  const [patrolBreathing, setPatrolBreathing] = useState(false);
  const dragonPhaseRef = useRef<ArenaDragonPhase>(dragonPhase);
  dragonPhaseRef.current = dragonPhase;

  useEffect(() => {
    if (dragonPhase !== 'patrol' || !animated) {
      setPatrolBreathing(false);
      return;
    }
    let burstOffTimer: number | null = null;
    // Synced to the 12s right-to-left cruise pass: breathes fire across mid-sky (18%..68% of each pass)
    const triggerFireBurst = () => {
      setPatrolBreathing(true);
      burstOffTimer = window.setTimeout(() => {
        setPatrolBreathing(false);
      }, 5400);
    };
    const initialTimer = window.setTimeout(triggerFireBurst, 2000);
    const interval = window.setInterval(triggerFireBurst, 12000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      if (burstOffTimer !== null) window.clearTimeout(burstOffTimer);
    };
  }, [dragonPhase, animated]);

  useEffect(() => {
    if (streak >= 20) {
      if (dragonPhaseRef.current === 'hidden' || dragonPhaseRef.current === 'exiting') {
        if (!animated) {
          setDragonPhase('patrol');
          return;
        }
        setDragonPhase('arriving');
        const arriveTimer = window.setTimeout(() => {
          setDragonPhase((prev) => (prev === 'arriving' ? 'patrol' : prev));
        }, DRAGON_ARRIVAL_MS);
        return () => window.clearTimeout(arriveTimer);
      }
      if (dragonPhaseRef.current === 'arriving') {
        const arriveTimer = window.setTimeout(() => {
          setDragonPhase((prev) => (prev === 'arriving' ? 'patrol' : prev));
        }, DRAGON_ARRIVAL_MS);
        return () => window.clearTimeout(arriveTimer);
      }
      return;
    }

    if (dragonPhaseRef.current === 'arriving' || dragonPhaseRef.current === 'patrol') {
      if (!animated) {
        setDragonPhase('hidden');
        return;
      }
      setDragonPhase('exiting');
      const exitTimer = window.setTimeout(() => {
        setDragonPhase((prev) => (prev === 'exiting' ? 'hidden' : prev));
      }, DRAGON_EXIT_MS);
      return () => window.clearTimeout(exitTimer);
    }
  }, [streak, animated]);

  useEffect(() => {
    if (!animated || breakNonce <= 0 || lostStreak < 3) return;
    const lostTier = getStreakTier(lostStreak);
    setCollapsing({ nonce: breakNonce, lostTier });

    const timer = window.setTimeout(() => {
      setCollapsing((prev) => (prev?.nonce === breakNonce ? null : prev));
    }, COLLAPSE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [animated, breakNonce, lostStreak]);

  useEffect(() => {
    if (streak >= 3) {
      setCollapsing(null);
    }
  }, [streak]);

  const isCollapsing = collapsing !== null && streak < 3;
  const hasFire = streak >= 3 || isCollapsing;
  const liveTier = getStreakTier(streak);
  const fireTier: StreakTier = isCollapsing ? collapsing.lostTier : liveTier;
  const palette = ARENA_PALETTES[fireTier];

  const flankTongues = FLANK_TONGUE_PAIRS.slice(0, palette.flankTonguePairs).flat();
  const horizonTongues = HORIZON_TONGUES.slice(0, palette.horizonTongues);
  const allTongues = [...flankTongues, ...horizonTongues];
  const sparks = ARENA_SPARKS.slice(0, palette.sparkCount);
  const smokeCount = isCollapsing
    ? fireTier >= 3
      ? 14
      : fireTier === 2
        ? 11
        : fireTier === 1
          ? 8
          : 5
    : 0;
  const collapseSmokes = COLLAPSE_SMOKE_PUFFS.slice(0, smokeCount);

  const beaconFlameHeight = 132 + liveTier * 11;
  const bannerWind = liveTier >= 2 ? 'gust' : liveTier >= 1 ? 'breeze' : 'calm';
  const showAshfall = streak >= 15 && !isCollapsing;
  const visibleAshParticles = showAshfall
    ? ASHFALL_PARTICLES.slice(0, streak >= 20 ? 18 : 12)
    : [];
  const showDragon = dragonPhase !== 'hidden';
  const dragonBreathingFire =
    dragonPhase === 'arriving' || (dragonPhase === 'patrol' && patrolBreathing);

  const bedGradId = `sd-ab-${uid}`;
  const outerGradId = `sd-ao-${uid}`;
  const coreGradId = `sd-ac-${uid}`;

  return (
    <div
      data-testid={streak >= 3 ? 'streak-hearth-frame' : 'session-heraldic-arena'}
      data-hearth-tier={streak >= 3 ? liveTier : undefined}
      data-arena-collapsing={isCollapsing ? 'true' : 'false'}
      dir="ltr"
      aria-hidden="true"
      className={cn(
        'sd-arena-backdrop pointer-events-none fixed inset-x-0 top-14 bottom-0 z-0 overflow-hidden select-none',
        hasFire && `sd-hearth-frame sd-hearth-frame--t${fireTier}`,
        isCollapsing && 'sd-arena-backdrop--collapsing',
        !animated && 'is-static',
        className
      )}
    >
      {/* Streak 15+ Falling Ash & Cinders drifting across the outer sky margins */}
      {showAshfall ? (
        <div
          data-testid="arena-ashfall"
          className="sd-arena-ashfall pointer-events-none absolute inset-0 overflow-hidden"
        >
          {visibleAshParticles.map((flake, idx) => (
            <span
              key={idx}
              className={cn(
                'sd-arena-ash-flake',
                flake.kind === 'ember' && 'sd-arena-ash-flake--ember',
                flake.kind === 'gold' && 'sd-arena-ash-flake--gold'
              )}
              style={{
                left: `${flake.leftPct}%`,
                width: `${flake.size}px`,
                height: `${Math.max(2, flake.size * 0.65)}px`,
                animationDuration: flake.duration,
                animationDelay: flake.delay,
              }}
            />
          ))}
        </div>
      ) : null}

      {/* Streak 20+ Golden Dragon: swoops across igniting the arena with fire, then cruises the sky breathing periodic fire */}
      {showDragon ? (
        <>
          {dragonPhase === 'arriving' ? (
            <span
              aria-hidden="true"
              className="sd-arena-dragon-ignition-wash pointer-events-none absolute inset-x-0 top-0 h-[55vh]"
            />
          ) : null}
          <div
            data-testid="arena-golden-dragon"
            data-dragon-phase={dragonPhase}
            data-dragon-fire={dragonBreathingFire ? 'true' : 'false'}
            className={cn(
              'sd-arena-dragon-actor pointer-events-none absolute top-6 right-[8%] hidden lg:block',
              dragonPhase === 'arriving' && 'is-arriving',
              dragonPhase === 'patrol' && 'is-patrol',
              dragonPhase === 'patrol' && patrolBreathing && 'is-patrol-firing',
              dragonPhase === 'exiting' && 'is-exiting'
            )}
          >
            <GoldenDragon
              height={dragonPhase === 'arriving' ? 186 : 162}
              animated={animated}
              initialMotion="fly"
              fireOn={dragonBreathingFire}
              interactive={false}
            />
          </div>
        </>
      ) : null}

      {/* Left Flank: Monumental Living Embossed Dragon Banner scaling wind with streak */}
      <div className="sd-heraldic-watermark sd-heraldic-watermark--beacon absolute bottom-3 left-3 hidden xl:block">
        <DragonBanner
          height={316}
          animated={animated}
          initialWind={bannerWind}
          interactive={false}
          planted
        />
      </div>

      {/* Right Flank: Double-Scale Towering Stone Lighthouse elevating the VIVID 5-tier Live Streak Flame */}
      <div
        data-testid="arena-beacon-tower"
        className="absolute -right-8 bottom-0 hidden xl:block"
      >
        {/* Embossed stone lighthouse body (bowl empty so live 5-tier StudyDrillFlame sits rooted inside it) */}
        <div
          className={cn(
            'sd-heraldic-watermark sd-heraldic-watermark--beacon transition-opacity duration-500',
            streak >= 15 && 'sd-heraldic-watermark--beacon-lit'
          )}
        >
          <FlameCastle
            height={448}
            animated={false}
            flameState="off"
            interactive={false}
          />
        </div>

        {/* Vivid Live 5-Tier Streak Flame anchored directly to the elevated brazier rim */}
        <div
          data-testid="beacon-streak-flame"
          className={cn(
            'sd-beacon-streak-crown pointer-events-none absolute bottom-[66.5%] left-1/2 flex -translate-x-1/2 flex-col items-center',
            isCollapsing && 'sd-beacon-streak-crown--snuffed',
            dragonPhase === 'arriving' && 'sd-beacon-streak-crown--ignited'
          )}
        >
          <span
            className={cn(
              'sd-beacon-streak-halo pointer-events-none absolute -bottom-3 h-32 w-36 rounded-full blur-2xl transition-opacity duration-500',
              `sd-beacon-streak-halo--t${liveTier}`,
              streak >= 1 ? 'opacity-100' : 'opacity-45'
            )}
          />
          <StudyDrillFlame
            height={beaconFlameHeight}
            tier={liveTier}
            live={animated && !isCollapsing}
            showEmbers={animated && liveTier >= 1 && !isCollapsing}
            className={cn(
              'relative z-10 transition-opacity duration-500',
              streak === 0 ? 'opacity-55' : 'opacity-100'
            )}
          />
        </div>
      </div>

      {/* Outer U-Zone Living Streak Fire Arena (and dramatic snuff-out collapse when broken) */}
      {hasFire ? (
        <div
          key={isCollapsing ? `collapse-${collapsing.nonce}` : 'live-fire'}
          className={cn(
            'absolute inset-0',
            isCollapsing && 'sd-arena-fire--collapsing'
          )}
        >
          {/* Left & Right outer thermal glows framing the clean question card */}
          <span
            className="sd-arena-flank-glow absolute inset-y-0 left-0 w-[clamp(90px,18vw,280px)] transition-opacity duration-500"
            style={{
              background: `radial-gradient(ellipse 90% 62% at 0% 88%, ${palette.sideGlow} 0%, transparent 74%)`,
            }}
          />
          <span
            className="sd-arena-flank-glow absolute inset-y-0 right-0 w-[clamp(90px,18vw,280px)] transition-opacity duration-500"
            style={{
              background: `radial-gradient(ellipse 90% 62% at 100% 88%, ${palette.sideGlow} 0%, transparent 74%)`,
            }}
          />

          {/* Panoramic outer U-zone fire horizon & flanking flame tongues */}
          <svg
            viewBox="0 0 1440 240"
            preserveAspectRatio="none"
            xmlns="http://www.w3.org/2000/svg"
            className="sd-arena-fire-svg absolute inset-x-0 bottom-0 block h-[clamp(140px,26vh,250px)] w-full"
            style={{ opacity: palette.opacity }}
          >
            <defs>
              <linearGradient id={bedGradId} x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor={palette.bedStart} stopOpacity="0.62" />
                <stop offset="38%" stopColor={palette.bedMid} stopOpacity="0.22" />
                <stop offset="100%" stopColor={palette.bedMid} stopOpacity="0" />
              </linearGradient>
              <linearGradient id={outerGradId} x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor={palette.outerGrad[0]} stopOpacity="0.9" />
                <stop offset="68%" stopColor={palette.outerGrad[1]} stopOpacity="0.56" />
                <stop offset="100%" stopColor={palette.outerGrad[1]} stopOpacity="0" />
              </linearGradient>
              <linearGradient id={coreGradId} x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor={palette.coreGrad[0]} stopOpacity="0.92" />
                <stop offset="72%" stopColor={palette.coreGrad[1]} stopOpacity="0.48" />
                <stop offset="100%" stopColor={palette.coreGrad[1]} stopOpacity="0" />
              </linearGradient>
            </defs>

            <rect x="0" y="108" width="1440" height="132" fill={`url(#${bedGradId})`} />

            {allTongues.map((tongue, idx) => (
              <g
                key={idx}
                transform={`translate(${tongue.x} 240) scale(${tongue.scaleX.toFixed(2)} ${(
                  tongue.scaleY * palette.heightScale
                ).toFixed(2)})`}
              >
                <g
                  className={cn('sd-hearth-tongue', `sd-hearth-tongue--${tongue.variant}`)}
                  style={{ animationDelay: tongue.delay }}
                >
                  <path
                    d="M0 0 C-34 -2 -44 -32 -28 -58 C-20 -72 -12 -60 -10 -80 C-4 -102 2 -114 6 -122 C13 -102 18 -88 21 -72 C29 -82 34 -68 37 -50 C42 -22 31 -2 0 0 Z"
                    fill={`url(#${outerGradId})`}
                  />
                  <path
                    d="M0 0 C-18 -1 -24 -19 -15 -36 C-8 -47 -2 -60 3 -74 C8 -58 14 -46 16 -33 C21 -16 15 -1 0 0 Z"
                    fill={`url(#${coreGradId})`}
                  />
                </g>
              </g>
            ))}

            {!isCollapsing
              ? sparks.map((sp, idx) => (
                  <circle
                    key={idx}
                    className="sd-arena-spark"
                    cx={sp.cx}
                    cy={sp.cy}
                    r={sp.r}
                    fill={palette.sparkColors[idx % 2]}
                    style={{ animationDelay: sp.delay }}
                  />
                ))
              : null}
          </svg>
        </div>
      ) : null}

      {/* Dramatic Cooling Ash Smoke Plumes surging across the outer margins on streak break */}
      {isCollapsing ? (
        <svg
          key={`smoke-${collapsing.nonce}`}
          viewBox="0 0 1440 260"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
          className="pointer-events-none absolute inset-x-0 bottom-0 block h-[clamp(160px,30vh,280px)] w-full"
        >
          {collapseSmokes.map((puff, idx) => (
            <circle
              key={idx}
              className="sd-arena-collapse-smoke"
              cx={puff.x}
              cy={232}
              r={puff.r}
              fill="#94a3b8"
              style={{ animationDelay: puff.delay }}
            />
          ))}
        </svg>
      ) : null}
    </div>
  );
});
