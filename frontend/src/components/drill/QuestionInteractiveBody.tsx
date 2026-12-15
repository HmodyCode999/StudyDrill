import { useEffect, useState } from 'react';
import type { UserQuestionResponse } from '@/engine/drill';
import type { McqPayload, MultiPayload, OrderPayload, Question } from '@/types';
import { ChoiceRenderer } from './ChoiceRenderer';
import { FlashcardRenderer } from './FlashcardRenderer';
import { InputOrderRenderer } from './InputOrderRenderer';

export interface QuestionInteractiveBodyProps {
  question: Question;
  mode: 'drill' | 'mock';
  locked: boolean;
  submittedResponse: UserQuestionResponse | null;
  onSubmit: (response: UserQuestionResponse) => void;
  /** Disable keyboard shortcuts (e.g. when a modal dialog is open). */
  shortcutsDisabled?: boolean;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function QuestionInteractiveBody({
  question,
  mode,
  locked,
  submittedResponse,
  onSubmit,
  shortcutsDisabled = false,
}: QuestionInteractiveBodyProps) {
  const [revealOtherFeedback, setRevealOtherFeedback] = useState(false);

  const [multiDraft, setMultiDraft] = useState<number[]>(() =>
    submittedResponse?.kind === 'multi' ? submittedResponse.selectedIndices : []
  );

  const [shortDraft, setShortDraft] = useState<string>(() =>
    submittedResponse?.kind === 'short' ? submittedResponse.text : ''
  );

  const [orderDraft, setOrderDraft] = useState<number[]>(() =>
    submittedResponse?.kind === 'order' ? submittedResponse.orderedIndices : []
  );

  const [flashRevealed, setFlashRevealed] = useState(false);

  // Reset local interactive state when question or submitted response changes
  useEffect(() => {
    setRevealOtherFeedback(false);
    setFlashRevealed(false);
    setMultiDraft(
      submittedResponse?.kind === 'multi' ? submittedResponse.selectedIndices : []
    );
    setShortDraft(submittedResponse?.kind === 'short' ? submittedResponse.text : '');
    setOrderDraft(
      submittedResponse?.kind === 'order' ? submittedResponse.orderedIndices : []
    );
  }, [question.id, submittedResponse]);

  // Unified keyboard shortcuts for all 6 question types
  useEffect(() => {
    if (locked || shortcutsDisabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (document.querySelector('[role="dialog"]')) return;

      const key = event.key;
      const lower = key.toLowerCase();

      if (question.qtype === 'mcq') {
        const opts = (question.payload as McqPayload).options ?? [];
        const num = Number.parseInt(key, 10);
        if (num >= 1 && num <= opts.length) {
          event.preventDefault();
          onSubmit({ kind: 'mcq', selectedIndex: num - 1 });
        }
        return;
      }

      if (question.qtype === 'multi') {
        const opts = (question.payload as MultiPayload).options ?? [];
        const num = Number.parseInt(key, 10);
        if (num >= 1 && num <= opts.length) {
          event.preventDefault();
          const idx = num - 1;
          setMultiDraft((prev) =>
            prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
          );
          return;
        }
        if (key === 'Enter' && multiDraft.length > 0) {
          event.preventDefault();
          onSubmit({ kind: 'multi', selectedIndices: multiDraft });
        }
        return;
      }

      if (question.qtype === 'tf') {
        if (key === '1' || lower === 't') {
          event.preventDefault();
          onSubmit({ kind: 'tf', selectedBool: true });
        } else if (key === '2' || lower === 'f') {
          event.preventDefault();
          onSubmit({ kind: 'tf', selectedBool: false });
        }
        return;
      }

      if (question.qtype === 'order') {
        const items = (question.payload as OrderPayload).items ?? [];
        if (key === 'Backspace' && orderDraft.length > 0) {
          event.preventDefault();
          setOrderDraft((prev) => prev.slice(0, -1));
          return;
        }
        if (key === 'Enter' && orderDraft.length === items.length) {
          event.preventDefault();
          onSubmit({ kind: 'order', orderedIndices: orderDraft });
        }
        return;
      }

      if (question.qtype === 'flash') {
        if (!flashRevealed && (key === ' ' || key === 'Enter')) {
          event.preventDefault();
          setFlashRevealed(true);
        } else if (flashRevealed && key === '1') {
          event.preventDefault();
          onSubmit({ kind: 'flash', selfCorrect: true });
        } else if (flashRevealed && key === '2') {
          event.preventDefault();
          onSubmit({ kind: 'flash', selfCorrect: false });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    question,
    locked,
    shortcutsDisabled,
    onSubmit,
    multiDraft,
    orderDraft,
    flashRevealed,
  ]);

  if (question.qtype === 'mcq' || question.qtype === 'multi' || question.qtype === 'tf') {
    return (
      <ChoiceRenderer
        question={question}
        mode={mode}
        locked={locked}
        submittedResponse={submittedResponse}
        multiDraft={multiDraft}
        onMultiDraftChange={setMultiDraft}
        revealOtherFeedback={revealOtherFeedback}
        onToggleRevealOther={() => setRevealOtherFeedback((prev) => !prev)}
        onSubmit={onSubmit}
      />
    );
  }

  if (question.qtype === 'short' || question.qtype === 'order') {
    return (
      <InputOrderRenderer
        question={question}
        mode={mode}
        locked={locked}
        shortcutsDisabled={shortcutsDisabled}
        submittedResponse={submittedResponse}
        shortDraft={shortDraft}
        onShortDraftChange={setShortDraft}
        orderDraft={orderDraft}
        onOrderDraftChange={setOrderDraft}
        onSubmit={onSubmit}
      />
    );
  }

  return (
    <FlashcardRenderer
      question={question}
      locked={locked}
      revealed={flashRevealed}
      onReveal={() => setFlashRevealed(true)}
      onSubmit={onSubmit}
    />
  );
}
