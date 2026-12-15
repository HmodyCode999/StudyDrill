import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/engine/theme';

export interface DoubleBezelPlateProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  innerClassName?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
  as?: 'div' | 'section' | 'article';
}

const PADDING_MAP = {
  none: 'p-0',
  sm: 'p-3.5',
  md: 'p-5',
  lg: 'p-6 sm:p-7',
} as const;

/**
 * Machined "Double-Bezel" nested surface enclosure:
 * Outer recessed tray (`rounded-[14px] p-1.5`) wrapping a concentric
 * elevated inner core (`rounded-[14px]`) with top specular bevel in dark mode
 * and hairline precision framing in light mode.
 */
export function DoubleBezelPlate({
  children,
  className,
  innerClassName,
  padding = 'md',
  interactive = false,
  as: Tag = 'div',
  ...rest
}: DoubleBezelPlateProps) {
  return (
    <Tag
      className={cn(
        'sd-surface-plate rounded-[14px]',
        PADDING_MAP[padding],
        interactive && 'transition-colors duration-150 hover:border-control',
        className,
        innerClassName
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}
