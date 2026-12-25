import { DragonBanner, getStreakTier, StudyDrillFlame } from '@/components/brand';
import {
  Badge,
  BidiText,
  Button,
  DoubleBezelPlate,
  IconCheckCircle,
  IconErrorCircle,
  IconQuestion,
  IconRefresh,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  SegmentedControl,
  detectDir,
} from '@/components/primitives';
import {
  formatClock,
  getCanonicalAnswerText,
  QUESTION_TYPE_LABEL_KEYS,
  type UserQuestionResponse,
} from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import { OPTION_LETTERS } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import { useUIStore } from '@/stores';
import type {
  McqPayload,
  MockExam,
  MultiPayload,
  Question,
  TfPayload,
} from '@/types';

export interface MockResultsPanelProps {
  completedExam: MockExam;
  questionMap: Record<string, Question>;
  reviewFilter: 'missed' | 'all';
  onReviewFilterChange: (f: 'missed' | 'all') => void;
  onDrillMistakes: (exam: MockExam) => void;
  onNewExam: () => void;
  onBackToSubject: () => void;
}

function splitOptionPrefix(answer: string): { letter: string | null; text: string } {
  const match = answer.match(/^([A-F]):\s*(.*)$/s);
  if (match && match[1] && match[2] !== undefined) {
    return { letter: match[1], text: match[2] };
  }
  return { letter: null, text: answer };
}

interface ReviewOptionItem {
  letter: string;
  text: string;
  isCorrect: boolean;
  isPicked: boolean;
  feedbackText: string;
}

function extractReviewOptions(
  q: Question,
  userResponse: UserQuestionResponse | null | undefined,
  trueLabel: string,
  falseLabel: string
): { options: ReviewOptionItem[]; correctReason: string } | null {
  if (q.qtype === 'mcq' || q.qtype === 'multi') {
    const payload = q.payload as McqPayload | MultiPayload;
    const rawOptions = payload.options ?? [];
    const feedbackMap = payload.option_feedback ?? {};
    const correctSet = new Set<number>(
      q.qtype === 'mcq'
        ? [(payload as McqPayload).answer]
        : (payload as MultiPayload).answers ?? []
    );
    const pickedSet = new Set<number>();
    if (userResponse?.kind === 'mcq') {
      pickedSet.add(userResponse.selectedIndex);
    } else if (userResponse?.kind === 'multi') {
      for (const idx of userResponse.selectedIndices) pickedSet.add(idx);
    }

    const correctReasons: string[] = [];
    const options: ReviewOptionItem[] = rawOptions.map((text, idx) => {
      const letter = OPTION_LETTERS[idx] ?? String(idx + 1);
      const fb = (feedbackMap[letter] ?? feedbackMap[letter.toLowerCase()] ?? '').trim();
      const isCorrect = correctSet.has(idx);
      if (isCorrect && fb) correctReasons.push(fb);
      return {
        letter,
        text,
        isCorrect,
        isPicked: pickedSet.has(idx),
        feedbackText: fb,
      };
    });

    const combinedCorrectReason = [
      ...correctReasons,
      ...(q.explanation && !correctReasons.includes(q.explanation.trim())
        ? [q.explanation.trim()]
        : []),
    ].join('\n');

    return { options, correctReason: combinedCorrectReason };
  }

  if (q.qtype === 'tf') {
    const payload = q.payload as TfPayload;
    const feedbackMap = payload.option_feedback ?? {};
    const pickedBool = userResponse?.kind === 'tf' ? userResponse.selectedBool : null;

    const rawChoices = [
      { letter: 'A', text: trueLabel, value: true },
      { letter: 'B', text: falseLabel, value: false },
    ];
    const correctReasons: string[] = [];
    const options: ReviewOptionItem[] = rawChoices.map((ch) => {
      const fb = (feedbackMap[ch.letter] ?? feedbackMap[ch.letter.toLowerCase()] ?? '').trim();
      const isCorrect = payload.answer === ch.value;
      if (isCorrect && fb) correctReasons.push(fb);
      return {
        letter: ch.letter,
        text: ch.text,
        isCorrect,
        isPicked: pickedBool === ch.value,
        feedbackText: fb,
      };
    });

    const combinedCorrectReason = [
      ...correctReasons,
      ...(q.explanation && !correctReasons.includes(q.explanation.trim())
        ? [q.explanation.trim()]
        : []),
    ].join('\n');

    return { options, correctReason: combinedCorrectReason };
  }

  return null;
}

