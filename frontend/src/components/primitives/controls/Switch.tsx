import { cn } from '@/engine/theme';

export interface SwitchProps {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Accessible, RTL-safe tactile toggle switch using logical positioning and GPU transform.
 */
export function Switch({
  id,
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  className,
}: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45',
        checked
          ? 'border-accent bg-accent'
          : 'border-control bg-surface-subtle',
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-[var(--ease-spring)]',
          checked
            ? 'translate-x-5 rtl:-translate-x-5'
            : 'translate-x-0'
        )}
      />
    </button>
  );
}
