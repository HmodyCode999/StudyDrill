import { useCallback } from 'react';
import { useSessionStore, useUIStore, type LaunchDrillParams } from '@/stores';
import type { ActiveSession } from '@/types';
import { withMinBrandLoader } from './useViewEntranceLoader';

/**
 * UI facade hook that launches a persisted drill session and navigates to SessionView
 * without coupling `useSessionStore` to `useUIStore`. Displays the brand loader cleanly
 * during interactive launches so views never flash stale intermediate states.
 */
export function useDrillLauncher() {
  const launchDrillSession = useSessionStore((s) => s.launchDrillSession);
  const navigate = useUIStore((s) => s.navigate);

  return useCallback(
    async (
      params: LaunchDrillParams,
      options?: { navigateAfterLaunch?: boolean }
    ): Promise<ActiveSession | null> => {
      const shouldNavigate = options?.navigateAfterLaunch !== false;
      const run = async () => {
        const result = await launchDrillSession(params);
        if (result.ok && result.nextRoute && shouldNavigate) {
          navigate(result.nextRoute);
        }
        return result.session;
      };

      if (!shouldNavigate) {
        return run();
      }

      return withMinBrandLoader(run, { minMs: 420 });
    },
    [launchDrillSession, navigate]
  );
}
