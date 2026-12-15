import { useCallback } from 'react';
import { useSessionStore, useUIStore, type LaunchDrillParams } from '@/stores';
import type { ActiveSession } from '@/types';

/**
 * UI facade hook that launches a persisted drill session and navigates to SessionView
 * without coupling `useSessionStore` to `useUIStore`.
 */
export function useDrillLauncher() {
  const launchDrillSession = useSessionStore((s) => s.launchDrillSession);
  const navigate = useUIStore((s) => s.navigate);

  return useCallback(
    async (
      params: LaunchDrillParams,
      options?: { navigateAfterLaunch?: boolean }
    ): Promise<ActiveSession | null> => {
      const result = await launchDrillSession(params);
      if (result.ok && result.nextRoute && options?.navigateAfterLaunch !== false) {
        navigate(result.nextRoute);
      }
      return result.session;
    },
    [launchDrillSession, navigate]
  );
}
