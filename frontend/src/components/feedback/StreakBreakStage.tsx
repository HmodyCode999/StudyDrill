import { useEffect, useState, type CSSProperties } from 'react';
import { getStreakTier, StudyDrillFlame, type StreakTier } from '@/components/brand';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';

export interface StreakBreakStageProps {
  /** Increments each time an active streak (>=2) breaks. */
  triggerKey: number;
  lostStreak: number;
  enabled?: boolean;
  /** Optional override for visual previews/tests to keep stage visible. */
  sticky?: boolean;
}

interface AshShard {
  x: number;
  y: number;
  rot: number;
  w: number;
  h: number;
  delayMs: number;
  tone: string;
}

const BASE_ASH_SHARDS: readonly AshShard[] = [
  { x: -58, y: 26, rot: -48, w: 8, h: 5, delayMs: 120, tone: '#94A3B8' },
  { x: 62, y: 30, rot: 54, w: 9, h: 5, delayMs: 135, tone: '#64748B' },
  { x: -34, y: 44, rot: -82, w: 7, h: 4, delayMs: 155, tone: '#CBD5E1' },
  { x: 38, y: 48, rot: 76, w: 7, h: 4, delayMs: 165, tone: '#94A3B8' },
  { x: -78, y: 6, rot: -36, w: 6, h: 4, delayMs: 175, tone: '#64748B' },
  { x: 76, y: 10, rot: 42, w: 6, h: 4, delayMs: 185, tone: '#475569' },
  { x: -18, y: 54, rot: -110, w: 5, h: 4, delayMs: 195, tone: '#94A3B8' },
  { x: 20, y: 56, rot: 95, w: 5, h: 4, delayMs: 205, tone: '#CBD5E1' },
  { x: -48, y: -12, rot: -65, w: 6, h: 3, delayMs: 145, tone: '#F97316' },
  { x: 52, y: -10, rot: 68, w: 6, h: 3, delayMs: 150, tone: '#94A3B8' },
  // Extra dramatic outer shards unlocked on higher lost tiers (10+ / 15+ / 20+)
  { x: -108, y: -18, rot: -74, w: 9, h: 5, delayMs: 110, tone: '#FB923C' },
  { x: 112, y: -14, rot: 78, w: 9, h: 5, delayMs: 125, tone: '#64748B' },
  { x: -94, y: 42, rot: -125, w: 8, h: 5, delayMs: 160, tone: '#CBD5E1' },
  { x: 96, y: 46, rot: 118, w: 8, h: 5, delayMs: 170, tone: '#475569' },
  { x: -132, y: 18, rot: -92, w: 7, h: 4, delayMs: 140, tone: '#34D399' },
  { x: 136, y: 20, rot: 88, w: 7, h: 4, delayMs: 150, tone: '#FCD34D' },
  { x: -64, y: -42, rot: -52, w: 8, h: 4, delayMs: 130, tone: '#F59E0B' },
  { x: 68, y: -40, rot: 56, w: 8, h: 4, delayMs: 135, tone: '#34D399' },
  { x: -146, y: -28, rot: -115, w: 10, h: 5, delayMs: 105, tone: '#FCD34D' },
  { x: 148, y: -24, rot: 112, w: 10, h: 5, delayMs: 115, tone: '#6EE7B7' },
];

const ALL_SMOKE_WISPS = [
  { x: -16, y: -58, size: 22, delayMs: 170 },
  { x: 14, y: -68, size: 26, delayMs: 210 },
  { x: -4, y: -76, size: 20, delayMs: 240 },
  { x: 24, y: -48, size: 18, delayMs: 270 },
  { x: -38, y: -62, size: 28, delayMs: 190 },
  { x: 40, y: -56, size: 30, delayMs: 225 },
  { x: -56, y: -42, size: 26, delayMs: 260 },
  { x: 58, y: -44, size: 28, delayMs: 295 },
  { x: 0, y: -96, size: 36, delayMs: 200 },
];

const HOLD_BY_TIER: Record<StreakTier, number> = {
  0: 1550,
  1: 1800,
  2: 2050,
  3: 2250,
  4: 2500,
};

const LEAVE_MS = 340;

/**
 * Tier-escalating dramatic Streak Break Stage.
 * Scales visually with the magnitude of the lost streak (3-4 -> 5-9 -> 10-14 -> 15-19 -> 20+):
 * higher streaks shatter with larger fractured flames, forked lightning bolts, concentric
 * cold-ash shockwave rings, dying colored ember shards, and heavier smoke plumes.
 */
