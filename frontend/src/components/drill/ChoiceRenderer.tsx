import {
  BidiText,
  Button,
  IconCheck,
  IconClose,
  IconEye,
  Kbd,
} from '@/components/primitives';
import { playSelectSound } from '@/engine/audio';
import { getOptionFeedbackText, type UserQuestionResponse } from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import { OPTION_LETTERS } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import { useUIStore } from '@/stores';
import type { McqPayload, MultiPayload, Question, TfPayload } from '@/types';

export interface ChoiceRendererProps {
  question: Question;
  mode: 'drill' | 'mock';
  locked: boolean;
  submittedResponse: UserQuestionResponse | null;
  multiDraft: number[];
  onMultiDraftChange: (next: number[]) => void;
  revealOtherFeedback: boolean;
  onToggleRevealOther: () => void;
  onSubmit: (response: UserQuestionResponse) => void;
  /** Optional display permutation mapping visual slot -> original option index (used for MCQ & Multi-Select). */
  optionOrder?: number[];
}

type OptionState = 'idle' | 'selected' | 'correct' | 'wrong' | 'dim';

function optionState(args: {
  evaluating: boolean;
  isSelected: boolean;
  isCorrect: boolean;
}): OptionState {
  if (args.evaluating) {
    if (args.isCorrect) return 'correct';
    if (args.isSelected) return 'wrong';
    return 'dim';
  }
  return args.isSelected ? 'selected' : 'idle';
}

// State is encoded via color + icon + text; dimmed options use ink-muted rather than opacity to preserve contrast.
const OPTION_STATE_CLASSES: Record<OptionState, string> = {
  idle: 'border-control bg-surface-card text-ink hover:border-accent hover:bg-surface-subtle',
  selected: 'border-accent bg-accent/14 text-ink ring-1 ring-inset ring-accent',
  correct: 'border-success bg-success/14 text-ink ring-1 ring-inset ring-success',
  wrong: 'border-danger bg-danger/14 text-ink ring-1 ring-inset ring-danger',
  dim: 'border-hairline bg-surface-card text-ink-muted',
};

const OPTION_INDEX_CLASSES: Record<OptionState, string> = {
  idle: 'bg-surface-subtle text-ink-secondary',
  selected: 'bg-accent text-accent-fg',
  correct: 'bg-success text-canvas',
  wrong: 'bg-danger text-canvas',
  dim: 'bg-surface-subtle text-ink-muted',
};

const OPTION_BASE_CLASS =
  'group flex min-h-14 w-full items-center justify-between gap-3 rounded-[10px] border px-4 py-3 text-start text-base transition-colors focus-visible:outline-2 focus-visible:outline-accent';

function OptionStateTag({ state }: { state: OptionState }) {
  const { t, isRTL } = useI18n();
  const uiDir = isRTL ? 'rtl' : 'ltr';
  if (state === 'correct') {
    return (
      <span
        dir={uiDir}
        className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-success"
      >
        <IconCheck size={16} />
        {t('drill.correctTag')}
      </span>
    );
  }
  if (state === 'wrong') {
    return (
      <span
        dir={uiDir}
        className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-danger"
      >
        <IconClose size={16} />
        {t('drill.yourChoice')}
      </span>
    );
  }
  return null;
}

