import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { tickManager } from '@/engine/platform';
import { cn } from '@/engine/theme';
import {
  DRAGON_BODY_PATHS,
  DRAGON_FIRE_PATHS,
  DRAGON_TAIL_PATHS,
  DRAGON_WING_FAR_PATHS,
  DRAGON_WING_NEAR_PATHS,
} from '../artwork/dragonArt';
import { prefersReducedMotion, useInViewport } from './renderVectorNode';

export type DragonMotionState = 'fly' | 'idle';

export interface GoldenDragonProps {
  /** Height in pixels (width scales proportionally from the 740x560 viewBox). */
  height?: number;
  animated?: boolean;
  initialMotion?: DragonMotionState;
  /** Controlled fire breath state; when provided, overrides internal click state until toggled. */
  fireOn?: boolean;
  initialFire?: boolean;
  interactive?: boolean;
  className?: string;
}

interface SparkSeed {
  readonly life0: number;
  readonly vx: number;
  readonly vy: number;
  readonly r: number;
}

const SPARK_SEEDS: readonly SparkSeed[] = [
  { life0: 0.05, vx: -145, vy: 34, r: 2.3 },
  { life0: 0.16, vx: -210, vy: 56, r: 3.1 },
  { life0: 0.27, vx: -175, vy: 42, r: 1.9 },
  { life0: 0.39, vx: -255, vy: 74, r: 2.8 },
  { life0: 0.48, vx: -130, vy: 28, r: 2.1 },
  { life0: 0.59, vx: -235, vy: 62, r: 3.4 },
  { life0: 0.68, vx: -165, vy: 49, r: 2.2 },
  { life0: 0.79, vx: -268, vy: 82, r: 2.6 },
  { life0: 0.88, vx: -195, vy: 38, r: 1.8 },
  { life0: 0.94, vx: -220, vy: 68, r: 2.9 },
];

/**
 * Articulated soaring golden dragon with asymmetric downstroke/upstroke wing
 * motion, hovering lift, tail counter-balance, and toggleable emerald-gold fire.
 */
