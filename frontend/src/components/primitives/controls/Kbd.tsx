import type { ReactNode } from 'react';
import { cn } from '@/engine/theme';

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      dir="ltr"
      className={cn(
        'inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-[6px] border border-control/70 bg-surface-subtle px-1.5 font-mono text-xs font-medium leading-none text-ink-muted',
        className
      )}
    >
      {children}
    </kbd>
  );
}
