import { useEffect, useState, type CSSProperties } from 'react';
import { getStreakTier, StudyDrillFlame, type StreakTier } from '@/components/brand';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';

export interface StreakMilestoneStageProps {
  /** Increments on each streak milestone hit to replay cleanly. */
  triggerKey: number;
  streak: number;
  enabled?: boolean;
  /** Optional override for visual testing / previews (keeps stage visible without auto-dismiss). */
  sticky?: boolean;
}

interface SparkDot {
  x: number;
  y: number;
  size: number;
  color: string;
  delayMs: number;
}

const TIER1_SPARKS: SparkDot[] = [
  { x: -64, y: -26, size: 6, color: '#FB923C', delayMs: 40 },
  { x: 66, y: -30, size: 6, color: '#FDBA74', delayMs: 60 },
  { x: -46, y: -56, size: 5, color: '#F59E0B', delayMs: 90 },
  { x: 44, y: -60, size: 5, color: '#EA580C', delayMs: 70 },
  { x: -82, y: 10, size: 4, color: '#FDBA74', delayMs: 110 },
  { x: 84, y: 12, size: 4, color: '#FB923C', delayMs: 120 },
  { x: 0, y: -72, size: 6, color: '#FEF3C7', delayMs: 50 },
];

const TIER2_SPARKS: SparkDot[] = [
  ...TIER1_SPARKS,
  { x: -102, y: -16, size: 7, color: '#FCD34D', delayMs: 30 },
  { x: 102, y: -20, size: 7, color: '#F97316', delayMs: 50 },
  { x: -72, y: -64, size: 6, color: '#FDE047', delayMs: 80 },
  { x: 74, y: -66, size: 6, color: '#EA580C', delayMs: 100 },
  { x: -116, y: 18, size: 5, color: '#FCD34D', delayMs: 140 },
  { x: 116, y: 18, size: 5, color: '#FB923C', delayMs: 150 },
];

const TIER3_SPARKS: SparkDot[] = [
  { x: -74, y: -30, size: 7, color: '#34D399', delayMs: 30 },
  { x: 76, y: -34, size: 7, color: '#FBBF24', delayMs: 45 },
  { x: -52, y: -64, size: 6, color: '#6EE7B7', delayMs: 70 },
  { x: 54, y: -68, size: 6, color: '#F59E0B', delayMs: 85 },
  { x: -110, y: -12, size: 6, color: '#10B981', delayMs: 60 },
  { x: 112, y: -14, size: 6, color: '#FDE047', delayMs: 95 },
  { x: 0, y: -86, size: 8, color: '#A7F3D0', delayMs: 35 },
  { x: -124, y: 20, size: 5, color: '#34D399', delayMs: 130 },
  { x: 124, y: 20, size: 5, color: '#FCD34D', delayMs: 145 },
];

const TIER4_SPARKS: SparkDot[] = [
  ...TIER3_SPARKS,
  { x: -146, y: -42, size: 8, color: '#FCD34D', delayMs: 20 },
  { x: 148, y: -44, size: 8, color: '#34D399', delayMs: 35 },
  { x: -130, y: -80, size: 7, color: '#6EE7B7', delayMs: 75 },
  { x: 130, y: -82, size: 7, color: '#F59E0B', delayMs: 90 },
  { x: 0, y: -108, size: 9, color: '#FEF9C3', delayMs: 25 },
  { x: -56, y: -98, size: 7, color: '#FDE047', delayMs: 115 },
  { x: 58, y: -98, size: 7, color: '#10B981', delayMs: 125 },
  { x: -152, y: 16, size: 6, color: '#FBBF24', delayMs: 145 },
  { x: 152, y: 16, size: 6, color: '#34D399', delayMs: 155 },
];

const HOLD_MS: Record<Exclude<StreakTier, 0>, number> = {
  1: 1700,
  2: 2050,
  3: 2350,
  4: 2700,
};

const LEAVE_MS = 280;

/**
 * High-craft, 4-tier non-blocking Streak Milestone Celebration Stage (5 / 10 / 15 / 20+).
 * Uses a sculpted floating pill crest with the 5-layer StudyDrill vector flame,
 * concentric shockwaves, radiant corona, and theme-aware surfaces.
 */
