import { useEffect, useRef, useState } from 'react';
import {
  Badge,
  BidiText,
  Button,
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconCheckCircle,
  IconClose,
  IconCode,
  IconErrorCircle,
  IconPlus,
  IconTrash,
  detectDir,
} from '@/components/primitives';
import { useI18n, type TranslationKey } from '@/engine/i18n';
import { OPTION_LETTERS, remapOptionFeedbackAfterRemoval } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import type {
  FlashPayload,
  McqPayload,
  MultiPayload,
  OrderPayload,
  QuestionType,
  SdtfParsedQuestion,
  ShortPayload,
  TfPayload,
} from '@/types';

const PREVIEW_TYPE_LABEL_KEYS: Record<QuestionType, TranslationKey> = {
  mcq: 'qtype.mcq',
  multi: 'qtype.multi',
  tf: 'qtype.tf',
  short: 'qtype.shortForm',
  order: 'qtype.order',
  flash: 'qtype.flashForm',
};

export interface VisualQuestionCardProps {
  question: SdtfParsedQuestion;
  index: number;
  sourceLines?: string[];
  isActive?: boolean;
  isModified?: boolean;
  topicTitle: string | null;
  revealAllFeedback: boolean;
  editable: boolean;
  onRequestSingleEdit?: () => void;
  onExitSingleEdit?: () => void;
  onUpdateQuestion?: (original: SdtfParsedQuestion, updated: SdtfParsedQuestion) => void;
  onDeleteQuestion?: (target: SdtfParsedQuestion) => void;
  onJumpToLine?: (line: number, endLine?: number) => void;
}

