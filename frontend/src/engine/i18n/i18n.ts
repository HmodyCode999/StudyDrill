import { arDict, enDict } from './dictionaries';
import { BridgeError } from '@/engine/platform/bridgeClient';
import type { SdtfDiagnostic } from '@/types';

export type Locale = 'ar' | 'en';
export const DEFAULT_LOCALE: Locale = 'ar';
export const RTL_LOCALES = new Set<Locale>(['ar']);

type LeafPaths<T, Prefix extends string = ''> = T extends string
  ? Prefix
  : T extends Record<string, unknown>
    ? {
        [K in keyof T & string]: LeafPaths<
          T[K],
          Prefix extends '' ? K : `${Prefix}.${K}`
        >;
      }[keyof T & string]
    : never;

export type TranslationKey = LeafPaths<typeof arDict>;
export type TranslationParams = Record<string, string | number>;
export type TranslateFn = (key: TranslationKey, params?: TranslationParams) => string;

function flattenDictionary(
  obj: Record<string, unknown>,
  prefix = '',
  out: Record<string, string> = {}
): Record<string, string> {
  for (const [key, val] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (typeof val === 'string') {
      out[nextKey] = val;
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      flattenDictionary(val as Record<string, unknown>, nextKey, out);
    }
  }
  return out;
}

const FLAT_DICTIONARIES: Record<Locale, Record<string, string>> = {
  ar: flattenDictionary(arDict as unknown as Record<string, unknown>),
  en: flattenDictionary(enDict as unknown as Record<string, unknown>),
};

export function isRtlLocale(locale: Locale): boolean {
  return RTL_LOCALES.has(locale);
}

export function isTranslationKey(key: string): key is TranslationKey {
  return key in FLAT_DICTIONARIES.ar;
}

export function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (name in params) {
      return String(params[name]);
    }
    return match;
  });
}

export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: TranslationParams
): string {
  const dict = FLAT_DICTIONARIES[locale] ?? FLAT_DICTIONARIES[DEFAULT_LOCALE];
  const raw = dict[key] ?? FLAT_DICTIONARIES[DEFAULT_LOCALE][key] ?? key;
  return interpolate(raw, params);
}

export function getDictionaryKeys(locale: Locale): string[] {
  return Object.keys(FLAT_DICTIONARIES[locale]).sort();
}

export function getRawDictionary(locale: Locale): Record<string, string> {
  return FLAT_DICTIONARIES[locale];
}

export function formatSdtfDiagnostic(diag: SdtfDiagnostic, t: TranslateFn): string {
  if (diag.messageKey && isTranslationKey(diag.messageKey)) {
    return t(diag.messageKey, diag.params);
  }
  const byCode = `sdtf.diag.${diag.code}`;
  if (!diag.message && isTranslationKey(byCode)) {
    return t(byCode, diag.params);
  }
  return diag.message;
}

export function formatSdtfDiagnosticHint(diag: SdtfDiagnostic, t: TranslateFn): string | null {
  if (diag.hintKey && isTranslationKey(diag.hintKey)) {
    return t(diag.hintKey, diag.params);
  }
  const byCode = `sdtf.hint.${diag.code}`;
  if (isTranslationKey(byCode)) {
    return t(byCode, diag.params);
  }
  return null;
}

export function formatErrorWithI18n(err: unknown, t: TranslateFn, fallbackKey?: TranslationKey): string {
  if (err instanceof BridgeError) {
    if (err.messageKey && isTranslationKey(err.messageKey)) {
      return t(err.messageKey, err.params);
    }
    return `${err.message} (${err.code})`;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (fallbackKey) {
    return t(fallbackKey);
  }
  return String(err);
}
