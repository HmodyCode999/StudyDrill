import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { tickManager } from '@/engine/platform';
import { cn } from '@/engine/theme';
import {
  CASTLE_BODY_NODE,
  CASTLE_BOWL_NODE,
  CASTLE_FLAME_PATHS,
} from '../artwork/castleArt';
import {
  prefersReducedMotion,
  renderVectorNode,
  useInViewport,
} from './renderVectorNode';

export type CastleFlameState = 'off' | 'low' | 'normal' | 'high';

export interface FlameCastleProps {
  /** Height in pixels (width scales proportionally from the 480x560 viewBox). */
  height?: number;
  animated?: boolean;
  /** Controlled flame intensity; when omitted, internal state starts from `initialFlame`. */
  flameState?: CastleFlameState;
  initialFlame?: CastleFlameState;
  interactive?: boolean;
  className?: string;
}

const FLAME_LEVELS: Record<CastleFlameState, number> = {
  off: 0,
  low: 0.68,
  normal: 1,
  high: 1.24,
};

interface EmberSeed {
  readonly life0: number;
  readonly x: number;
  readonly drift: number;
  readonly r: number;
  readonly speed: number;
}

const EMBER_SEEDS: readonly EmberSeed[] = [
  { life0: 0.08, x: 222, drift: -14, r: 2.8, speed: 0.22 },
  { life0: 0.19, x: 248, drift: 16, r: 2.3, speed: 0.28 },
  { life0: 0.31, x: 234, drift: -8, r: 3.1, speed: 0.2 },
  { life0: 0.42, x: 256, drift: 11, r: 2.1, speed: 0.31 },
  { life0: 0.54, x: 219, drift: -17, r: 2.6, speed: 0.25 },
  { life0: 0.63, x: 242, drift: 6, r: 3.4, speed: 0.18 },
  { life0: 0.74, x: 261, drift: 14, r: 2.2, speed: 0.29 },
  { life0: 0.83, x: 229, drift: -11, r: 2.7, speed: 0.24 },
  { life0: 0.91, x: 245, drift: 9, r: 2.0, speed: 0.33 },
  { life0: 0.47, x: 238, drift: -5, r: 2.5, speed: 0.26 },
];

/**
 * Isometric stone beacon tower topped by a gold brazier and spring-animated
 * 3-layer counter-rotating emerald flame with rising embers.
 */
