import type { ReactNode } from 'react';
import { cn } from '@/engine/theme';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-[10px] bg-surface-subtle/90',
        className
      )}
    />
  );
}

export function WorkstationSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8" aria-busy="true">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2.5">
          <Skeleton className="h-4 w-32 rounded-full" />
          <Skeleton className="h-9 w-72" />
        </div>
        <Skeleton className="h-12 w-44 rounded-[10px]" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <Skeleton className="h-44 rounded-[14px] md:col-span-7" />
        <Skeleton className="h-44 rounded-[14px] md:col-span-5" />
        <Skeleton className="h-36 rounded-[14px] md:col-span-4" />
        <Skeleton className="h-36 rounded-[14px] md:col-span-4" />
        <Skeleton className="h-36 rounded-[14px] md:col-span-4" />
      </div>
    </div>
  );
}

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-[14px] border border-hairline px-6 py-14 text-center',
        className
      )}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-accent/14 text-accent">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-secondary">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