export function StreakBreakStage({
  triggerKey,
  lostStreak,
  enabled = true,
  sticky = false,
}: StreakBreakStageProps) {
  const { t, isRTL } = useI18n();
  const [active, setActive] = useState<{ key: number; lostStreak: number } | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!enabled || triggerKey <= 0 || lostStreak < 2) {
      return;
    }
    setActive({ key: triggerKey, lostStreak });
    setLeaving(false);

    if (sticky) return;

    const hold = HOLD_BY_TIER[getStreakTier(lostStreak)];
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
  }, [triggerKey, lostStreak, enabled, sticky]);

  if (!active) return null;

  const lostTier = getStreakTier(active.lostStreak);
  const flameHeight =
    lostTier === 4 ? 124 : lostTier === 3 ? 112 : lostTier === 2 ? 98 : lostTier === 1 ? 84 : 68;
  const heavy = lostTier >= 1;
  const severe = lostTier >= 2;
  const catastrophic = lostTier >= 3;

  const shardCount =
    lostTier === 4 ? 20 : lostTier === 3 ? 18 : lostTier === 2 ? 14 : lostTier === 1 ? 10 : 7;
  const smokeCount =
    lostTier === 4 ? 9 : lostTier === 3 ? 7 : lostTier === 2 ? 6 : lostTier === 1 ? 4 : 3;

  const shards = BASE_ASH_SHARDS.slice(0, shardCount);
  const smokes = ALL_SMOKE_WISPS.slice(0, smokeCount);

  return (
    <div
      key={active.key}
      dir={isRTL ? 'rtl' : 'ltr'}
      data-testid="streak-break-stage"
      data-lost-streak={active.lostStreak}
      data-lost-tier={lostTier}
      aria-live="polite"
      className={cn(
        'sd-break-root pointer-events-none fixed inset-x-0 top-[68px] z-[var(--z-toast)] flex justify-center px-4',
        `sd-break-root--t${lostTier}`,
        leaving && 'is-leaving'
      )}
    >
      {/* Tier-scaled cold ash & ember collapse wash */}
      <span
        aria-hidden="true"
        className={cn('sd-break-wash', `sd-break-wash--t${lostTier}`)}
      />

      {/* Sculpted Cracked Pill Crest escalating in impact with lost tier */}
      <div
        className={cn(
          'sd-break-crest relative flex items-center gap-4 overflow-visible rounded-full border py-2.5 ps-5 pe-7',
          heavy && 'sd-break-crest--heavy py-3 ps-6 pe-8',
          severe && 'sd-break-crest--severe py-3.5 ps-7 pe-9',
          catastrophic && 'sd-break-crest--catastrophic py-4 ps-8 pe-10'
        )}
      >
        {/* Fractured Flame Chamber: Canonical Flame split into left & right shattering halves */}
        <div
          className={cn(
            'relative flex shrink-0 items-center justify-center',
            catastrophic
              ? '-my-10 h-22 w-18'
              : severe
                ? '-my-8 h-18 w-16'
                : heavy
                  ? '-my-7 h-16 w-14'
                  : '-my-5 h-14 w-12'
          )}
        >
          {/* Fading ash halo + tiered shockwave collapse rings */}
          <span aria-hidden="true" className="sd-break-halo" />
          {heavy ? <span aria-hidden="true" className="sd-break-shock sd-break-shock-1" /> : null}
          {severe ? <span aria-hidden="true" className="sd-break-shock sd-break-shock-2" /> : null}
          {catastrophic ? (
            <span aria-hidden="true" className="sd-break-shock sd-break-shock-3" />
          ) : null}

          {/* Rising gray smoke clouds */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
            {smokes.map((w, idx) => {
              const style = {
                width: w.size,
                height: w.size,
                animationDelay: `${w.delayMs}ms`,
                '--sd-wx': `${w.x}px`,
                '--sd-wy': `${w.y}px`,
              } as CSSProperties;
              return <span key={idx} style={style} className="sd-break-smoke" />;
            })}
          </span>

          {/* Split Flame Left Half */}
          <span className="sd-break-half-left absolute inset-0 flex items-center justify-center -translate-y-1">
            <StudyDrillFlame height={flameHeight} tier={lostTier} live={false} showEmbers={false} />
          </span>

          {/* Split Flame Right Half */}
          <span className="sd-break-half-right absolute inset-0 flex items-center justify-center -translate-y-1">
            <StudyDrillFlame height={flameHeight} tier={lostTier} live={false} showEmbers={false} />
          </span>

          {/* Jagged fracture crack lightning overlay (forked on severe/catastrophic losses) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 60 88"
            className={cn(
              'sd-break-crack-bolt pointer-events-none absolute z-20',
              catastrophic ? 'h-[104px] w-[72px]' : severe ? 'h-[90px] w-[62px]' : 'h-[76px] w-[52px]'
            )}
            fill="none"
          >
            <path
              d="M32 6 L24 26 L36 39 L22 58 L33 70 L26 84"
              stroke="#F8FAFC"
              strokeWidth={severe ? '3.4' : '2.8'}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {severe ? (
              <path
                d="M24 26 L12 34 M36 39 L48 48 M22 58 L10 66"
                stroke="#F8FAFC"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            ) : null}
            <path
              d="M32 6 L24 26 L36 39 L22 58 L33 70 L26 84"
              stroke={catastrophic ? '#34D399' : '#F43F5E'}
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          {/* Falling ash & shattered ember shards */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
            {shards.map((sh, idx) => {
              const style = {
                width: sh.w,
                height: sh.h,
                backgroundColor: sh.tone,
                animationDelay: `${sh.delayMs}ms`,
                '--sd-ax': `${sh.x}px`,
                '--sd-ay': `${sh.y}px`,
                '--sd-arot': `${sh.rot}deg`,
              } as CSSProperties;
              return <span key={idx} style={style} className="sd-break-shard" />;
            })}
          </span>
        </div>

        {/* Lost Streak Numeral (cracked / crossed) + Copy */}
        <div className="relative z-10 flex items-center gap-3">
          <span
            dir="ltr"
            className={cn(
              'sd-break-count relative font-black leading-none tabular-nums',
              catastrophic ? 'text-[52px]' : severe ? 'text-[46px]' : heavy ? 'text-[40px]' : 'text-[34px]'
            )}
          >
            {active.lostStreak}
            <span aria-hidden="true" className="sd-break-slash" />
          </span>

          <div className="flex flex-col items-start justify-center gap-0.5 text-start">
            <span
              className={cn(
                'sd-break-title font-extrabold leading-tight',
                catastrophic ? 'text-xl' : severe ? 'text-lg' : 'text-base'
              )}
            >
              {t('session.streakBrokenTitle')}
            </span>
            <span className="sd-break-sub text-xs font-semibold leading-tight">
              {t('session.streakBrokenSub', { count: active.lostStreak })}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
