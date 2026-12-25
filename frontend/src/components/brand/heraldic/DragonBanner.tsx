import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { tickManager } from '@/engine/platform';
import { cn } from '@/engine/theme';
import {
  BANNER_CLOTH_CLIP_PATH,
  BANNER_CLOTH_NODES,
  BANNER_POLE_NODES,
  BANNER_RIBBON_LEFT,
  BANNER_RIBBON_RIGHT,
  BANNER_TASSEL_LEFT,
  BANNER_TASSEL_RIGHT,
  DRAGON_CREST_PATHS,
} from '../artwork/dragonCrestArt';
import type { WindState } from './DragonFlag';
import {
  prefersReducedMotion,
  renderVectorNode,
  useInViewport,
} from './renderVectorNode';

export interface DragonBannerProps {
  /** Height in pixels (width scales proportionally from the 360x600 viewBox). */
  height?: number;
  animated?: boolean;
  initialWind?: WindState;
  interactive?: boolean;
  /** Keep the banner pole anchored rock-solid (no pole sway) while cloth & ribbons wave. */
  planted?: boolean;
  className?: string;
}

const WIND_PRESETS: Record<WindState, { amp: number; speed: number }> = {
  calm: { amp: 1.5, speed: 1.7 },
  breeze: { amp: 3.8, speed: 2.6 },
  gust: { amp: 7.4, speed: 4.2 },
};

const WIND_ORDER: readonly WindState[] = ['calm', 'breeze', 'gust'];

/**
 * Vertical emerald & gold heraldic standard with single-pass GPU cloth wave,
 * travelling fold-sheen highlight, and lagging ribbons and tassels.
 * Renders the crest geometry once (instead of 34x strip clones) for 60fps scroll performance.
 */
