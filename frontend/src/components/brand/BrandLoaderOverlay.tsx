import { useEffect, useState } from 'react';
import { cn } from '@/engine/theme';
import { StudyDrillEmblem } from './StudyDrillEmblem';

export interface BrandLoaderOverlayProps {
  visible: boolean;
  label?: string;
  className?: string;
}

const LEAVE_FADE_MS = 180;

/**
 * Borderless translucent loading overlay inspired by Switch Point's floating brand loader.
 * Holds a smooth fade-out transition when dismissed so transitions never snap abruptly.
 */
export function BrandLoaderOverlay({
  visible,
  label,
  className,
}: BrandLoaderOverlayProps) {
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
      className={cn(
        'sd-loader-overlay',
        leaving ? 'is-leaving' : 'is-visible',
        className
      )}
    >
      <div className="sd-loader-stage">
        <div className="sd-loader-mark" aria-hidden="true">
          <span className="sd-loader-halo" />
          <StudyDrillEmblem height={86} mode="loader" showEmbers />
        </div>
        <span className="sd-loader-rail" aria-hidden="true" />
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
 * Inline borderless loading state for async sections using the living-flame emblem.
 */
export function BrandInlineLoader({
  label,
  size = 'md',
  className,
}: BrandInlineLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn(
        'flex flex-col items-center justify-center gap-3.5 text-center',
        size === 'md' ? 'min-h-[320px] py-16' : 'py-10',
        className
      )}
    >
      <div className="sd-loader-mark" aria-hidden="true">
        <span className="sd-loader-halo sd-loader-halo--sm" />
        <StudyDrillEmblem height={size === 'md' ? 76 : 56} mode="loader" showEmbers />
      </div>
      <span className="sd-loader-rail" aria-hidden="true" />
      {label ? (
        <span className="text-xs font-medium text-ink-secondary">{label}</span>
      ) : null}
    </div>
  );
}
