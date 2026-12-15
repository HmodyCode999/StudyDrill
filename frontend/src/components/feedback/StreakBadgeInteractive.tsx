import { useEffect, useRef, useState } from 'react';
import { getStreakTier, StudyDrillFlame, type StreakTier } from '@/components/brand';
import { IconCheck } from '@/components/primitives';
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

interface TierRoadmapItem {
  tier: Exclude<StreakTier, 0>;
  threshold: number;
  labelKey: 'session.streakTier1Tag' | 'session.streakTier2Tag' | 'session.streakTier3Tag';
}

const TIER_ROADMAP: TierRoadmapItem[] = [
  { tier: 1, threshold: 5, labelKey: 'session.streakTier1Tag' },
  { tier: 2, threshold: 10, labelKey: 'session.streakTier2Tag' },
  { tier: 3, threshold: 15, labelKey: 'session.streakTier3Tag' },
];

function computeNextTarget(streak: number): { prevFloor: number; target: number; remaining: number; pct: number } {
  if (streak < 5) {
    return { prevFloor: 0, target: 5, remaining: 5 - streak, pct: Math.round((streak / 5) * 100) };
  }
  if (streak < 10) {
    return { prevFloor: 5, target: 10, remaining: 10 - streak, pct: Math.round(((streak - 5) / 5) * 100) };
  }
  if (streak < 15) {
    return { prevFloor: 10, target: 15, remaining: 15 - streak, pct: Math.round(((streak - 10) / 5) * 100) };
  }
  const prevFloor = Math.floor(streak / 5) * 5;
  const target = prevFloor + 5;
  const remaining = target - streak;
  return { prevFloor, target, remaining, pct: Math.round(((streak - prevFloor) / 5) * 100) };
}

