import type { ReactNode } from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { IconClose } from './Icons';

export const DialogRoot = RadixDialog.Root;
export const DialogTrigger = RadixDialog.Trigger;
export const DialogClose = RadixDialog.Close;

export interface DialogContentProps {
  title: string;
  description?: string;
  hideTitle?: boolean;
  hideCloseButton?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  bodyClassName?: string;
  footer?: ReactNode;
  children: ReactNode;
}

const SIZE_CLASSES = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
} as const;

export function DialogContent({
  title,
  description,
  hideTitle = false,
  hideCloseButton = false,
  size = 'md',
  className,
  bodyClassName,
  footer,
  children,
}: DialogContentProps) {
  const { t } = useI18n();
  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="sd-anim-fade fixed inset-0 z-[var(--z-modal)] bg-black/60" />
      <RadixDialog.Content
        className={cn(
          'sd-anim-dialog sd-surface-float fixed left-1/2 top-1/2 z-[var(--z-modal)] flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[14px] focus:outline-none',
          SIZE_CLASSES[size],
          className
        )}
      >
        {hideTitle ? (
          <div className="sr-only">
            <RadixDialog.Title>{title}</RadixDialog.Title>
            <RadixDialog.Description>{description ?? title}</RadixDialog.Description>
          </div>
        ) : (
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-hairline px-5 py-4 sm:px-6">
            <div className="min-w-0 flex-1 text-start">
              <RadixDialog.Title className="text-lg font-semibold tracking-tight text-ink">
                {title}
              </RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className="mt-1 text-sm text-ink-secondary">
                  {description}
                </RadixDialog.Description>
              ) : (
                <RadixDialog.Description className="sr-only">
                  {title}
                </RadixDialog.Description>
              )}
            </div>
            {!hideCloseButton ? (
              <RadixDialog.Close asChild>
                <button
                  type="button"
                  aria-label={t('common.closeDialog')}
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-ink-secondary transition-colors hover:bg-surface-card hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <IconClose size={16} />
                </button>
              </RadixDialog.Close>
            ) : null}
          </div>
        )}

        <div className={cn('min-h-0 flex-1 overflow-y-auto p-5 sm:p-6', bodyClassName)}>
          {children}
        </div>

        {footer ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-hairline bg-surface-float px-5 py-3.5 sm:px-6">
            {footer}
          </div>
        ) : null}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}
