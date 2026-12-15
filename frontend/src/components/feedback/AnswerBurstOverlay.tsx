import type { CSSProperties } from 'react';
import { cn } from '@/engine/theme';

export interface AnswerBurstOverlayProps {
  /** Incrementing trigger key to replay burst cleanly. */
  triggerKey: number;
  variant?: 'correct' | 'milestone';
  enabled?: boolean;
  className?: string;
}

interface SparkVector {
  x: number;
  y: number;
  size: number;
  color: string;
  delayMs: number;
}

const CORRECT_SPARKS: SparkVector[] = [
  { x: -30, y: -22, size: 6, color: '#10B981', delayMs: 0 },
  { x: 28, y: -24, size: 5, color: '#5EEAD4', delayMs: 25 },
  { x: -38, y: 4, size: 5, color: '#34D399', delayMs: 40 },
  { x: 38, y: 6, size: 6, color: '#10B981', delayMs: 15 },
  { x: -16, y: -34, size: 4, color: '#A7F3D0', delayMs: 35 },
  { x: 14, y: -32, size: 5, color: '#34D399', delayMs: 10 },
  { x: -22, y: 24, size: 4, color: '#5EEAD4', delayMs: 45 },
  { x: 24, y: 22, size: 4, color: '#10B981', delayMs: 30 },
];

const MILESTONE_SPARKS: SparkVector[] = [
  ...CORRECT_SPARKS,
  { x: 0, y: -44, size: 7, color: '#F59E0B', delayMs: 0 },
  { x: -46, y: -12, size: 6, color: '#FBBF24', delayMs: 30 },
  { x: 46, y: -12, size: 6, color: '#FBBF24', delayMs: 20 },
  { x: 0, y: 32, size: 5, color: '#5EEAD4', delayMs: 45 },
];

/**
 * Lightweight GPU-only radial spark burst anchored around a verdict icon or streak badge.
 */
export function AnswerBurstOverlay({
  triggerKey,
  variant = 'correct',
  enabled = true,
  className,
}: AnswerBurstOverlayProps) {
  if (!enabled || triggerKey <= 0) return null;

  const sparks = variant === 'milestone' ? MILESTONE_SPARKS : CORRECT_SPARKS;

  return (
    <span
      key={`${variant}-${triggerKey}`}
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 overflow-visible',
        className
      )}
    >
      {sparks.map((sp, idx) => {
        const style = {
          width: sp.size,
          height: sp.size,
          backgroundColor: sp.color,
          animationDelay: `${sp.delayMs}ms`,
          '--sd-sx': `${sp.x}px`,
          '--sd-sy': `${sp.y}px`,
        } as CSSProperties;
        return <span key={idx} style={style} className="sd-spark-particle" />;
      })}
    </span>
  );
}
