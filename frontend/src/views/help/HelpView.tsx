import { useState } from 'react';
import { StudyDrillEmblem } from '@/components/brand';
import {
  Button,
  DoubleBezelPlate,
  IconBook,
  IconCheck,
  IconCopy,
  IconDatabase,
  IconExam,
  IconFileCode,
  IconKeyboard,
  IconPin,
  IconRobot,
  IconSearch,
  IconSparkle,
  IconSplit,
  Kbd,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { aiPromptService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';

const CREATOR_URL = 'https://hmody.pages.dev/';
const RELEASES_URL = 'https://github.com/HmodyCode999/StudyDrill/releases';

export function HelpView() {
  const { t } = useI18n();
  const showKeyboardHints = useUIStore((s) => s.showKeyboardHints);
  const setShowKeyboardHints = useUIStore((s) => s.setShowKeyboardHints);
  const pushToast = useUIStore((s) => s.pushToast);
  const appVersion = useCatalogStore((s) => s.health?.app_version) ?? '3.0.0';

  const [copyingGuide, setCopyingGuide] = useState(false);
  const [guideCopied, setGuideCopied] = useState(false);

  const handleCopyAiAppGuide = async () => {
    setCopyingGuide(true);
    try {
      const doc = await aiPromptService.getAppHelpDoc();
      const copied = await aiPromptService.copyToClipboard(doc.content);
      if (copied) {
        setGuideCopied(true);
        window.setTimeout(() => setGuideCopied(false), 2400);
        pushToast({
          tone: 'success',
          title: t('help.aiHelperCopiedTitle'),
          description: t('help.aiHelperCopiedDesc'),
        });
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('help.aiHelperErrorTitle'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setCopyingGuide(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="space-y-1.5 text-start">
        <h1 className="text-2xl font-bold text-ink">{t('help.title')}</h1>
        <p className="text-sm text-ink-secondary">{t('help.subtitle')}</p>
      </header>

      {/* Feeling Lost? Copy App Guide for your favorite AI */}
      <DoubleBezelPlate padding="md" className="border-accent/30 bg-accent/[0.05]">
        <section className="flex flex-col items-start justify-between gap-4 text-start md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-accent/14 text-accent">
              <IconRobot size={20} />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-base font-bold text-ink">{t('help.aiHelperTitle')}</h2>
              <p className="max-w-2xl text-xs leading-relaxed text-ink-secondary">
                {t('help.aiHelperDesc')}
              </p>
            </div>
          </div>

          <Button
            variant="primary"
            size="md"
            disabled={copyingGuide}
            onClick={() => void handleCopyAiAppGuide()}
            className="shrink-0 whitespace-nowrap"
          >
            <span className="inline-grid place-items-center whitespace-nowrap">
              <span
                className={cn(
                  'col-start-1 row-start-1 inline-flex items-center gap-2',
                  guideCopied && 'invisible'
                )}
              >
                <IconCopy size={16} />
                <span>{t('help.aiHelperBtn')}</span>
              </span>
              <span
                aria-hidden={!guideCopied}
                className={cn(
                  'col-start-1 row-start-1 inline-flex items-center gap-2',
                  !guideCopied && 'invisible'
                )}
              >
                <IconCheck size={16} />
                <span>{t('help.aiHelperCopied')}</span>
              </span>
            </span>
          </Button>
        </section>
      </DoubleBezelPlate>

      {/* Fastest Way to Add a Course & Chapters with AI */}
      <DoubleBezelPlate padding="md">
        <section className="space-y-4 text-start">
          <div>
            <div className="flex items-center gap-2">
              <IconSparkle size={18} className="text-accent" />
              <h2 className="text-base font-bold text-ink">{t('help.addCourseTitle')}</h2>
            </div>
            <p className="mt-1 text-xs text-ink-secondary">{t('help.addCourseSubtitle')}</p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-[12px] border border-accent/25 bg-accent/[0.05] p-4">
              <h3 className="text-sm font-semibold text-ink">{t('help.addCourseStep1Title')}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                {t('help.addCourseStep1Desc')}
              </p>
            </div>
            <div className="rounded-[12px] border border-accent/25 bg-accent/[0.05] p-4">
              <h3 className="text-sm font-semibold text-ink">{t('help.addCourseStep2Title')}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                {t('help.addCourseStep2Desc')}
              </p>
            </div>
            <div className="rounded-[12px] border border-accent/25 bg-accent/[0.05] p-4">
              <h3 className="text-sm font-semibold text-ink">{t('help.addCourseStep3Title')}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                {t('help.addCourseStep3Desc')}
              </p>
            </div>
          </div>
        </section>
      </DoubleBezelPlate>

      {/* 3-step Daily Study Workflow */}
      <DoubleBezelPlate padding="md">
        <section className="space-y-4 text-start">
          <h2 className="text-base font-bold text-ink">{t('help.workflowTitle')}</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-[12px] border border-hairline bg-surface-subtle/60 p-4">
              <h3 className="text-sm font-semibold text-ink">{t('help.workflowStep1Title')}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                {t('help.workflowStep1Desc')}
              </p>
            </div>
            <div className="rounded-[12px] border border-hairline bg-surface-subtle/60 p-4">
              <h3 className="text-sm font-semibold text-ink">{t('help.workflowStep2Title')}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                {t('help.workflowStep2Desc')}
              </p>
            </div>
            <div className="rounded-[12px] border border-hairline bg-surface-subtle/60 p-4">
              <h3 className="text-sm font-semibold text-ink">{t('help.workflowStep3Title')}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                {t('help.workflowStep3Desc')}
              </p>
            </div>
          </div>
        </section>
      </DoubleBezelPlate>

      {/* Mastery States & Color Meanings */}
      <DoubleBezelPlate padding="md">
        <section className="space-y-4 text-start">
          <div>
            <h2 className="text-base font-bold text-ink">{t('help.masteryTitle')}</h2>
            <p className="mt-1 text-xs text-ink-secondary">{t('help.masterySubtitle')}</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-3 rounded-[12px] border border-hairline bg-surface-subtle/60 p-3.5">
              <span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-track ring-1 ring-control" />
              <div>
                <h3 className="text-sm font-semibold text-ink">{t('help.levelNewTitle')}</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {t('help.levelNewDesc')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-[12px] border border-warning/30 bg-warning/8 p-3.5">
              <span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-warning" />
              <div>
                <h3 className="text-sm font-semibold text-ink">{t('help.levelLearningTitle')}</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {t('help.levelLearningDesc')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-[12px] border border-success/30 bg-success/8 p-3.5">
              <span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-success" />
              <div>
                <h3 className="text-sm font-semibold text-ink">{t('help.levelMasteredTitle')}</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {t('help.levelMasteredDesc')}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-[12px] border border-danger/30 bg-danger/8 p-3.5">
              <span className="sd-hatch mt-1 h-3 w-3 shrink-0 rounded-full bg-danger" />
              <div>
                <h3 className="text-sm font-semibold text-ink">{t('help.levelWeakTitle')}</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {t('help.levelWeakDesc')}
                </p>
              </div>
            </div>
          </div>
        </section>
      </DoubleBezelPlate>

      {/* Inside Every Chapter + Core Tools & Mock Exam */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DoubleBezelPlate padding="md">
          <section className="space-y-4 text-start">
            <h2 className="text-base font-bold text-ink">{t('help.chapterTabsTitle')}</h2>
            <ul className="space-y-3 text-xs text-ink-secondary">
              <li className="flex items-start gap-2.5">
                <IconBook size={15} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <strong className="text-ink">{t('help.chapterTabStudyGuideTitle')}:</strong>{' '}
                  {t('help.chapterTabStudyGuideDesc')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <IconSearch size={15} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <strong className="text-ink">{t('help.chapterTabBankTitle')}:</strong>{' '}
                  {t('help.chapterTabBankDesc')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <IconFileCode size={15} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <strong className="text-ink">{t('help.chapterTabSyncTitle')}:</strong>{' '}
                  {t('help.chapterTabSyncDesc')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <IconExam size={15} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <strong className="text-ink">{t('help.mockTitle')}:</strong>{' '}
                  {t('help.mockDesc')}
                </span>
              </li>
            </ul>
          </section>
        </DoubleBezelPlate>

        <DoubleBezelPlate padding="md">
          <section className="space-y-4 text-start">
            <h2 className="text-base font-bold text-ink">{t('help.toolsTitle')}</h2>
            <ul className="space-y-3 text-xs text-ink-secondary">
              <li className="flex items-start gap-2.5">
                <IconPin size={15} filled className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <strong className="text-ink">{t('help.toolPinTitle')}:</strong>{' '}
                  {t('help.toolPinDesc')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <IconSplit size={15} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <strong className="text-ink">{t('help.toolOrganizeTitle')}:</strong>{' '}
                  {t('help.toolOrganizeDesc')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <IconSparkle size={15} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <strong className="text-ink">{t('help.toolStudioTitle')}:</strong>{' '}
                  {t('help.toolStudioDesc')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <IconDatabase size={15} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <strong className="text-ink">{t('help.toolBackupTitle')}:</strong>{' '}
                  {t('help.toolBackupDesc')}
                </span>
              </li>
            </ul>
          </section>
        </DoubleBezelPlate>
      </div>

      {/* Keyboard Shortcuts Reference & Global Hints Toggle */}
      <DoubleBezelPlate padding="md">
        <section className="space-y-4 text-start">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <IconKeyboard size={18} className="text-accent" />
                <h2 className="text-base font-bold text-ink">{t('help.shortcutsTitle')}</h2>
              </div>
              <p className="mt-1 text-xs text-ink-secondary">{t('help.shortcutsDesc')}</p>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-hairline bg-surface-subtle px-3 py-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={showKeyboardHints}
                onChange={(e) => setShowKeyboardHints(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              <span>{t('help.shortcutsToggleLabel')}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[
              { label: t('help.shortcutSearch'), key: 'Ctrl K' },
              { label: t('help.shortcutAnswer'), key: '1–4 / T-F' },
              { label: t('help.shortcutUnsure'), key: 'U' },
              { label: t('help.shortcutHint'), key: 'H' },
              { label: t('help.shortcutStar'), key: 'B' },
              { label: t('help.shortcutFlag'), key: 'G' },
              { label: t('help.shortcutEdit'), key: 'E' },
              { label: t('help.shortcutHelp'), key: '?' },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline bg-surface-subtle/50 px-3 py-2 text-xs"
              >
                <span className="text-ink-secondary">{item.label}</span>
                <Kbd>{item.key}</Kbd>
              </div>
            ))}
          </div>
        </section>
      </DoubleBezelPlate>

      {/* Animated Brand Emblem, House Hightower Motto & Plain Footer Line */}
      <footer className="flex flex-col items-center gap-3 pt-4 pb-6 text-center">
        <div className="group relative flex flex-col items-center gap-3 px-8 py-4 select-none">
          {/* Hightower Emerald & Dragon-Gold Halo (blooms subtly on hover) */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(212, 175, 55, 0.24) 0%, rgba(16, 185, 129, 0.22) 48%, transparent 74%)',
            }}
          />

          <div className="relative transition-transform duration-500 ease-out group-hover:-translate-y-0.5 group-hover:scale-[1.04]">
            <StudyDrillEmblem height={116} mode="flame" showEmbers />
          </div>

          <p
            dir="ltr"
            className="relative font-serif text-sm italic tracking-[0.22em] text-ink-muted transition-all duration-300 group-hover:text-[#D4AF37] group-hover:drop-shadow-[0_0_12px_rgba(212,175,55,0.45)]"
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
      </footer>
    </div>
  );
}
