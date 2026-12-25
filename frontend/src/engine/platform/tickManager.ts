/**
 * Single unified requestAnimationFrame loop for timers, subtle kinetic gauges,
 * and countdown displays. Auto-starts on first subscriber and auto-stops on zero
 * subscribers so idle desktop CPU usage remains strictly 0%.
 */

export interface TickFrame {
  /** Monotonic timestamp from requestAnimationFrame (ms). */
  now: number;
  /** Clamped frame delta in ms (capped to prevent jumps after tab suspend). */
  deltaMs: number;
  /** Wall-clock Epoch timestamp in ms for clock/exam countdown sync. */
  epochMs: number;
}

export type TickSubscriber = (frame: TickFrame) => void;

const MAX_DELTA_MS = 250;

interface SubscriberEntry {
  callback: TickSubscriber;
  minIntervalMs: number;
  lastRunNow: number | null;
}

export class TickManager {
  private readonly subscribers = new Map<TickSubscriber, SubscriberEntry>();
  private rafId: number | null = null;
  private lastNow: number | null = null;
  private visibilityBound = false;

  public subscribe(callback: TickSubscriber, minIntervalMs = 0): () => void {
    this.subscribers.set(callback, {
      callback,
      minIntervalMs: Math.max(0, minIntervalMs),
      lastRunNow: null,
    });
    this.ensureRunning();
    return () => {
      this.subscribers.delete(callback);
      if (this.subscribers.size === 0) {
        this.stop();
      }
    };
  }

  public get subscriberCount(): number {
    return this.subscribers.size;
  }

  public get isRunning(): boolean {
    return this.rafId !== null;
  }

  public clear(): void {
    this.subscribers.clear();
    this.stop();
  }

  private ensureRunning(): void {
    if (this.rafId !== null) return;
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return;
    }
    this.bindVisibilityListener();
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    this.lastNow = null;
    this.rafId = window.requestAnimationFrame(this.loop);
  }

  private stop(): void {
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.lastNow = null;
  }

  private readonly loop = (now: number): void => {
    this.rafId = null;
    if (this.subscribers.size === 0) {
      this.lastNow = null;
      return;
    }

    const rawDelta = this.lastNow === null ? 16.67 : Math.max(0, now - this.lastNow);
    const deltaMs = Math.min(rawDelta, MAX_DELTA_MS);
    this.lastNow = now;

    const epochMs = Date.now();
    for (const entry of Array.from(this.subscribers.values())) {
      if (
        entry.minIntervalMs > 0 &&
        entry.lastRunNow !== null &&
        now - entry.lastRunNow < entry.minIntervalMs
      ) {
        continue;
      }
      const subDelta =
        entry.lastRunNow === null ? deltaMs : Math.min(Math.max(0, now - entry.lastRunNow), MAX_DELTA_MS);
      entry.lastRunNow = now;
      try {
        entry.callback({ now, deltaMs: subDelta, epochMs });
      } catch (err) {
        console.error('[TickManager] subscriber error:', err);
      }
    }

    if (this.subscribers.size > 0 && typeof window !== 'undefined') {
      this.rafId = window.requestAnimationFrame(this.loop);
    }
  };

  private bindVisibilityListener(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private readonly handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.stop();
    } else if (this.subscribers.size > 0) {
      this.ensureRunning();
    }
  };
}

export const tickManager = new TickManager();
