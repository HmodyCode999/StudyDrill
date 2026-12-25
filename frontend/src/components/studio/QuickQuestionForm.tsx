import { useState } from 'react';
import {
  Badge,
  Button,
  DoubleBezelPlate,
  IconClose,
  IconPlus,
  IconSave,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n, type TranslationKey } from '@/engine/i18n';
import { OPTION_LETTERS } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import { catalogService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { QuestionPayload, QuestionType, TopicWithDetails } from '@/types';

const QTYPE_TABS: Array<{ id: QuestionType; labelKey: TranslationKey }> = [
  { id: 'mcq', labelKey: 'qtype.mcq' },
  { id: 'multi', labelKey: 'qtype.multi' },
  { id: 'tf', labelKey: 'qtype.tf' },
  { id: 'short', labelKey: 'qtype.shortForm' },
  { id: 'order', labelKey: 'qtype.order' },
  { id: 'flash', labelKey: 'qtype.flashForm' },
];

export interface QuickQuestionFormProps {
  subjectId: string;
  chapterId: string;
  topics: TopicWithDetails[];
  defaultTopicId?: string | null;
  /** When true, omits the outer card frame and duplicate heading (used inside a modal Dialog). */
  embedded?: boolean;
  onCreated?: () => void;
}

export function QuickQuestionForm({
  subjectId,
  chapterId,
  topics,
  defaultTopicId = null,
  embedded = false,
  onCreated,
}: QuickQuestionFormProps) {
  const { t } = useI18n();
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);
  const pushToast = useUIStore((s) => s.pushToast);

  const [qtype, setQtype] = useState<QuestionType>('mcq');
  const [topicId, setTopicId] = useState<string>(defaultTopicId ?? '');
  const [prompt, setPrompt] = useState('');

  // Choice-based state
  const [options, setOptions] = useState<Array<{ text: string; feedback: string }>>([
    { text: '', feedback: '' },
    { text: '', feedback: '' },
    { text: '', feedback: '' },
    { text: '', feedback: '' },
  ]);
  const [mcqAnswer, setMcqAnswer] = useState(0);
  const [multiAnswers, setMultiAnswers] = useState<number[]>([0]);

  // True/False state
  const [tfAnswer, setTfAnswer] = useState(true);
  const [tfTrueFb, setTfTrueFb] = useState('');
  const [tfFalseFb, setTfFalseFb] = useState('');

  // Short / Order / Flash state
  const [shortAccepted, setShortAccepted] = useState('');
  const [orderItems, setOrderItems] = useState<string[]>(['', '', '']);
  const [flashBullets, setFlashBullets] = useState<string[]>(['', '']);

  // Metadata
  const [explanation, setExplanation] = useState('');
  const [hint, setHint] = useState('');
  const [ref, setRef] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setPrompt('');
    setOptions([
      { text: '', feedback: '' },
      { text: '', feedback: '' },
      { text: '', feedback: '' },
      { text: '', feedback: '' },
    ]);
    setMcqAnswer(0);
    setMultiAnswers([0]);
    setTfAnswer(true);
    setTfTrueFb('');
    setTfFalseFb('');
    setShortAccepted('');
    setOrderItems(['', '', '']);
    setFlashBullets(['', '']);
    setExplanation('');
    setHint('');
    setRef('');
    setTagsRaw('');
    setError(null);
  };

  const buildPayload = (): QuestionPayload => {
    if (qtype === 'mcq') {
      const cleaned = options
        .map((opt, idx) => ({ ...opt, origIdx: idx }))
        .filter((o) => o.text.trim().length > 0);
      if (cleaned.length < 2) {
        throw new Error(t('studio.quickQuestion.errMcqMinOptions'));
      }
      const mappedAnswer = cleaned.findIndex((o) => o.origIdx === mcqAnswer);
      if (mappedAnswer < 0) {
        throw new Error(t('studio.quickQuestion.errMcqAnswerText'));
      }
      const fb: Record<string, string> = {};
      cleaned.forEach((o, i) => {
        const letter = OPTION_LETTERS[i];
        if (letter && o.feedback.trim()) fb[letter] = o.feedback.trim();
      });
      return {
        options: cleaned.map((o) => o.text.trim()),
        answer: mappedAnswer,
        option_feedback: fb,
      };
    }

    if (qtype === 'multi') {
      const cleaned = options
        .map((opt, idx) => ({ ...opt, origIdx: idx }))
        .filter((o) => o.text.trim().length > 0);
      if (cleaned.length < 2) {
        throw new Error(t('studio.quickQuestion.errMultiMinOptions'));
      }
      const mappedAnswers = cleaned
        .map((o, i) => (multiAnswers.includes(o.origIdx) ? i : -1))
        .filter((i) => i >= 0);
      if (mappedAnswers.length < 2) {
        throw new Error(t('studio.quickQuestion.errMultiMinAnswers'));
      }
      const fb: Record<string, string> = {};
      cleaned.forEach((o, i) => {
        const letter = OPTION_LETTERS[i];
        if (letter && o.feedback.trim()) fb[letter] = o.feedback.trim();
      });
      return {
        options: cleaned.map((o) => o.text.trim()),
        answers: mappedAnswers,
        option_feedback: fb,
      };
    }

    if (qtype === 'tf') {
      const fb: Record<string, string> = {};
      if (tfTrueFb.trim()) fb.A = tfTrueFb.trim();
      if (tfFalseFb.trim()) fb.B = tfFalseFb.trim();
      return {
        answer: tfAnswer,
        option_feedback: fb,
      };
    }

    if (qtype === 'short') {
      const accepted = shortAccepted
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (accepted.length === 0) {
        throw new Error(t('studio.quickQuestion.errShortMin'));
      }
      return { accepted };
    }

    if (qtype === 'order') {
      const items = orderItems.map((s) => s.trim()).filter(Boolean);
      if (items.length < 2) {
        throw new Error(t('studio.quickQuestion.errOrderMin'));
      }
      return { items };
    }

    const bullets = flashBullets.map((s) => s.trim()).filter(Boolean);
    if (bullets.length === 0) {
      throw new Error(t('studio.quickQuestion.errFlashMin'));
    }
    return { bullets };
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!prompt.trim()) {
      setError(t('studio.quickQuestion.errPromptRequired'));
      return;
    }

    let payload: QuestionPayload;
    try {
      payload = buildPayload();
    } catch (err) {
      setError(formatErrorWithI18n(err, t, 'studio.quickQuestion.errCheckFields'));
      return;
    }

    const tags = tagsRaw
      .split(/[,\u060c]/)
      .map((tag) => tag.trim())
      .filter(Boolean);

    setSaving(true);
    setError(null);
    try {
      await catalogService.createQuestion({
        subject_id: subjectId,
        chapter_id: chapterId,
        topic_id: topicId || null,
        qtype,
        prompt: prompt.trim(),
        payload,
        explanation: explanation.trim(),
        hint: hint.trim(),
        ref: ref.trim(),
        tags,
        source: 'Mine',
      });
      await refreshCatalog();
      await loadChapterDetail(chapterId);
      pushToast({
        tone: 'success',
        title: t('studio.quickQuestion.createdToast'),
      });
      resetForm();
      onCreated?.();
    } catch (err) {
      setError(formatErrorWithI18n(err, t, 'studio.quickQuestion.errSave'));
    } finally {
      setSaving(false);
    }
  };

  const formBody = (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2.5',
          !embedded && 'border-b border-hairline pb-3'
        )}
      >
        {!embedded ? (
          <div>
            <h2 className="text-sm font-semibold text-ink">
              {t('studio.quickQuestion.title')}
            </h2>
            <p className="text-xs text-ink-muted">{t('studio.quickQuestion.subtitle')}</p>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-1.5">
          {QTYPE_TABS.map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setQtype(tabItem.id)}
              className={cn(
                'cursor-pointer whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                qtype === tabItem.id
                  ? 'border-accent bg-accent/14 text-accent'
                  : 'border-hairline bg-surface-subtle text-ink-secondary hover:text-ink'
              )}
            >
              {t(tabItem.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[10px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
        >
          {error}
        </div>
      ) : null}

      <div className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="qq-prompt" className="text-xs font-medium text-ink">
              {t('studio.quickQuestion.promptLabel')} <span className="text-danger">*</span>
            </label>
            <div className="flex items-center gap-2">
              <label htmlFor="qq-topic" className="shrink-0 text-xs text-ink-muted">
                {t('studio.quickQuestion.topicLabel')}
              </label>
              <Select
                id="qq-topic"
                size="sm"
                value={topicId}
                onChange={setTopicId}
                className="w-52 max-w-full bg-surface-subtle"
                options={[
                  { value: '', label: t('common.generalInChapter') },
                  ...topics.map((topic) => ({
                    value: topic.id,
                    label: topic.title,
                    badge: topic.slug,
                  })),
                ]}
              />
            </div>
          </div>
          <textarea
            id="qq-prompt"
            dir="auto"
            rows={2}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t('studio.quickQuestion.promptPlaceholder')}
            className="w-full rounded-[10px] border border-control bg-surface-subtle p-3 text-sm text-ink focus:border-accent focus:outline-none"
          />
        </div>
      </div>

        {/* Dynamic Type Body */}
        {qtype === 'mcq' || qtype === 'multi' ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">
                {t('studio.quickQuestion.optionsHeading')}
              </span>
              {options.length < 6 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={<IconPlus size={13} />}
                  onClick={() => setOptions((prev) => [...prev, { text: '', feedback: '' }])}
                >
                  {t('studio.quickQuestion.addOption')}
                </Button>
              ) : null}
            </div>
            <div className="space-y-2">
              {options.map((opt, idx) => {
                const letter = OPTION_LETTERS[idx] ?? String(idx + 1);
                const isCorrect =
                  qtype === 'mcq' ? mcqAnswer === idx : multiAnswers.includes(idx);
                return (
                  <div
                    key={idx}
                    className={cn(
                      'rounded-[10px] border p-2.5 transition-colors',
                      isCorrect
                        ? 'border-success/40 bg-success/8'
                        : 'border-hairline bg-surface-subtle/60'
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type={qtype === 'mcq' ? 'radio' : 'checkbox'}
                        name="qq-correct-choice"
                        checked={isCorrect}
                        aria-label={t('studio.quickQuestion.markCorrectAria', { letter })}
                        onChange={() => {
                          if (qtype === 'mcq') {
                            setMcqAnswer(idx);
                          } else {
                            setMultiAnswers((prev) =>
                              prev.includes(idx)
                                ? prev.filter((i) => i !== idx)
                                : [...prev, idx]
                            );
                          }
                        }}
                        className="h-4 w-4 accent-success"
                      />
                      <Badge tone={isCorrect ? 'success' : 'neutral'} className="font-mono">
                        {letter}
                      </Badge>
                      <input
                        type="text"
                        dir="auto"
                        value={opt.text}
                        onChange={(e) => {
                          const val = e.target.value;
                          setOptions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, text: val } : item))
                          );
                        }}
                        placeholder={t('studio.quickQuestion.optionPlaceholder', { letter })}
                        className="h-9 flex-1 rounded-[9px] border border-control bg-surface-card px-3 text-xs text-ink focus:border-accent focus:outline-none"
                      />
                      {options.length > 2 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={t('studio.quickQuestion.removeOptionAria', { letter })}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-ink-muted hover:bg-danger/10 hover:text-danger"
                        >
                          <IconClose size={13} />
                        </button>
                      ) : null}
                    </div>
                    <input
                      type="text"
                      dir="auto"
                      value={opt.feedback}
                      onChange={(e) => {
                        const val = e.target.value;
                        setOptions((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, feedback: val } : item
                          )
                        );
                      }}
                      placeholder={t('studio.quickQuestion.optionFeedbackPlaceholder', {
                        lower: letter.toLowerCase(),
                        letter,
                      })}
                      className="mt-2 h-8 w-full rounded-[8px] border border-control bg-surface-card/70 px-3 text-xs text-ink-secondary placeholder:text-ink-muted focus:border-accent focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {qtype === 'tf' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div
              className={cn(
                'space-y-2 rounded-[10px] border p-3',
                tfAnswer ? 'border-success/45 bg-success/8' : 'border-hairline bg-surface-subtle/60'
              )}
            >
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                <input
                  type="radio"
                  name="qq-tf"
                  checked={tfAnswer}
                  onChange={() => setTfAnswer(true)}
                  className="accent-success"
                />
                <span>{t('common.trueOptionLabel')}</span>
              </label>
              <input
                type="text"
                dir="auto"
                value={tfTrueFb}
                onChange={(e) => setTfTrueFb(e.target.value)}
                placeholder={t('studio.quickQuestion.tfTrueFbPlaceholder')}
                className="h-9 w-full rounded-[9px] border border-control bg-surface-card px-3 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div
              className={cn(
                'space-y-2 rounded-[10px] border p-3',
                !tfAnswer ? 'border-success/45 bg-success/8' : 'border-hairline bg-surface-subtle/60'
              )}
            >
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                <input
                  type="radio"
                  name="qq-tf"
                  checked={!tfAnswer}
                  onChange={() => setTfAnswer(false)}
                  className="accent-success"
                />
                <span>{t('common.falseOptionLabel')}</span>
              </label>
              <input
                type="text"
                dir="auto"
                value={tfFalseFb}
                onChange={(e) => setTfFalseFb(e.target.value)}
                placeholder={t('studio.quickQuestion.tfFalseFbPlaceholder')}
                className="h-9 w-full rounded-[9px] border border-control bg-surface-card px-3 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>
        ) : null}

        {qtype === 'short' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="qq-short-ans" className="block text-xs font-medium text-ink">
                {t('studio.quickQuestion.shortAcceptedLabel')}{' '}
                <span className="text-danger">*</span>
              </label>
              <input
                id="qq-short-ans"
                type="text"
                dir="auto"
                value={shortAccepted}
                onChange={(e) => setShortAccepted(e.target.value)}
                placeholder="RPO | Recovery Point Objective"
                className="h-10 w-full rounded-[10px] border border-control bg-surface-subtle px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="qq-hint" className="block text-xs font-medium text-ink-secondary">
                {t('studio.quickQuestion.hintOptionalLabel')}
              </label>
              <input
                id="qq-hint"
                type="text"
                dir="auto"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder={t('studio.quickQuestion.hintPlaceholder')}
                className="h-10 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>
        ) : null}

        {qtype === 'order' ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">
                {t('studio.quickQuestion.orderHeading')}
              </span>
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<IconPlus size={13} />}
                onClick={() => setOrderItems((prev) => [...prev, ''])}
              >
                {t('studio.quickQuestion.addStep')}
              </Button>
            </div>
            {orderItems.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Badge tone="accent" className="font-mono">
                  {idx + 1}
                </Badge>
                <input
                  type="text"
                  dir="auto"
                  value={item}
                  onChange={(e) => {
                    const val = e.target.value;
                    setOrderItems((prev) => prev.map((it, i) => (i === idx ? val : it)));
                  }}
                  placeholder={t('studio.quickQuestion.stepPlaceholder', { num: idx + 1 })}
                  className="h-9 flex-1 rounded-[10px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
                />
                {orderItems.length > 2 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setOrderItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-ink-muted hover:text-danger"
                  >
                    <IconClose size={13} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {qtype === 'flash' ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">
                {t('studio.quickQuestion.flashHeading')}
              </span>
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<IconPlus size={13} />}
                onClick={() => setFlashBullets((prev) => [...prev, ''])}
              >
                {t('studio.quickQuestion.addBullet')}
              </Button>
            </div>
            {flashBullets.map((bullet, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  dir="auto"
                  value={bullet}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFlashBullets((prev) => prev.map((it, i) => (i === idx ? val : it)));
                  }}
                  placeholder={t('studio.quickQuestion.bulletPlaceholder')}
                  className="h-9 flex-1 rounded-[10px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
                />
                {flashBullets.length > 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setFlashBullets((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-ink-muted hover:text-danger"
                  >
                    <IconClose size={13} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {/* Shared Meta Row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1 sm:col-span-3">
            <label htmlFor="qq-explain" className="block text-xs font-medium text-ink-secondary">
              {t('studio.quickQuestion.explainOptionalLabel')}
            </label>
            <input
              id="qq-explain"
              type="text"
              dir="auto"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder={t('studio.quickQuestion.explainPlaceholder')}
              className="h-10 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>
          <div className="space-y-1 sm:col-span-1">
            <label htmlFor="qq-ref" className="block text-xs font-medium text-ink-secondary">
              {t('studio.quickQuestion.refLabel')}
            </label>
            <input
              id="qq-ref"
              type="text"
              dir="auto"
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              placeholder="Lecture 3 - Slide 12"
              className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="qq-tags" className="block text-xs font-medium text-ink-secondary">
              {t('studio.quickQuestion.tagsLabel')}
            </label>
            <input
              id="qq-tags"
              type="text"
              dir="auto"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="RPO, RTO"
              className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
          <Button variant="ghost" onClick={resetForm} disabled={saving}>
            {t('studio.quickQuestion.clearFields')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            leadingIcon={<IconSave size={15} />}
            disabled={saving}
          >
            {saving ? t('common.saving') : t('studio.quickQuestion.submitBtn')}
          </Button>
        </div>
      </form>
  );

  return embedded ? formBody : <DoubleBezelPlate padding="md">{formBody}</DoubleBezelPlate>;
}
