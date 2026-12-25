import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  playBeaconExtinguishSound,
  playBeaconIgniteSound,
  playDragonFireBreathSound,
  playDragonRoarSound,
} from '@/engine/audio';
import { cn } from '@/engine/theme';
import { useUIStore } from '@/stores';
import { StudyDrillEmblem } from '../StudyDrillEmblem';
import { StudyDrillFlame } from '../StudyDrillFlame';
import { DragonBanner } from './DragonBanner';
import { FlameCastle, type CastleFlameState } from './FlameCastle';
import { GoldenDragon } from './GoldenDragon';
import { RedKeepCastle } from './RedKeepCastle';

const CREATOR_URL = 'https://hmody.pages.dev/';
const RELEASES_URL = 'https://github.com/HmodyCode999/StudyDrill/releases';

type DragSource = 'emblem' | 'beacon';
type DragonPhase = 'hidden' | 'entering' | 'soaring' | 'exiting';

interface ActiveDrag {
  source: DragSource;
  x: number;
  y: number;
}

export interface CitadelFooterSceneProps {
  appVersion: string;
  animated?: boolean;
}

function isPointInsideRect(
  x: number,
  y: number,
  rect: DOMRect | undefined,
  paddingPx: number
): boolean {
  if (!rect) return false;
  return (
    x >= rect.left - paddingPx &&
    x <= rect.right + paddingPx &&
    y >= rect.top - paddingPx &&
    y <= rect.bottom + paddingPx
  );
}

/**
 * Unified Help & Guide footer and interactive coastal scene:
 * - Upper section preserves the classic StudyDrill emblem, motto, and credits.
 * - Lower stage rests flush on the bottom status bar with the Red Keep on the
 *   far left and the Hightower beacon + behind-tower banner on the far right.
 * - Dragging the flame from the StudyDrill emblem onto the unlit beacon lights
 *   the tower, raises the banners, then launches the Golden Dragon to roar and
 *   scorch the Red Keep in dragonfire. Dragging the flame back from the beacon
 *   onto the StudyDrill emblem reverses the ritual cleanly.
 */
