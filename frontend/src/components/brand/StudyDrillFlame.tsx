import { memo, useId } from 'react';
import { cn } from '@/engine/theme';

export type StreakTier = 0 | 1 | 2 | 3 | 4;

/**
 * Maps a consecutive-correct streak to one of the 5 visual flame tiers:
 * - Tier 0 (0-4):  Idle / kindling ash-gray flame with subtle smoke wisp
 * - Tier 1 (5-9):  Spark — compact red-orange flame
 * - Tier 2 (10-14): Blaze — larger crimson-amber flame with left side tongue
 * - Tier 3 (15-19): Surge — emerald consuming the fire with two side tongues
 * - Tier 4 (20+):  Legendary — StudyDrill emerald x gold apex with four side tongues
 */
export function getStreakTier(streak: number): StreakTier {
  if (streak >= 20) return 4;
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

const OUTER_PATH =
  'M480 0C540 32 580 100 568 172C588 156 592 136 588 120C620 160 636 212 612 260C596 292 564 316 532 328C544 312 552 288 544 268C536 280 528 288 520 292C516 268 492 264 492 220C460 252 460 296 488 328C412 300 376 248 400 188C416 148 448 128 432 84C448 92 456 108 456 120C492 96 504 44 480 0Z';

const MID_PATH =
  'M486 34C534 62 564 112 554 168C570 154 576 138 574 124C600 160 610 206 590 248C576 278 552 300 528 310C538 296 544 278 538 260C530 272 522 280 514 284C510 262 490 258 488 220C462 248 462 288 486 316C426 292 398 248 416 198C430 162 456 142 444 104C458 112 464 124 464 134C494 112 502 68 486 34Z';

const TONGUE_PATH =
  'M500 96C534 122 552 162 544 206C556 196 560 184 560 172C578 202 582 238 566 270C554 294 536 310 518 316C526 302 530 288 524 274C516 284 508 290 502 292C500 272 486 268 484 240C464 262 466 294 486 316C442 296 424 260 436 220C446 190 466 172 458 142C470 150 476 160 476 170C498 150 504 120 500 96Z';

const CORE_PATH =
  'M508 168C532 192 542 224 534 256C544 248 548 238 548 228C560 252 560 282 546 304C536 318 524 326 512 328C518 316 520 304 514 294C508 302 502 306 496 308C494 292 484 288 482 268C468 284 470 308 486 324C456 308 444 280 454 248C462 224 478 208 474 186C484 194 488 202 488 210C502 196 506 182 508 168Z';

const HEART_PATH =
  'M508 238C522 256 526 278 518 300C512 314 502 322 492 324C478 310 474 288 484 266C492 250 502 246 508 238Z';

const SIDE_PATHS = [
  {
    key: 'side0',
    d: 'M414 328C378 296 366 244 386 196C396 234 414 260 438 278C424 292 416 308 414 328Z',
    gradIndex: 1,
  },
  {
    key: 'side1',
    d: 'M602 328C640 298 652 248 634 202C622 238 604 264 580 282C594 296 600 310 602 328Z',
    gradIndex: 1,
  },
  {
    key: 'side2',
    d: 'M356 328C330 304 324 264 340 230C348 260 362 280 380 292C368 302 360 314 356 328Z',
    gradIndex: 0,
  },
  {
    key: 'side3',
    d: 'M660 328C688 306 694 268 680 236C670 264 656 284 638 296C650 306 656 316 660 328Z',
    gradIndex: 0,
  },
] as const;

const HIGHLIGHT_LEFT =
  'M446 120C424 166 414 220 428 272C434 292 446 308 462 318C438 310 418 288 410 254C400 210 416 158 446 120Z';
const SHADE_RIGHT =
  'M584 150C606 192 610 240 594 282C586 302 572 316 556 322C578 310 594 286 598 250C602 214 596 180 584 150Z';

interface EmberSpec {
  cx: number;
  cy: number;
  r: number;
  delay: string;
}

const ALL_EMBERS: readonly EmberSpec[] = [
  { cx: 452, cy: 250, r: 4.5, delay: '0.00s' },
  { cx: 556, cy: 236, r: 6.0, delay: '-0.37s' },
  { cx: 486, cy: 196, r: 7.5, delay: '-0.74s' },
  { cx: 528, cy: 150, r: 9.0, delay: '-1.11s' },
  { cx: 430, cy: 300, r: 4.5, delay: '-1.48s' },
  { cx: 584, cy: 300, r: 6.0, delay: '-1.85s' },
  { cx: 468, cy: 120, r: 7.5, delay: '-2.22s' },
  { cx: 548, cy: 96, r: 9.0, delay: '-2.59s' },
  { cx: 500, cy: 262, r: 4.5, delay: '-2.96s' },
  { cx: 576, cy: 190, r: 6.0, delay: '-3.33s' },
  { cx: 442, cy: 176, r: 7.5, delay: '-3.70s' },
  { cx: 516, cy: 64, r: 9.0, delay: '-4.07s' },
];

interface FlameTierConfig {
  stops: readonly [string, string][];
  glowColor: string;
  glowOpacity: number;
  svgTransform: string;
  sideCount: number;
  emberCount: number;
  emberColors: readonly [string, string];
  highlightOpacity: number;
  showSmoke?: boolean;
}

const TIER_CONFIGS: Record<StreakTier, FlameTierConfig> = {
  0: {
    stops: [
      ['#6b7280', '#4b5563'],
      ['#9ca3af', '#6b7280'],
      ['#c3cad2', '#9ca3af'],
      ['#e5e7eb', '#c3cad2'],
      ['#f9fafb', '#e5e7eb'],
    ],
    glowColor: '#9ca3af',
    glowOpacity: 0,
    svgTransform: 'translate(508 328) rotate(-5) scale(0.72 0.62) translate(-508 -328)',
    sideCount: 0,
    emberCount: 0,
    emberColors: ['#9ca3af', '#cbd5e1'],
    highlightOpacity: 0.1,
    showSmoke: true,
  },
  1: {
    stops: [
      ['#dc2626', '#7f1d1d'],
      ['#ea580c', '#b91c1c'],
      ['#f59e0b', '#ea580c'],
      ['#fde68a', '#f59e0b'],
      ['#ffffff', '#fef3c7'],
    ],
    glowColor: '#f97316',
    glowOpacity: 0.28,
    svgTransform: 'translate(508 328) scale(0.84 0.79) translate(-508 -328)',
    sideCount: 0,
    emberCount: 2,
    emberColors: ['#fdba74', '#fdba74'],
    highlightOpacity: 0.2,
  },
  2: {
    stops: [
      ['#dc2626', '#7f1d1d'],
      ['#f97316', '#c2410c'],
      ['#fbbf24', '#ea580c'],
      ['#fde68a', '#f59e0b'],
      ['#ffffff', '#fef9c3'],
    ],
    glowColor: '#f97316',
    glowOpacity: 0.42,
    svgTransform: 'translate(508 328) scale(0.95 0.95) translate(-508 -328)',
    sideCount: 1,
    emberCount: 5,
    emberColors: ['#fdba74', '#fbbf24'],
    highlightOpacity: 0.2,
  },
  3: {
    stops: [
      ['#059669', '#7c2d12'],
      ['#10b981', '#9a3412'],
      ['#34d399', '#b45309'],
      ['#fde68a', '#f59e0b'],
      ['#ffffff', '#fef3c7'],
    ],
    glowColor: '#34d399',
    glowOpacity: 0.6,
    svgTransform: 'translate(508 328) scale(1.05 1.11) translate(-508 -328)',
    sideCount: 2,
    emberCount: 8,
    emberColors: ['#6ee7b7', '#fbbf24'],
    highlightOpacity: 0.2,
  },
  4: {
    stops: [
      ['#065f46', '#022c22'],
      ['#10b981', '#065f46'],
      ['#f59e0b', '#92400e'],
      ['#fcd34d', '#d97706'],
      ['#ffffff', '#fef9c3'],
    ],
    glowColor: '#34d399',
    glowOpacity: 0.92,
    svgTransform: 'translate(508 328) scale(1.16 1.3) translate(-508 -328)',
    sideCount: 4,
    emberCount: 12,
    emberColors: ['#6ee7b7', '#fbbf24'],
    highlightOpacity: 0.2,
  },
};

/**
 * 5-layer filled-vector StudyDrill streak flame with base-pivoted counter-rotating
 * motion, growing silhouette across 5 tiers (0 idle gray -> 1 spark -> 2 blaze ->
 * 3 emerald transition -> 4 legendary emerald x gold), and rising ember particles.
 */
export const StudyDrillFlame = memo(function StudyDrillFlame({
  height = 20,
  tier = 0,
  live = true,
  showEmbers = false,
  className,
}: StudyDrillFlameProps) {
  const uid = useId().replace(/:/g, '');
  const cfg = TIER_CONFIGS[tier];
  const gradId = (idx: number) => `sd-fl-${uid}-${idx}`;
  const glowId = `sd-fl-glow-${uid}`;
  const clipId = `sd-fl-clip-${uid}`;

  const width = Math.round(height * (404 / 456));
  const sides = SIDE_PATHS.slice(0, cfg.sideCount);
  const embers = showEmbers ? ALL_EMBERS.slice(0, cfg.emberCount) : [];

  return (
    <svg
      width={width}
      height={height}
      viewBox="306 -115 404 456"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      data-flame-tier={tier}
      className={cn(
        'sd-flame-mark block shrink-0 overflow-visible',
        live && 'sd-flame-mark--live',
        `sd-flame-mark--t${tier}`,
        className
      )}
    >
      <defs>
        {cfg.stops.map(([inner, outer], idx) => (
          <radialGradient key={idx} id={gradId(idx)} cx="50%" cy="88%" r="85%">
            <stop offset="0%" stopColor={inner} />
            <stop offset="100%" stopColor={outer} />
          </radialGradient>
        ))}
        <radialGradient id={glowId}>
          <stop offset="0%" stopColor={cfg.glowColor} stopOpacity={cfg.glowOpacity} />
          <stop offset="52%" stopColor={cfg.glowColor} stopOpacity={cfg.glowOpacity * 0.3} />
          <stop offset="100%" stopColor={cfg.glowColor} stopOpacity={0} />
        </radialGradient>
        <clipPath id={clipId}>
          <path d={OUTER_PATH} />
        </clipPath>
      </defs>

      {cfg.glowOpacity > 0 ? (
        <ellipse
          className="sd-flame-mark-glow"
          cx="508"
          cy="185"
          rx="185"
          ry="205"
          fill={`url(#${glowId})`}
        />
      ) : null}

      {cfg.showSmoke ? (
        <path
          className="sd-flame-smoke"
          d="M508 30C496 -6 522 -28 508 -62C502 -78 512 -90 508 -104"
          fill="#9ca3af"
          opacity="0.45"
        />
      ) : null}

      <g className="sd-flame-scale" transform={cfg.svgTransform}>
        {sides.map((side) => (
          <path
            key={side.key}
            className={cn('sd-flame-layer', `sd-flame-${side.key}`)}
            d={side.d}
            fill={`url(#${gradId(side.gradIndex)})`}
          />
        ))}
        <path className="sd-flame-layer sd-flame-mark-outer" d={OUTER_PATH} fill={`url(#${gradId(0)})`} />
        <path className="sd-flame-layer sd-flame-mark-middle" d={MID_PATH} fill={`url(#${gradId(1)})`} />
        <path className="sd-flame-layer sd-flame-mark-tongue" d={TONGUE_PATH} fill={`url(#${gradId(2)})`} />
        <path className="sd-flame-layer sd-flame-mark-core" d={CORE_PATH} fill={`url(#${gradId(3)})`} />
        <path className="sd-flame-layer sd-flame-mark-heart" d={HEART_PATH} fill={`url(#${gradId(4)})`} />

        <g clipPath={`url(#${clipId})`}>
          <path d={HIGHLIGHT_LEFT} fill="#ffffff" opacity={cfg.highlightOpacity} />
          <path d={SHADE_RIGHT} fill="#1c0a00" opacity="0.22" />
        </g>
      </g>

      {embers.length > 0 ? (
        <g>
          {embers.map((em, idx) => (
            <circle
              key={idx}
              className="sd-flame-ember"
              cx={em.cx}
              cy={em.cy}
              r={em.r}
              fill={cfg.emberColors[idx % 2]}
              style={{ animationDelay: em.delay }}
            />
          ))}
        </g>
      ) : null}
    </svg>
  );
});
