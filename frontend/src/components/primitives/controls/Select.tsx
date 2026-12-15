import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import * as RadixPopover from '@radix-ui/react-popover';
import { cn } from '@/engine/theme';
import { BidiText } from '../display';
import { IconCaretDown, IconCheck } from '../Icons';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  badge?: string;
  description?: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string = string> {
  id?: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  placeholder?: string;
  ariaLabel?: string;
  title?: string;
  size?: 'sm' | 'md' | 'lg';
  align?: 'start' | 'center' | 'end';
  disabled?: boolean;
  className?: string;
  contentClassName?: string;
}

const SIZE_CLASSES = {
  sm: 'h-8 rounded-[9px] px-2.5 text-xs',
  md: 'h-10 rounded-[10px] px-3 text-sm',
  lg: 'h-11 rounded-[10px] px-3.5 text-sm',
} as const;

export function Select<T extends string = string>({
  id,
  value,
  onChange,
  options,
  placeholder = '',
  ariaLabel,
  title,
  size = 'md',
  align = 'start',
  disabled = false,
  className,
  contentClassName,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listboxId = useId();
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value]
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  useEffect(() => {
    if (open) {
      const initial = selectedIndex >= 0 ? selectedIndex : options.findIndex((o) => !o.disabled);
      setActiveIndex(initial);
      window.setTimeout(() => {
        if (initial >= 0) {
          optionRefs.current[initial]?.focus();
        }
      }, 10);
    }
  }, [open, selectedIndex, options]);

  const moveFocus = (direction: 1 | -1) => {
    if (options.length === 0) return;
    let cursor = activeIndex;
    for (let step = 0; step < options.length; step += 1) {
      cursor = (cursor + direction + options.length) % options.length;
      if (!options[cursor]?.disabled) {
        setActiveIndex(cursor);
        optionRefs.current[cursor]?.focus();
        return;
      }
    }
  };

  const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) {
        setActiveIndex(first);
        optionRefs.current[first]?.focus();
      }
    } else if (event.key === 'End') {
      event.preventDefault();
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i]?.disabled) {
          setActiveIndex(i);
          optionRefs.current[i]?.focus();
          break;
        }
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  };

  const handleSelect = (opt: SelectOption<T>) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
  };

  return (
    <RadixPopover.Root modal={false} open={open} onOpenChange={(next) => !disabled && setOpen(next)}>
      <RadixPopover.Trigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-haspopup="listbox"
          aria-label={ariaLabel}
          title={title}
          disabled={disabled}
          className={cn(
            'inline-flex max-w-full cursor-pointer items-center justify-between gap-2.5 border border-control bg-surface-card text-start font-medium text-ink transition-colors hover:border-accent/60 hover:bg-surface-subtle/60 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-55',
            open && 'border-accent ring-2 ring-accent/20',
            SIZE_CLASSES[size],
            className
          )}
        >
          <span className="flex min-w-0 flex-1 items-center gap-2 truncate">
            {selectedOption ? (
              <>
                <BidiText as="span" className="truncate">
                  {selectedOption.label}
                </BidiText>
                {selectedOption.badge ? (
                  <bdi
                    dir="ltr"
                    className="shrink-0 rounded-[6px] bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted"
                  >
                    {selectedOption.badge}
                  </bdi>
                ) : null}
              </>
            ) : (
              <span className="truncate text-ink-muted">{placeholder}</span>
            )}
          </span>
          <IconCaretDown
            size={size === 'sm' ? 13 : 15}
            className={cn(
              'shrink-0 text-ink-muted transition-transform duration-150',
              open && 'rotate-180 text-accent'
            )}
          />
        </button>
      </RadixPopover.Trigger>

      <RadixPopover.Portal>
        <RadixPopover.Content
          align={align}
          side="bottom"
          sideOffset={6}
          collisionPadding={12}
          className={cn(
            'sd-anim-popover sd-surface-float pointer-events-auto z-[var(--z-toast)] min-w-[max(12rem,var(--radix-popover-trigger-width))] max-w-[min(92vw,380px)] overflow-hidden rounded-[12px] p-1.5 text-start text-ink focus:outline-none',
            contentClassName
          )}
        >
          <div
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            onKeyDown={handleListKeyDown}
            onWheel={(e) => e.stopPropagation()}
            className="max-h-[260px] space-y-0.5 overflow-y-auto"
          >
            {options.map((opt, idx) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={opt.disabled}
                  onClick={() => handleSelect(opt)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-[8px] px-2.5 py-2 text-start text-sm transition-colors focus-visible:bg-surface-subtle focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45',
                    selected
                      ? 'bg-accent/14 font-semibold text-ink'
                      : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <BidiText as="span" className="truncate">
                        {opt.label}
                      </BidiText>
                      {opt.badge ? (
                        <bdi
                          dir="ltr"
                          className="shrink-0 rounded-[6px] bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-normal text-ink-muted"
                        >
                          {opt.badge}
                        </bdi>
                      ) : null}
                    </span>
                    {opt.description ? (
                      <BidiText as="span" className="mt-0.5 block truncate text-xs font-normal text-ink-muted">
                        {opt.description}
                      </BidiText>
                    ) : null}
                  </span>
                  {selected ? <IconCheck size={15} className="shrink-0 text-accent" /> : null}
                </button>
              );
            })}
          </div>
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
