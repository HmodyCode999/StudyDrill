import {
  Badge,
  BidiText,
  Button,
  EmptyState,
  IconCaretDown,
  IconEdit,
  IconFlag,
  IconRefresh,
  IconSearch,
  IconStar,
  detectDir,
} from '@/components/primitives';
import {
  getCanonicalAnswerText,
  getOptionFeedbackText,
  getQuestionMasteryStatus,
  MASTERY_LABEL_KEYS,
} from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import { OPTION_LETTERS } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import type {
  MasteryStatus,
  McqPayload,
  MultiPayload,
  Question,
  TfPayload,
} from '@/types';

const STATUS_BADGE_TONE: Record<
  MasteryStatus,
  'neutral' | 'accent' | 'warning' | 'danger' | 'success'
> = {
  new: 'neutral',
  learning: 'accent',
  weak: 'danger',
  mastered: 'success',
};

export interface QuestionBankListProps {
  loading: boolean;
  scope: 'chapter' | 'all';
  pageItems: Question[];
  selectedIds: Set<string>;
  expandedId: string | null;
  topicMap: Map<string, string>;
  chapterNameMap: Map<string, string>;
  safePage: number;
  totalPages: number;
  onResetFilters: () => void;
  onToggleSelect: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onToggleFlag: (q: Question, field: 'is_starred' | 'is_flagged') => void;
  onEditQuestion: (q: Question) => void;
  onPageChange: (nextPage: number) => void;
}

