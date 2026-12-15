import { useRef, useState, type KeyboardEvent } from 'react';
import {
  Button,
  IconCheck,
  IconMoon,
  IconPalette,
  IconSun,
  IconTranslate,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from '@/components/primitives';
import { useI18n, type Locale } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { useUIStore, type ThemeMode } from '@/stores';

const THEME_ORDER: readonly ThemeMode[] = ['dark', 'light', 'paper'];

const THEME_ICON = {
  dark: IconMoon,
  light: IconSun,
  paper: IconPalette,
} as const;

const THEME_LABEL_KEY = {
  dark: 'theme.dark',
  light: 'theme.light',
  paper: 'theme.paper',
} as const;

export function ThemeMenu() {
  const { t } = useI18n();
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const CurrentIcon = THEME_ICON[theme];

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = THEME_ORDER.indexOf(theme);
    if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(event.key)) return;
    const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
    const next = (current + (forward ? 1 : -1) + THEME_ORDER.length) % THEME_ORDER.length;
    event.preventDefault();
    const target = THEME_ORDER[next];
    if (!target) return;
    setTheme(target, true);
    refs.current[target]?.focus();
  };

  return (
    <PopoverRoot>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('theme.menuAria')}>
          <CurrentIcon size={18} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-52 p-1.5">
        <div
          role="radiogroup"
          aria-label={t('theme.menuAria')}
          onKeyDown={onKeyDown}
          className="space-y-0.5"
        >
          {THEME_ORDER.map((mode) => {
            const Icon = THEME_ICON[mode];
            const selected = mode === theme;
            return (
              <button
                key={mode}
                ref={(el) => {
                  refs.current[mode] = el;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTheme(mode, true)}
                className={cn(
                  'flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-start text-sm transition-colors',
                  selected
                    ? 'bg-accent/14 font-semibold text-ink'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                )}
              >
                <Icon size={17} className={selected ? 'text-accent' : 'text-ink-muted'} />
                <span className="flex-1">{t(THEME_LABEL_KEY[mode])}</span>
                {selected ? <IconCheck size={16} className="text-accent" /> : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </PopoverRoot>
  );
}

const LOCALE_ORDER: readonly Locale[] = ['ar', 'en'];

const LOCALE_LABEL_KEY = {
  ar: 'language.ar',
  en: 'language.en',
} as const;

const LOCALE_BADGE = {
  ar: 'AR',
  en: 'EN',
} as const;

export function LanguageMenu() {
  const { t, locale, setLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = LOCALE_ORDER.indexOf(locale);
    if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(event.key)) return;
    const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
    const next = (current + (forward ? 1 : -1) + LOCALE_ORDER.length) % LOCALE_ORDER.length;
    event.preventDefault();
    const target = LOCALE_ORDER[next];
    if (!target) return;
    setLocale(target, true);
    refs.current[target]?.focus();
  };

  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('language.menuAria')}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] px-2.5 text-sm font-semibold text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          <IconTranslate size={17} className="text-ink-muted" />
          <span className="font-mono text-xs">{LOCALE_BADGE[locale]}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-52 p-1.5">
        <div
          role="radiogroup"
          aria-label={t('language.menuAria')}
          onKeyDown={onKeyDown}
          className="space-y-0.5"
        >
          {LOCALE_ORDER.map((loc) => {
            const selected = loc === locale;
            return (
              <button
                key={loc}
                ref={(el) => {
                  refs.current[loc] = el;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => {
                  setLocale(loc, true);
                  setOpen(false);
                }}
                className={cn(
                  'flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-start text-sm transition-colors',
                  selected
                    ? 'bg-accent/14 font-semibold text-ink'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                )}
              >
                <span className="inline-flex h-6 w-7 shrink-0 items-center justify-center rounded-[6px] bg-surface-subtle font-mono text-[11px] font-semibold text-ink-muted">
                  {LOCALE_BADGE[loc]}
                </span>
                <span className="flex-1">{t(LOCALE_LABEL_KEY[loc])}</span>
                {selected ? <IconCheck size={16} className="text-accent" /> : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </PopoverRoot>
  );
}
