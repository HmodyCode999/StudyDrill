import { useEffect, useId, useState } from 'react';
import { cn } from '@/engine/theme';
import { useUIStore } from '@/stores';
import { DragonBanner } from './heraldic';
import { StudyDrillEmblem } from './StudyDrillEmblem';

export interface BrandLoaderOverlayProps {
  visible: boolean;
  label?: string;
  className?: string;
}

const LEAVE_FADE_MS = 180;

interface PlantedHeraldicBannerProps {
  bannerHeight: number;
  animated: boolean;
}

/**
 * Heraldic standard plunging downward and planting its lower shaft firmly into
 * a sculpted faceted stone boulder, while its emerald-gold cloth waves freely.
 */
function PlantedHeraldicBanner({ bannerHeight, animated }: PlantedHeraldicBannerProps) {
  const uid = useId().replace(/:/g, '');
  const rockWidth = Math.round(bannerHeight * 0.96);
  const rockHeight = Math.round(bannerHeight * 0.27);
  const overlapPx = Math.round(bannerHeight * 0.14);

  return (
    <div
      data-testid="loader-dragon-banner"
      className="sd-loader-planted-scene relative flex flex-col items-center"
    >
      {/* Banner pole plunges straight down and locks into the carved stone socket */}
      <div
        className={cn(
          'sd-loader-banner-pole relative z-10',
          animated && 'sd-loader-banner-pole--animated'
        )}
        style={{ marginBottom: `-${overlapPx}px` }}
      >
        <DragonBanner
          height={bannerHeight}
          animated={animated}
          initialWind="breeze"
          interactive={false}
          planted
        />
      </div>

      {/* Subtle impact dust / ember puffs expanding right as the shaft seats into the stone */}
      {animated ? (
        <span className="sd-loader-plant-dust" aria-hidden="true">
          <span className="sd-loader-dust-puff sd-loader-dust-puff--l" />
          <span className="sd-loader-dust-puff sd-loader-dust-puff--r" />
          <span className="sd-loader-dust-spark sd-loader-dust-spark--l" />
          <span className="sd-loader-dust-spark sd-loader-dust-spark--r" />
        </span>
      ) : null}

      {/* Sculpted multi-faceted stone boulder with a carved cleft socket for the pole */}
      <svg
        data-testid="loader-stone-rock"
        width={rockWidth}
        height={rockHeight}
        viewBox="0 0 140 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        focusable="false"
        className="sd-loader-rock relative z-20 block shrink-0 overflow-visible"
      >
        <defs>
          <linearGradient id={`sd-rk-top-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--sd-loader-rock-hi)" />
            <stop offset="100%" stopColor="var(--sd-loader-rock-mid)" />
          </linearGradient>
          <linearGradient id={`sd-rk-left-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--sd-loader-rock-mid)" />
            <stop offset="100%" stopColor="var(--sd-loader-rock-dark)" />
          </linearGradient>
          <linearGradient id={`sd-rk-right-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--sd-loader-rock-shade)" />
            <stop offset="100%" stopColor="var(--sd-loader-rock-deep)" />
          </linearGradient>
        </defs>

        {/* Ground contact shadow */}
        <ellipse cx="70" cy="36" rx="58" ry="4.5" fill="rgb(0 0 0 / 0.32)" />

        {/* Back upper stone crown behind the pole socket */}
        <polygon
          points="32,16 54,6 88,7 108,16 124,28 112,35 28,35 16,28"
          fill={`url(#sd-rk-top-${uid})`}
          stroke="var(--sd-loader-rock-stroke)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />

        {/* Carved dark rock cleft where the gold banner shaft locks in */}
        <ellipse cx="70" cy="11.5" rx="11.5" ry="3.4" fill="var(--sd-loader-rock-deep)" />
        <path
          d="M59 11.5 Q70 15.2 81 11.5"
          fill="none"
          stroke="var(--sd-loader-rock-rim)"
          strokeWidth="1.2"
          opacity="0.7"
        />

        {/* Sculpted front-left stone facet (overlaps lower pole tip so it sits INSIDE the rock) */}
        <polygon
          points="16,28 32,16 58,15 70,22 62,35 28,35"
          fill={`url(#sd-rk-left-${uid})`}
          stroke="var(--sd-loader-rock-stroke)"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />

        {/* Sculpted front-right shadowed stone facet */}
        <polygon
          points="70,22 83,15 108,16 124,28 112,35 62,35"
          fill={`url(#sd-rk-right-${uid})`}
          stroke="var(--sd-loader-rock-stroke)"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />

        {/* Front central retaining stone lip hugging the planted pole */}
        <polygon
          points="56,15 70,13 84,15 79,23 70,24.5 61,23"
          fill={`url(#sd-rk-top-${uid})`}
          stroke="var(--sd-loader-rock-stroke)"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />

        {/* Crisp mineral highlight ridges & fracture detail */}
        <polyline
          points="32,16 58,15 70,22 83,15 108,16"
          fill="none"
          stroke="var(--sd-loader-rock-rim)"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.65"
        />
        <line
          x1="44"
          y1="23"
          x2="54"
          y2="31"
          stroke="var(--sd-loader-rock-deep)"
          strokeWidth="1.2"
          opacity="0.45"
        />
        <line
          x1="95"
          y1="22"
          x2="86"
          y2="31"
          stroke="var(--sd-loader-rock-deep)"
          strokeWidth="1.2"
          opacity="0.45"
        />
      </svg>
    </div>
  );
}

/**
 * Borderless translucent loading overlay inspired by Switch Point's floating brand loader.
 * Switches smoothly to the planted heraldic dragon banner when the secret layer is active.
 */
export function BrandLoaderOverlay({
  visible,
  label,
  className,
}: BrandLoaderOverlayProps) {
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);
  const [rendered, setRendered] = useState(visible);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      setLeaving(false);
      return;
    }
    if (!rendered) return;
    setLeaving(true);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setLeaving(false);
    }, LEAVE_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [visible, rendered]);

  if (!rendered) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-heraldic-loader={heraldicThemeEnabled ? 'true' : 'false'}
      className={cn(
        'sd-loader-overlay',
        heraldicThemeEnabled && 'sd-loader-overlay--heraldic',
        leaving ? 'is-leaving' : 'is-visible',
        className
      )}
    >
      <div className="sd-loader-stage">
        <div className="sd-loader-mark" aria-hidden="true">
          <span
            className={cn(
              'sd-loader-halo',
              heraldicThemeEnabled && 'sd-loader-halo--heraldic'
            )}
          />
          {heraldicThemeEnabled ? (
            <PlantedHeraldicBanner bannerHeight={196} animated={visualEffectsEnabled} />
          ) : (
            <StudyDrillEmblem height={124} mode="loader" showEmbers />
          )}
        </div>
        {!heraldicThemeEnabled ? (
          <span className="sd-loader-rail" aria-hidden="true" />
        ) : null}
        {label ? <span className="sd-loader-text">{label}</span> : null}
      </div>
    </div>
  );
}