export function MockResultsPanel({
  completedExam,
  questionMap,
  reviewFilter,
  onReviewFilterChange,
  onDrillMistakes,
  onNewExam,
  onBackToSubject,
}: MockResultsPanelProps) {
  const { t, isRTL } = useI18n();
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);
  const uiDir = isRTL ? 'rtl' : 'ltr';

  const topicRows = Object.entries(
    completedExam.topic_breakdown as Record<
      string,
      { title?: string; total?: number; correct?: number }
    >
  )
    .map(([key, val]) => {
      const total = Number(val?.total ?? 0);
      const correct = Number(val?.correct ?? 0);
      return {
        key,
        title: val?.title ?? key,
        total,
        correct,
        pct: total > 0 ? Math.round((correct / total) * 100) : 0,
      };
    })
    .sort((a, b) => a.pct - b.pct);

  const indexedResults = completedExam.results.map((res, index) => ({
    res,
    num: index + 1,
  }));
  const visibleResults = indexedResults.filter(({ res }) =>
    reviewFilter === 'missed' ? res.is_correct === false : true
  );
  const missedCount = completedExam.results.filter((r) => r.is_correct === false).length;
  const scorePct = Math.round(completedExam.score_percent);
  const bannerWind = scorePct >= 85 ? 'gust' : scorePct >= 50 ? 'breeze' : 'calm';

  // Trailing consecutive correct streak held when submitting the exam
  let endingStreak = 0;
  for (let i = completedExam.results.length - 1; i >= 0; i -= 1) {
    const r = completedExam.results[i];
    if (r?.is_correct && !r.skipped) {
      endingStreak += 1;
    } else {
      break;
    }
  }
  const endingTier = getStreakTier(endingStreak);
  const endingTierLabel =
    endingTier === 4
      ? t('session.streakTier4Tag')
      : endingTier === 3
        ? t('session.streakTier3Tag')
        : endingTier === 2
          ? t('session.streakTier2Tag')
          : endingTier === 1
            ? t('session.streakTier1Tag')
            : t('session.streakTier0Tag');

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      {/* Top 2-Column Executive Summary + Compact Topic Breakdown */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <DoubleBezelPlate
          padding="lg"
          className={cn(
            topicRows.length > 0 ? 'lg:col-span-4' : 'lg:col-span-12',
            heraldicThemeEnabled && 'sd-heraldic-plate relative overflow-hidden'
          )}
        >
          <div className="relative z-10 space-y-5 text-start">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Badge tone="accent">
                  <BidiText>{completedExam.title || t('mock.resultBadgeFallback')}</BidiText>
                </Badge>
                <h1 className="mt-2.5 text-3xl font-bold tabular-nums text-ink">
                  <span dir="ltr" className="inline-block">
                    {completedExam.correct_count} / {completedExam.total_questions}
                  </span>
                </h1>
                <div className="mt-1 font-mono text-xs text-ink-muted">
                  {t('mock.elapsedDuration', { clock: formatClock(completedExam.elapsed_sec) })}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <div className="relative">
                  {heraldicThemeEnabled && scorePct >= 50 ? (
                    <span className="sd-results-victory-glow" aria-hidden="true" />
                  ) : null}
                  <div
                    className={cn(
                      'relative z-10 font-mono text-4xl font-bold tabular-nums',
                      scorePct >= 75
                        ? 'text-success'
                        : scorePct >= 50
                          ? 'text-warning'
                          : 'text-danger'
                    )}
                  >
                    {scorePct}%
                  </div>
                </div>
                {heraldicThemeEnabled ? (
                  <div
                    data-testid="mock-results-heraldic-banner"
                    dir="ltr"
                    aria-hidden="true"
                    className="pointer-events-none -my-5 hidden shrink-0 select-none sm:block"
                  >
                    <DragonBanner
                      height={118}
                      animated={visualEffectsEnabled}
                      initialWind={bannerWind}
                      interactive={false}
                      planted
                    />
                  </div>
                ) : null}
              </div>
            </div>

            {/* Earned Finishing Streak Row on Mock Results */}
            <div
              data-testid="mock-ending-streak"
              data-ending-streak={endingStreak}
              className={cn(
                'flex items-center justify-between gap-2.5 rounded-[11px] border px-3 py-2',
                endingStreak >= 5
                  ? endingTier >= 3
                    ? 'border-emerald-500/35 bg-emerald-500/[0.07]'
                    : 'border-amber-500/35 bg-amber-500/[0.07]'
                  : 'border-hairline bg-surface-subtle/60'
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <StudyDrillFlame
                  height={endingStreak >= 5 ? 26 : 21}
                  tier={endingTier}
                  live={visualEffectsEnabled && endingStreak >= 3}
                  showEmbers={visualEffectsEnabled && endingStreak >= 5}
                  className={cn('shrink-0', endingStreak < 3 && 'opacity-50')}
                />
                <div className="min-w-0">
                  <div className="text-[10.5px] font-semibold text-ink-muted">
                    {t('mock.endingStreakTitle')}
                  </div>
                  <div className="truncate text-xs font-bold text-ink">
                    {endingStreak >= 3
                      ? t('mock.endingStreakEarned', {
                          count: endingStreak,
                          tier: endingTierLabel,
                        })
                      : t('mock.endingStreakNone')}
                  </div>
                </div>
              </div>
              {endingStreak >= 3 ? (
                <span
                  dir="ltr"
                  className={cn(
                    'shrink-0 font-mono text-base font-black tabular-nums',
                    endingTier >= 3 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  )}
                >
                  ×{endingStreak}
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
              {missedCount > 0 ? (
                <Button
                  variant="primary"
                  size="sm"
                  leadingIcon={<IconRefresh size={14} />}
                  onClick={() => onDrillMistakes(completedExam)}
                >
                  {t('mock.drillExamMistakesBtn', { count: missedCount })}
                </Button>
              ) : null}
              <Button variant="secondary" size="sm" onClick={onNewExam}>
                {t('mock.newMockExamBtn')}
              </Button>
              <Button variant="ghost" size="sm" onClick={onBackToSubject}>
                {t('mock.backToSubject')}
              </Button>
            </div>
          </div>
        </DoubleBezelPlate>

        {topicRows.length > 0 ? (
          <DoubleBezelPlate padding="md" className="lg:col-span-8">
            <h2 className="mb-3 text-start text-sm font-bold text-ink">
              {t('mock.topicPerformanceTitle')}
            </h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {topicRows.map((row) => (
                <div
                  key={row.key}
                  className="space-y-1.5 rounded-[10px] border border-hairline bg-surface-subtle/60 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <BidiText as="span" className="min-w-0 flex-1 truncate font-medium text-ink">
                      {row.title}
                    </BidiText>
                    <Badge
                      tone={row.pct >= 75 ? 'success' : row.pct >= 50 ? 'warning' : 'danger'}
                      className="shrink-0 font-mono"
                    >
                      {row.correct}/{row.total} ({row.pct}%)
                    </Badge>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-track">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all',
                        row.pct >= 75
                          ? 'bg-success'
                          : row.pct >= 50
                            ? 'bg-warning'
                            : 'bg-danger'
                      )}
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </DoubleBezelPlate>
        ) : null}
      </div>

      {/* Full-Width 2-Column Question Review Cards with All Options & On-Demand Wrong Reasons */}
      <DoubleBezelPlate padding="md">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3.5">
          <h2 className="text-base font-bold text-ink">{t('mock.reviewQuestionsTitle')}</h2>
          <SegmentedControl
            ariaLabel={t('mock.reviewQuestionsTitle')}
            value={reviewFilter}
            onChange={onReviewFilterChange}
            options={[
              { value: 'missed', label: t('mock.reviewMistakesTab', { count: missedCount }) },
              {
                value: 'all',
                label: t('mock.reviewAllTab', { count: completedExam.results.length }),
              },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {visibleResults.map(({ res, num }) => {
            const qId = String(res.question_id ?? '');
            const q = questionMap[qId];
            if (!q) return null;
            const ok = Boolean(res.is_correct);
            const skipped = Boolean(res.skipped);
            const userResp = (res as { user_response?: UserQuestionResponse | null }).user_response;

            const optionReview = extractReviewOptions(
              q,
              userResp,
              t('common.trueLabel'),
              t('common.falseLabel')
            );
            const canonicalAnswer = getCanonicalAnswerText(q, {
              trueLabel: t('common.trueLabel'),
              falseLabel: t('common.falseLabel'),
            });
            const parsedAnswer = splitOptionPrefix(canonicalAnswer);
            const promptDir = detectDir(q.prompt, uiDir);

            return (
              <article
                key={`${qId}-${num}`}
                className={cn(
                  'flex flex-col overflow-hidden rounded-[12px] border border-hairline border-s-[3px] bg-surface-card text-start',
                  ok
                    ? 'border-s-success'
                    : skipped
                      ? 'border-s-warning'
                      : 'border-s-danger'
                )}
              >
                {/* Metadata Header */}
                <div
                  dir={promptDir}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface-subtle/50 px-4 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span
                      dir="ltr"
                      className="inline-flex h-6 min-w-6 items-center justify-center rounded-[6px] bg-surface-card px-1.5 font-mono text-xs font-semibold tabular-nums text-ink-secondary ring-1 ring-hairline"
                    >
                      #{num}
                    </span>
                    <Badge tone="neutral">
                      <bdi dir={uiDir}>{t(QUESTION_TYPE_LABEL_KEYS[q.qtype])}</bdi>
                    </Badge>
                  </div>

                  <span
                    dir={uiDir}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                      ok
                        ? 'bg-success/12 text-success'
                        : skipped
                          ? 'bg-warning/14 text-warning'
                          : 'bg-danger/12 text-danger'
                    )}
                  >
                    {ok ? <IconCheckCircle size={14} /> : <IconErrorCircle size={14} />}
                    <span>
                      {ok
                        ? t('mock.statusCorrect')
                        : skipped
                          ? t('mock.statusSkipped')
                          : t('mock.statusWrong')}
                    </span>
                  </span>
                </div>

                {/* Prompt + Full Options + Standalone Correct Explanation */}
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div dir={promptDir} className="text-start">
                    <BidiText
                      as="p"
                      dir={promptDir}
                      className="block text-start text-[15px] font-semibold leading-relaxed text-ink"
                    >
                      {q.prompt}
                    </BidiText>
                  </div>

                  {optionReview ? (
                    <>
                      <div dir={promptDir} className="space-y-1.5">
                        {optionReview.options.map((opt) => {
                          const isWrongPicked = opt.isPicked && !opt.isCorrect;
                          return (
                            <div
                              key={opt.letter}
                              className={cn(
                                'flex items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-xs leading-relaxed',
                                opt.isCorrect
                                  ? 'border-success/50 bg-success/10 text-ink'
                                  : isWrongPicked
                                    ? 'border-danger/50 bg-danger/10 text-ink'
                                    : 'border-hairline bg-surface-subtle/40 text-ink-secondary'
                              )}
                            >
                              <div className="flex min-w-0 flex-1 items-start gap-2 text-start">
                                <span
                                  dir="ltr"
                                  className={cn(
                                    'mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] font-mono text-[11px] font-bold',
                                    opt.isCorrect
                                      ? 'bg-success text-accent-fg'
                                      : isWrongPicked
                                        ? 'bg-danger text-accent-fg'
                                        : 'bg-surface-card text-ink-muted ring-1 ring-hairline'
                                  )}
                                >
                                  {opt.letter}
                                </span>
                                <span className="min-w-0 flex-1 font-medium">
                                  <BidiText>{opt.text}</BidiText>
                                </span>
                              </div>

                              <div
                                dir={uiDir}
                                className="flex shrink-0 items-center gap-1.5"
                              >
                                {isWrongPicked ? (
                                  <Badge tone="danger" className="text-[11px]">
                                    {t('mock.yourAnswerBadge')}
                                  </Badge>
                                ) : opt.isCorrect && opt.isPicked ? (
                                  <Badge tone="success" className="text-[11px]">
                                    {t('mock.yourAnswerBadge')}
                                  </Badge>
                                ) : null}

                                {opt.isCorrect ? (
                                  <IconCheckCircle size={15} className="text-success" />
                                ) : isWrongPicked ? (
                                  <IconErrorCircle size={15} className="text-danger" />
                                ) : null}

                                {/* On-demand '?' reason button for wrong options that have per-option feedback */}
                                {!opt.isCorrect && opt.feedbackText ? (
                                  <PopoverRoot>
                                    <PopoverTrigger asChild>
                                      <button
                                        type="button"
                                        aria-label={t('mock.whyWrongAria')}
                                        title={t('mock.whyWrongAria')}
                                        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-control/60 bg-surface-card text-ink-muted transition-colors hover:border-danger hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"
                                      >
                                        <IconQuestion size={13} />
                                      </button>
                                    </PopoverTrigger>
                                    <PopoverContent
                                      side="top"
                                      align="end"
                                      className="w-72 space-y-1.5 p-3 text-start"
                                    >
                                      <div className="text-[11px] font-bold text-danger">
                                        {t('mock.whyWrongTitle')} ({opt.letter})
                                      </div>
                                      <BidiText
                                        as="p"
                                        className="text-xs leading-relaxed text-ink-secondary"
                                      >
                                        {opt.feedbackText}
                                      </BidiText>
                                    </PopoverContent>
                                  </PopoverRoot>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Standalone explanation box underneath for the correct option */}
                      {optionReview.correctReason ? (() => {
                        const reasonDir = detectDir(optionReview.correctReason, uiDir);
                        return (
                          <div
                            dir={reasonDir}
                            className="mt-auto rounded-[10px] border border-success/25 bg-success/8 px-3.5 py-2.5 text-start"
                          >
                            <div className="mb-1 text-[11px] font-bold text-success">
                              <bdi dir={uiDir}>{t('mock.correctReasonTitle')}</bdi>
                            </div>
                            <BidiText
                              as="p"
                              dir={reasonDir}
                              className="block whitespace-pre-line text-start text-xs leading-relaxed text-ink"
                            >
                              {optionReview.correctReason}
                            </BidiText>
                          </div>
                        );
                      })() : null}
                    </>
                  ) : (
                    <>
                      <div
                        dir={promptDir}
                        className="rounded-[10px] border border-success/25 bg-success/8 px-3.5 py-2.5 text-start"
                      >
                        <div className="mb-1 text-xs font-semibold text-success">
                          <bdi dir={uiDir}>{t('common.correctAnswer')}</bdi>
                        </div>
                        <div className="flex items-start gap-2 text-start text-sm font-medium leading-relaxed text-ink">
                          {parsedAnswer.letter ? (
                            <span
                              dir="ltr"
                              className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-[5px] bg-success/16 px-1.5 font-mono text-xs font-bold text-success"
                            >
                              {parsedAnswer.letter}
                            </span>
                          ) : null}
                          <span className="min-w-0 flex-1 text-start">
                            <BidiText>{parsedAnswer.text}</BidiText>
                          </span>
                        </div>
                      </div>

                      {q.explanation ? (() => {
                        const explainDir = detectDir(q.explanation, uiDir);
                        return (
                          <div
                            dir={explainDir}
                            className="rounded-[10px] border border-hairline bg-surface-subtle/75 px-3.5 py-2.5 text-start"
                          >
                            <div className="mb-1 text-xs font-semibold text-ink-muted">
                              <bdi dir={uiDir}>{t('common.explain')}</bdi>
                            </div>
                            <BidiText
                              as="p"
                              dir={explainDir}
                              className="block text-start text-xs leading-relaxed text-ink-secondary"
                            >
                              {q.explanation}
                            </BidiText>
                          </div>
                        );
                      })() : null}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </DoubleBezelPlate>
    </div>
  );
}
