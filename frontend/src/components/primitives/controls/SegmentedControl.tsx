import type { ReactNode } from 'react';
import { cn } from '@/engine/theme';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: ReactNode;
}

export interface SegmentedControlProps<T extends string | number> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  fullWidth?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  fullWidth = false,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-[10px] border border-control bg-surface-subtle/50 p-0.5',
        fullWidth && 'flex w-full',
        className
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex h-8 min-w-10 cursor-pointer items-center justify-center rounded-[8px] px-2.5 text-xs font-medium whitespace-nowrap transition-colors sm:text-sm',
              fullWidth && 'flex-1 px-2 text-xs',
              selected
                ? 'bg-accent/16 font-semibold text-ink ring-1 ring-inset ring-accent'
                : 'text-ink-secondary hover:text-ink'
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
