import { memo, useId, useMemo } from 'react';
import { cn } from '@/engine/theme';
import { RED_KEEP_BODY_NODE } from '../artwork/redKeepArt';
import { renderVectorNode } from './renderVectorNode';

export interface RedKeepCastleProps {
  /** Height in pixels (width scales proportionally from the 920x630 viewBox). */
  height?: number;
  /** Ignites animated dragonfire across the battlements and towers when attacked. */
  burning?: boolean;
  animated?: boolean;
  className?: string;
}

/**
 * Hand-authored Red Keep fortress resting on Aegon's High Hill (flat base).
 * Supports an animated dragonfire burning state with flickering tongues,
 * glowing scorch aura, smoke plumes, and rising embers.
 */
export const RedKeepCastle = memo(function RedKeepCastle({
  height = 176,
  burning = false,
  animated = true,
  className,
}: RedKeepCastleProps) {
  const uid = useId().replace(/:/g, '');
  const resolveId = useMemo(() => (raw: string) => `sd-rk-${uid}-${raw}`, [uid]);
  const width = Math.round(height * (920 / 598));

  const fireGradOuter = resolveId('rkFireOuter');
  const fireGradCore = resolveId('rkFireCore');
  const scorchGlow = resolveId('rkScorchGlow');

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 920 598"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      data-burning={burning ? 'true' : 'false'}
      className={cn(
        'sd-red-keep block shrink-0 overflow-visible select-none',
        burning && 'is-burning',
        !animated && 'is-static',
        className
      )}
    >
      <defs>
        <linearGradient id={resolveId('cyl')} x1="0" x2="1">
          <stop offset="0" stopColor="#8a4f3c" />
          <stop offset="0.14" stopColor="#d99a76" />
          <stop offset="0.34" stopColor="#c47a5c" />
          <stop offset="0.62" stopColor="#a95f47" />
          <stop offset="0.85" stopColor="#7e4436" />
          <stop offset="0.96" stopColor="#9a5f49" />
          <stop offset="1" stopColor="#6e3a2e" />
        </linearGradient>
        <linearGradient id={resolveId('wall')} x1="0" x2="1">
          <stop offset="0" stopColor="#c47a5c" />
          <stop offset="0.55" stopColor="#a95f47" />
          <stop offset="1" stopColor="#7e4436" />
        </linearGradient>
        <linearGradient id={resolveId('wallL')} x1="0" x2="1">
          <stop offset="0" stopColor="#d99a76" />
          <stop offset="1" stopColor="#b06a4e" />
        </linearGradient>
        <linearGradient id={resolveId('slate')} x1="0" x2="1">
          <stop offset="0" stopColor="#6b7a6e" />
          <stop offset="0.5" stopColor="#59665f" />
          <stop offset="1" stopColor="#414e47" />
        </linearGradient>
        <linearGradient id={resolveId('rock')} x1="0" y1="0" y2="1">
          <stop offset="0" stopColor="#948a7c" />
          <stop offset="1" stopColor="#554c45" />
        </linearGradient>

        {/* Dragonfire scorch & blaze gradients */}
        <linearGradient id={fireGradOuter} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#ea580c" />
          <stop offset="52%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#fde047" />
        </linearGradient>
        <linearGradient id={fireGradCore} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="65%" stopColor="#fef08a" />
          <stop offset="100%" stopColor="#ecfccb" />
        </linearGradient>
        <radialGradient id={scorchGlow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.62" />
          <stop offset="46%" stopColor="#f97316" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#ea580c" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Subtle scorch backdrop glow behind battlements when burning */}
      <g className="sd-rk-fire-layer" opacity={burning ? 1 : 0}>
        <ellipse cx="560" cy="250" rx="260" ry="180" fill={`url(#${scorchGlow})`} />
        <ellipse cx="360" cy="310" rx="180" ry="125" fill={`url(#${scorchGlow})`} opacity="0.65" />
      </g>

      {/* Main Red Keep architectural vector body */}
      {renderVectorNode(RED_KEEP_BODY_NODE, resolveId, 'red-keep-body')}

      {/* Living Dragonfire Flames, Rising Smoke & Sparks anchored strictly onto the battlements */}
      <g className="sd-rk-fire-layer" opacity={burning ? 1 : 0}>
        {/* Rising dark smoke wisps above roof & towers */}
        <circle className="sd-rk-smoke sd-rk-smoke-1" cx="560" cy="185" r="34" fill="#1c1917" />
        <circle className="sd-rk-smoke sd-rk-smoke-2" cx="655" cy="215" r="28" fill="#292524" />
        <circle className="sd-rk-smoke sd-rk-smoke-3" cx="445" cy="210" r="30" fill="#1c1917" />

        {/* Flame cluster 1: Great Hall roof crest (outer static translate, inner animated scale/rotate) */}
        <g transform="translate(495 256)">
          <g className="sd-rk-flame sd-rk-flame-1">
            <path
              d="M0 0 C-24 -22 -28 -58 -8 -94 C-2 -74 8 -68 12 -118 C36 -82 44 -42 28 -12 C38 -26 48 -46 50 -70 C68 -36 58 6 24 18 C6 24 -12 14 0 0 Z"
              fill={`url(#${fireGradOuter})`}
            />
            <path
              d="M10 4 C-4 -14 -4 -42 12 -74 C24 -48 32 -22 22 4 C18 12 12 10 10 4 Z"
              fill={`url(#${fireGradCore})`}
            />
          </g>
        </g>

        {/* Flame cluster 2: Right outer tower & battlement (first point of dragon impact) */}
        <g transform="translate(658 296)">
          <g className="sd-rk-flame sd-rk-flame-2">
            <path
              d="M0 0 C-22 -18 -26 -54 -6 -86 C2 -66 10 -62 16 -108 C38 -74 42 -36 26 -8 C36 -20 44 -42 44 -60 C60 -28 50 10 20 18 C4 22 -10 12 0 0 Z"
              fill={`url(#${fireGradOuter})`}
            />
            <path
              d="M12 4 C-2 -12 0 -38 14 -68 C26 -42 30 -18 20 6 Z"
              fill={`url(#${fireGradCore})`}
            />
          </g>
        </g>

        {/* Flame cluster 3: Front-right rampart wall */}
        <g transform="translate(612 414)">
          <g className="sd-rk-flame sd-rk-flame-3">
            <path
              d="M0 0 C-18 -14 -20 -42 -4 -66 C2 -50 8 -46 12 -82 C28 -56 32 -28 20 -6 C30 -18 36 -34 36 -48 C48 -22 40 8 16 14 C2 18 -8 10 0 0 Z"
              fill={`url(#${fireGradOuter})`}
            />
            <path
              d="M9 2 C-2 -10 0 -28 11 -52 C20 -32 24 -14 16 4 Z"
              fill={`url(#${fireGradCore})`}
            />
          </g>
        </g>

        {/* Flame cluster 4: Central keep spire */}
        <g transform="translate(384 268)">
          <g className="sd-rk-flame sd-rk-flame-4">
            <path
              d="M0 0 C-16 -14 -18 -40 -4 -62 C2 -46 8 -42 12 -74 C26 -50 28 -24 18 -4 C26 -14 32 -30 32 -42 C42 -18 34 8 14 12 C2 16 -6 8 0 0 Z"
              fill={`url(#${fireGradOuter})`}
            />
            <path
              d="M8 2 C-1 -8 0 -26 10 -46 C18 -28 20 -12 14 4 Z"
              fill={`url(#${fireGradCore})`}
            />
          </g>
        </g>

        {/* Rising glowing embers */}
        <circle className="sd-rk-ember sd-rk-ember-1" cx="515" cy="195" r="5" fill="#fde047" />
        <circle className="sd-rk-ember sd-rk-ember-2" cx="672" cy="235" r="4.5" fill="#fb923c" />
        <circle className="sd-rk-ember sd-rk-ember-3" cx="628" cy="340" r="4" fill="#fef08a" />
        <circle className="sd-rk-ember sd-rk-ember-4" cx="412" cy="212" r="4.5" fill="#fbbf24" />
        <circle className="sd-rk-ember sd-rk-ember-5" cx="580" cy="260" r="3.8" fill="#bef264" />
      </g>
    </svg>
  );
});
