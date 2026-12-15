import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  DialogContent,
  DialogRoot,
  IconCheck,
  IconCopy,
  IconEye,
  IconRobot,
  IconSliders,
  IconSparkle,
  IconUpload,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n, type TranslationKey } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import {
  aiPromptService,
  DEFAULT_EXAM_LANGUAGE,
  DEFAULT_EXPLANATION_LANGUAGE,
} from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { PromptBuildResult, PromptMode, QuestionType } from '@/types';

const ALL_QTYPES: Array<{ id: QuestionType; label: string }> = [
  { id: 'mcq', label: 'MCQ' },
  { id: 'multi', label: 'Multi' },
  { id: 'tf', label: 'T/F' },
  { id: 'short', label: 'Short' },
  { id: 'order', label: 'Order' },
  { id: 'flash', label: 'Flash' },
];

const MODE_LABEL_KEYS: Record<PromptMode, TranslationKey> = {
  new_subject: 'studio.aiBridge.modes.new_subject',
  new_chapter: 'studio.aiBridge.modes.new_chapter',
  add_content: 'studio.aiBridge.modes.add_content',
  audit_upgrade: 'studio.aiBridge.modes.audit_upgrade',
};

const LANGUAGE_PRESETS = ['English', 'Arabic', 'French', 'German'] as const;
const CUSTOM_LANGUAGE_VALUE = '__custom__';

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
}