export function QuestionBankList({
  loading,
  scope,
  pageItems,
  selectedIds,
  expandedId,
  topicMap,
  chapterNameMap,
  safePage,
  totalPages,
  onResetFilters,
  onToggleSelect,
  onToggleExpand,
  onToggleFlag,
  onEditQuestion,
  onPageChange,
}: QuestionBankListProps) {
  const { t } = useI18n();

  if (loading) {
    return (
      <div className="py-12 text-center text-xs text-ink-muted">
        {t('chapter.bank.loading')}
      </div>
    );
  }

  if (pageItems.length === 0) {
    return (
      <EmptyState
        icon={<IconSearch size={24} />}
        title={t('chapter.bank.emptyTitle')}
        description={t('chapter.bank.emptyDesc')}
        action={
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<IconRefresh size={14} />}
            onClick={onResetFilters}
          >
            {t('chapter.bank.resetFilters')}
          </Button>
        }
      />
    );
  }

  return (
    <>
      <div className="space-y-2">
        {pageItems.map((q) => {
          const masteryStatus = getQuestionMasteryStatus(q.progress);
          const checked = selectedIds.has(q.id);
          const expanded = expandedId === q.id;
          const topicLabel = q.topic_id ? topicMap.get(q.topic_id) : null;

          return (
            <div
              key={q.id}
              className={cn(
                'rounded-[14px] border bg-surface-card transition-colors',
                checked
                  ? 'border-accent/55 bg-accent/5'
                  : q.is_starred
                    ? 'border-warning/65 bg-warning/[0.04] ring-1 ring-warning/25'
                    : q.is_flagged
                      ? 'border-danger/45 bg-danger/[0.03]'
                      : 'border-hairline'
              )}
            >
              <div className="flex items-start gap-3 p-3.5">
                <input
                  type="checkbox"
                  checked={checked}
                  aria-label={t('chapter.bank.selectQuestionAria', { id: q.id })}
                  onChange={() => onToggleSelect(q.id)}
                  className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-accent"
                />

                <div className="min-w-0 flex-1 text-start">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={STATUS_BADGE_TONE[masteryStatus]}>
                      {t(MASTERY_LABEL_KEYS[masteryStatus])}
                    </Badge>
                    <Badge tone="neutral" className="font-mono text-xs">
                      {q.qtype.toUpperCase()}
                    </Badge>
                    {scope === 'all' ? (
                      <Badge tone="neutral" className="text-xs">
                        {chapterNameMap.get(q.chapter_id) ?? q.chapter_id}
                      </Badge>
                    ) : topicLabel ? (
                      <span className="text-xs text-ink-muted">{topicLabel}</span>
                    ) : null}
                    <span className="font-mono text-xs text-ink-muted">{q.id}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleExpand(q.id)}
                    className="mt-1.5 block w-full cursor-pointer text-start text-sm font-medium leading-relaxed text-ink hover:text-accent"
                  >
                    <BidiText as="span" className="block text-start">
                      {q.prompt}
                    </BidiText>
                  </button>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={t('chapter.bank.starQuestionAria', { id: q.id })}
                    aria-pressed={q.is_starred}
                    onClick={() => onToggleFlag(q, 'is_starred')}
                    className={cn(
                      'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[9px] transition-colors',
                      q.is_starred
                        ? 'bg-warning/14 text-warning'
                        : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
                    )}
                  >
                    <IconStar size={15} filled={q.is_starred} />
                  </button>
                  <button
                    type="button"
                    aria-label={t('chapter.bank.flagQuestionAria', { id: q.id })}
                    aria-pressed={q.is_flagged}
                    onClick={() => onToggleFlag(q, 'is_flagged')}
                    className={cn(
                      'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[9px] transition-colors',
                      q.is_flagged
                        ? 'bg-danger/14 text-danger'
                        : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
                    )}
                  >
                    <IconFlag size={15} filled={q.is_flagged} />
                  </button>
                  <button
                    type="button"
                    aria-label={t('chapter.bank.editQuestionAria', { id: q.id })}
                    onClick={() => onEditQuestion(q)}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[9px] text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
                  >
                    <IconEdit size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label={
                      expanded
                        ? t('chapter.bank.hideDetailsAria')
                        : t('chapter.bank.showDetailsAria')
                    }
                    onClick={() => onToggleExpand(q.id)}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[9px] text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
                  >
                    <IconCaretDown
                      size={14}
                      className={cn('transition-transform', expanded && 'rotate-180')}
                    />
                  </button>
                </div>
              </div>

              {expanded ? <QuestionRowDetails question={q} /> : null}
            </div>
          );
        })}
      </div>

      {/* Pagination */}
      {totalPages > 1 ? (
        <div className="flex items-center justify-between pt-2 text-xs">
          <Button
            variant="secondary"
            size="sm"
            disabled={safePage === 0}
            onClick={() => onPageChange(Math.max(0, safePage - 1))}
          >
            {t('common.previous')}
          </Button>
          <span className="font-mono text-ink-muted">
            {t('chapter.bank.pageStatus', { page: safePage + 1, total: totalPages })}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={safePage >= totalPages - 1}
            onClick={() => onPageChange(Math.min(totalPages - 1, safePage + 1))}
          >
            {t('common.next')}
          </Button>
        </div>
      ) : null}
    </>
  );
}

