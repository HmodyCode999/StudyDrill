import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { tickManager } from '@/engine/platform';
import { cn } from '@/engine/theme';
import {
  DRAGON_CREST_PATHS,
  FLAG_CLOTH_CLIP_PATH,
  FLAG_CLOTH_NODES,
  FLAG_POLE_NODE,
  FLAG_TASSELS_NODE,
} from '../artwork/dragonCrestArt';
import {
  prefersReducedMotion,
  renderVectorNode,
  useInViewport,
} from './renderVectorNode';

export type WindState = 'calm' | 'breeze' | 'gust';

export interface DragonFlagProps {
  /** Height in pixels (width scales proportionally from the 560x520 viewBox). */
  height?: number;
  animated?: boolean;
  initialWind?: WindState;
  interactive?: boolean;
  className?: string;
}

const WIND_PRESETS: Record<WindState, { amp: number; speed: number }> = {
  calm: { amp: 2.4, speed: 2.0 },
  breeze: { amp: 6.2, speed: 3.2 },
  gust: { amp: 11.0, speed: 4.9 },
};

const WIND_ORDER: readonly WindState[] = ['calm', 'breeze', 'gust'];

/**
 * Diagonal-pole emerald & gold dragon flag with single-pass GPU cloth wave
 * and lagging tassels, eliminating 42x vector strip cloning for 60fps UI scrolling.
 */
export const DragonFlag = memo(function DragonFlag({
  height = 84,
  animated = true,
  initialWind = 'breeze',
  interactive = true,
  className,
}: DragonFlagProps) {
  const uid = useId().replace(/:/g, '');
  const resolveId = useMemo(() => (raw: string) => `sd-flag-${uid}-${raw}`, [uid]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const clothRef = useRef<SVGGElement | null>(null);
  const sheenRef = useRef<SVGRectElement | null>(null);
  const tasselsRef = useRef<SVGGElement | null>(null);

  const [wind, setWind] = useState<WindState>(initialWind);
  const windRef = useRef<WindState>(wind);
  windRef.current = wind;

  const isVisible = useInViewport(svgRef, animated);
  const width = Math.round(height * (560 / 520));

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const shouldTick = animated && isVisible && !reduced;

    if (clothRef.current) clothRef.current.style.transformOrigin = '92px 210px';
    if (tasselsRef.current) tasselsRef.current.style.transformOrigin = '72px 104px';

    let phase = 0.85;
    let amp = WIND_PRESETS[windRef.current].amp;
    let speed = WIND_PRESETS[windRef.current].speed;

    const applyFrame = (nowMs: number, dt: number) => {
      const target = WIND_PRESETS[windRef.current];
      const lerp = 1 - Math.exp(-dt * 1.9);
      amp += (target.amp - amp) * lerp;
      speed += (target.speed - speed) * lerp;
      phase += dt * speed;

      const tSec = nowMs / 1000;
      const gust =
        0.82 + 0.18 * Math.sin(tSec * 0.37) + 0.1 * Math.sin(tSec * 0.91 + 2);
      const wave = Math.sin(phase) * gust;
      const flutter = Math.cos(phase * 1.45) * gust;

      if (clothRef.current) {
        const skewY = wave * (0.45 + amp * 0.28);
        const rot = flutter * (0.35 + amp * 0.16);
        const scaleX = 1 - Math.abs(wave) * (0.004 + amp * 0.0022);
        clothRef.current.style.transform = `skewY(${skewY.toFixed(2)}deg) rotate(${rot.toFixed(
          2
        )}deg) scaleX(${scaleX.toFixed(4)})`;
      }

      if (sheenRef.current) {
        const travelX = -140 + ((phase * 58) % 560);
        sheenRef.current.style.transform = `translateX(${travelX.toFixed(1)}px)`;
        sheenRef.current.style.opacity = Math.min(0.48, 0.16 + amp * 0.024 * gust).toFixed(3);
      }

      if (tasselsRef.current) {
        tasselsRef.current.style.transform = `rotate(${(
          Math.sin(phase * 0.62 - 1.2) * (0.8 + amp * 0.3)
        ).toFixed(2)}deg)`;
      }
    };

    // Paint a single sculpted initial pose even when static or reduced-motion.
    applyFrame(1200, 0);

    if (!shouldTick) return;

    return tickManager.subscribe(({ now, deltaMs }) => {
      applyFrame(now, Math.min(0.05, deltaMs / 1000));
    }, 32);
  }, [animated, isVisible]);

  const handleClick = () => {
    if (!interactive) return;
    setWind((prev) => WIND_ORDER[(WIND_ORDER.indexOf(prev) + 1) % WIND_ORDER.length] ?? 'breeze');
  };

  const clothClipId = resolveId('clothClip');
  const sheenGradId = resolveId('flagSheen');

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      viewBox="0 0 560 520"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      data-wind={wind}
      onClick={handleClick}
      className={cn(
        'block shrink-0 overflow-visible select-none',
        interactive && 'cursor-pointer',
        className
      )}
    >
      <defs>
        <linearGradient id={resolveId('clothGreen')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#12805c" />
          <stop offset="55%" stopColor="#0a6244" />
          <stop offset="100%" stopColor="#074c34" />
        </linearGradient>
        <linearGradient id={resolveId('poleGold')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#8a6224" />
          <stop offset="45%" stopColor="#e3c078" />
          <stop offset="100%" stopColor="#8a6224" />
        </linearGradient>
        <linearGradient id={sheenGradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#000000" stopOpacity="0" />
          <stop offset="28%" stopColor="#000000" stopOpacity="0.26" />
          <stop offset="52%" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="76%" stopColor="#000000" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clothClipId}>
          <path d={FLAG_CLOTH_CLIP_PATH} />
        </clipPath>
      </defs>

      {renderVectorNode(FLAG_POLE_NODE, resolveId, 'pole')}

      <g ref={clothRef}>
        {FLAG_CLOTH_NODES.map((node, index) => {
          if ('emblem' in node) {
            return (
              <g key={`emblem-${index}`} transform={node.transform}>
                {DRAGON_CREST_PATHS.map((shape, pIdx) => (
                  <path key={pIdx} d={shape.d} fill={shape.fill} />
                ))}
              </g>
            );
          }
          return renderVectorNode(node, resolveId, index);
        })}
        <g clipPath={`url(#${clothClipId})`}>
          <rect
            ref={sheenRef}
            x="76"
            y="40"
            width="190"
            height="330"
            fill={`url(#${sheenGradId})`}
            opacity="0.24"
          />
        </g>
      </g>

      <g ref={tasselsRef}>
        {FLAG_TASSELS_NODE.children?.map((child, idx) =>
          renderVectorNode(child, resolveId, idx)
        )}
      </g>
    </svg>
  );
});
