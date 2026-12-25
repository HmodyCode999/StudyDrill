import { useCallback, useEffect, useRef, useState } from 'react';
import type { BootStage } from '@/components/layout';
import { useI18nStore } from '@/engine/i18n';
import { lifecycleService, studioService } from '@/services';
import {
  hashToRoute,
  useCatalogStore,
  useSessionStore,
  useUIStore,
} from '@/stores';

const IS_TEST_ENV =
  (import.meta as ImportMeta & { env?: { MODE?: string } }).env?.MODE === 'test';

export const DEFAULT_BOOT_SPLASH_MS = IS_TEST_ENV ? 0 : 2600;
export const DEFAULT_HERALDIC_BOOT_SPLASH_MS = IS_TEST_ENV ? 0 : 4200;

export interface AppBootstrapOptions {
  minSplashMs?: number;
}

export interface AppBootstrapState {
  bootstrap: () => Promise<void>;
  booting: boolean;
  splashLeaving: boolean;
  skipSplash: () => void;
  bootStage: BootStage;
  minSplashMs: number;
}

function waitMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/**
 * Coordinates initial desktop startup across decoupled stores:
 * 1. Wait for PyWebView Bridge API to finish injecting methods (`ping` ready).
 * 2. Verify SQLite WAL DB connection and hydrate CatalogStore + Preferences + SessionStore.
 * 3. Hold the living-flame boot splash on fresh launch (when splashEnabled) with smooth exit.
 */
export function useAppBootstrap(options?: AppBootstrapOptions): AppBootstrapState {
  const initialMinSplashMs = options?.minSplashMs ?? DEFAULT_BOOT_SPLASH_MS;
  const hasExplicitMin = options?.minSplashMs !== undefined;

  const hydrateCatalog = useCatalogStore((s) => s.hydrate);
  const hydrateSessions = useSessionStore((s) => s.hydrateSessions);
  const applyPersistedPreferences = useUIStore((s) => s.applyPersistedPreferences);
  const ensureExpandedSubjects = useUIStore((s) => s.ensureExpandedSubjects);
  const openExternalFile = useUIStore((s) => s.openExternalFile);
  const applyPersistedLocale = useI18nStore((s) => s.applyPersistedLocale);

  const [resolvedSplashMs, setResolvedSplashMs] = useState<number>(initialMinSplashMs);
  const [booting, setBooting] = useState<boolean>(initialMinSplashMs > 0);
  const [splashLeaving, setSplashLeaving] = useState<boolean>(false);
  const [bootStage, setBootStage] = useState<BootStage>('connecting');
  const hydratedDoneRef = useRef(false);
  const leaveTimerRef = useRef<number | null>(null);

  const finishSplash = useCallback((immediate = false) => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (immediate || IS_TEST_ENV) {
      setSplashLeaving(false);
      setBooting(false);
      return;
    }
    setSplashLeaving(true);
    leaveTimerRef.current = window.setTimeout(() => {
      setSplashLeaving(false);
      setBooting(false);
      leaveTimerRef.current = null;
    }, 320);
  }, []);

  const skipSplash = useCallback(() => {
    if (!hydratedDoneRef.current) return;
    finishSplash(false);
  }, [finishSplash]);

  const bootstrap = useCallback(async () => {
    setBootStage('connecting');
    try {
      await lifecycleService.waitForBridgeReady();
    } catch {
      // Fall through so hydrateCatalog records a structured BridgeError for the error stage.
    }

    setBootStage('hydrating');
    const catalogResult = await hydrateCatalog();
    if (catalogResult.ok) {
      if (catalogResult.preferences) {
        applyPersistedPreferences(catalogResult.preferences);
        applyPersistedLocale(catalogResult.preferences);
      }
      if (catalogResult.subjectIds) {
        ensureExpandedSubjects(catalogResult.subjectIds);
      }
      await hydrateSessions();
      try {
        const pending = await studioService.consumePendingExternalFile();
        if (pending?.file) {
          openExternalFile(pending.file);
        }
      } catch {
        // Non-blocking external launch check
      }
      setBootStage('ready');
    } else {
      setBootStage('error');
    }
    hydratedDoneRef.current = true;
  }, [
    hydrateCatalog,
    hydrateSessions,
    applyPersistedPreferences,
    applyPersistedLocale,
    ensureExpandedSubjects,
    openExternalFile,
  ]);

  useEffect(() => {
    let cancelled = false;

    const runInitialBoot = async () => {
      const startedAt = Date.now();
      hydratedDoneRef.current = false;
      if (initialMinSplashMs > 0) {
        setBooting(true);
        setSplashLeaving(false);
      }

      await bootstrap();
      if (cancelled) return;

      const targetMs = hasExplicitMin
        ? initialMinSplashMs
        : IS_TEST_ENV
          ? 0
          : useUIStore.getState().heraldicThemeEnabled
            ? DEFAULT_HERALDIC_BOOT_SPLASH_MS
            : DEFAULT_BOOT_SPLASH_MS;

      setResolvedSplashMs(targetMs);
      const remaining = Math.max(0, targetMs - (Date.now() - startedAt));
      await waitMs(remaining);

      if (!cancelled) {
        finishSplash(targetMs <= 0);
      }
    };

    void runInitialBoot();
    return () => {
      cancelled = true;
      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
      }
    };
  }, [bootstrap, initialMinSplashMs, hasExplicitMin, finishSplash]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = hashToRoute(window.location.hash);
      if (parsed) {
        useUIStore.setState({ route: parsed });
      }
    };
    const onExternalFilePending = () => {
      void studioService
        .consumePendingExternalFile()
        .then((res) => {
          if (res?.file) {
            openExternalFile(res.file);
          }
        })
        .catch(() => {
          // Non-blocking warm IPC file handoff
        });
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('studydrill:external-file-pending', onExternalFilePending);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('studydrill:external-file-pending', onExternalFilePending);
    };
  }, [openExternalFile]);

  return { bootstrap, booting, splashLeaving, skipSplash, bootStage, minSplashMs: resolvedSplashMs };
}
