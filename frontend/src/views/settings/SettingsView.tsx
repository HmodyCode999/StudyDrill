import { useEffect, useState, type ReactNode } from 'react';
import {
  Button,
  IconDatabase,
  IconGear,
  IconGlobe,
  IconKeyboard,
  IconPalette,
  IconSparkle,
  IconVolumeOff,
  IconVolumeOn,
  SegmentedControl,
  Switch,
  Tabs,
} from '@/components/primitives';
import {
  playCorrectSound,
  playSelectSound,
  playStreakMilestoneSound,
} from '@/engine/audio';
import { useI18n } from '@/engine/i18n';
import { useUIStore, type SettingsTab, type ThemeMode } from '@/stores';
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
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5 text-start">
      <h2 className="ps-1 text-xs font-semibold text-ink-muted">{title}</h2>
      <div className="divide-y divide-hairline overflow-hidden rounded-[14px] border border-hairline bg-surface-card">
        {children}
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
  const showKeyboardHints = useUIStore((s) => s.showKeyboardHints);
  const setShowKeyboardHints = useUIStore((s) => s.setShowKeyboardHints);

  const [tab, setTab] = useState<SettingsTab>(route.settingsTab ?? initialTab);

  useEffect(() => {
    setTab(route.settingsTab ?? initialTab);
  }, [route.settingsTab, initialTab]);

  const activePreset = volumeToPreset(soundVolume);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="space-y-4">
        <div className="space-y-1 text-start">
          <h1 className="text-2xl font-bold text-ink">{t('settings.title')}</h1>
          <p className="text-sm text-ink-secondary">{t('settings.subtitle')}</p>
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
          <SettingsGroup title={t('settings.groupFeedback')}>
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
          <SettingsGroup title={t('settings.groupAppearance')}>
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

          {/* Group 3: Study Experience */}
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
