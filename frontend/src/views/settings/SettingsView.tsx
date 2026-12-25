import { useEffect, useState, type ReactNode } from 'react';
import { DragonBanner, GoldenDragon } from '@/components/brand';
import {
  Button,
  IconDatabase,
  IconGear,
  IconGlobe,
  IconKeyboard,
  IconPalette,
  IconRobot,
  IconSparkle,
  IconTranslate,
  IconVolumeOff,
  IconVolumeOn,
  SegmentedControl,
  Select,
  Switch,
  Tabs,
} from '@/components/primitives';
import {
  playCorrectSound,
  playSelectSound,
  playStreakMilestoneSound,
} from '@/engine/audio';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import {
  aiPromptService,
  DEFAULT_EXAM_LANGUAGE,
  DEFAULT_EXPLANATION_LANGUAGE,
} from '@/services';
import { useCatalogStore, useUIStore, type SettingsTab, type ThemeMode } from '@/stores';
import { TrashArchiveView } from '@/views/archive';

export interface SettingsViewProps {
  initialTab?: SettingsTab;
}

type VolumePreset = 'soft' | 'medium' | 'clear';

function volumeToPreset(vol: number): VolumePreset {
  if (vol <= 0.45) return 'soft';
  if (vol >= 0.85) return 'clear';
  return 'medium';
}

function presetToVolume(preset: VolumePreset): number {
  if (preset === 'soft') return 0.35;
  if (preset === 'clear') return 1.0;
  return 0.7;
}

function SettingsGroup({
  title,
  heraldic = false,
  watermark,
  children,
}: {
  title: string;
  heraldic?: boolean;
  watermark?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5 text-start">
      <h2 className="ps-1 text-xs font-semibold text-ink-muted">{title}</h2>
      <div
        className={cn(
          'relative divide-y divide-hairline overflow-hidden rounded-[14px] border border-hairline bg-surface-card',
          heraldic && 'sd-heraldic-plate'
        )}
      >
        {watermark}
        <div className="relative z-10 divide-y divide-hairline">{children}</div>
      </div>
    </section>
  );
}

function SettingsRow({
  icon,
  title,
  description,
  control,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  control: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent/12 text-accent">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-ink">{title}</div>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
            {description}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">{control}</div>
    </div>
  );
}

