import { useCallback } from 'react';
import { create } from 'zustand';
import { lifecycleService } from '@/services/lifecycleService';
import {
  DEFAULT_LOCALE,
  isRtlLocale,
  translate,
  type Locale,
  type TranslateFn,
  type TranslationKey,
  type TranslationParams,
} from './i18n';

const LOCALE_STORAGE_KEY = 'studydrill.locale';

function applyLocaleToDom(locale: Locale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dir = isRtlLocale(locale) ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
    document.title = translate(locale, 'app.documentTitle');
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore restricted storage contexts
    }
  }
}

function readInitialLocale(): Locale {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved === 'ar' || saved === 'en') return saved;
    } catch {
      // Ignore
    }
  }
  if (typeof document !== 'undefined') {
    const lang = document.documentElement.lang?.toLowerCase();
    if (lang === 'en') return 'en';
    if (lang === 'ar') return 'ar';
  }
  return DEFAULT_LOCALE;
}

export interface I18nState {
  locale: Locale;
  isRTL: boolean;
  setLocale: (locale: Locale, persist?: boolean) => void;
  toggleLocale: () => void;
  applyPersistedLocale: (prefs: Record<string, unknown>) => void;
}

const initialLocale = readInitialLocale();

export const useI18nStore = create<I18nState>((set, get) => ({
  locale: initialLocale,
  isRTL: isRtlLocale(initialLocale),

  setLocale: (locale, persist = true) => {
    applyLocaleToDom(locale);
    set({ locale, isRTL: isRtlLocale(locale) });
    if (persist && lifecycleService.isBridgePresent()) {
      void lifecycleService.setPreference('ui_locale', locale).catch(() => {
        // Non-blocking preference sync
      });
    }
  },

  toggleLocale: () => {
    const next: Locale = get().locale === 'ar' ? 'en' : 'ar';
    get().setLocale(next, true);
  },

  applyPersistedLocale: (prefs) => {
    const raw = prefs.ui_locale;
    if (raw === 'ar' || raw === 'en') {
      applyLocaleToDom(raw);
      set({ locale: raw, isRTL: isRtlLocale(raw) });
    }
  },
}));

export function useI18n(): {
  locale: Locale;
  isRTL: boolean;
  t: TranslateFn;
  setLocale: (locale: Locale, persist?: boolean) => void;
  toggleLocale: () => void;
} {
  const locale = useI18nStore((s) => s.locale);
  const isRTL = useI18nStore((s) => s.isRTL);
  const setLocale = useI18nStore((s) => s.setLocale);
  const toggleLocale = useI18nStore((s) => s.toggleLocale);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(locale, key, params),
    [locale]
  );

  return { locale, isRTL, t, setLocale, toggleLocale };
}
