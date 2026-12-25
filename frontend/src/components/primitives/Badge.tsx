import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/engine/theme';

export type BadgeTone = 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  children: ReactNode;
}

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-subtle text-ink-secondary',
  accent: 'bg-accent/14 text-accent',
  info: 'bg-info/14 text-info',
  success: 'bg-success/14 text-success',
  warning: 'bg-warning/16 text-warning',
  danger: 'bg-danger/14 text-danger',
};

export function Badge({ tone = 'neutral', className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold',
        BADGE_TONES[tone],
        className
      )}
      {...rest}
    >
      {children}
    </span>
  );
}

export interface StatusDotProps {
  tone: 'success' | 'warning' | 'danger' | 'accent' | 'muted';
  pulse?: boolean;
  className?: string;
}

const DOT_CORE: Record<StatusDotProps['tone'], string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  accent: 'bg-accent',
  muted: 'bg-ink-muted',
};

const DOT_RING: Record<StatusDotProps['tone'], string> = {
  success: 'bg-success/35',
  warning: 'bg-warning/35',
  danger: 'bg-danger/35',
  accent: 'bg-accent/35',
  muted: 'bg-ink-muted/25',
};

export function StatusDot({ tone, pulse = false, className }: StatusDotProps) {
  return (
    <span className={cn('relative inline-flex h-2.5 w-2.5 shrink-0 items-center justify-center', className)}>
      {pulse ? (
        <span
          aria-hidden="true"
          className={cn('sd-pulse-ring absolute inset-0 rounded-full', DOT_RING[tone])}
        />
      ) : null}
      <span className={cn('relative h-2 w-2 rounded-full', DOT_CORE[tone])} />
    </span>
  );
}