export function ChoiceRenderer({
  question,
  mode,
  locked,
  submittedResponse,
  multiDraft,
  onMultiDraftChange,
  revealOtherFeedback,
  onToggleRevealOther,
  onSubmit,
  optionOrder,
}: ChoiceRendererProps) {
  const { t, isRTL } = useI18n();
  const uiDir = isRTL ? 'rtl' : 'ltr';
  const showKeyboardHints = useUIStore((s) => s.showKeyboardHints);

  if (question.qtype === 'mcq') {
    const payload = question.payload as McqPayload;
    const options = payload.options ?? [];
    const displayIndices =
      optionOrder && optionOrder.length === options.length
        ? optionOrder
        : options.map((_, i) => i);
    const selectedIdx = submittedResponse?.kind === 'mcq' ? submittedResponse.selectedIndex : -1;
    const correctIdx = payload.answer;
    const showDrillEvaluation = mode === 'drill' && locked;

    const otherFeedbackCount = showDrillEvaluation
      ? options.reduce((count, _opt, idx) => {
          if (idx === selectedIdx || idx === correctIdx) return count;
          return getOptionFeedbackText(payload.option_feedback, idx) ? count + 1 : count;
        }, 0)
      : 0;

    return (
      <div className="space-y-3" role="radiogroup" aria-label={t('drill.mcqGroupAria')}>
        {displayIndices.map((origIdx, displayIdx) => {
          const optText = options[origIdx] ?? '';
          const letter = OPTION_LETTERS[displayIdx] ?? String(displayIdx + 1);
          const isSelected = selectedIdx === origIdx;
          const isCorrect = correctIdx === origIdx;
          const fbText = getOptionFeedbackText(payload.option_feedback, origIdx);

          const isPrimaryFeedback = isSelected || isCorrect;
          const showFeedback =
            showDrillEvaluation &&
            Boolean(fbText) &&
            (isPrimaryFeedback || revealOtherFeedback);

          const state = optionState({
            evaluating: showDrillEvaluation,
            isSelected,
            isCorrect,
          });

          return (
            <div key={origIdx} className="space-y-1.5">
              <button
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={locked && mode === 'drill'}
                onClick={() => onSubmit({ kind: 'mcq', selectedIndex: origIdx })}
                className={cn(
                  OPTION_BASE_CLASS,
                  locked && mode === 'drill' ? 'cursor-default' : 'cursor-pointer',
                  OPTION_STATE_CLASSES[state],
                  showDrillEvaluation && state === 'correct' && isSelected && 'sd-anim-correct-pop',
                  showDrillEvaluation && state === 'wrong' && 'sd-anim-wrong-shake'
                )}
              >
                <span className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    dir="ltr"
                    className={cn(
                      'mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] font-mono text-sm font-semibold transition-colors',
                      OPTION_INDEX_CLASSES[state]
                    )}
                  >
                    {letter}
                  </span>
                  <span className="min-w-0 flex-1 text-start leading-relaxed">
                    <BidiText>{optText}</BidiText>
                  </span>
                </span>

                <span className="flex shrink-0 items-center gap-2">
                  {!locked && showKeyboardHints ? (
                    <Kbd className="hidden sm:inline-flex">{displayIdx + 1}</Kbd>
                  ) : null}
                  <OptionStateTag state={state} />
                </span>
              </button>

              {showFeedback ? (
                <OptionFeedbackCallout
                  letter={letter}
                  text={fbText}
                  isCorrect={isCorrect}
                  isSelected={isSelected}
                  indented
                />
              ) : null}
            </div>
          );
        })}

        {showDrillEvaluation && otherFeedbackCount > 0 ? (
          <div dir={uiDir} className="pt-1">
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconEye size={14} />}
              onClick={onToggleRevealOther}
            >
              {revealOtherFeedback
                ? t('drill.hideOtherFeedback')
                : t('drill.revealOtherFeedback', { count: otherFeedbackCount })}
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  if (question.qtype === 'multi') {
    const payload = question.payload as MultiPayload;
    const options = payload.options ?? [];
    const displayIndices =
      optionOrder && optionOrder.length === options.length
        ? optionOrder
        : options.map((_, i) => i);
    const correctSet = new Set(payload.answers ?? []);
    const activeIndices =
      locked && submittedResponse?.kind === 'multi'
        ? submittedResponse.selectedIndices
        : multiDraft;
    const selectedSet = new Set(activeIndices);
    const showDrillEvaluation = mode === 'drill' && locked;

    const otherFeedbackCount = showDrillEvaluation
      ? options.reduce((count, _opt, idx) => {
          if (selectedSet.has(idx) || correctSet.has(idx)) return count;
          return getOptionFeedbackText(payload.option_feedback, idx) ? count + 1 : count;
        }, 0)
      : 0;

    const toggleOption = (idx: number) => {
      if (locked && mode === 'drill') return;
      playSelectSound();
      const next = selectedSet.has(idx)
        ? activeIndices.filter((i) => i !== idx)
        : [...activeIndices, idx];
      onMultiDraftChange(next);
      if (mode === 'mock') {
        onSubmit({ kind: 'multi', selectedIndices: next });
      }
    };

    return (
      <div className="space-y-3">
        <div
          dir={uiDir}
          className="flex items-center justify-between text-sm text-ink-secondary"
        >
          <span>{t('drill.selectAllCorrect', { count: payload.answers.length })}</span>
          {mode === 'drill' && !locked ? (
            <span className="tabular-nums">
              {t('drill.selectedCount', { count: activeIndices.length })}
            </span>
          ) : null}
        </div>

        <div className="space-y-3" role="group" aria-label={t('drill.multiGroupAria')}>
          {displayIndices.map((origIdx, displayIdx) => {
            const optText = options[origIdx] ?? '';
            const letter = OPTION_LETTERS[displayIdx] ?? String(displayIdx + 1);
            const isSelected = selectedSet.has(origIdx);
            const isCorrect = correctSet.has(origIdx);
            const fbText = getOptionFeedbackText(payload.option_feedback, origIdx);
            const showFeedback =
              showDrillEvaluation &&
              Boolean(fbText) &&
              (isSelected || isCorrect || revealOtherFeedback);

            const state = optionState({
              evaluating: showDrillEvaluation,
              isSelected,
              isCorrect,
            });

            return (
              <div key={origIdx} className="space-y-1.5">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isSelected}
                  disabled={locked && mode === 'drill'}
                  onClick={() => toggleOption(origIdx)}
                  className={cn(
                    OPTION_BASE_CLASS,
                    locked && mode === 'drill' ? 'cursor-default' : 'cursor-pointer',
                    OPTION_STATE_CLASSES[state],
                    showDrillEvaluation && state === 'correct' && isSelected && 'sd-anim-correct-pop',
                    showDrillEvaluation && state === 'wrong' && 'sd-anim-wrong-shake'
                  )}
                >
                  <span className="flex min-w-0 flex-1 items-start gap-3">
                    <span
                      className={cn(
                        'mt-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border',
                        isSelected
                          ? 'border-accent bg-accent text-accent-fg'
                          : 'border-control bg-surface-card text-transparent'
                      )}
                    >
                      <IconCheck size={13} />
                    </span>
                    <span dir="ltr" className="mt-0.5 font-mono text-sm font-semibold text-ink-muted">
                      {letter}
                    </span>
                    <span className="min-w-0 flex-1 text-start leading-relaxed">
                      <BidiText>{optText}</BidiText>
                    </span>
                  </span>

                  <span className="flex shrink-0 items-center gap-2">
                    {!locked && showKeyboardHints ? (
                      <Kbd className="hidden sm:inline-flex">{displayIdx + 1}</Kbd>
                    ) : null}
                    <OptionStateTag state={state} />
                  </span>
                </button>

                {showFeedback ? (
                  <OptionFeedbackCallout
                    letter={letter}
                    text={fbText}
                    isCorrect={isCorrect}
                    isSelected={isSelected}
                    indented
                  />
                ) : null}
              </div>
            );
          })}
        </div>

        {mode === 'drill' && !locked ? (
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={activeIndices.length === 0}
            onClick={() => onSubmit({ kind: 'multi', selectedIndices: activeIndices })}
          >
            {t('drill.confirmChoices', { count: activeIndices.length })}
          </Button>
        ) : null}

        {showDrillEvaluation && otherFeedbackCount > 0 ? (
          <div dir={uiDir} className="pt-1">
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconEye size={14} />}
              onClick={onToggleRevealOther}
            >
              {revealOtherFeedback
                ? t('drill.hideOtherFeedback')
                : t('drill.revealOtherFeedback', { count: otherFeedbackCount })}
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  // True / False
  const payload = question.payload as TfPayload;
  const selectedBool = submittedResponse?.kind === 'tf' ? submittedResponse.selectedBool : null;
  const showDrillEvaluation = mode === 'drill' && locked;

  const choices = [
    { idx: 0, letter: 'A', value: true, label: t('common.trueLabel'), keyHint: '1' },
    { idx: 1, letter: 'B', value: false, label: t('common.falseLabel'), keyHint: '2' },
  ];

  const otherFeedbackCount = showDrillEvaluation
    ? choices.reduce((count, ch) => {
        const isSelected = selectedBool === ch.value;
        const isCorrect = payload.answer === ch.value;
        if (isSelected || isCorrect) return count;
        return getOptionFeedbackText(payload.option_feedback, ch.idx) ? count + 1 : count;
      }, 0)
    : 0;

  return (
    <div className="space-y-3" role="radiogroup" aria-label={t('drill.tfGroupAria')}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {choices.map((ch) => {
          const isSelected = selectedBool === ch.value;
          const isCorrect = payload.answer === ch.value;
          const fbText = getOptionFeedbackText(payload.option_feedback, ch.idx);
          const showFeedback =
            showDrillEvaluation &&
            Boolean(fbText) &&
            (isSelected || isCorrect || revealOtherFeedback);

          const state = optionState({
            evaluating: showDrillEvaluation,
            isSelected,
            isCorrect,
          });

          return (
            <div key={ch.letter} className="space-y-1.5">
              <button
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={locked && mode === 'drill'}
                onClick={() => onSubmit({ kind: 'tf', selectedBool: ch.value })}
                className={cn(
                  OPTION_BASE_CLASS,
                  'font-medium',
                  locked && mode === 'drill' ? 'cursor-default' : 'cursor-pointer',
                  OPTION_STATE_CLASSES[state],
                  showDrillEvaluation && state === 'correct' && isSelected && 'sd-anim-correct-pop',
                  showDrillEvaluation && state === 'wrong' && 'sd-anim-wrong-shake'
                )}
              >
                <span className="flex items-center gap-3">
                  <span
                    dir="ltr"
                    className={cn(
                      'inline-flex h-7 w-7 items-center justify-center rounded-[8px] font-mono text-sm font-semibold',
                      OPTION_INDEX_CLASSES[state]
                    )}
                  >
                    {ch.letter}
                  </span>
                  <bdi dir={uiDir}>{ch.label}</bdi>
                </span>
                {!locked ? (
                  showKeyboardHints ? (
                    <Kbd>{ch.keyHint}</Kbd>
                  ) : null
                ) : (
                  <OptionStateTag state={state} />
                )}
              </button>

              {showFeedback ? (
                <OptionFeedbackCallout
                  letter={ch.letter}
                  text={fbText}
                  isCorrect={isCorrect}
                  isSelected={isSelected}
                  indented={false}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      {showDrillEvaluation && otherFeedbackCount > 0 ? (
        <div dir={uiDir}>
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<IconEye size={14} />}
            onClick={onToggleRevealOther}
          >
            {revealOtherFeedback
              ? t('drill.hideOtherTfFeedback')
              : t('drill.revealOtherTfFeedback', { count: otherFeedbackCount })}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function OptionFeedbackCallout({
  letter,
  text,
  isCorrect,
  isSelected,
  indented,
}: {
  letter: string;
  text: string;
  isCorrect: boolean;
  isSelected: boolean;
  indented: boolean;
}) {
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);
  const animClass = visualEffectsEnabled
    ? isCorrect
      ? 'sd-anim-option-fb-correct'
      : isSelected
        ? 'sd-anim-option-fb-wrong'
        : 'sd-anim-option-fb-neutral'
    : undefined;

  return (
    <div
      data-testid={`option-feedback-${letter.toLowerCase()}`}
      className={cn(
        'flex items-start gap-2 rounded-[10px] border border-s-[3px] px-3.5 py-2.5 text-start text-sm leading-relaxed',
        indented && 'ms-14',
        isCorrect
          ? 'border-success/28 border-s-success bg-success/12 text-ink'
          : isSelected
            ? 'border-danger/28 border-s-danger bg-danger/12 text-ink'
            : 'border-hairline border-s-control bg-surface-subtle text-ink-secondary',
        animClass
      )}
    >
      <span
        dir="ltr"
        className={cn(
          'shrink-0 font-mono font-bold',
          isCorrect ? 'text-success' : isSelected ? 'text-danger' : 'text-ink-muted'
        )}
      >
        {letter.toLowerCase()}:
      </span>
      <span className="min-w-0 flex-1 text-start">
        <BidiText>{text}</BidiText>
      </span>
    </div>
  );
}