export const FlameCastle = memo(function FlameCastle({
  height = 200,
  animated = true,
  flameState: controlledFlameState,
  initialFlame = 'normal',
  interactive = true,
  className,
}: FlameCastleProps) {
  const uid = useId().replace(/:/g, '');
  const resolveId = useMemo(() => (raw: string) => `sd-castle-${uid}-${raw}`, [uid]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const outerRef = useRef<SVGPathElement | null>(null);
  const midRef = useRef<SVGPathElement | null>(null);
  const coreRef = useRef<SVGPathElement | null>(null);
  const glowRef = useRef<SVGEllipseElement | null>(null);
  const emberRefs = useRef<(SVGCircleElement | null)[]>([]);

  const [internalFlameState, setInternalFlameState] = useState<CastleFlameState>(initialFlame);
  const [hovered, setHovered] = useState(false);

  const baseFlameState = controlledFlameState ?? internalFlameState;
  const effectiveState: CastleFlameState =
    hovered && baseFlameState === 'normal' ? 'high' : baseFlameState;
  const targetStateRef = useRef<CastleFlameState>(effectiveState);
  targetStateRef.current = effectiveState;

  const isVisible = useInViewport(svgRef, animated);
  const width = Math.round(height * (480 / 546));

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const shouldTick = animated && isVisible && !reduced;

    let level = FLAME_LEVELS[targetStateRef.current];
    let vel = 0;
    const lives = EMBER_SEEDS.map((seed) => seed.life0);

    const layers = [
      { ref: outerRef, period: 2.15, origin: '240px 178px', rot: 2.0, phase: 0 },
      { ref: midRef, period: 1.62, origin: '240px 176px', rot: -2.5, phase: 2.1 },
      { ref: coreRef, period: 1.18, origin: '240px 172px', rot: 3.0, phase: 4.0 },
    ];
    for (const layer of layers) {
      if (layer.ref.current) layer.ref.current.style.transformOrigin = layer.origin;
    }
    if (glowRef.current) glowRef.current.style.transformOrigin = '240px 118px';
    let flameActive = level > 0.004;

    const applyFrame = (nowMs: number, dt: number, force = false) => {
      const target = FLAME_LEVELS[targetStateRef.current];
      if (target === 0 && !flameActive && !force) return;

      vel += ((target - level) * 26 - vel * 8.5) * dt;
      level += vel * dt;
      const lv = Math.max(0, level);
      const tSec = nowMs / 1000;

      if (lv <= 0.004 && target === 0) {
        level = 0;
        vel = 0;
        flameActive = false;
        for (const layer of layers) {
          if (layer.ref.current) layer.ref.current.style.opacity = '0';
        }
        if (glowRef.current) glowRef.current.style.opacity = '0';
        for (let i = 0; i < EMBER_SEEDS.length; i++) {
          const el = emberRefs.current[i];
          if (el) el.setAttribute('opacity', '0');
        }
        return;
      }

      flameActive = true;

      for (const layer of layers) {
        const el = layer.ref.current;
        if (!el) continue;
        const w = tSec * ((Math.PI * 2) / layer.period) * (0.75 + lv * 0.45) + layer.phase;
        const sway = Math.sin(w) + Math.sin(w * 1.7 + 1.3) * 0.35;
        const stretch = 1 + Math.sin(w * 1.31 + 0.6) * 0.05 * lv;
        el.style.transform = `rotate(${(sway * layer.rot * lv).toFixed(2)}deg) scale(${(
          (2 - stretch) * Math.min(1, lv + 0.001)
        ).toFixed(3)},${(stretch * lv).toFixed(3)})`;
        el.style.opacity = Math.min(1, lv * 1.7).toFixed(3);
      }

      if (glowRef.current) {
        const pulse = 0.92 + Math.sin(tSec * ((Math.PI * 2) / 1.85)) * 0.1;
        const gScale = (0.45 + lv * 0.55) * pulse;
        glowRef.current.style.opacity = (Math.min(1, lv) * 0.92 * pulse).toFixed(3);
        glowRef.current.style.transform = `scale(${gScale.toFixed(3)})`;
      }

      for (let i = 0; i < EMBER_SEEDS.length; i++) {
        const seed = EMBER_SEEDS[i];
        const el = emberRefs.current[i];
        if (!seed || !el) continue;
        const nextLife = (lives[i] ?? seed.life0) + dt * seed.speed * (0.3 + lv);
        const l = nextLife > 1 ? nextLife - 1 : nextLife;
        lives[i] = l;
        el.setAttribute('cx', (seed.x + seed.drift * l + Math.sin(tSec * 2.2 + l * 8) * 4).toFixed(1));
        el.setAttribute('cy', (150 - l * 118).toFixed(1));
        el.setAttribute('r', (seed.r * (1 - l * 0.55)).toFixed(2));
        el.setAttribute(
          'opacity',
          (Math.min(1, lv) * (1 - l) * 0.9 * (l < 0.1 ? l / 0.1 : 1)).toFixed(3)
        );
      }
    };

    applyFrame(1600, 0, true);

    if (!shouldTick) return;

    return tickManager.subscribe(({ now, deltaMs }) => {
      applyFrame(now, Math.min(0.05, deltaMs / 1000));
    }, 32);
  }, [animated, isVisible]);

  // Keep static / reduced-motion / offscreen renders synced immediately when flameState toggles
  useEffect(() => {
    const shouldTick = animated && isVisible && !prefersReducedMotion();
    if (shouldTick) return;

    const lv = FLAME_LEVELS[effectiveState];
    const refs = [outerRef.current, midRef.current, coreRef.current];
    if (lv <= 0.004) {
      for (const el of refs) {
        if (el) el.style.opacity = '0';
      }
      if (glowRef.current) glowRef.current.style.opacity = '0';
      for (const el of emberRefs.current) {
        if (el) el.setAttribute('opacity', '0');
      }
      return;
    }

    for (const el of refs) {
      if (el) {
        el.style.transform = `scale(${Math.min(1, lv).toFixed(3)},${lv.toFixed(3)})`;
        el.style.opacity = Math.min(1, lv * 1.7).toFixed(3);
      }
    }
    if (glowRef.current) {
      const gScale = 0.45 + lv * 0.55;
      glowRef.current.style.opacity = (Math.min(1, lv) * 0.92).toFixed(3);
      glowRef.current.style.transform = `scale(${gScale.toFixed(3)})`;
    }
  }, [effectiveState, animated, isVisible]);

  const handleClick = () => {
    if (!interactive || controlledFlameState !== undefined) return;
    setInternalFlameState((prev) => (prev === 'off' ? 'normal' : 'off'));
  };

  const allowClick = interactive && controlledFlameState === undefined;

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      viewBox="0 0 480 546"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      data-flame={effectiveState}
      onClick={allowClick ? handleClick : undefined}
      onMouseEnter={interactive ? () => setHovered(true) : undefined}
      onMouseLeave={interactive ? () => setHovered(false) : undefined}
      className={cn(
        'block shrink-0 overflow-visible select-none',
        allowClick && 'cursor-pointer',
        className
      )}
    >
      <defs>
        <linearGradient id={resolveId('flameOuter')} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#047857" />
          <stop offset="55%" stopColor="#0aa873" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
        <linearGradient id={resolveId('flameMid')} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#6ee7b7" />
        </linearGradient>
        <linearGradient id={resolveId('flameCore')} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#a7f3d0" />
          <stop offset="100%" stopColor="#ecfdf5" />
        </linearGradient>
        <radialGradient id={resolveId('flameGlow')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#34d399" stopOpacity="0.5" />
          <stop offset="52%" stopColor="#34d399" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={resolveId('bowlGold')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c99a4a" />
          <stop offset="55%" stopColor="#9a7132" />
          <stop offset="100%" stopColor="#6e4f20" />
        </linearGradient>
      </defs>

      {renderVectorNode(CASTLE_BODY_NODE, resolveId, 'castle-body')}
      {renderVectorNode(CASTLE_BOWL_NODE, resolveId, 'castle-bowl')}

      <ellipse
        ref={glowRef}
        cx="240"
        cy="118"
        rx="118"
        ry="108"
        opacity="0"
        fill={`url(#${resolveId('flameGlow')})`}
      />

      <g data-castle-flame-group="true">
        <path
          ref={outerRef}
          opacity="0"
          fill={`url(#${resolveId('flameOuter')})`}
          d={CASTLE_FLAME_PATHS.outer}
        />
        <path
          ref={midRef}
          opacity="0"
          fill={`url(#${resolveId('flameMid')})`}
          d={CASTLE_FLAME_PATHS.mid}
        />
        <path
          ref={coreRef}
          opacity="0"
          fill={`url(#${resolveId('flameCore')})`}
          d={CASTLE_FLAME_PATHS.core}
        />
      </g>

      <g fill="#6ee7b7">
        {EMBER_SEEDS.map((_, idx) => (
          <circle
            key={idx}
            ref={(el) => {
              emberRefs.current[idx] = el;
            }}
            cx="240"
            cy="150"
            r="2"
            opacity="0"
          />
        ))}
      </g>
    </svg>
  );
});
