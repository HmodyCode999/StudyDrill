import { useEffect, useState, type CSSProperties } from 'react';
import { GoldenDragon, StudyDrillEmblem } from '@/components/brand';
import { playBeaconIgniteSound } from '@/engine/audio';
import { cn } from '@/engine/theme';
import { useUIStore } from '@/stores';

export type BootStage = 'connecting' | 'hydrating' | 'ready' | 'error';

export interface BootSplashProps {
  stage: BootStage;
  durationMs: number;
  leaving?: boolean;
  onSkip?: () => void;
}

export function BootSplash({
  stage: _stage,
  durationMs,
  leaving = false,
  onSkip,
}: BootSplashProps) {
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);

  // Sequential Heraldic Boot Story:
  // 1. Calm canvas -> dragon glides in toward the unlit emblem
  // 2. Dragon breathes fire over the crown -> real fire sound -> top flame ignites
  // 3. Dragon banks down into the left book cover wing -> crest imprints on cover
  // 4. Only AFTER imprint do the refined emblem awakening effects bloom
  const [dragonFireOn, setDragonFireOn] = useState(false);
  const [flameIgnited, setFlameIgnited] = useState(!heraldicThemeEnabled);
  const [crestImprinted, setCrestImprinted] = useState(!heraldicThemeEnabled);
  const [awakened, setAwakened] = useState(!heraldicThemeEnabled);
  const [showSplashDragon, setShowSplashDragon] = useState(heraldicThemeEnabled);
  const [imprintFlash, setImprintFlash] = useState(false);

  useEffect(() => {
    if (!heraldicThemeEnabled || !visualEffectsEnabled) {
      setDragonFireOn(false);
      setFlameIgnited(true);
      setCrestImprinted(true);
      setAwakened(true);
      setShowSplashDragon(false);
      setImprintFlash(false);
      return;
    }

    setDragonFireOn(false);
    setFlameIgnited(false);
    setCrestImprinted(false);
    setAwakened(false);
    setShowSplashDragon(true);
    setImprintFlash(false);

    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => {
      timers.push(window.setTimeout(fn, ms));
    };

    // Beat 2: Dragon reaches crown -> breathes fire with real wildfire ignition audio
    at(540, () => {
      setDragonFireOn(true);
      playBeaconIgniteSound();
    });
    // Crown emerald-gold flame genuinely catches alight
    at(860, () => {
      setFlameIgnited(true);
    });
    // Beat 3: Dragon closes jaws & holds a brief regal hover over the lit flame before diving
    at(1360, () => {
      setDragonFireOn(false);
    });
    // Dragon arcs gracefully down into the left book cover wing -> golden imprint + crest illuminates
    at(2280, () => {
      setImprintFlash(true);
      setCrestImprinted(true);
    });
    // Beat 4: Emblem fully awakens -> refined aura, ripples & subtle rays bloom cleanly
    at(2540, () => {
      setShowSplashDragon(false);
      setImprintFlash(false);
      setAwakened(true);
    });

    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [heraldicThemeEnabled, visualEffectsEnabled]);

  const progressStyle = {
    '--sd-boot-duration': `${Math.max(durationMs, 300)}ms`,
  } as CSSProperties;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="StudyDrill"
      data-splash-awakened={awakened ? 'true' : 'false'}
      onClick={onSkip}
      className={cn(
        'sd-splash',
        heraldicThemeEnabled && 'sd-splash--heraldic',
        awakened && 'is-awakened',
        leaving && 'is-leaving'
      )}
    >
      <div className="sd-splash-grid" aria-hidden="true" />
      <div className="sd-splash-rays" aria-hidden="true" />

      <div className="sd-splash-stage">
        <div className="sd-splash-emblem" aria-hidden="true">
          <span className="sd-splash-aura" />
          <span className="sd-splash-aura-core" />
          <span className="sd-splash-ripple sd-splash-ripple-1" />
          <span className="sd-splash-ripple sd-splash-ripple-2" />
          <span className="sd-splash-ripple sd-splash-ripple-3" />

          <StudyDrillEmblem
            height={238}
            mode="splash"
            variant={heraldicThemeEnabled ? 'heraldic' : 'classic'}
            flameHidden={heraldicThemeEnabled && !flameIgnited}
            crestHidden={heraldicThemeEnabled && !crestImprinted}
            showEmbers={!heraldicThemeEnabled || flameIgnited}
          />

          {/* Golden flash right over the left book cover wing when the dragon merges in */}
          {imprintFlash ? (
            <span className="sd-splash-imprint-flash" aria-hidden="true" />
          ) : null}

          {/* Swooping Golden Dragon lighting the crown flame then diving into the book cover */}
          {heraldicThemeEnabled && showSplashDragon ? (
            <div
              data-testid="boot-splash-dragon"
              dir="ltr"
              className="sd-splash-dragon-flyby pointer-events-none"
            >
              <GoldenDragon
                height={146}
                animated={visualEffectsEnabled}
                initialMotion="fly"
                fireOn={dragonFireOn}
                interactive={false}
              />
            </div>
          ) : null}
        </div>

        <div className="sd-splash-wordmark">
          <h1 dir="ltr" className="sd-splash-name">
            StudyDrill
          </h1>

          <p
            dir="ltr"
            data-testid="boot-splash-motto"
            className={cn(
              'sd-splash-motto font-serif italic',
              heraldicThemeEnabled && 'sd-splash-motto--heraldic',
              flameIgnited && 'is-writing',
              awakened && 'is-lit',
              !visualEffectsEnabled && 'is-static'
            )}
          >
            “We Light the Way”
          </p>

          {!heraldicThemeEnabled ? (
            <div aria-hidden="true" className="sd-splash-beam">
              <span style={progressStyle} className="sd-splash-beam-fill" />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
