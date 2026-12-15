import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  DialogContent,
  DialogRoot,
  IconClose,
  IconPlus,
  IconSave,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { OPTION_LETTERS } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import { catalogService } from '@/services';
import { useUIStore } from '@/stores';
import type {
  FlashPayload,
  McqPayload,
  MultiPayload,
  OrderPayload,
  Question,
  QuestionPayload,
  ShortPayload,
  TfPayload,
  Topic,
} from '@/types';

export interface QuestionEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  question: Question | null;
  topics?: Topic[];
  onSaved?: (updated: Question) => void;
}

export function QuestionEditDialog({
  open,
  onOpenChange,
  question,
  topics = [],
  onSaved,
}: QuestionEditDialogProps) {
  const { t } = useI18n();
  const pushToast = useUIStore((s) => s.pushToast);

  const [prompt, setPrompt] = useState('');
  const [topicId, setTopicId] = useState('');
  const [options, setOptions] = useState<Array<{ text: string; feedback: string }>>([]);
  const [mcqAnswer, setMcqAnswer] = useState(0);
  const [multiAnswers, setMultiAnswers] = useState<number[]>([]);
  const [tfAnswer, setTfAnswer] = useState(true);
  const [tfTrueFb, setTfTrueFb] = useState('');
  const [tfFalseFb, setTfFalseFb] = useState('');
  const [shortAccepted, setShortAccepted] = useState('');
  const [orderItems, setOrderItems] = useState<string[]>([]);
  const [flashBullets, setFlashBullets] = useState<string[]>([]);
  const [explanation, setExplanation] = useState('');
  const [hint, setHint] = useState('');
  const [ref, setRef] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !question) return;
    setError(null);
    setPrompt(question.prompt);
    setTopicId(question.topic_id ?? '');
    setExplanation(question.explanation ?? '');
    setHint(question.hint ?? '');
    setRef(question.ref ?? '');
    setTagsRaw((question.tags ?? []).join(', '));

    if (question.qtype === 'mcq') {
      const p = question.payload as McqPayload;
      const fb = p.option_feedback ?? {};
      setOptions(
        (p.options ?? []).map((text, idx) => {
          const letter = OPTION_LETTERS[idx] ?? '';
          return {
            text,
            feedback: fb[letter] ?? fb[letter.toLowerCase()] ?? '',
          };
        })
      );
      setMcqAnswer(p.answer ?? 0);
    } else if (question.qtype === 'multi') {
      const p = question.payload as MultiPayload;
      const fb = p.option_feedback ?? {};
      setOptions(
        (p.options ?? []).map((text, idx) => {
          const letter = OPTION_LETTERS[idx] ?? '';
          return {
            text,
            feedback: fb[letter] ?? fb[letter.toLowerCase()] ?? '',
          };
        })
      );
      setMultiAnswers(p.answers ?? []);
    } else if (question.qtype === 'tf') {
      const p = question.payload as TfPayload;
      const fb = p.option_feedback ?? {};
      setTfAnswer(Boolean(p.answer));
      setTfTrueFb(fb.A ?? fb.a ?? '');
      setTfFalseFb(fb.B ?? fb.b ?? '');
    } else if (question.qtype === 'short') {
      const p = question.payload as ShortPayload;
      setShortAccepted((p.accepted ?? []).join(' | '));
    } else if (question.qtype === 'order') {
      const p = question.payload as OrderPayload;
      setOrderItems([...(p.items ?? [])]);
    } else if (question.qtype === 'flash') {
      const p = question.payload as FlashPayload;
      setFlashBullets([...(p.bullets ?? [])]);
    }
  }, [open, question]);

  if (!question) return null;

  const buildPayload = (): QuestionPayload => {
    if (question.qtype === 'mcq') {
      const cleaned = options
        .map((opt, idx) => ({ ...opt, origIdx: idx }))
        .filter((o) => o.text.trim().length > 0);
      if (cleaned.length < 2) throw new Error(t('drill.editDialog.errMinOptions'));
      const mappedAnswer = cleaned.findIndex((o) => o.origIdx === mcqAnswer);
      if (mappedAnswer < 0) throw new Error(t('drill.editDialog.errMcqValid'));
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

    if (question.qtype === 'multi') {
      const cleaned = options
        .map((opt, idx) => ({ ...opt, origIdx: idx }))
        .filter((o) => o.text.trim().length > 0);
      if (cleaned.length < 2) throw new Error(t('drill.editDialog.errMinOptions'));
      const mapped = cleaned
        .map((o, i) => (multiAnswers.includes(o.origIdx) ? i : -1))
        .filter((i) => i >= 0);
      if (mapped.length === 0) throw new Error(t('drill.editDialog.errMultiMin'));
      const fb: Record<string, string> = {};
      cleaned.forEach((o, i) => {
        const letter = OPTION_LETTERS[i];
        if (letter && o.feedback.trim()) fb[letter] = o.feedback.trim();
      });
      return {
        options: cleaned.map((o) => o.text.trim()),
        answers: mapped,
        option_feedback: fb,
      };
    }

    if (question.qtype === 'tf') {
      const fb: Record<string, string> = {};
      if (tfTrueFb.trim()) fb.A = tfTrueFb.trim();
      if (tfFalseFb.trim()) fb.B = tfFalseFb.trim();
      return { answer: tfAnswer, option_feedback: fb };
    }

    if (question.qtype === 'short') {
      const accepted = shortAccepted
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (accepted.length === 0) throw new Error(t('drill.editDialog.errShortMin'));
      return { accepted };
    }

    if (question.qtype === 'order') {
      const items = orderItems.map((s) => s.trim()).filter(Boolean);
      if (items.length < 2) throw new Error(t('drill.editDialog.errOrderMin'));
      return { items };
    }

    const bullets = flashBullets.map((s) => s.trim()).filter(Boolean);
    if (bullets.length === 0) throw new Error(t('drill.editDialog.errFlashMin'));
    return { bullets };
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!prompt.trim()) {
      setError(t('drill.editDialog.errPrompt'));
      return;
    }

    let payload: QuestionPayload;
    try {
      payload = buildPayload();
    } catch (err) {
      setError(formatErrorWithI18n(err, t, 'drill.editDialog.errFields'));
      return;
    }

    const tags = tagsRaw
      .split(/[,\u060c]/)
      .map((tag) => tag.trim())
      .filter(Boolean);

    setSaving(true);
    setError(null);
    try {
      const updated = await catalogService.updateQuestion(question.id, {
        prompt: prompt.trim(),
        topic_id: topicId || null,
        payload,
        explanation: explanation.trim(),
        hint: hint.trim(),
        ref: ref.trim(),
        tags,
      });
      const merged: Question = {
        ...updated,
        progress: question.progress ?? updated.progress,
      };
      pushToast({ tone: 'success', title: t('drill.editDialog.savedToast') });
      onSaved?.(merged);
      onOpenChange(false);
    } catch (err) {
      setError(formatErrorWithI18n(err, t, 'drill.editDialog.errSave'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('drill.editDialog.title', { id: question.id })}
        description={t('drill.editDialog.description')}
        size="xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="rounded-[10px] border border-danger/35 bg-danger/10 px-3 py-2 text-xs text-danger"
            >
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="qe-prompt" className="block text-xs font-medium text-ink">
                {t('drill.editDialog.promptLabel')}
              </label>
              <textarea
                id="qe-prompt"
                dir="auto"
                rows={2}
                required
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="w-full rounded-[10px] border border-control bg-surface-subtle p-2.5 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            {topics.length > 0 ? (
              <div className="space-y-1">
                <label htmlFor="qe-topic" className="block text-xs font-medium text-ink-secondary">
                  {t('drill.editDialog.topicLabel')}
                </label>
                <Select
                  id="qe-topic"
                  value={topicId}
                  onChange={setTopicId}
                  className="w-full bg-surface-subtle text-xs"
                  options={[
                    { value: '', label: t('common.noSpecificTopic') },
                    ...topics.map((topic) => ({
                      value: topic.id,
                      label: topic.title,
                    })),
                  ]}
                />
              </div>
            ) : null}
          </div>

          {question.qtype === 'mcq' || question.qtype === 'multi' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">
                  {t('drill.editDialog.optionsHeading')}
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

              <div className="max-h-60 space-y-2 overflow-y-auto pe-1">
                {options.map((opt, idx) => {
                  const letter = OPTION_LETTERS[idx] ?? String(idx + 1);
                  const isCorrect =
                    question.qtype === 'mcq'
                      ? mcqAnswer === idx
                      : multiAnswers.includes(idx);
                  return (
                    <div
                      key={idx}
                      className={cn(
                        'rounded-[10px] border p-2.5',
                        isCorrect
                          ? 'border-success/45 bg-success/8'
                          : 'border-hairline bg-surface-subtle/60'
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type={question.qtype === 'mcq' ? 'radio' : 'checkbox'}
                          name="qe-answer"
                          checked={isCorrect}
                          aria-label={t('drill.editDialog.correctOptionAria', { letter })}
                          onChange={() => {
                            if (question.qtype === 'mcq') setMcqAnswer(idx);
                            else {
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
                              prev.map((it, i) => (i === idx ? { ...it, text: val } : it))
                            );
                          }}
                          className="h-9 flex-1 rounded-[8px] border border-control bg-surface-card px-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                        />
                        {options.length > 2 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setOptions((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={t('studio.quickQuestion.removeOptionAria', { letter })}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-ink-muted hover:text-danger"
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
                            prev.map((it, i) => (i === idx ? { ...it, feedback: val } : it))
                          );
                        }}
                        placeholder={t('drill.editDialog.feedbackPlaceholder', {
                          lower: letter.toLowerCase(),
                        })}
                        className="mt-1.5 h-8 w-full rounded-[8px] border border-control bg-surface-card/75 px-2.5 text-xs text-ink-secondary focus:border-accent focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {question.qtype === 'tf' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div
                className={cn(
                  'space-y-2 rounded-[10px] border p-3',
                  tfAnswer
                    ? 'border-success/45 bg-success/8'
                    : 'border-hairline bg-surface-subtle/60'
                )}
              >
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                  <input
                    type="radio"
                    name="qe-tf"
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
                  placeholder={t('drill.editDialog.tfTrueFbPlaceholder')}
                  className="h-9 w-full rounded-[8px] border border-control bg-surface-card px-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div
                className={cn(
                  'space-y-2 rounded-[10px] border p-3',
                  !tfAnswer
                    ? 'border-success/45 bg-success/8'
                    : 'border-hairline bg-surface-subtle/60'
                )}
              >
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                  <input
                    type="radio"
                    name="qe-tf"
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
                  placeholder={t('drill.editDialog.tfFalseFbPlaceholder')}
                  className="h-9 w-full rounded-[8px] border border-control bg-surface-card px-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>
          ) : null}

          {question.qtype === 'short' ? (
            <div className="space-y-1">
              <label htmlFor="qe-short" className="block text-xs font-medium text-ink">
                {t('drill.editDialog.shortLabel')}
              </label>
              <input
                id="qe-short"
                type="text"
                dir="auto"
                value={shortAccepted}
                onChange={(e) => setShortAccepted(e.target.value)}
                className="h-10 w-full rounded-[10px] border border-control bg-surface-subtle px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
          ) : null}

          {question.qtype === 'order' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">
                  {t('drill.editDialog.orderHeading')}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={<IconPlus size={13} />}
                  onClick={() => setOrderItems((prev) => [...prev, ''])}
                >
                  {t('drill.editDialog.addStepShort')}
                </Button>
              </div>
              {orderItems.map((it, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Badge tone="accent" className="font-mono">
                    {idx + 1}
                  </Badge>
                  <input
                    type="text"
                    dir="auto"
                    value={it}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOrderItems((prev) => prev.map((x, i) => (i === idx ? val : x)));
                    }}
                    className="h-9 flex-1 rounded-[8px] border border-control bg-surface-subtle px-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              ))}
            </div>
          ) : null}

          {question.qtype === 'flash' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">
                  {t('drill.editDialog.flashHeading')}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={<IconPlus size={13} />}
                  onClick={() => setFlashBullets((prev) => [...prev, ''])}
                >
                  {t('drill.editDialog.addBulletShort')}
                </Button>
              </div>
              {flashBullets.map((b, idx) => (
                <input
                  key={idx}
                  type="text"
                  dir="auto"
                  value={b}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFlashBullets((prev) => prev.map((x, i) => (i === idx ? val : x)));
                  }}
                  className="h-9 w-full rounded-[8px] border border-control bg-surface-subtle px-2.5 text-xs text-ink focus:border-accent focus:outline-none"
                />
              ))}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="qe-hint" className="block text-xs font-medium text-ink-secondary">
                {t('drill.editDialog.hintLabel')}
              </label>
              <input
                id="qe-hint"
                type="text"
                dir="auto"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="qe-ref" className="block text-xs font-medium text-ink-secondary">
                {t('drill.editDialog.refLabel')}
              </label>
              <input
                id="qe-ref"
                type="text"
                dir="auto"
                value={ref}
                onChange={(e) => setRef(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="qe-explain" className="block text-xs font-medium text-ink-secondary">
                {t('drill.editDialog.explainLabel')}
              </label>
              <textarea
                id="qe-explain"
                dir="auto"
                rows={2}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                className="w-full rounded-[10px] border border-control bg-surface-subtle p-2.5 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="qe-tags" className="block text-xs font-medium text-ink-secondary">
                {t('drill.editDialog.tagsLabel')}
              </label>
              <input
                id="qe-tags"
                type="text"
                dir="auto"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="ResourceManager, NameNode"
                className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              leadingIcon={<IconSave size={15} />}
              disabled={saving}
            >
              {saving ? t('common.saving') : t('common.saveChanges')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </DialogRoot>
  );
}