export function AiBridgeBar({
  mode,
  subjectId = null,
  chapterId = null,
  topicId = null,
  contextLabel,
  compact = false,
}: AiBridgeBarProps) {
  const { t } = useI18n();
  const pushToast = useUIStore((s) => s.pushToast);
  const preferences = useCatalogStore((s) => s.preferences);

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

  const [copyingGuide, setCopyingGuide] = useState(false);
  const [guideCopied, setGuideCopied] = useState(false);
  const [copyingPrompt, setCopyingPrompt] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);

  const [configOpen, setConfigOpen] = useState(false);
  const [targetCount, setTargetCount] = useState<number | null>(null);
  const [styleSamples, setStyleSamples] = useState<number>(3);
  const [includeFullSpec, setIncludeFullSpec] = useState(true);
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>([
    'mcq',
    'tf',
    'multi',
    'short',
  ]);
  const [userNotes, setUserNotes] = useState('');
  const [previewResult, setPreviewResult] = useState<PromptBuildResult | null>(null);
  const [buildingPreview, setBuildingPreview] = useState(false);

  const resolvedExamLang = examLanguage.trim() || DEFAULT_EXAM_LANGUAGE;
  const resolvedExplainLang = explanationLanguage.trim() || DEFAULT_EXPLANATION_LANGUAGE;

  const updateExamLanguage = (next: string, custom = false) => {
    setExamCustomMode(custom);
    setExamLanguage(next);
    const clean = next.trim() || DEFAULT_EXAM_LANGUAGE;
    void aiPromptService.persistPromptLanguages(clean, resolvedExplainLang);
  };

  const updateExplanationLanguage = (next: string, custom = false) => {
    setExplainCustomMode(custom);
    setExplanationLanguage(next);
    const clean = next.trim() || DEFAULT_EXPLANATION_LANGUAGE;
    void aiPromptService.persistPromptLanguages(resolvedExamLang, clean);
  };

  const handleCopyFullGuide = async () => {
    setCopyingGuide(true);
    try {
      const guide = await aiPromptService.getAiGuide();
      const copied = await aiPromptService.copyToClipboard(guide.content);
      if (copied) {
        setGuideCopied(true);
        window.setTimeout(() => setGuideCopied(false), 2200);
        pushToast({
          tone: 'success',
          title: t('studio.aiBridge.guideCopiedTitle'),
          description: t('studio.aiBridge.guideCopiedDesc', {
            chars: guide.content.length.toLocaleString(),
          }),
        });
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.aiBridge.guideErrorTitle'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setCopyingGuide(false);
    }
  };

  const buildCurrentPrompt = async (): Promise<PromptBuildResult> => {
    return aiPromptService.buildAiPrompt(mode, subjectId, chapterId, topicId, {
      target_question_count:
        mode === 'audit_upgrade' || !targetCount || targetCount <= 0 ? null : targetCount,
      question_types:
        mode === 'audit_upgrade' || selectedTypes.length === 0 ? null : selectedTypes,
      style_sample_count: styleSamples,
      include_full_spec: includeFullSpec,
      user_notes: userNotes.trim(),
      exam_language: resolvedExamLang,
      explanation_language: resolvedExplainLang,
    });
  };

  const handleQuickCopyPrompt = async () => {
    setCopyingPrompt(true);
    try {
      const built = await buildCurrentPrompt();
      const copied = await aiPromptService.copyToClipboard(built.prompt_text);
      if (copied) {
        setPromptCopied(true);
        window.setTimeout(() => setPromptCopied(false), 2200);
        pushToast({
          tone: 'success',
          title: t('studio.aiBridge.promptCopiedTitle'),
          description: t('studio.aiBridge.promptCopiedDesc', {
            tokens: built.context_summary.estimated_tokens,
            samples: built.context_summary.style_samples_count,
            topics: built.context_summary.existing_topics_count,
          }),
        });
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

  const handleGeneratePreview = async () => {
    setBuildingPreview(true);
    try {
      const built = await buildCurrentPrompt();
      setPreviewResult(built);
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.aiBridge.previewErrorTitle'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setBuildingPreview(false);
    }
  };

  const toggleType = (qt: QuestionType) => {
    setSelectedTypes((prev) =>
      prev.includes(qt) ? prev.filter((item) => item !== qt) : [...prev, qt]
    );
  };

  return (
    <>
      <div
        className={cn(
          'flex shrink-0 flex-col gap-1.5 rounded-[12px] border border-hairline bg-surface-subtle/85 px-3 py-2',
          compact && 'px-2.5 py-2'
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2 text-start">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-accent/14 text-accent">
              <IconRobot size={16} />
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-ink">
                {t('studio.aiBridge.title')}
              </span>
              <Badge tone="accent" className="text-xs">
                {t(MODE_LABEL_KEYS[mode])}
              </Badge>
              <span className="sr-only">
                {t('studio.aiBridge.injectedContext', { label: contextLabel })}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Quick Exam & Explanation Language Selectors */}
            <div className="flex flex-wrap items-center gap-1.5">
              <Select
                ariaLabel={t('studio.aiBridge.examLanguageLabel')}
                title={t('studio.aiBridge.examLanguageLabel')}
                size="sm"
                align="end"
                value={examCustomMode ? CUSTOM_LANGUAGE_VALUE : resolvedExamLang}
                onChange={(val) => {
                  if (val === CUSTOM_LANGUAGE_VALUE) {
                    setExamCustomMode(true);
                    setConfigOpen(true);
                  } else {
                    updateExamLanguage(val, false);
                  }
                }}
                className="font-mono"
                options={[
                  ...LANGUAGE_PRESETS.map((lang) => ({
                    value: lang,
                    label: `Q: ${lang}`,
                  })),
                  {
                    value: CUSTOM_LANGUAGE_VALUE,
                    label: `Q: ${examCustomMode ? resolvedExamLang : t('studio.aiBridge.customLanguageOption')}`,
                  },
                ]}
              />

              <Select
                ariaLabel={t('studio.aiBridge.explanationLanguageLabel')}
                title={t('studio.aiBridge.explanationLanguageLabel')}
                size="sm"
                align="end"
                value={explainCustomMode ? CUSTOM_LANGUAGE_VALUE : resolvedExplainLang}
                onChange={(val) => {
                  if (val === CUSTOM_LANGUAGE_VALUE) {
                    setExplainCustomMode(true);
                    setConfigOpen(true);
                  } else {
                    updateExplanationLanguage(val, false);
                  }
                }}
                className="font-mono"
                options={[
                  ...LANGUAGE_PRESETS.map((lang) => ({
                    value: lang,
                    label: `Exp: ${lang}`,
                  })),
                  {
                    value: CUSTOM_LANGUAGE_VALUE,
                    label: `Exp: ${explainCustomMode ? resolvedExplainLang : t('studio.aiBridge.customLanguageOption')}`,
                  },
                ]}
              />
            </div>

            <Button
              variant="primary"
              size="sm"
              disabled={copyingPrompt}
              title={t('studio.aiBridge.copyPromptHint')}
              onClick={() => void handleQuickCopyPrompt()}
              className="shrink-0 whitespace-nowrap"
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
              variant="ghost"
              size="icon"
              aria-label={t('studio.aiBridge.customizePreview')}
              title={t('studio.aiBridge.customizePreview')}
              className="h-8 w-8 text-ink-secondary hover:text-ink"
              onClick={() => {
                setConfigOpen(true);
                void handleGeneratePreview();
              }}
            >
              <IconSliders size={15} />
            </Button>
          </div>
        </div>

        {mode !== 'audit_upgrade' ? (
          <p className="flex items-center gap-1.5 border-t border-hairline/70 pt-1.5 text-start text-[11px] leading-relaxed text-ink-secondary">
            <IconUpload size={13} className="shrink-0 text-accent" />
            <span>{t('studio.aiBridge.uploadMaterialNotice')}</span>
          </p>
        ) : null}
      </div>

      <DialogRoot open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent
          title={t('studio.aiBridge.dialogTitle')}
          description={t('studio.aiBridge.dialogDesc')}
          size="xl"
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {mode !== 'audit_upgrade' ? (
                <div className="space-y-1">
                  <label
                    htmlFor="ai-target-count"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    {t('studio.aiBridge.targetCountLabel')}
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
                      setTargetCount(Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null);
                    }}
                    className="h-10 w-full rounded-[10px] border border-control bg-surface-card px-3 font-mono text-sm text-ink placeholder:font-sans placeholder:text-xs placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>
              ) : null}

              <div className="space-y-1">
                <label
                  htmlFor="ai-style-samples"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  {t('studio.aiBridge.styleSamplesLabel')}
                </label>
                <input
                  id="ai-style-samples"
                  type="number"
                  min={0}
                  max={8}
                  value={styleSamples}
                  onChange={(e) =>
                    setStyleSamples(Math.max(0, Math.min(8, Number(e.target.value) || 0)))
                  }
                  className="h-10 w-full rounded-[10px] border border-control bg-surface-card px-3 font-mono text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div className="flex items-end pb-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={includeFullSpec}
                    onChange={(e) => setIncludeFullSpec(e.target.checked)}
                    className="h-4 w-4 accent-accent"
                  />
                  <span>{t('studio.aiBridge.includeFullSpecLabel')}</span>
                </label>
              </div>
            </div>

            {mode !== 'audit_upgrade' ? (
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-ink-secondary">
                  {t('studio.aiBridge.questionTypesLabel')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_QTYPES.map((qt) => {
                    const active = selectedTypes.includes(qt.id);
                    return (
                      <button
                        key={qt.id}
                        type="button"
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
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor="ai-user-notes" className="block text-xs font-medium text-ink-secondary">
                {t('studio.aiBridge.userNotesLabel')}
              </label>
              <textarea
                id="ai-user-notes"
                rows={2}
                value={userNotes}
                onChange={(e) => setUserNotes(e.target.value)}
                placeholder={t('studio.aiBridge.userNotesPlaceholder')}
                className="w-full rounded-[10px] border border-control bg-surface-card p-2.5 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<IconEye size={14} />}
                disabled={buildingPreview}
                onClick={() => void handleGeneratePreview()}
              >
                {buildingPreview
                  ? t('studio.aiBridge.generating')
                  : t('studio.aiBridge.refreshPreview')}
              </Button>

              {previewResult ? (
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-ink-muted">
                  <Badge tone="neutral">
                    ~{previewResult.context_summary.estimated_tokens} tokens
                  </Badge>
                  <Badge tone="neutral">
                    {previewResult.context_summary.style_samples_count} samples
                  </Badge>
                  <Badge tone="neutral">
                    {previewResult.context_summary.existing_topics_count} topics
                  </Badge>
                  <Badge tone="accent">
                    {previewResult.context_summary.exam_language ?? resolvedExamLang} /{' '}
                    {previewResult.context_summary.explanation_language ?? resolvedExplainLang}
                  </Badge>
                </div>
              ) : null}
            </div>

            <pre
              dir="ltr"
              className="max-h-72 overflow-auto rounded-[14px] border border-hairline bg-surface-subtle p-3.5 text-left font-mono text-xs leading-relaxed text-ink-secondary"
            >
              {previewResult?.prompt_text ?? t('studio.aiBridge.previewPlaceholder')}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={
                  guideCopied ? (
                    <IconCheck size={14} className="text-success" />
                  ) : (
                    <IconCopy size={14} />
                  )
                }
                disabled={copyingGuide}
                onClick={() => void handleCopyFullGuide()}
              >
                {guideCopied ? t('common.copied') : t('studio.aiBridge.copyFullGuide')}
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="ghost" onClick={() => setConfigOpen(false)}>
                  {t('common.close')}
                </Button>
                <Button
                  variant="primary"
                  leadingIcon={<IconCopy size={14} />}
                  onClick={async () => {
                    const built = previewResult ?? (await buildCurrentPrompt());
                    const ok = await aiPromptService.copyToClipboard(built.prompt_text);
                    if (ok) {
                      pushToast({
                        tone: 'success',
                        title: t('studio.aiBridge.customCopiedTitle'),
                        description: t('studio.aiBridge.customCopiedDesc', {
                          tokens: built.context_summary.estimated_tokens,
                        }),
                      });
                      setConfigOpen(false);
                    }
                  }}
                >
                  {t('studio.aiBridge.copyAndClose')}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </DialogRoot>
    </>
  );
}
