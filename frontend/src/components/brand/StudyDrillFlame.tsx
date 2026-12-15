import { useId } from 'react';
import { cn } from '@/engine/theme';

export type StreakTier = 0 | 1 | 2 | 3;

export function getStreakTier(streak: number): StreakTier {
  if (streak >= 15) return 3;
  if (streak >= 10) return 2;
  if (streak >= 5) return 1;
  return 0;
}

export interface StudyDrillFlameProps {
  height?: number;
  tier?: StreakTier;
  live?: boolean;
  showEmbers?: boolean;
  className?: string;
}

/**
 * Canonical 3-layer StudyDrill flame extracted from the brand SVG logo.
 * Escalates visually across 4 intensity states:
 * - Tier 0 (2-4): Classic StudyDrill emerald-mint
 * - Tier 1 (5-9): Energized vivid emerald + rising mint sparks
 * - Tier 2 (10-14): Solar-emerald blaze (amber-gold rim + vivid emerald + radiant pale-gold core)
 * - Tier 3 (15+): Apex inferno (fiery plasma rim + golden-cyan mid + electric white-cyan core)
 */
export function StudyDrillFlame({
  height = 20,
  tier = 0,
  live = true,
  showEmbers = false,
  className,
}: StudyDrillFlameProps) {
  const uid = useId().replace(/:/g, '');
  const gOuter = `sd-fl-outer-${uid}`;
  const gMid = `sd-fl-mid-${uid}`;
  const gCore = `sd-fl-core-${uid}`;
  const gGlow = `sd-fl-glow-${uid}`;

  const width = Math.round(height * (260 / 348));

  const palette =
    tier === 3
      ? {
          outerTop: '#F97316',
          outerMid: '#F59E0B',
          outerBot: '#059669',
          midTop: '#FDE047',
          midBot: '#10B981',
          coreTop: '#FFFFFF',
          coreBot: '#99F6E4',
          glowInner: '#FDE047',
          glowOuter: '#F97316',
          glowOpacity: '0.88',
          emberA: '#FDE047',
          emberB: '#FB923C',
          emberC: '#99F6E4',
        }
      : tier === 2
        ? {
            outerTop: '#F59E0B',
            outerMid: '#10B981',
            outerBot: '#047857',
            midTop: '#FCD34D',
            midBot: '#34D399',
            coreTop: '#FEF9C3',
            coreBot: '#5EEAD4',
            glowInner: '#FCD34D',
            glowOuter: '#10B981',
            glowOpacity: '0.78',
            emberA: '#FCD34D',
            emberB: '#34D399',
            emberC: '#FEF9C3',
          }
        : tier === 1
          ? {
              outerTop: '#10B981',
              outerMid: '#059669',
              outerBot: '#047857',
              midTop: '#34D399',
              midBot: '#10B981',
              coreTop: '#CCFBF1',
              coreBot: '#5EEAD4',
              glowInner: '#5EEAD4',
              glowOuter: '#10B981',
              glowOpacity: '0.68',
              emberA: '#5EEAD4',
              emberB: '#34D399',
              emberC: '#CCFBF1',
            }
          : {
              outerTop: '#047857',
              outerMid: '#047857',
              outerBot: '#064E3B',
              midTop: '#10B981',
              midBot: '#10B981',
              coreTop: '#5EEAD4',
              coreBot: '#5EEAD4',
              glowInner: '#5EEAD4',
              glowOuter: '#10B981',
              glowOpacity: '0.45',
              emberA: '#5EEAD4',
              emberB: '#34D399',
              emberC: '#A7F3D0',
            };

  return (
    <svg
      width={width}
      height={height}
      viewBox="368 -36 280 384"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      className={cn(
        'sd-flame-mark block shrink-0 overflow-visible',
        live && 'sd-flame-mark--live',
        tier === 1 && 'sd-flame-mark--t1',
        tier === 2 && 'sd-flame-mark--t2',
        tier === 3 && 'sd-flame-mark--t3',
        className
      )}
    >
      <ellipse
        className="sd-flame-mark-glow"
        cx="508"
        cy="190"
        rx={tier >= 3 ? 168 : tier === 2 ? 156 : 140}
        ry={tier >= 3 ? 186 : tier === 2 ? 172 : 154}
        fill={`url(#${gGlow})`}
      />

      <path
        className="sd-flame-mark-outer"
        d="M480 0C540 32 580 100 568 172C588 156 592 136 588 120C620 160 636 212 612 260C596 292 564 316 532 328C544 312 552 288 544 268C536 280 528 288 520 292C516 268 492 264 492 220C460 252 460 296 488 328C412 300 376 248 400 188C416 148 448 128 432 84C448 92 456 108 456 120C492 96 504 44 480 0Z"
        fill={`url(#${gOuter})`}
      />
      <path
        className="sd-flame-mark-middle"
        d="M480 0C532 28 564 80 556 136C552 168 544 188 556 200C572 192 584 172 588 156C612 216 596 276 538 322C550 300 552 284 544 268C536 280 528 288 520 292C516 268 492 264 492 220C460 252 460 296 488 328C444 308 412 276 412 228C412 176 452 148 480 104C508 64 496 28 480 0Z"
        fill={`url(#${gMid})`}
      />
      <path
        className="sd-flame-mark-core"
        d="M516 84C536 136 520 164 520 196C520 228 540 248 564 232C564 268 552 300 538 322C550 300 552 284 544 268C536 280 528 288 520 292C516 268 492 264 492 220C460 252 460 296 488 328C444 304 424 260 448 216C468 180 516 156 516 84Z"
        fill={`url(#${gCore})`}
      />

      {showEmbers ? (
        <g>
          <circle className="sd-ember sd-ember-1" cx="464" cy="108" r="14" fill={palette.emberA} />
          <circle className="sd-ember sd-ember-2" cx="556" cy="86" r="11" fill={palette.emberB} />
          <circle className="sd-ember sd-ember-3" cx="508" cy="30" r="13" fill={palette.emberC} />
          {tier >= 2 ? (
            <>
              <circle className="sd-ember sd-ember-4" cx="426" cy="146" r="10" fill={palette.emberB} />
              <circle className="sd-ember sd-ember-5" cx="592" cy="134" r="11" fill={palette.emberA} />
              <circle className="sd-ember sd-ember-6" cx="526" cy="4" r="9" fill={palette.emberC} />
            </>
          ) : null}
          {tier >= 3 ? (
            <>
              <circle className="sd-ember sd-ember-7" cx="446" cy="54" r="12" fill={palette.emberA} />
              <circle className="sd-ember sd-ember-8" cx="574" cy="42" r="12" fill={palette.emberB} />
            </>
          ) : null}
        </g>
      ) : null}

      <defs>
        <linearGradient id={gOuter} x1="508" y1="0" x2="508" y2="328" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.outerTop} />
          <stop offset="55%" stopColor={palette.outerMid} />
          <stop offset="100%" stopColor={palette.outerBot} />
        </linearGradient>
        <linearGradient id={gMid} x1="508" y1="0" x2="508" y2="328" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.midTop} />
          <stop offset="100%" stopColor={palette.midBot} />
        </linearGradient>
        <linearGradient id={gCore} x1="508" y1="84" x2="508" y2="328" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.coreTop} />
          <stop offset="100%" stopColor={palette.coreBot} />
        </linearGradient>
        <radialGradient id={gGlow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={palette.glowInner} stopOpacity={palette.glowOpacity} />
          <stop offset="52%" stopColor={palette.glowOuter} stopOpacity="0.28" />
          <stop offset="100%" stopColor={palette.glowOuter} stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  );
}
