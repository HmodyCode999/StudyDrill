/**
 * View Transitions API coordinator with automatic prefers-reduced-motion compliance
 * and clean synchronous fallback on runtimes without `document.startViewTransition`.
 */

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function runViewTransition(update: () => void): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    update();
    return;
  }

  if (typeof document.startViewTransition !== 'function') {
    update();
    return;
  }

  try {
    document.startViewTransition(() => {
      update();
    });
  } catch {
    update();
  }
}
