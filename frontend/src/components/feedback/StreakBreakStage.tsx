import { useEffect, useState, type CSSProperties } from 'react';
import { getStreakTier, StudyDrillFlame } from '@/components/brand';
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

const ASH_SHARDS: AshShard[] = [
  { x: -58, y: 26, rot: -48, w: 8, h: 5, delayMs: 140, tone: '#94A3B8' },
  { x: 62, y: 30, rot: 54, w: 9, h: 5, delayMs: 155, tone: '#64748B' },
  { x: -34, y: 44, rot: -82, w: 7, h: 4, delayMs: 175, tone: '#CBD5E1' },
  { x: 38, y: 48, rot: 76, w: 7, h: 4, delayMs: 185, tone: '#94A3B8' },
  { x: -78, y: 6, rot: -36, w: 6, h: 4, delayMs: 195, tone: '#64748B' },
  { x: 76, y: 10, rot: 42, w: 6, h: 4, delayMs: 205, tone: '#475569' },
  { x: -18, y: 54, rot: -110, w: 5, h: 4, delayMs: 215, tone: '#94A3B8' },
  { x: 20, y: 56, rot: 95, w: 5, h: 4, delayMs: 225, tone: '#CBD5E1' },
  { x: -48, y: -12, rot: -65, w: 6, h: 3, delayMs: 165, tone: '#94A3B8' },
  { x: 52, y: -10, rot: 68, w: 6, h: 3, delayMs: 170, tone: '#64748B' },
];

const SMOKE_WISPS = [
  { x: -16, y: -58, size: 22, delayMs: 190 },
  { x: 14, y: -68, size: 26, delayMs: 230 },
  { x: -4, y: -76, size: 20, delayMs: 260 },
  { x: 24, y: -48, size: 18, delayMs: 290 },
];

const HOLD_MS = 1650;
const LEAVE_MS = 320;

/**
 * Dramatic, non-blocking Streak Break Stage.
 * When the user loses an active streak (>=2), the canonical StudyDrill flame flashes briefly,
 * fractures down the center with a jagged crack bolt, splits into left & right halves,
 * drains completely to cold ash-gray, and scatters falling ash shards & rising smoke wisps.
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

    const leaveTimer = window.setTimeout(() => {
      setLeaving(true);
    }, HOLD_MS);
    const clearTimer = window.setTimeout(() => {
      setActive((prev) => (prev?.key === triggerKey ? null : prev));
      setLeaving(false);
    }, HOLD_MS + LEAVE_MS);

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(clearTimer);
    };
  }, [triggerKey, lostStreak, enabled, sticky]);

  if (!active) return null;

  const lostTier = getStreakTier(active.lostStreak);
  const flameHeight = lostTier >= 2 ? 92 : lostTier === 1 ? 78 : 64;
  const heavy = active.lostStreak >= 5;

  return (
    <div
      key={active.key}
      dir={isRTL ? 'rtl' : 'ltr'}
      data-testid="streak-break-stage"
      data-lost-streak={active.lostStreak}
      aria-live="polite"
      className={cn(
        'sd-break-root pointer-events-none fixed inset-x-0 top-[68px] z-[var(--z-toast)] flex justify-center px-4',
        leaving && 'is-leaving'
      )}
    >
      {/* Subtle cold ash wash */}
      <span aria-hidden="true" className="sd-break-wash" />

      {/* Sculpted Cracked Pill Crest (drains from tint to cold ash-slate) */}
      <div
        className={cn(
          'sd-break-crest relative flex items-center gap-4 overflow-visible rounded-full border py-2.5 ps-5 pe-7',
          heavy && 'sd-break-crest--heavy py-3 ps-6 pe-8'
        )}
      >
        {/* Fractured Flame Chamber: Canonical Flame split into left & right shattering halves */}
        <div
          className={cn(
            'relative flex shrink-0 items-center justify-center',
            heavy ? '-my-7 h-16 w-14' : '-my-5 h-14 w-12'
          )}
        >
          {/* Fading ash halo */}
          <span aria-hidden="true" className="sd-break-halo" />

          {/* Rising gray smoke wisps */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
            {SMOKE_WISPS.map((w, idx) => {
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

          {/* Jagged fracture crack lightning overlay */}
          <svg
            aria-hidden="true"
            viewBox="0 0 60 88"
            className="sd-break-crack-bolt pointer-events-none absolute z-20 h-[76px] w-[52px]"
            fill="none"
          >
            <path
              d="M32 6 L24 26 L36 39 L22 58 L33 70 L26 84"
              stroke="#F8FAFC"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M32 6 L24 26 L36 39 L22 58 L33 70 L26 84"
              stroke="#F43F5E"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          {/* Falling ash & shattered ember shards */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
            {ASH_SHARDS.map((sh, idx) => {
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
              heavy ? 'text-[40px]' : 'text-[34px]'
            )}
          >
            {active.lostStreak}
            <span aria-hidden="true" className="sd-break-slash" />
          </span>

          <div className="flex flex-col items-start justify-center gap-0.5 text-start">
            <span className="sd-break-title text-base font-extrabold leading-tight">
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