/**
 * Interactive header streak pill with:
 * - Escalating 3-tier flame styling (Tier 0 -> 1 -> 2 -> 3)
 * - Hover + Click progression popover showing current streak, progress to next level, and upcoming flame tiers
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
  const [dyingStreak, setDyingStreak] = useState<{ nonce: number; lostStreak: number } | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Show brief cracking/fading header badge when a streak breaks
  useEffect(() => {
    if (!breakSignal || breakSignal.lostStreak < 2 || breakSignal.nonce <= 0) {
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

  // Clear dying badge immediately if user starts a new streak
  useEffect(() => {
    if (sessionStreak >= 2) {
      setDyingStreak(null);
    }
  }, [sessionStreak]);

  // Close pinned popover on outside click or Escape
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

  // Render cracking/extinguishing dying badge right after losing a streak
  if (sessionStreak < 2) {
    if (!dyingStreak || !visualEffectsEnabled) return null;
    const lostTier = getStreakTier(dyingStreak.lostStreak);
    return (
      <span
        key={`streak-dying-${dyingStreak.nonce}`}
        data-testid="session-streak-badge-broken"
        className="sd-streak-badge-shatter relative inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold tabular-nums"
      >
        <StudyDrillFlame
          height={lostTier >= 2 ? 20 : 18}
          tier={lostTier}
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
  const currentTierLabel =
    streakTier === 3
      ? t('session.streakTier3Tag')
      : streakTier === 2
        ? t('session.streakTier2Tag')
        : streakTier === 1
          ? t('session.streakTier1Tag')
          : t('session.streakTier0Tag');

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
          streakTier === 0 && 'border-accent/40 bg-accent/12 text-accent',
          streakTier === 1 && 'sd-streak-badge--t1',
          streakTier === 2 && 'sd-streak-badge--t2',
          streakTier === 3 && 'sd-streak-badge--t3'
        )}
      >
        {visualEffectsEnabled ? (
          <span
            aria-hidden="true"
            className={cn(
              'sd-streak-ring-burst pointer-events-none absolute inset-0 rounded-full border',
              streakTier >= 2 ? 'border-amber-300/75' : 'border-accent/65'
            )}
          />
        ) : null}
        <StudyDrillFlame
          height={streakTier === 3 ? 23 : streakTier === 2 ? 21 : streakTier === 1 ? 19 : 17}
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

      {/* Interactive Hover / Click Streak Progression Card */}
      {open ? (
        <div
          dir={isRTL ? 'rtl' : 'ltr'}
          role="dialog"
          data-testid="streak-progression-popover"
          aria-label={t('session.streakPopoverTitle')}
          className={cn(
            'sd-streak-popover absolute top-[calc(100%+10px)] end-0 z-[var(--z-popover)] w-[292px] rounded-2xl border border-hairline bg-surface-card p-4 shadow-xl',
            streakTier === 1 && 'sd-streak-popover--t1',
            streakTier === 2 && 'sd-streak-popover--t2',
            streakTier === 3 && 'sd-streak-popover--t3'
          )}
        >
          {/* Current streak hero strip */}
          <div className="flex items-center gap-3 pb-3 border-b border-hairline">
            <div
              className={cn(
                'relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border',
                streakTier === 0 && 'border-accent/25 bg-accent/10',
                streakTier === 1 && 'border-emerald-500/35 bg-emerald-500/12',
                streakTier === 2 && 'border-amber-400/45 bg-amber-500/12',
                streakTier === 3 && 'border-orange-400/50 bg-orange-500/14'
              )}
            >
              <StudyDrillFlame
                height={36}
                tier={streakTier}
                live={visualEffectsEnabled}
                showEmbers={visualEffectsEnabled && streakTier >= 1}
              />
            </div>

            <div className="min-w-0 flex-1 text-start">
              <div className="flex items-baseline gap-1.5">
                <span dir="ltr" className="text-2xl font-black leading-none tabular-nums text-ink">
                  {sessionStreak}
                </span>
                <span className="text-xs font-bold text-ink-secondary">
                  {t('session.streakInRowLabel')}
                </span>
              </div>
              <p
                className={cn(
                  'mt-1 text-xs font-bold',
                  streakTier === 0 && 'text-ink-muted',
                  streakTier === 1 && 'text-emerald-600 dark:text-emerald-400',
                  streakTier === 2 && 'text-amber-600 dark:text-amber-300',
                  streakTier === 3 && 'text-orange-600 dark:text-amber-200'
                )}
              >
                {currentTierLabel}
              </p>
            </div>
          </div>

          {/* Progress bar toward next flame milestone */}
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-ink-secondary">
              <span>
                {sessionStreak >= 15
                  ? t('session.streakMaxReached', {
                      remaining: progress.remaining,
                      target: progress.target,
                    })
                  : t('session.streakNextStep', {
                      remaining: progress.remaining,
                      target: progress.target,
                    })}
              </span>
              <span dir="ltr" className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-ink-muted">
                {sessionStreak}/{progress.target}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-track">
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-300',
                  streakTier === 0 && 'bg-accent',
                  streakTier === 1 && 'bg-gradient-to-r from-emerald-600 to-teal-300',
                  streakTier === 2 && 'bg-gradient-to-r from-emerald-500 via-amber-400 to-yellow-200',
                  streakTier === 3 && 'bg-gradient-to-r from-orange-500 via-yellow-300 to-teal-300'
                )}
                style={{ width: `${Math.max(8, progress.pct)}%` }}
              />
            </div>
          </div>

          {/* 3-Tier Roadmap preview */}
          <div className="mt-3.5">
            <p className="mb-2 text-[11px] font-bold text-ink-muted">
              {t('session.streakRoadmapLabel')}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {TIER_ROADMAP.map((item) => {
                const unlocked = sessionStreak >= item.threshold;
                const isNext =
                  !unlocked &&
                  ((item.tier === 1 && sessionStreak < 5) ||
                    (item.tier === 2 && sessionStreak >= 5 && sessionStreak < 10) ||
                    (item.tier === 3 && sessionStreak >= 10 && sessionStreak < 15));

                return (
                  <div
                    key={item.tier}
                    className={cn(
                      'relative flex flex-col items-center rounded-xl border px-2 py-2 text-center transition-colors',
                      unlocked && item.tier === 1 && 'border-emerald-500/40 bg-emerald-500/10',
                      unlocked && item.tier === 2 && 'border-amber-400/50 bg-amber-500/12',
                      unlocked && item.tier === 3 && 'border-orange-400/55 bg-orange-500/14',
                      isNext && 'border-accent/45 bg-surface-subtle ring-1 ring-accent/20',
                      !unlocked && !isNext && 'border-hairline bg-surface-subtle/60 opacity-65'
                    )}
                  >
                    <div className={cn('mb-1', !unlocked && 'grayscale-[0.65] opacity-75')}>
                      <StudyDrillFlame
                        height={28}
                        tier={item.tier}
                        live={visualEffectsEnabled && unlocked}
                        showEmbers={false}
                      />
                    </div>
                    <span dir="ltr" className="text-xs font-black tabular-nums text-ink">
                      {item.threshold === 15 ? '15+' : item.threshold}
                    </span>
                    <span className="mt-0.5 line-clamp-1 text-[10px] font-semibold text-ink-secondary">
                      {t(item.labelKey)}
                    </span>
                    {unlocked ? (
                      <span className="mt-1 inline-flex items-center gap-0.5 text-[9.5px] font-bold text-success">
                        <IconCheck size={10} />
                        {t('session.streakUnlocked')}
                      </span>
                    ) : isNext ? (
                      <span className="mt-1 text-[9.5px] font-bold text-accent">
                        {t('session.streakNextLabel')}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