export function CitadelFooterScene({
  appVersion,
  animated = true,
}: CitadelFooterSceneProps) {
  const uid = useId().replace(/:/g, '');
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const setHeraldicThemeEnabled = useUIStore((s) => s.setHeraldicThemeEnabled);

  const [drag, setDrag] = useState<ActiveDrag | null>(null);
  const [ignitionBurst, setIgnitionBurst] = useState(false);
  const [dragonPhase, setDragonPhase] = useState<DragonPhase>(() =>
    heraldicThemeEnabled ? 'soaring' : 'hidden'
  );
  const [dragonAttackFire, setDragonAttackFire] = useState(false);
  const [redKeepBurning, setRedKeepBurning] = useState(() => heraldicThemeEnabled);

  const emblemDropRef = useRef<HTMLDivElement | null>(null);
  const beaconDropRef = useRef<HTMLDivElement | null>(null);
  const orbRef = useRef<HTMLDivElement | null>(null);
  const dragPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const timersRef = useRef<number[]>([]);
  const ritualActiveRef = useRef(false);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  // Sync visual state if preference hydrates externally (skip while ritual timers run)
  useEffect(() => {
    if (ritualActiveRef.current) return;
    if (heraldicThemeEnabled && dragonPhase === 'hidden') {
      setDragonPhase('soaring');
      setRedKeepBurning(true);
    } else if (!heraldicThemeEnabled && dragonPhase === 'soaring') {
      setDragonPhase('hidden');
      setDragonAttackFire(false);
      setRedKeepBurning(false);
    }
  }, [heraldicThemeEnabled, dragonPhase]);

  const triggerIgniteRitual = useCallback(() => {
    clearTimers();
    ritualActiveRef.current = true;
    playBeaconIgniteSound();
    setIgnitionBurst(true);
    setDragonAttackFire(false);
    setRedKeepBurning(false);
    setHeraldicThemeEnabled(true, true);

    // 1. Settle initial lighthouse blaze overshoot while banners rise from below
    scheduleTimer(() => {
      setIgnitionBurst(false);
    }, 680);

    // 2. After banners finish rising, launch Golden Dragon from behind tower with roar
    scheduleTimer(() => {
      setDragonPhase('entering');
      playDragonRoarSound();
    }, 920);

    // 3. Dragon reaches attack hover facing the Red Keep -> unleashes dragonfire breath
    scheduleTimer(() => {
      setDragonPhase('soaring');
      setDragonAttackFire(true);
      playDragonFireBreathSound();
    }, 2200);

    // 4. Red Keep catches fire as dragonfire washes over its battlements
    scheduleTimer(() => {
      setRedKeepBurning(true);
    }, 2500);

    // 5. Dragon finishes initial barrage; Red Keep continues burning steadily
    scheduleTimer(() => {
      setDragonAttackFire(false);
      ritualActiveRef.current = false;
    }, 4250);
  }, [clearTimers, scheduleTimer, setHeraldicThemeEnabled]);

  const triggerExtinguishRitual = useCallback(() => {
    clearTimers();
    ritualActiveRef.current = true;
    playBeaconExtinguishSound();
    setIgnitionBurst(false);
    setDragonAttackFire(false);
    setRedKeepBurning(false);
    setHeraldicThemeEnabled(false, true);

    setDragonPhase((prev) => (prev === 'hidden' ? 'hidden' : 'exiting'));
    scheduleTimer(() => {
      setDragonPhase('hidden');
      ritualActiveRef.current = false;
    }, 1500);
  }, [clearTimers, scheduleTimer, setHeraldicThemeEnabled]);

  // Window pointer tracking while dragging the living flame (direct DOM transform for 0 re-renders)
  useEffect(() => {
    if (!drag) return;

    const targetRef = drag.source === 'emblem' ? beaconDropRef : emblemDropRef;

    const handlePointerMove = (event: PointerEvent) => {
      const x = Number.isFinite(event.clientX) ? event.clientX : dragPosRef.current.x;
      const y = Number.isFinite(event.clientY) ? event.clientY : dragPosRef.current.y;
      dragPosRef.current = { x, y };
      if (orbRef.current) {
        orbRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -62%)`;
      }
    };

    const handlePointerUp = (event: PointerEvent) => {
      const rect = targetRef.current?.getBoundingClientRect();
      const x = Number.isFinite(event.clientX) ? event.clientX : dragPosRef.current.x;
      const y = Number.isFinite(event.clientY) ? event.clientY : dragPosRef.current.y;
      const droppedOnTarget = isPointInsideRect(x, y, rect, 40);
      const source = drag.source;
      setDrag(null);

      if (droppedOnTarget) {
        if (source === 'emblem' && !heraldicThemeEnabled) {
          triggerIgniteRitual();
        } else if (source === 'beacon' && heraldicThemeEnabled) {
          triggerExtinguishRitual();
        }
      }
    };

    const handlePointerCancel = () => {
      setDrag(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [drag?.source, heraldicThemeEnabled, triggerIgniteRitual, triggerExtinguishRitual]);

  const startFlameDrag = (source: DragSource) => (event: React.PointerEvent) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (source === 'emblem' && heraldicThemeEnabled) return;
    if (source === 'beacon' && !heraldicThemeEnabled) return;
    event.preventDefault();
    event.stopPropagation();
    dragPosRef.current = { x: event.clientX, y: event.clientY };
    setDrag({
      source,
      x: event.clientX,
      y: event.clientY,
    });
  };

  const handleDragonManualClick = () => {
    if (dragonPhase !== 'soaring') return;
    playDragonRoarSound();
  };

  // Single living flame state: lives either on StudyDrill emblem OR on the lighthouse brazier
  const emblemFlameHidden = heraldicThemeEnabled || drag?.source === 'emblem';
  const castleFlameState: CastleFlameState =
    drag?.source === 'beacon'
      ? 'off'
      : !heraldicThemeEnabled
        ? 'off'
        : ignitionBurst
          ? 'high'
          : 'normal';

  const showDragon = dragonPhase !== 'hidden';

  const shoreGrad = `sd-shore-${uid}`;
  const hillGrad = `sd-hill-${uid}`;
  const hillShadeGrad = `sd-hill-shade-${uid}`;

  return (
    <footer
      data-testid="help-citadel-footer"
      data-heraldic-lit={heraldicThemeEnabled ? 'true' : 'false'}
      className="sd-citadel-stage relative mt-auto flex w-full flex-col items-center overflow-x-clip select-none"
    >
      {/* Upper Classic Section: StudyDrill Emblem + Motto + Plain Credits */}
      <div className="relative z-20 flex flex-col items-center gap-3 pt-4 pb-2 text-center">
        <div
          ref={emblemDropRef}
          data-testid="emblem-flame-dropzone"
          className="group relative flex flex-col items-center gap-3 px-8 py-3"
        >
          {/* Subtle Hightower Emerald & Dragon-Gold Halo */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
            style={{
              background:
                'radial-gradient(circle at 50% 38%, rgba(212, 175, 55, 0.22) 0%, rgba(16, 185, 129, 0.22) 48%, transparent 74%)',
            }}
          />

          <div className="relative transition-transform duration-500 ease-out group-hover:-translate-y-0.5 group-hover:scale-[1.03]">
            <StudyDrillEmblem
              height={116}
              mode="flame"
              variant={heraldicThemeEnabled ? 'heraldic' : 'classic'}
              flameHidden={emblemFlameHidden}
              showEmbers={!emblemFlameHidden}
            />

            {/* Interactive grab handle positioned above the emblem's top flame (z-30) */}
            {!heraldicThemeEnabled ? (
              <div
                data-testid="emblem-flame-handle"
                onPointerDown={startFlameDrag('emblem')}
                className="sd-flame-grab-zone absolute -top-2 left-1/2 z-30 h-14 w-14 -translate-x-1/2 cursor-grab rounded-full active:cursor-grabbing"
              />
            ) : null}
          </div>

          <p
            dir="ltr"
            className={cn(
              'relative font-serif text-sm italic tracking-[0.22em] transition-all duration-500',
              heraldicThemeEnabled
                ? 'text-[#D4AF37] drop-shadow-[0_0_12px_rgba(212,175,55,0.42)]'
                : 'text-ink-muted group-hover:text-[#D4AF37] group-hover:drop-shadow-[0_0_12px_rgba(212,175,55,0.45)]'
            )}
          >
            “We Light the Way”
          </p>
        </div>

        <p
          dir="ltr"
          className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-ink-muted"
        >
          <span>
            Crafted by{' '}
            <a
              href={CREATOR_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-ink-secondary transition-colors duration-200 hover:text-[#D4AF37] focus-visible:outline-2 focus-visible:outline-accent"
            >
              Hmody Code
            </a>
          </span>
          <span aria-hidden="true" className="opacity-45">
            ·
          </span>
          <a
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-ink-secondary tabular-nums transition-colors duration-200 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
          >
            v{appVersion}
          </a>
        </p>
      </div>

      {/* Lower Grounded Architectural Stage (isolated GPU paint/layout containment for 60fps scrolling) */}
      <div className="sd-citadel-landscape relative mt-2 w-full overflow-hidden pt-10 [contain:layout_paint_style]">
        {/* Responsive Architectural Composition (LTR locked: Red Keep on hill LEFT, Dragon MID-LEFT, Flat-Platform Lighthouse RIGHT) */}
        <div
          dir="ltr"
          className="relative z-10 mx-auto flex w-full max-w-[1120px] items-end justify-between gap-2 px-3 sm:px-6 lg:px-8"
        >
          {/* Far Left: The Red Keep elevated solidly on its own sculpted rocky hill (Aegon's High Hill) */}
          <div
            data-testid="citadel-red-keep"
            className="relative z-10 flex shrink-0 flex-col items-center"
          >
            {/* Dynamic Red Keep fire glow — strictly tied to redKeepBurning state */}
            <span
              aria-hidden="true"
              className={cn(
                'sd-rk-bound-glow pointer-events-none absolute -top-6 left-1/2 z-0 h-[130%] w-[145%] -translate-x-1/2 rounded-full transition-opacity duration-700',
                redKeepBurning ? 'opacity-100' : 'opacity-0'
              )}
            />

            {/* Red Keep flush-bottom SVG seated directly atop its hill (-mb-px eliminates subpixel seam) */}
            <RedKeepCastle
              height={162}
              burning={redKeepBurning}
              animated={animated}
              className="relative z-10 -mb-[2px] h-[clamp(92px,14.5vw,162px)] w-auto"
            />

            {/* Dedicated sculpted rocky hill lifting the Red Keep above the ground shore */}
            <svg
              aria-hidden="true"
              focusable="false"
              viewBox="0 0 360 44"
              preserveAspectRatio="none"
              className="relative z-10 block h-[clamp(22px,3.2vw,36px)] w-[124%] max-w-none"
            >
              <defs>
                <linearGradient id={hillGrad} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--sd-hill-top)" />
                  <stop offset="100%" stopColor="var(--sd-hill-bot)" />
                </linearGradient>
                <linearGradient id={hillShadeGrad} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="var(--sd-crag-facet-light)" stopOpacity="0.28" />
                  <stop offset="55%" stopColor="var(--sd-crag-facet-dark)" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="var(--sd-crag-facet-dark)" stopOpacity="0.34" />
                </linearGradient>
              </defs>
              {/* Flat-crested Aegon's High Hill matching Red Keep's flat rock base */}
              <path
                d="M0 44 C32 36 52 14 78 2 L282 2 C308 14 328 36 360 44 Z"
                fill={`url(#${hillGrad})`}
              />
              <path
                d="M0 44 C32 36 52 14 78 2 L282 2 C308 14 328 36 360 44 Z"
                fill={`url(#${hillShadeGrad})`}
              />
              {/* Crisp cliff rim along the hill crest */}
              <path
                d="M12 41 C40 32 58 14 78 2 L282 2 C302 14 320 32 348 41"
                fill="none"
                stroke="var(--sd-crag-rim)"
                strokeWidth="1.4"
                opacity="0.7"
              />
            </svg>
          </div>

          {/* Middle Sky: Soaring Golden Dragon facing LEFT toward the Red Keep */}
          {showDragon ? (
            <div
              data-testid="citadel-golden-dragon"
              data-phase={dragonPhase}
              onClick={handleDragonManualClick}
              className={cn(
                'sd-citadel-dragon-actor pointer-events-auto absolute top-0 left-[22%] z-20 sm:left-[26%] md:left-[28%]',
                dragonPhase === 'entering' && 'is-entering',
                dragonPhase === 'soaring' && 'is-soaring',
                dragonPhase === 'exiting' && 'is-exiting'
              )}
            >
              <GoldenDragon
                height={152}
                animated={animated}
                initialMotion="fly"
                fireOn={dragonAttackFire}
                interactive={dragonPhase === 'soaring'}
                className="h-[clamp(86px,13.5vw,152px)] w-auto"
              />
            </div>
          ) : null}

          {/* Far Right: Behind-Tower Dragon Banner + Flat-Platform Beacon Lighthouse */}
          <div className="relative flex shrink-0 items-end">
            {/* Vertical Dragon Banner tucked behind the lighthouse, rising cleanly from the flat terrace */}
            <div
              data-testid="citadel-dragon-banner"
              data-raised={heraldicThemeEnabled ? 'true' : 'false'}
              className={cn(
                'sd-citadel-banner-slot relative z-0 -me-7 mb-[-4px] sm:-me-9',
                heraldicThemeEnabled ? 'is-raised' : 'is-lowered'
              )}
            >
              <DragonBanner
                height={140}
                animated={animated && heraldicThemeEnabled}
                initialWind="breeze"
                interactive={heraldicThemeEnabled}
                className="h-[clamp(82px,12.5vw,140px)] w-auto"
              />
            </div>

            {/* Flat-Platform Beacon Lighthouse seated directly onto the flat stone ground */}
            <div
              ref={beaconDropRef}
              data-testid="citadel-flame-castle"
              className="relative z-10 -mb-[2px]"
            >
              {/* Dynamic Lighthouse beacon glow — strictly tied to castleFlameState !== 'off' */}
              <span
                aria-hidden="true"
                className={cn(
                  'sd-beacon-bound-glow pointer-events-none absolute -top-10 left-1/2 z-0 h-[82%] w-[160%] -translate-x-1/2 rounded-full transition-opacity duration-500',
                  castleFlameState !== 'off' ? 'opacity-100' : 'opacity-0'
                )}
              />

              <FlameCastle
                height={208}
                animated={animated}
                flameState={castleFlameState}
                interactive={heraldicThemeEnabled}
                className="relative z-10 h-[clamp(124px,18vw,208px)] w-auto"
              />

              {/* Interactive grab handle ABOVE FlameCastle (z-30) to drag fire back to StudyDrill emblem */}
              {heraldicThemeEnabled ? (
                <div
                  data-testid="beacon-flame-handle"
                  onPointerDown={startFlameDrag('beacon')}
                  className="sd-flame-grab-zone absolute top-[2%] left-1/2 z-30 h-20 w-20 -translate-x-1/2 cursor-grab rounded-full active:cursor-grabbing"
                />
              ) : null}
            </div>
          </div>
        </div>

        {/* Clean Level Architectural Ground Terrace (flush edge-to-edge on top of app-bottom-statusbar) */}
        <div className="sd-citadel-terrain pointer-events-none relative z-20 w-full">
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 1200 26"
            preserveAspectRatio="none"
            className="block h-[18px] w-full sm:h-[22px]"
          >
            <defs>
              <linearGradient id={shoreGrad} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--sd-crag-near-top)" />
                <stop offset="100%" stopColor="var(--sd-crag-near-bot)" />
              </linearGradient>
            </defs>
            {/* Clean level stone ground bar with top coping bevel */}
            <rect x="0" y="2" width="1200" height="24" fill={`url(#${shoreGrad})`} />
            <line
              x1="0"
              y1="2"
              x2="1200"
              y2="2"
              stroke="var(--sd-crag-rim)"
              strokeWidth="1.6"
              opacity="0.72"
            />
            <line
              x1="0"
              y1="6"
              x2="1200"
              y2="6"
              stroke="var(--sd-crag-facet-dark)"
              strokeWidth="1"
              opacity="0.35"
            />
          </svg>
        </div>
      </div>

      {/* Floating Living Flame Orb following pointer during drag */}
      {drag ? (
        <div
          ref={orbRef}
          data-testid="dragged-flame-orb"
          aria-hidden="true"
          className="sd-dragged-flame-orb pointer-events-none fixed top-0 left-0 z-[var(--z-toast)]"
          style={{
            transform: `translate3d(${drag.x}px, ${drag.y}px, 0) translate(-50%, -62%)`,
          }}
        >
          <span className="sd-dragged-flame-aura" />
          <StudyDrillFlame tier={4} height={46} live showEmbers />
        </div>
      ) : null}
    </footer>
  );
}
