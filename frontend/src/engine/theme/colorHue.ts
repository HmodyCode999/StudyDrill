/**
 * Algorithmic Hue derivation utilities for per-subject color calibration
 * and pure, locale-agnostic exam countdown / formatting helpers.
 */

export interface HuePreset {
  labelKey:
    | 'hue.cobalt'
    | 'hue.indigo'
    | 'hue.sky'
    | 'hue.teal'
    | 'hue.emerald'
    | 'hue.amber'
    | 'hue.coral'
    | 'hue.violet';
  hue: number;
  hex: string;
}

export const ACADEMIC_HUE_PRESETS: readonly HuePreset[] = [
  { labelKey: 'hue.emerald', hue: 156, hex: '#10b981' },
  { labelKey: 'hue.teal', hue: 175, hex: '#14b8a6' },
  { labelKey: 'hue.sky', hue: 199, hex: '#0ea5e9' },
  { labelKey: 'hue.cobalt', hue: 214, hex: '#3b82f6' },
  { labelKey: 'hue.indigo', hue: 239, hex: '#6366f1' },
  { labelKey: 'hue.violet', hue: 268, hex: '#8b5cf6' },
  { labelKey: 'hue.amber', hue: 34, hex: '#f59e0b' },
  { labelKey: 'hue.coral', hue: 350, hex: '#f43f5e' },
];

export function hslToHex(hue: number, saturation = 76, lightness = 56): string {
  const h = ((hue % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, saturation)) / 100;
  const l = Math.max(0, Math.min(100, lightness)) / 100;

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (channel: number) =>
    Math.round((channel + m) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToHue(hex: string, fallback = 156): number {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;

  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  if (delta === 0) return fallback;

  let hue = 0;
  if (max === r) {
    hue = ((g - b) / delta) % 6;
  } else if (max === g) {
    hue = (b - r) / delta + 2;
  } else {
    hue = (r - g) / delta + 4;
  }

  return Math.round(((hue * 60) + 360) % 360);
}

export type ExamCountdownMessageKey =
  | 'countdown.passed'
  | 'countdown.today'
  | 'countdown.tomorrow'
  | 'countdown.daysFew'
  | 'countdown.daysMany';

export interface ExamCountdown {
  daysRemaining: number;
  messageKey: ExamCountdownMessageKey;
  params: Record<string, number>;
  tone: 'accent' | 'warning' | 'danger' | 'neutral';
  formattedDate: string;
}

export function computeExamCountdown(examDate: string | null | undefined): ExamCountdown | null {
  if (!examDate || !examDate.trim()) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(examDate.trim());
  if (!match) return null;

  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(target.getTime())) return null;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);

  const formattedDate = `${match[1]}-${match[2]}-${match[3]}`;
  if (diffDays < 0) {
    return {
      daysRemaining: diffDays,
      messageKey: 'countdown.passed',
      params: { days: Math.abs(diffDays) },
      tone: 'neutral',
      formattedDate,
    };
  }
  if (diffDays === 0) {
    return {
      daysRemaining: 0,
      messageKey: 'countdown.today',
      params: { days: 0 },
      tone: 'danger',
      formattedDate,
    };
  }
  if (diffDays === 1) {
    return {
      daysRemaining: 1,
      messageKey: 'countdown.tomorrow',
      params: { days: 1 },
      tone: 'danger',
      formattedDate,
    };
  }
  if (diffDays <= 5) {
    return {
      daysRemaining: diffDays,
      messageKey: 'countdown.daysFew',
      params: { days: diffDays },
      tone: 'warning',
      formattedDate,
    };
  }
  return {
    daysRemaining: diffDays,
    messageKey: 'countdown.daysMany',
    params: { days: diffDays },
    tone: 'accent',
    formattedDate,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeDate(
  iso: string | null | undefined,
  locale: 'ar' | 'en' = 'ar'
): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 16).replace('T', ' ');
  }
}
