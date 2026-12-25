import { useEffect, useState } from 'react';
import { AppShell, BootSplash } from '@/components/layout';
import { useAppBootstrap } from '@/hooks';
import { useUIStore } from '@/stores';

export interface AppProps {
  minSplashMs?: number;
}

const REPLAY_SPLASH_MS = 2600;
const REPLAY_HERALDIC_SPLASH_MS = 4200;
const REPLAY_LEAVE_MS = 320;

export function App({ minSplashMs }: AppProps = {}) {
  const {
    bootstrap,
    booting,
    splashLeaving,
    skipSplash,
    bootStage,
    minSplashMs: resolvedSplashMs,
  } = useAppBootstrap(minSplashMs !== undefined ? { minSplashMs } : undefined);

  const splashReplayNonce = useUIStore((s) => s.splashReplayNonce);
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const replayDurationMs = heraldicThemeEnabled ? REPLAY_HERALDIC_SPLASH_MS : REPLAY_SPLASH_MS;
  const [replayVisible, setReplayVisible] = useState(false);
  const [replayLeaving, setReplayLeaving] = useState(false);

  useEffect(() => {
    if (splashReplayNonce <= 0) return;
    const duration = useUIStore.getState().heraldicThemeEnabled
      ? REPLAY_HERALDIC_SPLASH_MS
      : REPLAY_SPLASH_MS;
    setReplayVisible(true);
    setReplayLeaving(false);

    const leaveTimer = window.setTimeout(() => {
      setReplayLeaving(true);
    }, duration);

    const hideTimer = window.setTimeout(() => {
      setReplayVisible(false);
      setReplayLeaving(false);
    }, duration + REPLAY_LEAVE_MS);

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(hideTimer);
    };
  }, [splashReplayNonce]);

  const handleSkipReplay = () => {
    setReplayLeaving(true);
    window.setTimeout(() => {
      setReplayVisible(false);
      setReplayLeaving(false);
    }, REPLAY_LEAVE_MS);
  };

  if (booting && resolvedSplashMs > 0) {
    return (
      <BootSplash
        stage={bootStage}
        durationMs={resolvedSplashMs}
        leaving={splashLeaving}
        onSkip={skipSplash}
      />
    );
  }

  return (
    <>
      <AppShell onRetryBootstrap={bootstrap} />
      {replayVisible ? (
        <BootSplash
          stage="ready"
          durationMs={replayDurationMs}
          leaving={replayLeaving}
          onSkip={handleSkipReplay}
        />
      ) : null}
    </>
  );
}

export default App;