export function StreakMilestoneStage({
  triggerKey,
  streak,
  enabled = true,
  sticky = false,
}: StreakMilestoneStageProps) {
  const { t, isRTL } = useI18n();
  const [active, setActive] = useState<{
    key: number;
    streak: number;
    tier: Exclude<StreakTier, 0>;
  } | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!enabled || triggerKey <= 0 || streak < 5) {
      return;
    }
    const tier = getStreakTier(streak);
    if (tier === 0) return;

    setActive({ key: triggerKey, streak, tier });
    setLeaving(false);

    if (sticky) return;

    const hold = HOLD_MS[tier];
    const leaveTimer = window.setTimeout(() => {
      setLeaving(true);
    }, hold);
    const clearTimer = window.setTimeout(() => {
      setActive((prev) => (prev?.key === triggerKey ? null : prev));
      setLeaving(false);
    }, hold + LEAVE_MS);

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(clearTimer);
    };
  }, [triggerKey, streak, enabled, sticky]);

  if (!active) return null;

  const { tier } = active;
  const sparks =
    tier === 4
      ? TIER4_SPARKS
      : tier === 3
        ? TIER3_SPARKS
        : tier === 2
          ? TIER2_SPARKS
          : TIER1_SPARKS;
  const flameHeight = tier === 4 ? 118 : tier === 3 ? 98 : tier === 2 ? 84 : 68;
  const holdStyle = {
    '--sd-ms-hold': `${HOLD_MS[tier]}ms`,
  } as CSSProperties;

  const tierTitle =
    tier === 4
      ? t('session.streakTier4Tag')
      : tier === 3
        ? t('session.streakTier3Tag')
        : tier === 2
          ? t('session.streakTier2Tag')
          : t('session.streakTier1Tag');

  return (
    <div
      key={active.key}
      dir={isRTL ? 'rtl' : 'ltr'}
      data-testid="streak-milestone-stage"
      data-tier={tier}
      aria-live="polite"
      className={cn(
        'sd-ms-root pointer-events-none fixed inset-x-0 top-[68px] z-[var(--z-toast)] flex justify-center px-4',
        leaving && 'is-leaving'
      )}
    >
      <span aria-hidden="true" className={cn('sd-ms-ambient-wash', `sd-ms-ambient-wash--t${tier}`)} />

      <div
        className={cn(
          'sd-ms-crest relative flex items-center gap-4 overflow-visible rounded-full border',
          tier === 1 && 'sd-ms-crest--t1 py-2 ps-5 pe-6',
          tier === 2 && 'sd-ms-crest--t2 py-2.5 ps-6 pe-7',
          tier === 3 && 'sd-ms-crest--t3 py-2.5 ps-6 pe-8',
          tier === 4 && 'sd-ms-crest--t4 py-3 ps-7 pe-9'
        )}
      >
        {tier >= 2 ? (
          <span
            aria-hidden="true"
            className={cn('sd-ms-corona', `sd-ms-corona--t${tier}`)}
          />
        ) : null}

        <div
          className={cn(
            'relative flex shrink-0 items-center justify-center',
            tier === 1 && '-my-5 h-14 w-12',
            tier === 2 && '-my-6 h-16 w-14',
            tier === 3 && '-my-8 h-18 w-16',
            tier === 4 && '-my-10 h-22 w-18'
          )}
        >
          <span aria-hidden="true" className={cn('sd-ms-halo', `sd-ms-halo--t${tier}`)} />
          <span aria-hidden="true" className={cn('sd-ms-ring sd-ms-ring-1', `sd-ms-ring--t${tier}`)} />
          {tier >= 2 ? (
            <span aria-hidden="true" className={cn('sd-ms-ring sd-ms-ring-2', `sd-ms-ring--t${tier}`)} />
          ) : null}
          {tier >= 3 ? (
            <span aria-hidden="true" className={cn('sd-ms-ring sd-ms-ring-3', `sd-ms-ring--t${tier}`)} />
          ) : null}

          <span className="sd-ms-flame-ignite relative z-10 -translate-y-1.5">
            <StudyDrillFlame height={flameHeight} tier={tier} live showEmbers />
          </span>

          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
            {sparks.map((sp, idx) => {
              const style = {
                width: sp.size,
                height: sp.size,
                backgroundColor: sp.color,
                boxShadow: `0 0 ${sp.size * 2}px ${sp.color}`,
                animationDelay: `${sp.delayMs}ms`,
                '--sd-sx': `${sp.x}px`,
                '--sd-sy': `${sp.y}px`,
              } as CSSProperties;
              return <span key={idx} style={style} className="sd-ms-spark" />;
            })}
          </span>
        </div>

        <div className="relative z-10 flex items-center gap-3">
          <span
            dir="ltr"
            className={cn(
              'sd-ms-count font-black leading-none tabular-nums',
              tier === 1 && 'sd-ms-count--t1 text-[34px]',
              tier === 2 && 'sd-ms-count--t2 text-[42px]',
              tier === 3 && 'sd-ms-count--t3 text-[46px]',
              tier === 4 && 'sd-ms-count--t4 text-[54px]'
            )}
          >
            {active.streak}
          </span>

          <div className="flex flex-col items-start justify-center gap-0.5 text-start">
            <span
              className={cn(
                'font-extrabold leading-tight',
                tier === 1 ? 'sd-ms-headline--t1 text-base' : 'text-lg text-white',
                tier === 4 && 'text-xl'
              )}
            >
              {t('session.streakInRowLabel')}
            </span>
            <span
              className={cn(
                'text-xs font-bold leading-tight',
                tier === 1 && 'sd-ms-sub--t1',
                tier === 2 && 'text-amber-200/95',
                tier === 3 && 'text-emerald-200',
                tier === 4 && 'text-amber-200'
              )}
            >
              {tierTitle}
            </span>
          </div>
        </div>

        {!sticky ? (
          <span aria-hidden="true" className="sd-ms-progress-track">
            <span
              style={holdStyle}
              className={cn('sd-ms-progress-fill', `sd-ms-progress-fill--t${tier}`)}
            />
          </span>
        ) : null}
      </div>
    </div>
  );
}