export const DragonBanner = memo(function DragonBanner({
  height = 176,
  animated = true,
  initialWind = 'breeze',
  interactive = true,
  planted = false,
  className,
}: DragonBannerProps) {
  const uid = useId().replace(/:/g, '');
  const resolveId = useMemo(() => (raw: string) => `sd-banner-${uid}-${raw}`, [uid]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const wholeRef = useRef<SVGGElement | null>(null);
  const clothRef = useRef<SVGGElement | null>(null);
  const sheenRef = useRef<SVGRectElement | null>(null);
  const ribLRef = useRef<SVGGElement | null>(null);
  const ribRRef = useRef<SVGGElement | null>(null);
  const tasLRef = useRef<SVGGElement | null>(null);
  const tasRRef = useRef<SVGGElement | null>(null);

  const [wind, setWind] = useState<WindState>(initialWind);
  const windRef = useRef<WindState>(wind);
  windRef.current = wind;

  const isVisible = useInViewport(svgRef, animated);
  const width = Math.round(height * (360 / 600));

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const shouldTick = animated && isVisible && !reduced;

    // Assign transform-origins once on mount (never per-frame)
    if (wholeRef.current) wholeRef.current.style.transformOrigin = '180px 112px';
    if (clothRef.current) clothRef.current.style.transformOrigin = '180px 140px';
    if (ribLRef.current) ribLRef.current.style.transformOrigin = '66px 124px';
    if (ribRRef.current) ribRRef.current.style.transformOrigin = '294px 124px';
    if (tasLRef.current) tasLRef.current.style.transformOrigin = '84px 376px';
    if (tasRRef.current) tasRRef.current.style.transformOrigin = '276px 376px';

    let phase = 1.1;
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
        0.85 + 0.15 * Math.sin(tSec * 0.41 + 1) + 0.08 * Math.sin(tSec * 1.03);
      const sway = Math.sin(phase) * gust;
      const ripple = Math.cos(phase * 1.35) * gust;

      if (clothRef.current) {
        const skewX = sway * (0.42 + amp * 0.34);
        const rot = ripple * (0.25 + amp * 0.18);
        const scaleY = 1 - Math.abs(sway) * (0.004 + amp * 0.0018);
        clothRef.current.style.transform = `skewX(${skewX.toFixed(2)}deg) rotate(${rot.toFixed(
          2
        )}deg) scaleY(${scaleY.toFixed(4)})`;
      }

      if (sheenRef.current) {
        const travelY = -110 + ((phase * 38) % 440);
        sheenRef.current.style.transform = `translateY(${travelY.toFixed(1)}px)`;
        sheenRef.current.style.opacity = Math.min(0.45, 0.14 + amp * 0.032 * gust).toFixed(3);
      }

      if (wholeRef.current) {
        wholeRef.current.style.transform = planted
          ? ''
          : `rotate(${(Math.sin(phase * 0.48) * (0.22 + amp * 0.12)).toFixed(2)}deg)`;
      }
      if (ribLRef.current) {
        ribLRef.current.style.transform = `rotate(${(
          Math.sin(phase * 0.72 - 0.7) * (0.7 + amp * 0.45)
        ).toFixed(2)}deg)`;
      }
      if (ribRRef.current) {
        ribRRef.current.style.transform = `rotate(${(
          Math.sin(phase * 0.72 - 1.6) * (0.7 + amp * 0.45)
        ).toFixed(2)}deg)`;
      }
      if (tasLRef.current) {
        tasLRef.current.style.transform = `rotate(${(
          Math.sin(phase * 0.88 - 2.0) * (0.9 + amp * 0.5)
        ).toFixed(2)}deg)`;
      }
      if (tasRRef.current) {
        tasRRef.current.style.transform = `rotate(${(
          Math.sin(phase * 0.88 - 2.7) * (0.9 + amp * 0.5)
        ).toFixed(2)}deg)`;
      }
    };

    applyFrame(1400, 0);

    if (!shouldTick) return;

    return tickManager.subscribe(({ now, deltaMs }) => {
      applyFrame(now, Math.min(0.05, deltaMs / 1000));
    }, 32);
  }, [animated, isVisible, planted]);

  const handleClick = () => {
    if (!interactive) return;
    setWind((prev) => WIND_ORDER[(WIND_ORDER.indexOf(prev) + 1) % WIND_ORDER.length] ?? 'breeze');
  };

  const clothClipId = resolveId('clothClip');
  const sheenGradId = resolveId('foldSheen');

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      viewBox="0 0 360 600"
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
        <linearGradient id={sheenGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#000000" stopOpacity="0" />
          <stop offset="28%" stopColor="#000000" stopOpacity="0.28" />
          <stop offset="52%" stopColor="#ffffff" stopOpacity="0.3" />
          <stop offset="76%" stopColor="#000000" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clothClipId}>
          <path d={BANNER_CLOTH_CLIP_PATH} />
        </clipPath>
      </defs>

      <g ref={wholeRef}>
        {BANNER_POLE_NODES.map((node, idx) => renderVectorNode(node, resolveId, idx))}

        <g ref={ribLRef}>
          {BANNER_RIBBON_LEFT.children?.map((child, idx) =>
            renderVectorNode(child, resolveId, idx)
          )}
        </g>
        <g ref={ribRRef}>
          {BANNER_RIBBON_RIGHT.children?.map((child, idx) =>
            renderVectorNode(child, resolveId, idx)
          )}
        </g>

        <g ref={clothRef}>
          {BANNER_CLOTH_NODES.map((node, index) => {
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
              y="120"
              width="208"
              height="160"
              fill={`url(#${sheenGradId})`}
              opacity="0.22"
            />
          </g>
        </g>

        <g ref={tasLRef}>
          {BANNER_TASSEL_LEFT.children?.map((child, idx) =>
            renderVectorNode(child, resolveId, idx)
          )}
        </g>
        <g ref={tasRRef}>
          {BANNER_TASSEL_RIGHT.children?.map((child, idx) =>
            renderVectorNode(child, resolveId, idx)
          )}
        </g>
      </g>
    </svg>
  );
});