export const GoldenDragon = memo(function GoldenDragon({
  height = 164,
  animated = true,
  initialMotion = 'fly',
  fireOn: controlledFireOn,
  initialFire = false,
  interactive = true,
  className,
}: GoldenDragonProps) {
  const uid = useId().replace(/:/g, '');
  const resolveId = useMemo(() => (raw: string) => `sd-dragon-${uid}-${raw}`, [uid]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const flightRef = useRef<SVGGElement | null>(null);
  const pitchRef = useRef<SVGGElement | null>(null);
  const wingNearRef = useRef<SVGGElement | null>(null);
  const wingFarRef = useRef<SVGGElement | null>(null);
  const tailRef = useRef<SVGGElement | null>(null);
  const fireRef = useRef<SVGGElement | null>(null);
  const sparkRefs = useRef<(SVGCircleElement | null)[]>([]);

  const [motion, setMotion] = useState<DragonMotionState>(initialMotion);
  const [internalFireOn, setInternalFireOn] = useState<boolean>(initialFire);

  // Sync internal toggle when parent drives an attack cue
  useEffect(() => {
    if (controlledFireOn !== undefined) {
      setInternalFireOn(controlledFireOn);
    }
  }, [controlledFireOn]);

  const fireOn = internalFireOn;
  const stateRef = useRef({ motion, fireOn });
  stateRef.current = { motion, fireOn };

  const isVisible = useInViewport(svgRef, animated);
  const width = Math.round(height * (740 / 560));

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const shouldTick = animated && isVisible && !reduced;

    // Set SVG transform origins once on mount
    if (wingNearRef.current) wingNearRef.current.style.transformOrigin = '345px 300px';
    if (wingFarRef.current) wingFarRef.current.style.transformOrigin = '272px 272px';
    if (tailRef.current) tailRef.current.style.transformOrigin = '455px 335px';
    if (pitchRef.current) pitchRef.current.style.transformOrigin = '330px 300px';
    if (fireRef.current) fireRef.current.style.transformOrigin = '128px 303px';

    let phase = 0.6;
    let tailPhase = 0.2;
    let freq = stateRef.current.motion === 'fly' ? 1.08 : 0.48;
    let amp = stateRef.current.motion === 'fly' ? 7.5 : 3.0;
    let bobAmp = stateRef.current.motion === 'fly' ? 8.5 : 3.0;
    let flyAmt = stateRef.current.motion === 'fly' ? 1 : 0;
    let fireAmt = stateRef.current.fireOn ? 1 : 0;
    let fireVel = 0;
    let pitchAmt = (flyAmt ? 1.4 : 0) + (fireAmt ? -2.4 : 0);
    let sparksActive = fireAmt > 0.005;
    const lives = SPARK_SEEDS.map((s) => s.life0);

    const applyFrame = (nowMs: number, dt: number) => {
      const fly = stateRef.current.motion !== 'idle';
      const fireTarget = stateRef.current.fireOn ? 1 : 0;
      const tgFreq = fly ? 1.08 : 0.48;
      const tgAmp = fly ? 7.5 : 3;
      const tgBob = fly ? 8.5 : 3;
      const tgFly = fly ? 1 : 0;
      const tgPitch = (fly ? 1.4 : 0) + (fireTarget ? -2.4 : 0);

      const k = 1 - Math.exp(-dt * 2.7);
      freq += (tgFreq - freq) * k;
      amp += (tgAmp - amp) * k;
      bobAmp += (tgBob - bobAmp) * k;
      flyAmt += (tgFly - flyAmt) * k;
      pitchAmt += (tgPitch - pitchAmt) * (1 - Math.exp(-dt * 3.4));

      phase += dt * freq * Math.PI * 2;
      tailPhase += dt * 1.35;

      fireVel += ((fireTarget - fireAmt) * 30 - fireVel * 9.5) * dt;
      fireAmt += fireVel * dt;
      const fa = Math.max(0, Math.min(1.12, fireAmt));
      const fo = Math.max(0, Math.min(1, fireAmt * 1.5));

      const tSec = nowMs / 1000;
      const s = Math.sin(phase + Math.sin(phase) * 0.22);

      if (wingNearRef.current) {
        wingNearRef.current.style.transform = `rotate(${(-s * amp - amp * 0.1).toFixed(2)}deg) skewY(${(
          Math.sin(phase + 0.7) * amp * 0.14
        ).toFixed(2)}deg)`;
      }
      if (wingFarRef.current) {
        const farWave = Math.sin(phase - 0.38 + Math.sin(phase - 0.38) * 0.22);
        wingFarRef.current.style.transform = `rotate(${(farWave * amp * 0.78 + amp * 0.08).toFixed(2)}deg)`;
      }
      if (tailRef.current) {
        tailRef.current.style.transform = `rotate(${(
          Math.sin(tailPhase) * 2 + Math.sin(phase - 0.6) * flyAmt * 1.5
        ).toFixed(2)}deg)`;
      }
      if (flightRef.current) {
        const bobY = -Math.sin(phase - 0.95) * bobAmp + Math.sin(tSec * 1.5) * 1.1 * (1 - flyAmt);
        flightRef.current.style.transform = `translateY(${bobY.toFixed(2)}px)`;
      }
      if (pitchRef.current) {
        pitchRef.current.style.transform = `rotate(${(
          pitchAmt + Math.sin(phase) * 0.7 * flyAmt
        ).toFixed(2)}deg)`;
      }

      if (fo > 0.005 || sparksActive) {
        if (fireRef.current) {
          const flick = 1 + Math.sin(tSec * 27) * 0.025 + Math.sin(tSec * 43) * 0.016;
          fireRef.current.style.opacity = fo > 0.005 ? fo.toFixed(3) : '0';
          if (fo > 0.005) {
            fireRef.current.style.transform = `scale(${((0.14 + 0.96 * fa) * flick).toFixed(3)},${(
              (0.5 + 0.55 * fa) * (2 - flick)
            ).toFixed(3)})`;
          }
        }
        for (let i = 0; i < SPARK_SEEDS.length; i++) {
          const sp = SPARK_SEEDS[i];
          const el = sparkRefs.current[i];
          if (!sp || !el) continue;
          if (fo <= 0.005) {
            el.setAttribute('opacity', '0');
            continue;
          }
          const nextLife = (lives[i] ?? sp.life0) + dt * 1.5;
          const l = nextLife > 1 ? nextLife - 1 : nextLife;
          lives[i] = l;
          el.setAttribute('cx', (122 + sp.vx * l).toFixed(1));
          el.setAttribute('cy', (306 + sp.vy * l - 42 * l * l).toFixed(1));
          el.setAttribute('r', (sp.r * (1 - l * 0.6)).toFixed(2));
          el.setAttribute('opacity', (fo * (1 - l) * 0.9).toFixed(3));
        }
        sparksActive = fo > 0.005;
      }
    };

    applyFrame(1800, 0);

    if (!shouldTick) return;

    return tickManager.subscribe(({ now, deltaMs }) => {
      applyFrame(now, Math.min(0.05, deltaMs / 1000));
    }, 32);
  }, [animated, isVisible]);

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      viewBox="-40 -50 740 560"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      data-motion={motion}
      data-fire={fireOn ? 'on' : 'off'}
      onClick={interactive ? () => setInternalFireOn((prev) => !prev) : undefined}
      onDoubleClick={
        interactive ? () => setMotion((prev) => (prev === 'fly' ? 'idle' : 'fly')) : undefined
      }
      className={cn(
        'block shrink-0 overflow-visible select-none',
        interactive && 'cursor-pointer',
        className
      )}
    >
      <defs>
        <linearGradient id={resolveId('fireOuter')} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0%" stopColor="#65a30d" />
          <stop offset="35%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#fde047" />
        </linearGradient>
        <linearGradient id={resolveId('fireMid')} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#fef08a" />
        </linearGradient>
        <linearGradient id={resolveId('fireCore')} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0%" stopColor="#ecfccb" />
          <stop offset="100%" stopColor="#fef9c3" />
        </linearGradient>
        <radialGradient id={resolveId('fireGlow')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#a3e635" stopOpacity="0.45" />
          <stop offset="52%" stopColor="#a3e635" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#a3e635" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g ref={flightRef}>
        <g ref={pitchRef}>
          <g ref={wingFarRef}>
            {DRAGON_WING_FAR_PATHS.map((shape, idx) => (
              <path key={idx} d={shape.d} fill={shape.fill} />
            ))}
          </g>
          <g ref={tailRef}>
            {DRAGON_TAIL_PATHS.map((shape, idx) => (
              <path key={idx} d={shape.d} fill={shape.fill} />
            ))}
          </g>
          <g>
            {DRAGON_BODY_PATHS.map((shape, idx) => (
              <path key={idx} d={shape.d} fill={shape.fill} />
            ))}
          </g>
          <g ref={wingNearRef}>
            {DRAGON_WING_NEAR_PATHS.map((shape, idx) => (
              <path key={idx} d={shape.d} fill={shape.fill} />
            ))}
          </g>

          <g ref={fireRef} opacity="0">
            <ellipse
              cx="68"
              cy="364"
              rx="92"
              ry="68"
              fill={`url(#${resolveId('fireGlow')})`}
            />
            <path fill={`url(#${resolveId('fireOuter')})`} d={DRAGON_FIRE_PATHS.outer} />
            <path fill={`url(#${resolveId('fireMid')})`} d={DRAGON_FIRE_PATHS.mid} />
            <path fill={`url(#${resolveId('fireCore')})`} d={DRAGON_FIRE_PATHS.core} />
          </g>

          <g fill="#fde047">
            {SPARK_SEEDS.map((_, idx) => (
              <circle
                key={idx}
                ref={(el) => {
                  sparkRefs.current[idx] = el;
                }}
                cx="122"
                cy="306"
                r="2"
                opacity="0"
              />
            ))}
          </g>
        </g>
      </g>
    </svg>
  );
});