export function SettingsView({ initialTab = 'general' }: SettingsViewProps = {}) {
  const { t, locale, setLocale } = useI18n();
  const route = useUIStore((s) => s.route);
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const soundEnabled = useUIStore((s) => s.soundEnabled);
  const setSoundEnabled = useUIStore((s) => s.setSoundEnabled);
  const soundVolume = useUIStore((s) => s.soundVolume);
  const setSoundVolume = useUIStore((s) => s.setSoundVolume);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);
  const setVisualEffectsEnabled = useUIStore((s) => s.setVisualEffectsEnabled);
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const showKeyboardHints = useUIStore((s) => s.showKeyboardHints);
  const setShowKeyboardHints = useUIStore((s) => s.setShowKeyboardHints);
  const preferences = useCatalogStore((s) => s.preferences);
  const setPreferenceLocal = useCatalogStore((s) => s.setPreferenceLocal);

  const aiExamLang =
    (typeof preferences.ai_exam_language === 'string' && preferences.ai_exam_language.trim()) ||
    DEFAULT_EXAM_LANGUAGE;
  const aiExplainLang =
    (typeof preferences.ai_explanation_language === 'string' &&
      preferences.ai_explanation_language.trim()) ||
    DEFAULT_EXPLANATION_LANGUAGE;

  const AI_LANG_PRESETS = ['English', 'Arabic', 'French', 'German'] as const;

  const handleUpdateAiLanguages = (nextExam: string, nextExplain: string) => {
    playSelectSound();
    setPreferenceLocal('ai_exam_language', nextExam);
    setPreferenceLocal('ai_explanation_language', nextExplain);
    void aiPromptService.persistPromptLanguages(nextExam, nextExplain);
  };

  const [tab, setTab] = useState<SettingsTab>(route.settingsTab ?? initialTab);

  useEffect(() => {
    setTab(route.settingsTab ?? initialTab);
  }, [route.settingsTab, initialTab]);

  const activePreset = volumeToPreset(soundVolume);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="relative space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-1 text-start">
            <h1 className="text-2xl font-bold text-ink">{t('settings.title')}</h1>
            <p className="text-sm text-ink-secondary">{t('settings.subtitle')}</p>
          </div>

          {heraldicThemeEnabled ? (
            <div
              data-testid="settings-heraldic-dragon"
              dir="ltr"
              aria-hidden="true"
              className="pointer-events-none relative -my-4 hidden shrink-0 items-center justify-center select-none sm:flex"
            >
              <span className="sd-settings-dragon-halo" />
              <div
                className={cn(
                  'relative z-10',
                  visualEffectsEnabled && 'sd-settings-dragon-float'
                )}
              >
                <GoldenDragon
                  height={118}
                  animated={visualEffectsEnabled}
                  initialMotion="fly"
                  fireOn={false}
                  interactive={false}
                />
              </div>
            </div>
          ) : null}
        </div>

        <Tabs
          ariaLabel={t('settings.title')}
          value={tab}
          onChange={setTab}
          items={[
            {
              id: 'general' as const,
              label: t('settings.tabGeneral'),
              icon: <IconGear size={15} />,
            },
            {
              id: 'backup' as const,
              label: t('settings.tabBackup'),
              icon: <IconDatabase size={15} />,
            },
          ]}
        />
      </header>

      {tab === 'general' ? (
        <div className="space-y-6">
          {/* Group 1: Audio & Visual Feedback */}
          <SettingsGroup title={t('settings.groupFeedback')} heraldic={heraldicThemeEnabled}>
            <SettingsRow
              icon={soundEnabled ? <IconVolumeOn size={18} /> : <IconVolumeOff size={18} />}
              title={t('settings.soundEnabledTitle')}
              description={t('settings.soundEnabledDesc')}
              control={
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => playStreakMilestoneSound(3, true)}
                  >
                    {t('settings.testSoundBtn')}
                  </Button>
                  <Switch
                    checked={soundEnabled}
                    ariaLabel={t('settings.soundEnabledTitle')}
                    onChange={(next) => {
                      setSoundEnabled(next, true);
                      if (next) playCorrectSound(1, true);
                    }}
                  />
                </>
              }
            />

            <SettingsRow
              icon={<IconVolumeOn size={18} />}
              title={t('settings.soundVolumeTitle')}
              description={t('settings.soundVolumeDesc')}
              control={
                <SegmentedControl<VolumePreset>
                  ariaLabel={t('settings.soundVolumeTitle')}
                  value={activePreset}
                  onChange={(preset) => {
                    const vol = presetToVolume(preset);
                    setSoundVolume(vol, true);
                    playCorrectSound(2, true);
                  }}
                  options={[
                    { value: 'soft', label: t('settings.volumeSoft') },
                    { value: 'medium', label: t('settings.volumeMedium') },
                    { value: 'clear', label: t('settings.volumeClear') },
                  ]}
                />
              }
            />

            <SettingsRow
              icon={<IconSparkle size={18} />}
              title={t('settings.visualFxTitle')}
              description={t('settings.visualFxDesc')}
              control={
                <Switch
                  checked={visualEffectsEnabled}
                  ariaLabel={t('settings.visualFxTitle')}
                  onChange={(next) => {
                    playSelectSound();
                    setVisualEffectsEnabled(next, true);
                  }}
                />
              }
            />
          </SettingsGroup>

          {/* Group 2: Appearance & Language */}
          <SettingsGroup
            title={t('settings.groupAppearance')}
            heraldic={heraldicThemeEnabled}
            watermark={
              heraldicThemeEnabled ? (
                <div
                  aria-hidden="true"
                  dir="ltr"
                  className="sd-heraldic-watermark pointer-events-none absolute -end-2 -bottom-4 z-0 hidden select-none sm:block"
                >
                  <DragonBanner
                    height={138}
                    animated={visualEffectsEnabled}
                    initialWind="breeze"
                    interactive={false}
                    planted
                  />
                </div>
              ) : null
            }
          >
            <SettingsRow
              icon={<IconPalette size={18} />}
              title={t('settings.themeTitle')}
              description={t('settings.themeDesc')}
              control={
                <SegmentedControl<ThemeMode>
                  ariaLabel={t('settings.themeTitle')}
                  value={theme}
                  onChange={(next) => {
                    playSelectSound();
                    setTheme(next, true);
                  }}
                  options={[
                    { value: 'dark', label: t('theme.dark') },
                    { value: 'light', label: t('theme.light') },
                    { value: 'paper', label: t('theme.paper') },
                  ]}
                />
              }
            />

            <SettingsRow
              icon={<IconGlobe size={18} />}
              title={t('settings.languageTitle')}
              description={t('settings.languageDesc')}
              control={
                <SegmentedControl<'ar' | 'en'>
                  ariaLabel={t('settings.languageTitle')}
                  value={locale}
                  onChange={(next) => {
                    playSelectSound();
                    setLocale(next, true);
                  }}
                  options={[
                    { value: 'ar', label: t('language.ar') },
                    { value: 'en', label: t('language.en') },
                  ]}
                />
              }
            />
          </SettingsGroup>

          {/* Group 3: AI Prompt Default Languages */}
          <SettingsGroup title={t('settings.groupAiDefaults')} heraldic={heraldicThemeEnabled}>
            <SettingsRow
              icon={<IconRobot size={18} />}
              title={t('settings.aiExamLangTitle')}
              description={t('settings.aiExamLangDesc')}
              control={
                <Select
                  ariaLabel={t('settings.aiExamLangTitle')}
                  size="sm"
                  value={
                    (AI_LANG_PRESETS as readonly string[]).includes(aiExamLang)
                      ? aiExamLang
                      : 'English'
                  }
                  onChange={(val) => handleUpdateAiLanguages(val, aiExplainLang)}
                  className="min-w-[140px]"
                  options={AI_LANG_PRESETS.map((lang) => ({ value: lang, label: lang }))}
                />
              }
            />

            <SettingsRow
              icon={<IconTranslate size={18} />}
              title={t('settings.aiExplainLangTitle')}
              description={t('settings.aiExplainLangDesc')}
              control={
                <Select
                  ariaLabel={t('settings.aiExplainLangTitle')}
                  size="sm"
                  value={
                    (AI_LANG_PRESETS as readonly string[]).includes(aiExplainLang)
                      ? aiExplainLang
                      : 'Arabic'
                  }
                  onChange={(val) => handleUpdateAiLanguages(aiExamLang, val)}
                  className="min-w-[140px]"
                  options={AI_LANG_PRESETS.map((lang) => ({ value: lang, label: lang }))}
                />
              }
            />
          </SettingsGroup>

          {/* Group 4: Study Experience */}
          <SettingsGroup title={t('settings.groupExperience')}>
            <SettingsRow
              icon={<IconKeyboard size={18} />}
              title={t('settings.keyboardHintsTitle')}
              description={t('settings.keyboardHintsDesc')}
              control={
                <Switch
                  checked={showKeyboardHints}
                  ariaLabel={t('settings.keyboardHintsTitle')}
                  onChange={(next) => {
                    playSelectSound();
                    setShowKeyboardHints(next, true);
                  }}
                />
              }
            />
          </SettingsGroup>
        </div>
      ) : (
        <TrashArchiveView section="backups" embedded />
      )}
    </div>
  );
}