function QuestionRowDetails({ question }: { question: Question }) {
  const { t, isRTL } = useI18n();
  const uiDir = isRTL ? 'rtl' : 'ltr';
  const promptDir = detectDir(question.prompt, uiDir);

  return (
    <div className="space-y-2 border-t border-hairline bg-surface-subtle/50 px-4 py-3 text-start text-xs">
      {question.qtype === 'mcq' || question.qtype === 'multi' ? (
        <div dir={promptDir} className="space-y-1.5 text-start">
          {((question.payload as McqPayload | MultiPayload).options ?? []).map((opt, idx) => {
            const letter = OPTION_LETTERS[idx] ?? String(idx + 1);
            const isCorrect =
              question.qtype === 'mcq'
                ? (question.payload as McqPayload).answer === idx
                : ((question.payload as MultiPayload).answers ?? []).includes(idx);
            const fb = getOptionFeedbackText(
              (question.payload as McqPayload | MultiPayload).option_feedback,
              idx
            );
            return (
              <div
                key={idx}
                className={cn(
                  'rounded-[9px] border px-2.5 py-1.5',
                  isCorrect
                    ? 'border-success/40 bg-success/10 text-ink'
                    : 'border-hairline bg-surface-card text-ink-secondary'
                )}
              >
                <div className="flex items-start gap-2 text-start">
                  <span dir="ltr" className="shrink-0 font-mono font-bold">
                    {letter}:
                  </span>
                  <span className="min-w-0 flex-1 text-start">
                    <BidiText>{opt}</BidiText>
                  </span>
                </div>
                {fb ? (
                  <div className="mt-1 flex items-start gap-1.5 ps-5 text-start text-xs text-ink-muted">
                    <span dir="ltr" className="shrink-0 font-mono font-semibold">
                      {letter.toLowerCase()}:
                    </span>
                    <span className="min-w-0 flex-1 text-start">
                      <BidiText>{fb}</BidiText>
                    </span>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : question.qtype === 'tf' ? (
        <div dir={promptDir} className="space-y-1 text-start">
          <div className="font-semibold text-success">
            <bdi dir={uiDir}>{t('common.answer')}</bdi>{' '}
            <bdi dir={uiDir}>
              {(question.payload as TfPayload).answer
                ? t('common.trueLabel')
                : t('common.falseLabel')}
            </bdi>
          </div>
          {getOptionFeedbackText((question.payload as TfPayload).option_feedback, 0) ? (
            <div className="flex items-start gap-1.5 text-start text-xs text-ink-secondary">
              <span dir="ltr" className="shrink-0 font-mono font-semibold">
                a:
              </span>
              <span className="min-w-0 flex-1 text-start">
                <BidiText>
                  {getOptionFeedbackText((question.payload as TfPayload).option_feedback, 0)}
                </BidiText>
              </span>
            </div>
          ) : null}
          {getOptionFeedbackText((question.payload as TfPayload).option_feedback, 1) ? (
            <div className="flex items-start gap-1.5 text-start text-xs text-ink-secondary">
              <span dir="ltr" className="shrink-0 font-mono font-semibold">
                b:
              </span>
              <span className="min-w-0 flex-1 text-start">
                <BidiText>
                  {getOptionFeedbackText((question.payload as TfPayload).option_feedback, 1)}
                </BidiText>
              </span>
            </div>
          ) : null}
        </div>
      ) : (
        <div dir={promptDir} className="text-start font-medium text-success">
          <bdi dir={uiDir}>{t('common.canonicalAnswer')}</bdi>{' '}
          <BidiText>
            {getCanonicalAnswerText(question, {
              trueLabel: t('common.trueLabel'),
              falseLabel: t('common.falseLabel'),
            })}
          </BidiText>
        </div>
      )}

      {question.hint ? (() => {
        const hintDir = detectDir(question.hint, uiDir);
        return (
          <div dir={hintDir} className="space-y-0.5 text-start text-warning">
            <div className="font-semibold">
              <bdi dir={uiDir}>{t('common.hint')}</bdi>
            </div>
            <BidiText as="p" dir={hintDir} className="block text-start">
              {question.hint}
            </BidiText>
          </div>
        );
      })() : null}
      {question.explanation ? (() => {
        const explainDir = detectDir(question.explanation, uiDir);
        return (
          <div dir={explainDir} className="space-y-0.5 text-start leading-relaxed text-ink-secondary">
            <div className="font-semibold text-ink">
              <bdi dir={uiDir}>{t('common.explain')}</bdi>
            </div>
            <BidiText as="p" dir={explainDir} className="block text-start">
              {question.explanation}
            </BidiText>
          </div>
        );
      })() : null}
      <div className="flex flex-wrap items-center gap-3 pt-1 font-mono text-xs text-ink-muted">
        {question.progress ? (
          <span>
            {t('chapter.bank.progressStats', {
              attempts: question.progress.attempts,
              correct: question.progress.correct,
              wrong: question.progress.wrong,
              streak: question.progress.streak,
            })}
          </span>
        ) : (
          <span>{t('chapter.bank.notAnsweredYet')}</span>
        )}
        {question.ref ? <span>Ref: {question.ref}</span> : null}
        {question.tags.length > 0 ? <span>Tags: {question.tags.join(', ')}</span> : null}
      </div>
    </div>
  );
}