export interface BrandInlineLoaderProps {
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Inline borderless loading state for async sections using the living-flame emblem
 * or the planted heraldic dragon banner when unlocked.
 */
export function BrandInlineLoader({
  label,
  size = 'md',
  className,
}: BrandInlineLoaderProps) {
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-heraldic-loader={heraldicThemeEnabled ? 'true' : 'false'}
      className={cn(
        'flex flex-col items-center justify-center gap-3.5 text-center',
        size === 'md' ? 'min-h-[320px] py-16' : 'py-10',
        className
      )}
    >
      <div className="sd-loader-mark" aria-hidden="true">
        <span
          className={cn(
            'sd-loader-halo sd-loader-halo--sm',
            heraldicThemeEnabled && 'sd-loader-halo--heraldic'
          )}
        />
        {heraldicThemeEnabled ? (
          <PlantedHeraldicBanner
            bannerHeight={size === 'md' ? 168 : 126}
            animated={visualEffectsEnabled}
          />
        ) : (
          <StudyDrillEmblem height={size === 'md' ? 102 : 76} mode="loader" showEmbers />
        )}
      </div>
      {!heraldicThemeEnabled ? (
        <span className="sd-loader-rail" aria-hidden="true" />
      ) : null}
      {label ? (
        <span className="text-sm font-semibold text-ink-secondary">{label}</span>
      ) : null}
    </div>
  );
}
