import { useEffect, useMemo, useState } from 'react';
import { shuffleArray, type UserQuestionResponse } from '@/engine/drill';
import {
  hasBlockingDialog,
  isTypingTarget,
  parseOptionDigit,
} from '@/engine/platform';
import type { McqPayload, MultiPayload, OrderPayload, Question } from '@/types';
import { ChoiceRenderer } from './ChoiceRenderer';
import { FlashcardRenderer } from './FlashcardRenderer';
import { InputOrderRenderer } from './InputOrderRenderer';

function seededOptionPermutation(length: number, seedKey: string): number[] {
  const base = Array.from({ length }, (_, i) => i);
  if (length <= 1) return base;
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i += 1) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const rng = () => {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    return ((hash >>> 0) % 10_000) / 10_000;
  };
  return shuffleArray(base, rng);
}

function deterministicOrderShuffle(length: number, seedKey: string): number[] {
  let shuffled = seededOptionPermutation(length, seedKey);
  if (length > 1 && shuffled.every((v, i) => v === i)) {
    shuffled = [...shuffled.slice(1), shuffled[0]!];
  }
  return shuffled;
}

export interface QuestionInteractiveBodyProps {
  question: Question;
  mode: 'drill' | 'mock';
  locked: boolean;
  submittedResponse: UserQuestionResponse | null;
  onSubmit: (response: UserQuestionResponse) => void;
  /** Disable keyboard shortcuts (e.g. when a modal dialog is open). */
  shortcutsDisabled?: boolean;
  /** Stable session-level shuffle seed so option order never jumps when answering or resuming. */
  shuffleSeed?: string;
}

export function QuestionInteractiveBody({
  question,
  mode,
  locked,
  submittedResponse,
  onSubmit,
  shortcutsDisabled = false,
  shuffleSeed,
}: QuestionInteractiveBodyProps) {
  const [revealOtherFeedback, setRevealOtherFeedback] = useState(false);
  // Fresh per-session salt fallback when caller doesn't supply a stable session seed
  const [sessionSalt] = useState(() => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const effectiveSalt = shuffleSeed || sessionSalt;

  const optionOrder = useMemo(() => {
    if (question.qtype === 'mcq') {
      const len = ((question.payload as McqPayload).options ?? []).length;
      return seededOptionPermutation(len, `${effectiveSalt}:${question.id}`);
    }
    if (question.qtype === 'multi') {
      const len = ((question.payload as MultiPayload).options ?? []).length;
      return seededOptionPermutation(len, `${effectiveSalt}:${question.id}`);
    }
    return undefined;
  }, [question.id, question.qtype, question.payload, effectiveSalt]);

  const orderPoolIndices = useMemo(() => {
    if (question.qtype !== 'order') return undefined;
    const len = ((question.payload as OrderPayload).items ?? []).length;
    return deterministicOrderShuffle(len, `${effectiveSalt}:${question.id}`);
  }, [question.id, question.qtype, question.payload, effectiveSalt]);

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

  // Unified keyboard shortcuts for all 6 question types (numeric-first, Arabic/English layout-independent)
  useEffect(() => {
    if (locked || shortcutsDisabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (hasBlockingDialog()) return;

      const key = event.key;

      if (question.qtype === 'mcq') {
        const opts = (question.payload as McqPayload).options ?? [];
        const num = parseOptionDigit(event, opts.length);
        if (num !== null) {
          event.preventDefault();
          const origIdx = optionOrder ? optionOrder[num - 1] ?? num - 1 : num - 1;
          onSubmit({ kind: 'mcq', selectedIndex: origIdx });
        }
        return;
      }

      if (question.qtype === 'multi') {
        const opts = (question.payload as MultiPayload).options ?? [];
        const num = parseOptionDigit(event, opts.length);
        if (num !== null) {
          event.preventDefault();
          const origIdx = optionOrder ? optionOrder[num - 1] ?? num - 1 : num - 1;
          const next = multiDraft.includes(origIdx)
            ? multiDraft.filter((i) => i !== origIdx)
            : [...multiDraft, origIdx];
          setMultiDraft(next);
          if (mode === 'mock') {
            onSubmit({ kind: 'multi', selectedIndices: next });
          }
          return;
        }
        if (mode === 'drill' && key === 'Enter' && multiDraft.length > 0) {
          event.preventDefault();
          onSubmit({ kind: 'multi', selectedIndices: multiDraft });
        }
        return;
      }

      if (question.qtype === 'tf') {
        const num = parseOptionDigit(event, 2);
        if (num === 1) {
          event.preventDefault();
          onSubmit({ kind: 'tf', selectedBool: true });
        } else if (num === 2) {
          event.preventDefault();
          onSubmit({ kind: 'tf', selectedBool: false });
        }
        return;
      }

      if (question.qtype === 'order') {
        const items = (question.payload as OrderPayload).items ?? [];
        const num = parseOptionDigit(event, items.length);
        if (num !== null) {
          const origIdx = orderPoolIndices ? orderPoolIndices[num - 1] : num - 1;
          if (origIdx !== undefined && !orderDraft.includes(origIdx)) {
            event.preventDefault();
            const next = [...orderDraft, origIdx];
            setOrderDraft(next);
            if (mode === 'mock' && next.length === items.length) {
              onSubmit({ kind: 'order', orderedIndices: next });
            }
          }
          return;
        }
        if (key === 'Backspace' && orderDraft.length > 0) {
          event.preventDefault();
          const next = orderDraft.slice(0, -1);
          setOrderDraft(next);
          if (mode === 'mock') {
            onSubmit({ kind: 'order', orderedIndices: next });
          }
          return;
        }
        if (mode === 'drill' && key === 'Enter' && orderDraft.length === items.length) {
          event.preventDefault();
          onSubmit({ kind: 'order', orderedIndices: orderDraft });
        }
        return;
      }

      if (question.qtype === 'flash') {
        if (!flashRevealed && (event.code === 'Space' || key === ' ' || key === 'Enter')) {
          event.preventDefault();
          setFlashRevealed(true);
        } else if (flashRevealed) {
          const num = parseOptionDigit(event, 2);
          if (num === 1) {
            event.preventDefault();
            onSubmit({ kind: 'flash', selfCorrect: true });
          } else if (num === 2) {
            event.preventDefault();
            onSubmit({ kind: 'flash', selfCorrect: false });
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    question,
    mode,
    locked,
    shortcutsDisabled,
    onSubmit,
    optionOrder,
    orderPoolIndices,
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
        optionOrder={optionOrder}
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
        shuffleSalt={effectiveSalt}
        orderPoolIndices={orderPoolIndices}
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
