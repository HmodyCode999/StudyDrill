import { useEffect, useMemo, useRef } from 'react';
import { Badge, BidiText, Button, IconUndo, Kbd } from '@/components/primitives';
import { shuffleArray, type UserQuestionResponse } from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { useUIStore } from '@/stores';
import type { OrderPayload, Question } from '@/types';

function deterministicOrderShuffle(length: number, seedKey: string): number[] {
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
  let shuffled = shuffleArray(base, rng);
  if (shuffled.every((v, i) => v === i)) {
    shuffled = [...shuffled.slice(1), shuffled[0]!];
  }
  return shuffled;
}

export interface InputOrderRendererProps {
  question: Question;
  mode: 'drill' | 'mock';
  locked: boolean;
  shortcutsDisabled: boolean;
  submittedResponse: UserQuestionResponse | null;
  shortDraft: string;
  onShortDraftChange: (val: string) => void;
  orderDraft: number[];
  onOrderDraftChange: (next: number[]) => void;
  onSubmit: (response: UserQuestionResponse) => void;
  shuffleSalt?: string;
  /** Optional pre-shuffled pool indices shared with QuestionInteractiveBody keyboard shortcuts. */
  orderPoolIndices?: number[];
}

export function InputOrderRenderer({
  question,
  mode,
  locked,
  shortcutsDisabled,
  submittedResponse,
  shortDraft,
  onShortDraftChange,
  orderDraft,
  onOrderDraftChange,
  onSubmit,
  shuffleSalt = '',
  orderPoolIndices: externalOrderPoolIndices,
}: InputOrderRendererProps) {
  const { t } = useI18n();
  const showKeyboardHints = useUIStore((s) => s.showKeyboardHints);
  const shortInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (question.qtype === 'short' && !locked && !shortcutsDisabled) {
      window.setTimeout(() => shortInputRef.current?.focus(), 20);
    }
  }, [question.id, question.qtype, locked, shortcutsDisabled]);

  const orderPoolIndices = useMemo(() => {
    if (question.qtype !== 'order') return [];
    const items = (question.payload as OrderPayload).items ?? [];
    if (externalOrderPoolIndices && externalOrderPoolIndices.length === items.length) {
      return externalOrderPoolIndices;
    }
    return deterministicOrderShuffle(items.length, `${shuffleSalt}:${question.id}`);
  }, [question.id, question.qtype, question.payload, shuffleSalt, externalOrderPoolIndices]);

  if (question.qtype === 'short') {
    const handleFormSubmit = (event: React.FormEvent) => {
      event.preventDefault();
      if ((locked && mode === 'drill') || !shortDraft.trim()) return;
      onSubmit({ kind: 'short', text: shortDraft.trim() });
    };

    return (
      <form onSubmit={handleFormSubmit} className="space-y-3">
        <div className="space-y-1.5">
          <label htmlFor={`short-ans-${question.id}`} className="sr-only">
            {t('drill.yourAnswerSr')}
          </label>
          <input
            ref={shortInputRef}
            id={`short-ans-${question.id}`}
            type="text"
            dir="auto"
            autoComplete="off"
            spellCheck={false}
            disabled={locked && mode === 'drill'}
            value={shortDraft}
            onChange={(e) => {
              const val = e.target.value;
              onShortDraftChange(val);
              if (mode === 'mock') {
                onSubmit({ kind: 'short', text: val.trim() });
              }
            }}
            placeholder={t('drill.shortPlaceholder')}
            className="h-12 w-full rounded-[10px] border border-control bg-surface-card px-4 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none disabled:opacity-55"
          />
        </div>
        {mode === 'drill' && !locked ? (
          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!shortDraft.trim()}
          >
            {t('drill.confirmAnswer')}
          </Button>
        ) : null}
      </form>
    );
  }

  // Ordering
  const payload = question.payload as OrderPayload;
  const items = payload.items ?? [];
  const activeOrder =
    locked && submittedResponse?.kind === 'order'
      ? submittedResponse.orderedIndices
      : orderDraft;
  const placedSet = new Set(activeOrder);

  const handlePickStep = (origIdx: number) => {
    if ((locked && mode === 'drill') || placedSet.has(origIdx)) return;
    const next = [...activeOrder, origIdx];
    onOrderDraftChange(next);
    if (mode === 'mock' && next.length === items.length) {
      onSubmit({ kind: 'order', orderedIndices: next });
    }
  };

  const handleUndoStep = () => {
    if ((locked && mode === 'drill') || activeOrder.length === 0) return;
    const next = activeOrder.slice(0, -1);
    onOrderDraftChange(next);
    if (mode === 'mock') {
      onSubmit({ kind: 'order', orderedIndices: next });
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-[14px] border border-hairline bg-surface-subtle/65 p-3">
        <div className="mb-2 flex items-center justify-between text-xs text-ink-muted">
          <span>
            {t('drill.chosenOrder', { current: activeOrder.length, total: items.length })}
          </span>
          {!(locked && mode === 'drill') && activeOrder.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconUndo size={13} />}
              onClick={handleUndoStep}
              className="h-7 px-2 text-xs"
            >
              {t('drill.undoStep')}
            </Button>
          ) : null}
        </div>

        {activeOrder.length === 0 ? (
          <p className="py-3 text-center text-xs text-ink-muted">{t('drill.orderPrompt')}</p>
        ) : (
          <ol className="space-y-1.5">
            {activeOrder.map((origIdx, pos) => {
              const isPositionRight = origIdx === pos;
              return (
                <li
                  key={`${origIdx}-${pos}`}
                  className={cn(
                    'flex items-center gap-2.5 rounded-[10px] border px-3 py-2 text-xs',
                    mode === 'drill' && locked
                      ? isPositionRight
                        ? 'border-success/45 bg-success/10 text-ink'
                        : 'border-danger/45 bg-danger/10 text-ink'
                      : 'border-hairline bg-surface-card text-ink'
                  )}
                >
                  <Badge
                    tone={
                      mode === 'drill' && locked
                        ? isPositionRight
                          ? 'success'
                          : 'danger'
                        : 'accent'
                    }
                    className="font-mono"
                  >
                    {pos + 1}
                  </Badge>
                  <BidiText as="span" className="flex-1">
                    {items[origIdx] ?? ''}
                  </BidiText>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Available step chips */}
      {!(locked && mode === 'drill') ? (
        <div className="flex flex-wrap gap-2">
          {orderPoolIndices.map((origIdx, displayIdx) => {
            const used = placedSet.has(origIdx);
            return (
              <button
                key={origIdx}
                type="button"
                disabled={used}
                onClick={() => handlePickStep(origIdx)}
                dir="auto"
                className={cn(
                  'inline-flex items-center gap-2 rounded-[10px] border px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  used
                    ? 'cursor-not-allowed border-hairline bg-surface-subtle text-ink-muted line-through'
                    : 'cursor-pointer border-control bg-surface-card text-ink hover:border-accent hover:bg-surface-subtle'
                )}
              >
                {!used && showKeyboardHints ? (
                  <Kbd className="hidden sm:inline-flex">{displayIdx + 1}</Kbd>
                ) : null}
                <BidiText>{items[origIdx] ?? ''}</BidiText>
              </button>
            );
          })}
        </div>
      ) : null}

      {mode === 'drill' && !locked ? (
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          disabled={activeOrder.length !== items.length}
          onClick={() => onSubmit({ kind: 'order', orderedIndices: activeOrder })}
        >
          {t('drill.confirmOrder')}
        </Button>
      ) : null}
    </div>
  );
}
