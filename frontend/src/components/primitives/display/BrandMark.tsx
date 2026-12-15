import { cn } from '@/engine/theme';

/**
 * StudyDrill canonical brand mark using the high-resolution PNG asset for crisp UI scaling
 * across sidebar, header, and compact slots.
 */
export function BrandMark({
  size = 32,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center select-none',
        className
      )}
    >
      <img
        src="/brand/studydrill-logo.png"
        alt=""
        width={size}
        height={size}
        draggable={false}
        className="h-full w-full object-contain drop-shadow-[0_2px_6px_rgba(16,185,129,0.22)]"
      />
    </span>
  );
}
