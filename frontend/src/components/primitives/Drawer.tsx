import type { ReactNode } from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { IconClose } from './Icons';

export const DrawerRoot = RadixDialog.Root;
export const DrawerTrigger = RadixDialog.Trigger;
export const DrawerClose = RadixDialog.Close;

export interface DrawerContentProps {
  title: string;
  description?: string;
  side?: 'start' | 'end' | 'bottom';
  className?: string;
  children: ReactNode;
}

const SIDE_CLASSES = {
  start:
    'sd-anim-drawer-start inset-y-0 start-0 h-full max-h-[100dvh] w-[min(340px,88vw)] rounded-e-[14px]',
  end: 'sd-anim-drawer-end inset-y-0 end-0 h-full max-h-[100dvh] w-[min(420px,92vw)] rounded-s-[14px]',
  bottom:
    'sd-anim-drawer-bottom inset-x-0 bottom-0 max-h-[85dvh] w-full rounded-t-[14px]',
} as const;

export function DrawerContent({
  title,
  description,
  side = 'start',
  className,
  children,
}: DrawerContentProps) {
  const { t } = useI18n();
  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="sd-anim-fade fixed inset-0 z-[var(--z-modal)] bg-black/60" />
      <RadixDialog.Content
        className={cn(
          'sd-surface-float fixed z-[var(--z-modal)] flex flex-col overflow-hidden focus:outline-none',
          SIDE_CLASSES[side],
          className
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="min-w-0 flex-1 text-start">
            <RadixDialog.Title className="truncate text-base font-semibold text-ink">
              {title}
            </RadixDialog.Title>
            {description ? (
              <RadixDialog.Description className="mt-0.5 truncate text-xs text-ink-secondary">
                {description}
              </RadixDialog.Description>
            ) : (
              <RadixDialog.Description className="sr-only">
                {title}
              </RadixDialog.Description>
            )}
          </div>
          <RadixDialog.Close asChild>
            <button
              type="button"
              aria-label={t('common.closeDrawer')}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-ink-secondary transition-colors hover:bg-surface-card hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <IconClose size={16} />
            </button>
          </RadixDialog.Close>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}
