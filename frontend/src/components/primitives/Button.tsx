import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/engine/theme';
import { IconArrowRight } from './Icons';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-fg hover:bg-accent/88',
  secondary: 'bg-surface-card text-ink border border-control hover:bg-surface-subtle',
  ghost: 'bg-transparent text-ink-secondary hover:bg-surface-subtle hover:text-ink',
  danger: 'bg-danger/14 text-danger border border-danger/40 hover:bg-danger/22',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-[13px] rounded-[10px] gap-1.5',
  md: 'h-10 px-4 text-sm rounded-[10px] gap-2',
  lg: 'h-12 px-6 text-[15px] rounded-[10px] gap-2.5',
  icon: 'h-10 w-10 rounded-[10px] justify-center',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  leadingIcon,
  trailingIcon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...rest}
    >
      {leadingIcon}
      {children}
      {trailingIcon}
    </button>
  );
}

export interface ActionPillButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: ReactNode;
  tone?: 'accent' | 'surface';
  compact?: boolean;
}

export function ActionPillButton({
  children,
  icon,
  tone = 'accent',
  compact = false,
  className,
  type = 'button',
  ...rest
}: ActionPillButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-[10px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45',
        compact ? 'h-10 px-4 text-sm' : 'h-12 px-6 text-[15px]',
        tone === 'accent'
          ? 'bg-accent text-accent-fg hover:bg-accent/88'
          : 'border border-control bg-surface-card text-ink hover:bg-surface-subtle',
        className
      )}
      {...rest}
    >
      <span className="truncate">{children}</span>
      {icon ?? <IconArrowRight size={compact ? 15 : 17} className="rtl:-scale-x-100" />}
    </button>
  );
}
