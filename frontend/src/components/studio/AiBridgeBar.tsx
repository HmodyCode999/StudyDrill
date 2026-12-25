import { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  DialogContent,
  DialogRoot,
  IconCheck,
  IconCopy,
  IconSliders,
  IconSparkle,
  PopoverClose,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  SegmentedControl,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import {
  aiPromptService,
  DEFAULT_EXAM_LANGUAGE,
  DEFAULT_EXPLANATION_LANGUAGE,
} from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type {
  PromptBuildResult,
  PromptDistributionMode,
  PromptMode,
  QuestionType,
} from '@/types';

const ALL_QTYPES: Array<{ id: QuestionType; label: string }> = [
  { id: 'mcq', label: 'MCQ' },
  { id: 'multi', label: 'Multi' },
  { id: 'tf', label: 'T/F' },
  { id: 'short', label: 'Short' },
  { id: 'order', label: 'Order' },
  { id: 'flash', label: 'Flash' },
];

const LANGUAGE_PRESETS = ['English', 'Arabic', 'French', 'German'] as const;
const CUSTOM_LANGUAGE_VALUE = '__custom__';

const DEFAULT_TYPE_COUNTS: Record<QuestionType, number> = {
  mcq: 10,
  multi: 4,
  tf: 6,
  short: 4,
  order: 3,
  flash: 3,
};

const DEFAULT_TYPE_PERCENTS: Record<QuestionType, number> = {
  mcq: 45,
  multi: 15,
  tf: 20,
  short: 20,
  order: 10,
  flash: 10,
};

function isPresetLanguage(lang: string): boolean {
  return (LANGUAGE_PRESETS as readonly string[]).includes(lang);
}

export interface AiBridgeBarProps {
  mode: PromptMode;
  subjectId?: string | null;
  chapterId?: string | null;
  topicId?: string | null;
  contextLabel: string;
  compact?: boolean;
  /** When set, renders a single dropdown trigger button whose popover exposes Quick Copy and Customize. */
  dropdownLabel?: string;
}

export function AiBridgeBar({
  mode,
  subjectId = null,
  chapterId = null,
  topicId = null,
  contextLabel,
  compact = false,
  dropdownLabel,
}: AiBridgeBarProps) {
  const { t } = useI18n();
  const pushToast = useUIStore((s) => s.pushToast);
  const preferences = useCatalogStore((s) => s.preferences);
  const setPreferenceLocal = useCatalogStore((s) => s.setPreferenceLocal);

  const initialExamLang =
    (typeof preferences.ai_exam_language === 'string'
      ? preferences.ai_exam_language.trim()
      : '') || DEFAULT_EXAM_LANGUAGE;
  const initialExplainLang =
    (typeof preferences.ai_explanation_language === 'string'
      ? preferences.ai_explanation_language.trim()
      : '') || DEFAULT_EXPLANATION_LANGUAGE;

  const [examLanguage, setExamLanguage] = useState<string>(initialExamLang);
  const [explanationLanguage, setExplanationLanguage] = useState<string>(initialExplainLang);
  const [examCustomMode, setExamCustomMode] = useState<boolean>(
    !isPresetLanguage(initialExamLang)
  );
  const [explainCustomMode, setExplainCustomMode] = useState<boolean>(
    !isPresetLanguage(initialExplainLang)
  );

  useEffect(() => {
    const prefExam =
      typeof preferences.ai_exam_language === 'string'
        ? preferences.ai_exam_language.trim()
        : '';
    const prefExplain =
      typeof preferences.ai_explanation_language === 'string'
        ? preferences.ai_explanation_language.trim()
        : '';
    if (prefExam) {
      setExamLanguage(prefExam);
      setExamCustomMode(!isPresetLanguage(prefExam));
    }
    if (prefExplain) {
      setExplanationLanguage(prefExplain);
      setExplainCustomMode(!isPresetLanguage(prefExplain));
    }
  }, [preferences.ai_exam_language, preferences.ai_explanation_language]);

  const [copyingPrompt, setCopyingPrompt] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);

  const [configOpen, setConfigOpen] = useState(false);
  const [distMode, setDistMode] = useState<PromptDistributionMode>('auto');
  const [targetCount, setTargetCount] = useState<number | null>(null);
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>([
    'mcq',
    'tf',
    'multi',
    'short',
  ]);
  const [typeCounts, setTypeCounts] = useState<Record<QuestionType, number>>(
    () => ({ ...DEFAULT_TYPE_COUNTS })
  );
  const [typePercents, setTypePercents] = useState<Record<QuestionType, number>>(
    () => ({ ...DEFAULT_TYPE_PERCENTS })
  );
  const [userNotes, setUserNotes] = useState('');

  const resolvedExamLang = examLanguage.trim() || DEFAULT_EXAM_LANGUAGE;
  const resolvedExplainLang = explanationLanguage.trim() || DEFAULT_EXPLANATION_LANGUAGE;

  const updateExamLanguage = (next: string, custom = false) => {
    setExamCustomMode(custom);
    setExamLanguage(next);
    const clean = next.trim() || DEFAULT_EXAM_LANGUAGE;
    setPreferenceLocal('ai_exam_language', clean);
    void aiPromptService.persistPromptLanguages(clean, resolvedExplainLang);
  };

  const updateExplanationLanguage = (next: string, custom = false) => {
    setExplainCustomMode(custom);
    setExplanationLanguage(next);
    const clean = next.trim() || DEFAULT_EXPLANATION_LANGUAGE;
    setPreferenceLocal('ai_explanation_language', clean);
    void aiPromptService.persistPromptLanguages(resolvedExamLang, clean);
  };

  const perTypeTotal = useMemo(
    () => selectedTypes.reduce((sum, qt) => sum + Math.max(0, typeCounts[qt] ?? 0), 0),
    [selectedTypes, typeCounts]
  );

  const percentTotal = useMemo(
    () => selectedTypes.reduce((sum, qt) => sum + Math.max(0, typePercents[qt] ?? 0), 0),
    [selectedTypes, typePercents]
  );

  const buildCurrentPrompt = async (): Promise<PromptBuildResult> => {
    const activeTypeCounts: Partial<Record<QuestionType, number>> = {};
    const activeTypePercents: Partial<Record<QuestionType, number>> = {};

    for (const qt of selectedTypes) {
      if ((typeCounts[qt] ?? 0) > 0) activeTypeCounts[qt] = typeCounts[qt];
      if ((typePercents[qt] ?? 0) > 0) activeTypePercents[qt] = typePercents[qt];
    }

    const effectiveTargetCount =
      mode === 'audit_upgrade'
        ? null
        : distMode === 'total' || distMode === 'percent'
          ? targetCount && targetCount > 0
            ? targetCount
            : null
          : distMode === 'per_type' && perTypeTotal > 0
            ? perTypeTotal
            : null;

    const distribution =
      mode === 'audit_upgrade' || distMode === 'auto'
        ? null
        : {
            mode: distMode,
            ...(distMode === 'per_type' ? { type_counts: activeTypeCounts } : {}),
            ...(distMode === 'percent' ? { type_percents: activeTypePercents } : {}),
          };

    return aiPromptService.buildAiPrompt(mode, subjectId, chapterId, topicId, {
      target_question_count: effectiveTargetCount,
      question_types:
        mode === 'audit_upgrade' || selectedTypes.length === 0 ? null : selectedTypes,
      question_distribution: distribution,
      style_sample_count: 3,
      include_full_spec: true,
      user_notes: userNotes.trim(),
      exam_language: resolvedExamLang,
      explanation_language: resolvedExplainLang,
    });
  };

  const handleQuickCopyPrompt = async (closeDialogAfter = false) => {
    setCopyingPrompt(true);
    try {
      const built = await buildCurrentPrompt();
      const copied = await aiPromptService.copyToClipboard(built.prompt_text);
      if (copied) {
        setPromptCopied(true);
        window.setTimeout(() => setPromptCopied(false), 2200);
        pushToast({
          tone: 'success',
          title: closeDialogAfter
            ? t('studio.aiBridge.customCopiedTitle')
            : t('studio.aiBridge.promptCopiedTitle'),
          description: closeDialogAfter
            ? t('studio.aiBridge.customCopiedDesc', {
                tokens: built.context_summary.estimated_tokens,
              })
            : t('studio.aiBridge.promptCopiedDesc', {
                tokens: built.context_summary.estimated_tokens,
                samples: built.context_summary.style_samples_count,
                topics: built.context_summary.existing_topics_count,
              }),
        });
        if (closeDialogAfter) {
          setConfigOpen(false);
        }
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.aiBridge.promptErrorTitle'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setCopyingPrompt(false);
    }
  };

  const toggleType = (qt: QuestionType) => {
    setSelectedTypes((prev) =>
      prev.includes(qt) ? prev.filter((item) => item !== qt) : [...prev, qt]
    );
  };

  const quickCopyTooltip = `${t('studio.aiBridge.copyPromptHint')} (${resolvedExamLang} / ${resolvedExplainLang})`;

  return (
    <>
      {dropdownLabel ? (
        <PopoverRoot>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconSparkle size={14} className="text-accent" />}
              className="h-8 shrink-0 whitespace-nowrap"
            >
              {promptCopied ? t('studio.aiBridge.promptCopied') : dropdownLabel}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-56 space-y-1 p-1.5 text-start">
            <PopoverClose asChild>
              <button
                type="button"
                disabled={copyingPrompt}
                onClick={() => void handleQuickCopyPrompt(false)}
                className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 text-start text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle"
              >
                <IconCopy size={14} className="text-accent" />
                <span>{t('studio.aiBridge.copyPrompt')}</span>
              </button>
            </PopoverClose>
            <PopoverClose asChild>
              <button
                type="button"
                onClick={() => setConfigOpen(true)}
                className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 text-start text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
              >
                <IconSliders size={14} className="text-ink-muted" />
                <span>{t('studio.aiBridge.customizePreview')}</span>
              </button>
            </PopoverClose>
          </PopoverContent>
        </PopoverRoot>
      ) : (
        <div
          className={cn(
            'inline-flex shrink-0 items-center gap-1',
            !compact && 'rounded-[10px] border border-hairline bg-surface-subtle/80 p-1'
          )}
        >
          <span className="sr-only">
            {t('studio.aiBridge.injectedContext', { label: contextLabel })}
          </span>

          <Button
            variant="primary"
            size="sm"
            disabled={copyingPrompt}
            title={quickCopyTooltip}
            onClick={() => void handleQuickCopyPrompt(false)}
            className="h-8 shrink-0 whitespace-nowrap px-2.5 text-xs"
          >
            <span className="inline-grid place-items-center whitespace-nowrap">
              <span
                className={cn(
                  'col-start-1 row-start-1 inline-flex items-center gap-1.5',
                  promptCopied && 'invisible'
                )}
              >
                <IconSparkle size={14} />
                <span>{t('studio.aiBridge.copyPrompt')}</span>
              </span>
              <span
                aria-hidden={!promptCopied}
                className={cn(
                  'col-start-1 row-start-1 inline-flex items-center gap-1.5',
                  !promptCopied && 'invisible'
                )}
              >
                <IconCheck size={14} />
                <span>{t('studio.aiBridge.promptCopied')}</span>
              </span>
            </span>
          </Button>

          <Button
            variant="secondary"
            size="icon"
            aria-label={t('studio.aiBridge.customizePreview')}
            title={t('studio.aiBridge.customizePreview')}
            className="h-8 w-8 shrink-0 text-ink-secondary hover:text-ink"
            onClick={() => setConfigOpen(true)}
          >
            <IconSliders size={15} />
          </Button>
        </div>
      )}

      <DialogRoot open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent
          title={t('studio.aiBridge.dialogTitle')}
          description={t('studio.aiBridge.dialogDesc')}
          size="lg"
        >
          <div className="space-y-4">
            {/* Exam & Explanation Language Controls */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="ai-exam-lang"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  {t('studio.aiBridge.examLanguageLabel')}
                </label>
                <Select
                  id="ai-exam-lang"
                  ariaLabel={t('studio.aiBridge.examLanguageLabel')}
                  value={examCustomMode ? CUSTOM_LANGUAGE_VALUE : resolvedExamLang}
                  onChange={(val) => {
                    if (val === CUSTOM_LANGUAGE_VALUE) {
                      setExamCustomMode(true);
                    } else {
                      updateExamLanguage(val, false);
                    }
                  }}
                  className="w-full"
                  options={[
                    ...LANGUAGE_PRESETS.map((lang) => ({ value: lang, label: lang })),
                    {
                      value: CUSTOM_LANGUAGE_VALUE,
                      label: t('studio.aiBridge.customLanguageOption'),
                    },
                  ]}
                />
                {examCustomMode ? (
                  <input
                    type="text"
                    dir="auto"
                    value={examLanguage}
                    onChange={(e) => updateExamLanguage(e.target.value, true)}
                    placeholder={t('studio.aiBridge.customLanguagePlaceholder')}
                    className="h-9 w-full rounded-[9px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ai-explain-lang"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  {t('studio.aiBridge.explanationLanguageLabel')}
                </label>
                <Select
                  id="ai-explain-lang"
                  ariaLabel={t('studio.aiBridge.explanationLanguageLabel')}
                  value={explainCustomMode ? CUSTOM_LANGUAGE_VALUE : resolvedExplainLang}
                  onChange={(val) => {
                    if (val === CUSTOM_LANGUAGE_VALUE) {
                      setExplainCustomMode(true);
                    } else {
                      updateExplanationLanguage(val, false);
                    }
                  }}
                  className="w-full"
                  options={[
                    ...LANGUAGE_PRESETS.map((lang) => ({ value: lang, label: lang })),
                    {
                      value: CUSTOM_LANGUAGE_VALUE,
                      label: t('studio.aiBridge.customLanguageOption'),
                    },
                  ]}
                />
                {explainCustomMode ? (
                  <input
                    type="text"
                    dir="auto"
                    value={explanationLanguage}
                    onChange={(e) => updateExplanationLanguage(e.target.value, true)}
                    placeholder={t('studio.aiBridge.customLanguagePlaceholder')}
                    className="h-9 w-full rounded-[9px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                ) : null}
              </div>
            </div>

            {/* Question Types + Flexible Count / Per-Type / % Distribution */}
            {mode !== 'audit_upgrade' ? (
              <div className="space-y-3 rounded-[12px] border border-hairline bg-surface-subtle/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink-secondary">
                    {t('studio.aiBridge.questionTypesLabel')}
                  </span>
                  <SegmentedControl<PromptDistributionMode>
                    ariaLabel={t('studio.aiBridge.distModeLabel')}
                    value={distMode}
                    onChange={setDistMode}
                    options={[
                      { value: 'auto', label: t('studio.aiBridge.distModeAuto') },
                      { value: 'total', label: t('studio.aiBridge.distModeTotal') },
                      { value: 'per_type', label: t('studio.aiBridge.distModePerType') },
                      { value: 'percent', label: t('studio.aiBridge.distModePercent') },
                    ]}
                  />
                </div>

                {/* Type Selection Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {ALL_QTYPES.map((qt) => {
                    const active = selectedTypes.includes(qt.id);
                    return (
                      <button
                        key={qt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleType(qt.id)}
                        className={cn(
                          'cursor-pointer rounded-full border px-3 py-1 font-mono text-xs transition-colors',
                          active
                            ? 'border-accent bg-accent/15 font-semibold text-accent'
                            : 'border-hairline bg-surface-card text-ink-secondary hover:text-ink'
                        )}
                      >
                        {qt.label}
                      </button>
                    );
                  })}
                </div>

                {/* Total Count Input (for 'total' or optional total with 'percent') */}
                {distMode === 'total' || distMode === 'percent' ? (
                  <div className="space-y-1">
                    <label
                      htmlFor="ai-target-count"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      {distMode === 'percent'
                        ? t('studio.aiBridge.distPercentOptionalTotal')
                        : t('studio.aiBridge.targetCountLabel')}
                    </label>
                    <input
                      id="ai-target-count"
                      type="number"
                      min={1}
                      max={200}
                      value={targetCount ?? ''}
                      placeholder={t('studio.aiBridge.targetCountAutoPlaceholder')}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (!raw) {
                          setTargetCount(null);
                          return;
                        }
                        const parsed = Number(raw);
                        setTargetCount(
                          Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null
                        );
                      }}
                      className="h-9 w-full rounded-[9px] border border-control bg-surface-card px-3 font-mono text-sm text-ink placeholder:font-sans placeholder:text-xs placeholder:text-ink-muted focus:border-accent focus:outline-none"
                    />
                  </div>
                ) : null}

                {/* Per-Type Exact Count Inputs */}
                {distMode === 'per_type' && selectedTypes.length > 0 ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {ALL_QTYPES.filter((qt) => selectedTypes.includes(qt.id)).map((qt) => (
                        <label
                          key={qt.id}
                          className="flex items-center justify-between gap-2 rounded-[9px] border border-hairline bg-surface-card px-2.5 py-1.5 text-xs"
                        >
                          <span className="font-mono font-semibold text-ink">{qt.label}</span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            aria-label={`${qt.label} count`}
                            value={typeCounts[qt.id] ?? 0}
                            onChange={(e) => {
                              const val = Math.max(
                                0,
                                Math.min(100, Math.floor(Number(e.target.value) || 0))
                              );
                              setTypeCounts((prev) => ({ ...prev, [qt.id]: val }));
                            }}
                            className="h-7 w-16 rounded-[6px] border border-control bg-surface-subtle px-2 text-center font-mono text-xs text-ink focus:border-accent focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="flex justify-end">
                      <Badge tone="accent" className="font-mono text-xs tabular-nums">
                        {t('studio.aiBridge.distTotalSum', { count: perTypeTotal })}
                      </Badge>
                    </div>
                  </div>
                ) : null}

                {/* Per-Type Percentage (%) Inputs */}
                {distMode === 'percent' && selectedTypes.length > 0 ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {ALL_QTYPES.filter((qt) => selectedTypes.includes(qt.id)).map((qt) => (
                        <label
                          key={qt.id}
                          className="flex items-center justify-between gap-2 rounded-[9px] border border-hairline bg-surface-card px-2.5 py-1.5 text-xs"
                        >
                          <span className="font-mono font-semibold text-ink">{qt.label}</span>
                          <span className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              aria-label={`${qt.label} percent`}
                              value={typePercents[qt.id] ?? 0}
                              onChange={(e) => {
                                const val = Math.max(
                                  0,
                                  Math.min(100, Math.floor(Number(e.target.value) || 0))
                                );
                                setTypePercents((prev) => ({ ...prev, [qt.id]: val }));
                              }}
                              className="h-7 w-14 rounded-[6px] border border-control bg-surface-subtle px-1.5 text-center font-mono text-xs text-ink focus:border-accent focus:outline-none"
                            />
                            <span className="font-mono text-ink-muted">%</span>
                          </span>
                        </label>
                      ))}
                    </div>
                    <div className="flex justify-end">
                      <Badge
                        tone={percentTotal === 100 ? 'success' : 'warning'}
                        className="font-mono text-xs tabular-nums"
                      >
                        {t('studio.aiBridge.distPercentSum', { percent: percentTotal })}
                      </Badge>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Additional Notes — Dialog ends cleanly right after this */}
            <div className="space-y-1.5">
              <label
                htmlFor="ai-user-notes"
                className="block text-xs font-medium text-ink-secondary"
              >
                {t('studio.aiBridge.userNotesLabel')}
              </label>
              <textarea
                id="ai-user-notes"
                rows={3}
                value={userNotes}
                onChange={(e) => setUserNotes(e.target.value)}
                placeholder={t('studio.aiBridge.userNotesPlaceholder')}
                className="w-full rounded-[10px] border border-control bg-surface-card p-2.5 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>

            {/* Clean Footer: Copy Prompt & Close */}
            <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
              <Button variant="ghost" onClick={() => setConfigOpen(false)}>
                {t('common.close')}
              </Button>
              <Button
                variant="primary"
                disabled={copyingPrompt}
                leadingIcon={<IconCopy size={14} />}
                onClick={() => void handleQuickCopyPrompt(true)}
              >
                {t('studio.aiBridge.copyAndClose')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </DialogRoot>
    </>
  );
}