function InlineEditableText({
  value,
  onCommit,
  placeholder,
  multiline = false,
  dir,
  ariaLabel,
  className,
}: {
  value: string;
  onCommit: (next: string) => void;
  placeholder?: string;
  multiline?: boolean;
  dir?: 'rtl' | 'ltr' | 'auto';
  ariaLabel?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const timerRef = useRef<number | null>(null);
  const latestDraftRef = useRef(value);
  const lastCommittedRef = useRef(value);

  useEffect(() => {
    if (!focused && value !== latestDraftRef.current) {
      setDraft(value);
      latestDraftRef.current = value;
      lastCommittedRef.current = value;
    }
  }, [value, focused]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const commitNow = (next: string) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (next !== lastCommittedRef.current) {
      lastCommittedRef.current = next;
      onCommit(next);
    }
  };

  const handleChange = (next: string) => {
    setDraft(next);
    latestDraftRef.current = next;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      commitNow(latestDraftRef.current);
    }, 280);
  };

  if (multiline) {
    return (
      <textarea
        dir={dir ?? 'auto'}
        aria-label={ariaLabel}
        value={draft}
        placeholder={placeholder}
        rows={Math.max(1, draft.split('\n').length)}
        onFocus={() => setFocused(true)}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={() => {
          setFocused(false);
          commitNow(latestDraftRef.current);
        }}
        className={cn(
          'w-full resize-none rounded-[8px] border border-transparent bg-transparent px-1.5 py-0.5 transition-colors hover:border-hairline focus:border-accent focus:bg-surface-card focus:outline-none',
          className
        )}
      />
    );
  }

  return (
    <input
      type="text"
      dir={dir ?? 'auto'}
      aria-label={ariaLabel}
      value={draft}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={() => {
        setFocused(false);
        commitNow(latestDraftRef.current);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={cn(
        'w-full rounded-[6px] border border-transparent bg-transparent px-1.5 py-0.5 transition-colors hover:border-hairline focus:border-accent focus:bg-surface-card focus:outline-none',
        className
      )}
    />
  );
}

export function VisualQuestionCard({
  question,
  index,
  sourceLines,
  isActive = false,
  isModified = false,
  topicTitle,
  revealAllFeedback,
  editable,
  onRequestSingleEdit,
  onExitSingleEdit,
  onUpdateQuestion,
  onDeleteQuestion,
  onJumpToLine,
}: VisualQuestionCardProps) {
  const { t, isRTL } = useI18n();
  const uiDir = isRTL ? 'rtl' : 'ltr';
  const promptDir = detectDir(question.prompt, uiDir);
  const [clickedOption, setClickedOption] = useState<number | null>(null);
  const [showMetaEditor, setShowMetaEditor] = useState(false);
  const [shortRevealedLocally, setShortRevealedLocally] = useState(false);
  const [modifiedFields, setModifiedFields] = useState<Set<string>>(() => new Set());

  const findExactLine = (pattern: RegExp, occurrence = 0): number => {
    if (!sourceLines || sourceLines.length === 0) return question.start_line;
    const startIdx = Math.max(0, question.start_line - 1);
    const endIdx = Math.min(sourceLines.length - 1, question.end_line - 1);
    let seen = 0;
    for (let i = startIdx; i <= endIdx; i += 1) {
      const trimmed = (sourceLines[i] ?? '').trim();
      if (pattern.test(trimmed)) {
        if (seen === occurrence) return i + 1;
        seen += 1;
      }
    }
    return question.start_line;
  };

  const jumpToExactLine = (pattern: RegExp, occurrence = 0) => {
    if (!onJumpToLine) return;
    const exact = findExactLine(pattern, occurrence);
    onJumpToLine(exact, exact);
  };

  const markFieldModified = (fieldKey: string) => {
    setModifiedFields((prev) => {
      if (prev.has(fieldKey)) return prev;
      const next = new Set(prev);
      next.add(fieldKey);
      return next;
    });
  };

  const emitUpdate = (patch: Partial<SdtfParsedQuestion>, fieldKey?: string) => {
    if (!onUpdateQuestion) return;
    if (fieldKey) markFieldModified(fieldKey);
    onUpdateQuestion(question, { ...question, ...patch });
  };

  const renderChoiceBody = () => {
    const payload = question.payload as McqPayload | MultiPayload;
    const options = payload.options ?? [];
    const feedback = payload.option_feedback ?? {};
    const correctSet = new Set<number>(
      question.qtype === 'mcq'
        ? [(payload as McqPayload).answer]
        : (payload as MultiPayload).answers ?? []
    );

    const toggleCorrectOption = (optIdx: number) => {
      if (!editable) {
        setClickedOption(clickedOption === optIdx ? null : optIdx);
        return;
      }
      if (question.qtype === 'mcq') {
        emitUpdate({
          payload: { ...payload, answer: optIdx } as McqPayload,
        });
        return;
      }
      const nextAnswers = correctSet.has(optIdx)
        ? Array.from(correctSet).filter((i) => i !== optIdx)
        : [...Array.from(correctSet), optIdx].sort((a, b) => a - b);
      if (nextAnswers.length === 0) return;
      if (nextAnswers.length === 1) {
        emitUpdate({
          qtype: 'mcq',
          payload: {
            options,
            answer: nextAnswers[0]!,
            option_feedback: feedback,
          },
        });
      } else {
        emitUpdate({
          qtype: 'multi',
          payload: {
            options,
            answers: nextAnswers,
            option_feedback: feedback,
          },
        });
      }
    };

    const promoteToMultiAndToggle = (optIdx: number) => {
      if (!editable) return;
      const nextAnswers = correctSet.has(optIdx)
        ? Array.from(correctSet).filter((i) => i !== optIdx)
        : [...Array.from(correctSet), optIdx].sort((a, b) => a - b);
      if (nextAnswers.length === 0) return;
      if (nextAnswers.length === 1) {
        emitUpdate({
          qtype: 'mcq',
          payload: { options, answer: nextAnswers[0]!, option_feedback: feedback },
        });
      } else {
        emitUpdate({
          qtype: 'multi',
          payload: { options, answers: nextAnswers, option_feedback: feedback },
        });
      }
    };

    const updateOptionText = (optIdx: number, nextText: string) => {
      const cleaned = nextText.trim();
      if (!cleaned) return;
      const nextOptions = options.map((o, i) => (i === optIdx ? cleaned : o));
      emitUpdate(
        {
          payload:
            question.qtype === 'mcq'
              ? { options: nextOptions, answer: (payload as McqPayload).answer, option_feedback: feedback }
              : { options: nextOptions, answers: (payload as MultiPayload).answers, option_feedback: feedback },
        },
        `opt-${optIdx}`
      );
    };

    const updateOptionFeedback = (letter: string, nextFb: string) => {
      const nextFeedback = { ...feedback };
      if (nextFb.trim()) {
        nextFeedback[letter] = nextFb.trim();
      } else {
        delete nextFeedback[letter];
        delete nextFeedback[letter.toLowerCase()];
      }
      emitUpdate(
        {
          payload:
            question.qtype === 'mcq'
              ? { options, answer: (payload as McqPayload).answer, option_feedback: nextFeedback }
              : { options, answers: (payload as MultiPayload).answers, option_feedback: nextFeedback },
        },
        `fb-${letter}`
      );
    };

    const addOption = () => {
      if (options.length >= OPTION_LETTERS.length) return;
      const letter = OPTION_LETTERS[options.length] ?? String(options.length + 1);
      const nextOptions = [...options, t('studio.visual.newOptionDefault', { letter })];
      emitUpdate({
        payload:
          question.qtype === 'mcq'
            ? { options: nextOptions, answer: (payload as McqPayload).answer, option_feedback: feedback }
            : { options: nextOptions, answers: (payload as MultiPayload).answers, option_feedback: feedback },
      });
    };

    const removeOption = (optIdx: number) => {
      if (options.length <= 2) return;
      const nextOptions = options.filter((_, i) => i !== optIdx);
      const nextFeedback = remapOptionFeedbackAfterRemoval(feedback, optIdx, options.length);
      if (question.qtype === 'mcq') {
        const curAns = (payload as McqPayload).answer;
        const nextAns = curAns === optIdx ? 0 : curAns > optIdx ? curAns - 1 : curAns;
        emitUpdate({
          payload: { options: nextOptions, answer: nextAns, option_feedback: nextFeedback },
        });
      } else {
        const nextAnswers = (payload as MultiPayload).answers
          .filter((i) => i !== optIdx)
          .map((i) => (i > optIdx ? i - 1 : i));
        const ensured = nextAnswers.length > 0 ? nextAnswers : [0];
        emitUpdate({
          qtype: ensured.length > 1 ? 'multi' : 'mcq',
          payload:
            ensured.length > 1
              ? { options: nextOptions, answers: ensured, option_feedback: nextFeedback }
              : { options: nextOptions, answer: ensured[0]!, option_feedback: nextFeedback },
        });
      }
    };

    return (
      <div dir={promptDir} className="mt-2.5 space-y-1.5 text-start">
        {options.map((optText, optIdx) => {
          const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);
          const isCorrect = correctSet.has(optIdx);
          const fbText = feedback[letter] ?? feedback[letter.toLowerCase()] ?? '';
          const isSelected = clickedOption === optIdx;
          const isOptModified = modifiedFields.has(`opt-${optIdx}`);
          const showCorrectVisual =
            isCorrect && (revealAllFeedback || (!editable && isSelected));
          const showFeedback = revealAllFeedback
            ? editable || Boolean(fbText)
            : !editable && Boolean(fbText) && isSelected;

          return (
            <div key={`${letter}-${optIdx}`} className="space-y-1">
              <div
                data-cell-modified={isOptModified ? 'true' : undefined}
                className={cn(
                  'group/opt flex w-full items-center justify-between gap-2 rounded-[10px] border px-2.5 py-1.5 text-start text-xs transition-colors',
                  isOptModified
                    ? 'border-warning/70 bg-warning/14 text-ink'
                    : showCorrectVisual
                      ? 'border-success/45 bg-success/10 text-ink'
                      : !editable && isSelected && !isCorrect
                        ? 'border-danger/45 bg-danger/10 text-ink'
                        : 'border-hairline bg-surface-card hover:border-accent/40 text-ink-secondary'
                )}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2 text-start">
                  <button
                    type="button"
                    aria-pressed={isCorrect}
                    aria-label={t('studio.quickQuestion.markCorrectAria', { letter })}
                    title={
                      editable
                        ? t('studio.visual.toggleCorrectHint')
                        : undefined
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      if (editable && e.shiftKey) {
                        promoteToMultiAndToggle(optIdx);
                      } else {
                        toggleCorrectOption(optIdx);
                      }
                    }}
                    className={cn(
                      'inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] font-mono text-xs font-bold transition-colors',
                      showCorrectVisual
                        ? 'bg-success/25 text-success'
                        : !editable && isSelected && !isCorrect
                          ? 'bg-danger/20 text-danger'
                          : 'bg-surface-subtle text-ink-muted hover:bg-accent/18 hover:text-accent'
                    )}
                  >
                    {letter}
                  </button>

                  {editable ? (
                    <InlineEditableText
                      value={optText}
                      dir={promptDir}
                      ariaLabel={t('studio.quickQuestion.optionPlaceholder', { letter })}
                      onCommit={(next) => updateOptionText(optIdx, next)}
                      className="min-w-0 flex-1 text-start text-xs text-ink"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setClickedOption(isSelected ? null : optIdx);
                        jumpToExactLine(new RegExp(`^\\*?${letter}:`, 'i'));
                      }}
                      className="min-w-0 flex-1 cursor-pointer py-0.5 text-start"
                    >
                      <BidiText>{optText}</BidiText>
                    </button>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {showCorrectVisual ? (
                    <IconCheckCircle size={14} className="shrink-0 text-success" />
                  ) : !editable && isSelected && !isCorrect ? (
                    <IconErrorCircle size={14} className="shrink-0 text-danger" />
                  ) : null}

                  {editable && options.length > 2 ? (
                    <button
                      type="button"
                      aria-label={t('studio.quickQuestion.removeOptionAria', { letter })}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeOption(optIdx);
                      }}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-ink-muted opacity-0 transition-opacity hover:bg-danger/12 hover:text-danger focus-visible:opacity-100 group-hover/opt:opacity-100"
                    >
                      <IconClose size={12} />
                    </button>
                  ) : null}
                </div>
              </div>

              {showFeedback ? (
                <div
                  onClick={(e) => {
                    if (!editable) {
                      e.stopPropagation();
                      jumpToExactLine(new RegExp(`^${letter.toLowerCase()}:`));
                    }
                  }}
                  className={cn(
                    'ms-6 flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-start text-xs leading-relaxed',
                    isCorrect
                      ? 'border-success/25 bg-success/8 text-ink-secondary'
                      : 'border-danger/25 bg-danger/8 text-ink-secondary'
                  )}
                >
                  <span dir="ltr" className="shrink-0 font-mono font-semibold text-ink">
                    {letter.toLowerCase()}:
                  </span>
                  {editable ? (
                    <InlineEditableText
                      value={fbText}
                      dir="auto"
                      placeholder={t('studio.visual.optionFeedbackPlaceholder', {
                        lower: letter.toLowerCase(),
                      })}
                      onCommit={(next) => updateOptionFeedback(letter, next)}
                      className="min-w-0 flex-1 text-start text-xs text-ink-secondary"
                    />
                  ) : (
                    <span className="min-w-0 flex-1 text-start">
                      <BidiText>{fbText}</BidiText>
                    </span>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}

        {editable && options.length < OPTION_LETTERS.length ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconPlus size={12} />}
              onClick={(e) => {
                e.stopPropagation();
                addOption();
              }}
              className="h-7 px-2 text-xs text-ink-muted hover:text-ink"
            >
              {t('studio.quickQuestion.addOption')}
            </Button>
            <span className="text-[11px] text-ink-muted">
              {t('studio.visual.multiShiftTip')}
            </span>
          </div>
        ) : null}
      </div>
    );
  };

  const renderTfBody = () => {
    const payload = question.payload as TfPayload;
    const feedback = payload.option_feedback ?? {};
    const choices = [
      { idx: 0, letter: 'A', label: t('common.trueLabel'), isCorrect: payload.answer === true },
      { idx: 1, letter: 'B', label: t('common.falseLabel'), isCorrect: payload.answer === false },
    ];

    const updateTfFeedback = (letter: 'A' | 'B', nextFb: string) => {
      const nextFeedback = { ...feedback };
      if (nextFb.trim()) {
        nextFeedback[letter] = nextFb.trim();
      } else {
        delete nextFeedback[letter];
        delete nextFeedback[letter.toLowerCase()];
      }
      emitUpdate({ payload: { answer: payload.answer, option_feedback: nextFeedback } });
    };

    return (
      <div dir={promptDir} className="mt-2.5 space-y-1.5 text-start">
        {choices.map((ch) => {
          const fbText = feedback[ch.letter] ?? feedback[ch.letter.toLowerCase()] ?? '';
          const isSelected = clickedOption === ch.idx;
          const showCorrectVisual =
            ch.isCorrect && (revealAllFeedback || (!editable && isSelected));
          const showFeedback = revealAllFeedback
            ? editable || Boolean(fbText)
            : !editable && Boolean(fbText) && isSelected;

          return (
            <div key={ch.letter} className="space-y-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (editable) {
                    emitUpdate({
                      payload: { answer: ch.idx === 0, option_feedback: feedback },
                    });
                  } else {
                    setClickedOption(isSelected ? null : ch.idx);
                  }
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border px-2.5 py-2 text-start text-xs transition-colors',
                  showCorrectVisual
                    ? 'border-success/45 bg-success/10 text-ink'
                    : !editable && isSelected && !ch.isCorrect
                      ? 'border-danger/45 bg-danger/10 text-ink'
                      : 'border-hairline bg-surface-card hover:border-accent/40 text-ink-secondary'
                )}
              >
                <span className="flex items-center gap-2">
                  <span
                    dir="ltr"
                    className={cn(
                      'inline-flex h-5 w-5 items-center justify-center rounded-[6px] font-mono text-xs font-bold',
                      showCorrectVisual
                        ? 'bg-success/25 text-success'
                        : 'bg-surface-subtle text-ink-muted'
                    )}
                  >
                    {ch.letter}
                  </span>
                  <bdi dir={uiDir}>{ch.label}</bdi>
                </span>
                {showCorrectVisual ? <IconCheckCircle size={14} className="text-success" /> : null}
              </button>

              {showFeedback ? (
                <div
                  className={cn(
                    'ms-6 flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-start text-xs leading-relaxed',
                    ch.isCorrect
                      ? 'border-success/25 bg-success/8 text-ink-secondary'
                      : 'border-danger/25 bg-danger/8 text-ink-secondary'
                  )}
                >
                  <span dir="ltr" className="shrink-0 font-mono font-semibold text-ink">
                    {ch.letter.toLowerCase()}:
                  </span>
                  {editable ? (
                    <InlineEditableText
                      value={fbText}
                      dir="auto"
                      placeholder={t('studio.visual.optionFeedbackPlaceholder', {
                        lower: ch.letter.toLowerCase(),
                      })}
                      onCommit={(next) => updateTfFeedback(ch.letter as 'A' | 'B', next)}
                      className="min-w-0 flex-1 text-start text-xs text-ink-secondary"
                    />
                  ) : (
                    <span className="min-w-0 flex-1 text-start">
                      <BidiText>{fbText}</BidiText>
                    </span>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  };

  const renderShortBody = () => {
    const payload = question.payload as ShortPayload;
    const accepted = payload.accepted ?? [];
    const showShortAnswer = revealAllFeedback || shortRevealedLocally;

    if (!showShortAnswer) {
      return (
        <div className="mt-2.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShortRevealedLocally(true);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-dashed border-control bg-surface-card/70 px-2.5 py-1.5 text-xs text-ink-muted transition-colors hover:border-accent/50 hover:text-ink"
          >
            <span>{t('studio.visual.hiddenAnswerChip')}</span>
          </button>
        </div>
      );
    }

    if (!editable) {
      return (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-ink-muted">
            {t('studio.livePreview.acceptedAnswers')}
          </span>
          {accepted.map((ans, idx) => (
            <Badge key={idx} tone="success" className="font-mono text-xs">
              <BidiText>{ans}</BidiText>
            </Badge>
          ))}
        </div>
      );
    }

    return (
      <div
        className={cn(
          'mt-2.5 flex flex-wrap items-center gap-2 rounded-[10px] border px-2.5 py-1.5',
          modifiedFields.has('short')
            ? 'border-warning/70 bg-warning/14'
            : 'border-success/35 bg-success/8'
        )}
      >
        <span className="shrink-0 font-mono text-xs font-semibold text-success">Ans:</span>
        <InlineEditableText
          value={accepted.join(' | ')}
          dir="auto"
          ariaLabel={t('studio.quickQuestion.shortAcceptedLabel')}
          placeholder={t('studio.quickQuestion.shortAcceptedLabel')}
          onCommit={(next) => {
            const parsed = next
              .split('|')
              .map((s) => s.trim())
              .filter(Boolean);
            if (parsed.length > 0) {
              emitUpdate({ payload: { accepted: parsed } }, 'short');
            }
          }}
          className="min-w-0 flex-1 font-mono text-xs text-ink"
        />
      </div>
    );
  };

  const renderOrderBody = () => {
    const payload = question.payload as OrderPayload;
    const items = payload.items ?? [];

    const moveItem = (fromIdx: number, delta: number) => {
      const toIdx = fromIdx + delta;
      if (toIdx < 0 || toIdx >= items.length) return;
      const next = [...items];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved!);
      emitUpdate({ payload: { items: next } });
    };

    return (
      <ol dir={promptDir} className="mt-2.5 space-y-1 text-start text-xs">
        {items.map((item, idx) => (
          <li
            key={idx}
            className="group/ord flex items-center gap-2 rounded-[8px] border border-hairline bg-surface-card px-2.5 py-1.5 text-ink-secondary"
          >
            <span
              dir="ltr"
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] bg-accent/14 font-mono text-xs font-bold text-accent"
            >
              {idx + 1}
            </span>

            {editable ? (
              <InlineEditableText
                value={item}
                dir={promptDir}
                ariaLabel={t('studio.quickQuestion.stepPlaceholder', { num: idx + 1 })}
                onCommit={(next) => {
                  if (!next.trim()) return;
                  emitUpdate({
                    payload: { items: items.map((x, i) => (i === idx ? next.trim() : x)) },
                  });
                }}
                className="min-w-0 flex-1 text-start text-xs text-ink"
              />
            ) : (
              <span className="min-w-0 flex-1 text-start">
                <BidiText>{item}</BidiText>
              </span>
            )}

            {editable ? (
              <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/ord:opacity-100">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={(e) => {
                    e.stopPropagation();
                    moveItem(idx, -1);
                  }}
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] text-ink-muted hover:bg-surface-subtle hover:text-ink disabled:opacity-30"
                >
                  <IconArrowUp size={12} />
                </button>
                <button
                  type="button"
                  disabled={idx === items.length - 1}
                  onClick={(e) => {
                    e.stopPropagation();
                    moveItem(idx, 1);
                  }}
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] text-ink-muted hover:bg-surface-subtle hover:text-ink disabled:opacity-30"
                >
                  <IconArrowDown size={12} />
                </button>
                {items.length > 2 ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      emitUpdate({ payload: { items: items.filter((_, i) => i !== idx) } });
                    }}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] text-ink-muted hover:bg-danger/12 hover:text-danger"
                  >
                    <IconClose size={12} />
                  </button>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}

        {editable ? (
          <li>
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconPlus size={12} />}
              onClick={(e) => {
                e.stopPropagation();
                emitUpdate({
                  payload: {
                    items: [
                      ...items,
                      t('studio.quickQuestion.stepPlaceholder', { num: items.length + 1 }),
                    ],
                  },
                });
              }}
              className="h-7 px-2 text-xs text-ink-muted hover:text-ink"
            >
              {t('studio.quickQuestion.addStep')}
            </Button>
          </li>
        ) : null}
      </ol>
    );
  };

  const renderFlashBody = () => {
    const payload = question.payload as FlashPayload;
    const bullets = payload.bullets ?? [];

    return (
      <ul dir={promptDir} className="mt-2.5 space-y-1 text-start text-xs text-ink-secondary">
        {bullets.map((bullet, idx) => (
          <li
            key={idx}
            className="group/bul flex items-center gap-2 rounded-[8px] border border-hairline bg-surface-card px-2.5 py-1.5 text-start"
          >
            <span className="shrink-0 font-bold text-accent">•</span>
            {editable ? (
              <InlineEditableText
                value={bullet}
                dir={promptDir}
                onCommit={(next) => {
                  if (!next.trim()) return;
                  emitUpdate({
                    payload: { bullets: bullets.map((x, i) => (i === idx ? next.trim() : x)) },
                  });
                }}
                className="min-w-0 flex-1 text-start text-xs text-ink"
              />
            ) : (
              <span className="min-w-0 flex-1 text-start">
                <BidiText>{bullet}</BidiText>
              </span>
            )}
            {editable && bullets.length > 1 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  emitUpdate({ payload: { bullets: bullets.filter((_, i) => i !== idx) } });
                }}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] text-ink-muted opacity-0 transition-opacity hover:bg-danger/12 hover:text-danger group-hover/bul:opacity-100"
              >
                <IconClose size={12} />
              </button>
            ) : null}
          </li>
        ))}
        {editable ? (
          <li>
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconPlus size={12} />}
              onClick={(e) => {
                e.stopPropagation();
                emitUpdate({
                  payload: { bullets: [...bullets, t('studio.visual.newBulletDefault')] },
                });
              }}
              className="h-7 px-2 text-xs text-ink-muted hover:text-ink"
            >
              {t('studio.quickQuestion.addBullet')}
            </Button>
          </li>
        ) : null}
      </ul>
    );
  };

  const renderBody = () => {
    if (question.qtype === 'mcq' || question.qtype === 'multi') return renderChoiceBody();
    if (question.qtype === 'tf') return renderTfBody();
    if (question.qtype === 'short') return renderShortBody();
    if (question.qtype === 'order') return renderOrderBody();
    return renderFlashBody();
  };

  const showExplain = editable
    ? (Boolean(question.explanation) && revealAllFeedback) || showMetaEditor
    : Boolean(question.explanation) &&
      (revealAllFeedback ||
        clickedOption !== null ||
        (question.qtype !== 'mcq' && question.qtype !== 'multi' && question.qtype !== 'tf'));

  return (
    <article
      data-active-line={isActive ? 'true' : undefined}
      data-modified={isModified ? 'true' : undefined}
      data-start-line={question.start_line}
      data-end-line={question.end_line}
      onClick={() => {
        if (!editable) onJumpToLine?.(question.start_line, question.end_line);
      }}
      onDoubleClick={(e) => {
        if (!editable && onRequestSingleEdit) {
          e.stopPropagation();
          onRequestSingleEdit();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && onExitSingleEdit) {
          e.stopPropagation();
          onExitSingleEdit();
        }
      }}
      className={cn(
        'group/card rounded-[14px] border p-3.5 text-start transition-all',
        !editable && 'cursor-pointer',
        isModified
          ? 'border-warning/75 bg-warning/10 ring-1 ring-warning/35'
          : isActive
            ? 'border-accent bg-accent/8 ring-2 ring-accent/40'
            : 'border-hairline bg-surface-subtle/75 hover:border-accent/40'
      )}
    >
      {/* Header Badges & Quick Actions */}
      <div dir={promptDir} className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="accent" className="font-mono text-xs">
            <bdi dir="ltr">#{index + 1}</bdi> ·{' '}
            <bdi dir={uiDir}>{t(PREVIEW_TYPE_LABEL_KEYS[question.qtype] ?? 'qtype.mcq')}</bdi>
          </Badge>
          {isModified ? (
            <Badge tone="warning" className="text-xs">
              {t('studio.visual.editedBadge')}
            </Badge>
          ) : null}
          {question.id ? (
            <Badge tone="neutral" className="font-mono text-xs">
              <bdi dir="ltr">@id:{question.id}</bdi>
            </Badge>
          ) : null}
          {topicTitle ? (
            <Badge tone="neutral" className="text-xs">
              <BidiText>{topicTitle}</BidiText>
            </Badge>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          {onExitSingleEdit ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onExitSingleEdit();
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-[6px] bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent hover:bg-accent/25"
            >
              <IconCheck size={12} />
              <span>{t('common.done')}</span>
            </button>
          ) : null}

          {editable ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowMetaEditor((prev) => !prev);
              }}
              className="cursor-pointer rounded-[6px] px-2 py-0.5 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-card hover:text-ink"
            >
              {showMetaEditor ? t('studio.visual.hideMetaBtn') : t('studio.visual.editMetaBtn')}
            </button>
          ) : null}

          {onJumpToLine ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onJumpToLine(question.start_line, question.end_line);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-[6px] px-1.5 py-0.5 font-mono text-xs text-ink-muted hover:bg-surface-card hover:text-accent"
            >
              <IconCode size={12} />
              <bdi dir={uiDir}>{t('common.lineNumber', { line: question.start_line })}</bdi>
            </button>
          ) : null}

          {editable && onDeleteQuestion ? (
            <button
              type="button"
              aria-label={t('studio.visual.deleteQuestionAria')}
              onClick={(e) => {
                e.stopPropagation();
                onDeleteQuestion(question);
              }}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-ink-muted opacity-0 transition-opacity hover:bg-danger/12 hover:text-danger focus-visible:opacity-100 group-hover/card:opacity-100"
            >
              <IconTrash size={13} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Prompt Stem */}
      <div dir={promptDir} className="mt-2.5 text-start">
        {editable ? (
          <InlineEditableText
            value={question.prompt}
            multiline
            dir={promptDir}
            ariaLabel={t('studio.quickQuestion.promptLabel')}
            onCommit={(next) => {
              if (next.trim()) emitUpdate({ prompt: next.trim() }, 'prompt');
            }}
            className={cn(
              'text-start text-sm font-semibold leading-relaxed text-ink',
              modifiedFields.has('prompt') && 'border-warning/60 bg-warning/14'
            )}
          />
        ) : (
          <BidiText
            as="p"
            dir={promptDir}
            className="block text-start text-sm font-semibold leading-relaxed text-ink"
          >
            {question.prompt}
          </BidiText>
        )}
      </div>

      {renderBody()}

      {/* Hint */}
      {question.hint || (editable && showMetaEditor) ? (
        <div
          dir={detectDir(question.hint || '', uiDir)}
          onClick={(e) => {
            if (!editable) {
              e.stopPropagation();
              jumpToExactLine(/^Hint:/i);
            }
          }}
          className="mt-2 flex items-center gap-1.5 rounded-[8px] bg-warning/10 px-2.5 py-1.5 text-start text-xs text-warning"
        >
          <strong className="shrink-0">
            <bdi dir={uiDir}>{t('common.hint')}</bdi>
          </strong>
          {editable ? (
            <InlineEditableText
              value={question.hint}
              dir="auto"
              placeholder={t('studio.quickQuestion.hintPlaceholder')}
              onCommit={(next) => emitUpdate({ hint: next.trim() })}
              className="min-w-0 flex-1 text-xs text-warning placeholder:text-warning/60"
            />
          ) : (
            <BidiText>{question.hint}</BidiText>
          )}
        </div>
      ) : null}

      {/* Explanation */}
      {showExplain ? (
        <div
          dir={detectDir(question.explanation || '', uiDir)}
          onClick={(e) => {
            if (!editable) {
              e.stopPropagation();
              jumpToExactLine(/^Explain:/i);
            }
          }}
          className="mt-2 flex items-start gap-1.5 rounded-[8px] bg-surface-card/90 px-2.5 py-1.5 text-start text-xs leading-relaxed text-ink-secondary"
        >
          <strong className="mt-0.5 shrink-0 text-ink">
            <bdi dir={uiDir}>{t('common.explain')}</bdi>
          </strong>
          {editable ? (
            <InlineEditableText
              value={question.explanation}
              multiline
              dir="auto"
              placeholder={t('studio.quickQuestion.explainPlaceholder')}
              onCommit={(next) => emitUpdate({ explanation: next.trim() })}
              className="min-w-0 flex-1 text-xs text-ink-secondary"
            />
          ) : (
            <BidiText>{question.explanation}</BidiText>
          )}
        </div>
      ) : null}

      {/* Ref & Tags */}
      {question.ref || question.tags.length > 0 || (editable && showMetaEditor) ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-hairline pt-2">
          {editable && showMetaEditor ? (
            <>
              <div className="flex min-w-[160px] flex-1 items-center gap-1.5">
                <span className="font-mono text-xs text-ink-muted">Ref:</span>
                <InlineEditableText
                  value={question.ref}
                  dir="auto"
                  placeholder="Lecture 1 - Slide 5"
                  onCommit={(next) => emitUpdate({ ref: next.trim() })}
                  className="font-mono text-xs text-ink-secondary"
                />
              </div>
              <div className="flex min-w-[160px] flex-1 items-center gap-1.5">
                <span className="font-mono text-xs text-ink-muted">Tags:</span>
                <InlineEditableText
                  value={question.tags.join(', ')}
                  dir="auto"
                  placeholder="TermA, TermB"
                  onCommit={(next) => {
                    const tags = next
                      .split(/[,\u060c]/)
                      .map((item) => item.trim())
                      .filter(Boolean);
                    emitUpdate({ tags });
                  }}
                  className="font-mono text-xs text-ink-secondary"
                />
              </div>
            </>
          ) : (
            <>
              {question.ref ? (
                <span className="font-mono text-xs text-ink-muted">
                  <bdi dir="ltr">Ref: {question.ref}</bdi>
                </span>
              ) : null}
              {question.tags.map((tag) => (
                <Badge key={tag} tone="neutral" className="font-mono text-xs">
                  <bdi dir="ltr">#{tag}</bdi>
                </Badge>
              ))}
            </>
          )}
        </div>
      ) : null}
    </article>
  );
}
