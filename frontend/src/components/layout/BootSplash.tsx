import type { CSSProperties } from 'react';
import { StudyDrillEmblem } from '@/components/brand';
import { cn } from '@/engine/theme';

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
  const progressStyle = {
    '--sd-boot-duration': `${Math.max(durationMs, 300)}ms`,
  } as CSSProperties;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="StudyDrill"
      onClick={onSkip}
      className={cn('sd-splash', leaving && 'is-leaving')}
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
          <StudyDrillEmblem height={238} mode="splash" showEmbers />
        </div>

        <div className="sd-splash-wordmark">
          <h1 dir="ltr" className="sd-splash-name">
            StudyDrill
          </h1>

          <div aria-hidden="true" className="sd-splash-beam">
            <span style={progressStyle} className="sd-splash-beam-fill" />
          </div>
        </div>
      </div>
    </div>
  );
}
