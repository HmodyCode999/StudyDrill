import { useEffect } from 'react';
import { useUIStore } from '@/stores';

const IS_TEST_ENV =
  (import.meta as ImportMeta & { env?: { MODE?: string } }).env?.MODE === 'test';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Shows the Switch Point-style borderless translucent brand loader briefly when entering
 * a heavier view (e.g. Organize Content or Mock Exam) so transitions feel crisp and cohesive.
 */
export function useViewEntranceLoader(durationMs = 500, label?: string): void {
  useEffect(() => {
    if (IS_TEST_ENV || durationMs <= 0 || prefersReducedMotion()) return;

    const { showGlobalLoader, hideGlobalLoader } = useUIStore.getState();
    showGlobalLoader(label);

    const timer = window.setTimeout(() => {
      hideGlobalLoader();
    }, durationMs);

    return () => {
      window.clearTimeout(timer);
      hideGlobalLoader();
    };
  }, [durationMs, label]);
}

/**
 * Runs an async operation while keeping the translucent brand loader visible for at least
 * `minMs` milliseconds (e.g. grading a submitted Mock Exam before revealing results).
 */
export async function withMinBrandLoader<T>(
  task: () => Promise<T>,
  options?: { minMs?: number; label?: string }
): Promise<T> {
  const minMs =
    IS_TEST_ENV || prefersReducedMotion() ? 0 : Math.max(0, options?.minMs ?? 600);
  const { showGlobalLoader, hideGlobalLoader } = useUIStore.getState();
  const startedAt = Date.now();

  if (minMs > 0) {
    showGlobalLoader(options?.label);
  }

  try {
    const result = await task();
    if (minMs > 0) {
      const remaining = minMs - (Date.now() - startedAt);
      if (remaining > 16) {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, remaining);
        });
      }
    }
    return result;
  } finally {
    if (minMs > 0) {
      hideGlobalLoader();
    }
  }
}
