import { useEffect, useRef, useState } from 'react';
import { getStreakTier, StudyDrillFlame, type StreakTier } from '@/components/brand';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { AnswerBurstOverlay } from './AnswerBurstOverlay';

export interface StreakBreakSignal {
  nonce: number;
  lostStreak: number;
}

export interface StreakBadgeInteractiveProps {
  sessionStreak: number;
  visualEffectsEnabled: boolean;
  milestoneBurstNonce: number;
  breakSignal?: StreakBreakSignal | null;
  /** Optional override for visual previews/tests to keep the hover card open. */
  defaultOpen?: boolean;
}

type TierLabelKey =
  | 'session.streakTier1Tag'
  | 'session.streakTier2Tag'
  | 'session.streakTier3Tag'
  | 'session.streakTier4Tag';

interface TierRoadmapItem {
  tier: Exclude<StreakTier, 0>;
  threshold: number;
  labelKey: TierLabelKey;
}

const TIER_ROADMAP: TierRoadmapItem[] = [
  { tier: 1, threshold: 5, labelKey: 'session.streakTier1Tag' },
  { tier: 2, threshold: 10, labelKey: 'session.streakTier2Tag' },
  { tier: 3, threshold: 15, labelKey: 'session.streakTier3Tag' },
  { tier: 4, threshold: 20, labelKey: 'session.streakTier4Tag' },
];

function computeNextTarget(streak: number): {
  target: number;
  remaining: number;
  pct: number;
} {
  const target =
    streak < 5
      ? 5
      : streak < 10
        ? 10
        : streak < 15
          ? 15
          : streak < 20
            ? 20
            : Math.floor(streak / 5) * 5 + 5;
  const remaining = Math.max(0, target - streak);
  const pct = Math.min(100, Math.max(0, Math.round((streak / target) * 100)));
  return { target, remaining, pct };
}

/**
 * Interactive header streak pill with:
 * - Escalating 5-stage flame styling (Tier 0 kindling -> 1 spark -> 2 blaze -> 3 emerald surge -> 4 legendary 20+)
 * - Hover + Click progression popover showing current streak, progress to next level, and 4 milestone flame tiers
 * - Dedicated shattering/desaturating state right when a streak breaks
 */
