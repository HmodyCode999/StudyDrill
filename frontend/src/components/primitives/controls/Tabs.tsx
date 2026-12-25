import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  alertCount?: number;
}

export interface TabsProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  className?: string;
}

export function Tabs<T extends string>({ items, value, onChange, ariaLabel, className }: TabsProps<T>) {
  const { isRTL } = useI18n();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = items.findIndex((item) => item.id === value);
    let next = current;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const forward = (event.key === 'ArrowRight') !== isRTL;
      next = (current + (forward ? 1 : -1) + items.length) % items.length;
    } else return;

    event.preventDefault();
    const target = items[next];
    if (!target) return;
    onChange(target.id);
    refs.current[target.id]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn('flex gap-1 overflow-x-auto overflow-y-hidden border-b border-hairline', className)}
    >
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[item.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={cn(
              'relative inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap px-3.5 text-sm transition-colors',
              selected
                ? 'font-bold text-ink after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent'
                : 'font-medium text-ink-secondary hover:text-ink'
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.alertCount && item.alertCount > 0 ? (
              <span
                aria-label={`${item.alertCount}`}
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold tabular-nums text-white"
              >
                {item.alertCount}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