export function StreakBadgeInteractive({
  sessionStreak,
  visualEffectsEnabled,
  milestoneBurstNonce,
  breakSignal = null,
  defaultOpen = false,
}: StreakBadgeInteractiveProps) {
  const { t, isRTL } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  const [pinned, setPinned] = useState(defaultOpen);
  const [dyingStreak, setDyingStreak] = useState<{ nonce: number; lostStreak: number } | null>(
    null
  );
  const closeTimerRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!breakSignal || breakSignal.lostStreak < 3 || breakSignal.nonce <= 0) {
      return;
    }
    setOpen(false);
    setPinned(false);
    setDyingStreak({ nonce: breakSignal.nonce, lostStreak: breakSignal.lostStreak });

    const timer = window.setTimeout(() => {
      setDyingStreak((prev) => (prev?.nonce === breakSignal.nonce ? null : prev));
    }, 1250);
    return () => window.clearTimeout(timer);
  }, [breakSignal]);

  useEffect(() => {
    if (sessionStreak >= 3) {
      setDyingStreak(null);
    }
  }, [sessionStreak]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setPinned(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setPinned(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleMouseEnter = () => {
    clearCloseTimer();
    setOpen(true);
  };

  const handleMouseLeave = () => {
    if (pinned) return;
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 160);
  };

  const handleToggleClick = () => {
    clearCloseTimer();
    if (pinned) {
      setPinned(false);
      setOpen(false);
    } else {
      setPinned(true);
      setOpen(true);
    }
  };

  if (sessionStreak < 3) {
    if (!dyingStreak || !visualEffectsEnabled) return null;
    const lostTier = getStreakTier(dyingStreak.lostStreak);
    return (
      <span
        key={`streak-dying-${dyingStreak.nonce}`}
        data-testid="session-streak-badge-broken"
        className="sd-streak-badge-shatter relative inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold tabular-nums"
      >
        <StudyDrillFlame
          height={lostTier >= 3 ? 21 : 19}
          tier={0}
          live={false}
          showEmbers={false}
          className="sd-streak-flame-drain"
        />
        <span className="line-through opacity-85">
          {t('session.streakBadge', { count: dyingStreak.lostStreak })}
        </span>
      </span>
    );
  }

  const streakTier = getStreakTier(sessionStreak);
  const progress = computeNextTarget(sessionStreak);
  const roadmapFillPct = Math.min(100, Math.max(0, Math.round((sessionStreak / 20) * 100)));

  const badgeFlameHeight =
    streakTier === 4 ? 24 : streakTier === 3 ? 22 : streakTier === 2 ? 21 : streakTier === 1 ? 19 : 18;

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <button
        type="button"
        key={`streak-${sessionStreak}`}
        data-testid="session-streak-badge"
        data-tier={streakTier}
        aria-label={t('session.streakBadgeAria')}
        aria-expanded={open}
        onClick={handleToggleClick}
        className={cn(
          'relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-bold tabular-nums transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-accent',
          visualEffectsEnabled && 'sd-anim-streak-pop',
          streakTier === 0 && 'border-hairline bg-surface-subtle text-ink-secondary',
          streakTier === 1 && 'sd-streak-badge--t1',
          streakTier === 2 && 'sd-streak-badge--t2',
          streakTier === 3 && 'sd-streak-badge--t3',
          streakTier === 4 && 'sd-streak-badge--t4'
        )}
      >
        {visualEffectsEnabled ? (
          <span
            aria-hidden="true"
            className={cn(
              'sd-streak-ring-burst pointer-events-none absolute inset-0 rounded-full border',
              streakTier === 4
                ? 'border-amber-300/80'
                : streakTier === 3
                  ? 'border-emerald-300/75'
                  : streakTier >= 1
                    ? 'border-orange-400/75'
                    : 'border-control/60'
            )}
          />
        ) : null}
        <StudyDrillFlame
          height={badgeFlameHeight}
          tier={streakTier}
          live={visualEffectsEnabled}
          showEmbers={visualEffectsEnabled && streakTier >= 1}
        />
        <span className="relative z-10">{t('session.streakBadge', { count: sessionStreak })}</span>
        <AnswerBurstOverlay
          triggerKey={milestoneBurstNonce}
          variant="milestone"
          enabled={visualEffectsEnabled}
        />
      </button>

      {open ? (
        <div
          dir={isRTL ? 'rtl' : 'ltr'}
          role="dialog"
          data-non-blocking-dialog="true"
          data-testid="streak-progression-popover"
          aria-label={t('session.streakPopoverTitle')}
          className={cn(
            'sd-streak-popover absolute top-[calc(100%+14px)] end-0 z-[var(--z-popover)] w-[424px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[22px] border bg-surface-card shadow-2xl',
            streakTier === 0 && 'sd-streak-popover--t0 border-hairline',
            streakTier === 1 && 'sd-streak-popover--t1 border-orange-500/45',
            streakTier === 2 && 'sd-streak-popover--t2 border-amber-500/55',
            streakTier === 3 && 'sd-streak-popover--t3 border-emerald-500/55',
            streakTier === 4 && 'sd-streak-popover--t4 border-amber-400/70'
          )}
        >
          {/* Open Editorial Relic Header (zero pill badges or boxed frames) */}
          <div
            className={cn(
              'sd-streak-pop-hero relative overflow-hidden px-6 pt-5 pb-4',
              `sd-streak-pop-hero--t${streakTier}`
            )}
          >
            <span aria-hidden="true" className="sd-streak-pop-spotlight" />

            <div className="relative z-10 flex items-center justify-between gap-5">
              <div className="min-w-0 flex-1 text-start">
                <div className="flex items-baseline gap-2.5">
                  <span
                    dir="ltr"
                    className="text-[48px] font-black leading-none tracking-tight tabular-nums text-ink"
                  >
                    {sessionStreak}
                  </span>
                  <span className="text-base font-extrabold text-ink-secondary">
                    {t('session.streakInRowLabel')}
                  </span>
                </div>

                <p className="mt-2 text-xs font-semibold text-ink-secondary">
                  {sessionStreak >= 20
                    ? t('session.streakMaxReached', {
                        remaining: progress.remaining,
                        target: progress.target,
                      })
                    : t('session.streakNextStep', {
                        remaining: progress.remaining,
                        target: progress.target,
                      })}
                </p>
              </div>

              {/* Oversized unboxed living flame rising over a soft radial ember glow */}
              <div className="relative flex h-[86px] w-[82px] shrink-0 items-end justify-center pb-1">
                <span
                  aria-hidden="true"
                  className={cn(
                    'sd-streak-open-hearth pointer-events-none absolute inset-x-1 bottom-0 h-5 rounded-full blur-md',
                    `sd-streak-open-hearth--t${streakTier}`
                  )}
                />
                <div className="relative z-10">
                  <StudyDrillFlame
                    height={80}
                    tier={streakTier}
                    live={visualEffectsEnabled}
                    showEmbers={visualEffectsEnabled && streakTier >= 1}
                  />
                </div>
              </div>
            </div>

            {/* True-Proportion Ignition Bar (honestly reflects sessionStreak / progress.target) */}
            <div className="relative z-10 mt-4 flex items-center gap-3">
              <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-track/85">
                <div
                  data-testid="streak-progress-fill"
                  className={cn(
                    'sd-streak-gauge-fill h-full rounded-full transition-[width] duration-300',
                    streakTier === 0 && 'bg-ink-muted/75',
                    streakTier === 1 && 'bg-gradient-to-r from-red-600 via-orange-500 to-amber-400',
                    streakTier === 2 && 'bg-gradient-to-r from-red-600 via-orange-500 to-amber-300',
                    streakTier === 3 && 'bg-gradient-to-r from-orange-500 via-emerald-500 to-teal-300',
                    streakTier === 4 && 'bg-gradient-to-r from-emerald-600 via-emerald-400 to-amber-300'
                  )}
                  style={{ width: `${progress.pct}%` }}
                />
              </div>
              <span
                dir="ltr"
                className="shrink-0 font-mono text-xs font-extrabold tabular-nums text-ink-secondary"
              >
                {sessionStreak}/{progress.target}
              </span>
            </div>
          </div>

          {/* Open Continuous Flame Ridge (zero boxed SaaS cards or status pills) */}
          <div className="border-t border-hairline/75 px-6 pt-4 pb-5">
            <p className="mb-3 text-[11px] font-bold tracking-wide text-ink-muted">
              {t('session.streakRoadmapLabel')}
            </p>

            <div className="relative">
              {/* Continuous horizontal ridge baseline connecting all 4 flame tiers */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-[10%] top-[63px] h-[2px] overflow-hidden rounded-full bg-track/90"
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-500',
                    streakTier >= 3
                      ? 'bg-gradient-to-r from-orange-500 via-emerald-500 to-amber-300'
                      : 'bg-gradient-to-r from-red-600 via-orange-500 to-amber-400'
                  )}
                  style={{ width: `${roadmapFillPct}%` }}
                />
              </div>

              <div className="relative z-10 grid grid-cols-4 gap-2">
                {TIER_ROADMAP.map((item) => {
                  const unlocked = sessionStreak >= item.threshold;
                  const isCurrent = streakTier === item.tier;
                  const isNext =
                    !unlocked &&
                    ((item.tier === 1 && sessionStreak < 5) ||
                      (item.tier === 2 && sessionStreak >= 5 && sessionStreak < 10) ||
                      (item.tier === 3 && sessionStreak >= 10 && sessionStreak < 15) ||
                      (item.tier === 4 && sessionStreak >= 15 && sessionStreak < 20));
                  const stageFlameH =
                    item.tier === 4 ? 56 : item.tier === 3 ? 51 : item.tier === 2 ? 46 : 40;

                  return (
                    <div
                      key={item.tier}
                      className="relative flex flex-col items-center text-center"
                    >
                      {/* Open-air growing flame with subtle radial bloom on the active tier */}
                      <div className="relative flex h-[56px] w-full items-end justify-center pb-1">
                        {isCurrent ? (
                          <span
                            aria-hidden="true"
                            className={cn(
                              'pointer-events-none absolute bottom-0 h-11 w-14 rounded-full blur-lg',
                              `sd-streak-open-hearth--t${item.tier}`
                            )}
                          />
                        ) : null}
                        <div
                          className={cn(
                            'relative z-10 transition-all duration-300',
                            !unlocked && !isNext && 'opacity-35 saturate-[0.25]',
                            isNext && 'opacity-65 saturate-[0.55]'
                          )}
                        >
                          <StudyDrillFlame
                            height={stageFlameH}
                            tier={item.tier}
                            live={visualEffectsEnabled && unlocked}
                            showEmbers={visualEffectsEnabled && isCurrent}
                          />
                        </div>
                      </div>

                      {/* Milestone ignition node seated directly on the continuous ridge */}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'relative z-10 mt-1 h-2.5 w-2.5 rounded-full border-2 transition-all',
                          unlocked && item.tier === 1 && 'border-orange-400 bg-orange-500 shadow-[0_0_8px_rgb(249_115_22/0.6)]',
                          unlocked && item.tier === 2 && 'border-amber-300 bg-amber-500 shadow-[0_0_8px_rgb(245_158_11/0.65)]',
                          unlocked && item.tier === 3 && 'border-emerald-300 bg-emerald-500 shadow-[0_0_10px_rgb(16_185_129/0.7)]',
                          unlocked && item.tier === 4 && 'border-amber-300 bg-emerald-500 shadow-[0_0_12px_rgb(52_211_153/0.8)]',
                          isNext && 'border-accent bg-surface-card ring-2 ring-accent/25',
                          !unlocked && !isNext && 'border-hairline bg-surface-subtle'
                        )}
                      />

                      <span
                        dir="ltr"
                        className={cn(
                          'mt-2 text-sm font-black leading-none tabular-nums',
                          isCurrent
                            ? 'text-ink'
                            : unlocked
                              ? 'text-ink/90'
                              : isNext
                                ? 'text-ink-secondary'
                                : 'text-ink-muted'
                        )}
                      >
                        {item.threshold === 20 ? '20+' : item.threshold}
                      </span>

                      <span
                        className={cn(
                          'mt-1 text-[10.5px] font-semibold leading-tight',
                          isCurrent
                            ? 'text-ink'
                            : unlocked
                              ? 'text-ink-secondary'
                              : 'text-ink-muted/85'
                        )}
                      >
                        {t(item.labelKey)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
