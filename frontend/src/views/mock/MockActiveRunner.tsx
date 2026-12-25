import { useEffect, useState } from 'react';
import { DragonBanner, FlameCastle } from '@/components/brand';
import { QuestionInteractiveBody } from '@/components/drill';
import {
  Badge,
  BidiText,
  Button,
  DialogContent,
  DialogRoot,
  DoubleBezelPlate,
  IconArrowLeft,
  IconArrowRight,
  IconClock,
  IconClose,
  IconFlag,
  IconGrid,
  Kbd,
  SegmentedControl,
  WorkstationSkeleton,
  detectDir,
} from '@/components/primitives';
import {
  formatClock,
  QUESTION_TYPE_LABEL_KEYS,
  type UserQuestionResponse,
} from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import {
  hasBlockingDialog,
  isTypingTarget,
  matchesShortcutKey,
} from '@/engine/platform';
import { cn } from '@/engine/theme';
import { useUIStore, type MockExamSessionState } from '@/stores';
import type { Question } from '@/types';

function isResponseFilled(res: UserQuestionResponse | undefined): boolean {
  if (!res) return false;
  if (res.kind === 'multi') return res.selectedIndices.length > 0;
  if (res.kind === 'short') return res.text.trim().length > 0;
  if (res.kind === 'order') return res.orderedIndices.length > 0;
  return true;
}

export interface MockActiveRunnerProps {
  examTitle?: string;
  examState: MockExamSessionState;
  questionMap: Record<string, Question>;
  liveElapsedSec: number;
  navFilter: 'all' | 'unanswered' | 'flagged';
  onNavFilterChange: (f: 'all' | 'unanswered' | 'flagged') => void;
  submitDialogOpen: boolean;
  onSubmitDialogOpenChange: (open: boolean) => void;
  submitting: boolean;
  onUpdateAnswer: (questionId: string, res: UserQuestionResponse) => void;
  onJumpTo: (index: number) => void;
  onToggleFlag: (questionId: string) => void;
  onFinalize: () => void;
  onExitSaveLater?: () => void;
  onExitDiscard?: () => void;
}

export function MockActiveRunner({
  examTitle,
  examState,
  questionMap,
  liveElapsedSec,
  navFilter,
  onNavFilterChange,
  submitDialogOpen,
  onSubmitDialogOpenChange,
  submitting,
  onUpdateAnswer,
  onJumpTo,
  onToggleFlag,
  onFinalize,
  onExitSaveLater,
  onExitDiscard,
}: MockActiveRunnerProps) {
  const { t, isRTL } = useI18n();
  const showKeyboardHints = useUIStore((s) => s.showKeyboardHints);
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);
  const [exitDialogOpen, setExitDialogOpen] = useState(false);

  const uiDir = isRTL ? 'rtl' : 'ltr';
  const PrevIcon = isRTL ? IconArrowRight : IconArrowLeft;
  const NextIcon = isRTL ? IconArrowLeft : IconArrowRight;

  const total = examState.questionIds.length;
  const currentQId = examState.questionIds[examState.currentIndex]!;
  const currentQ = questionMap[currentQId];
  const currentResp = examState.answers[currentQId] ?? null;
  const isFlagged = examState.flaggedIds.includes(currentQId);

  // Mock Exam Keyboard Shortcuts: RTL-aware Arrow navigation + G flag toggle
  useEffect(() => {
    if (submitDialogOpen || exitDialogOpen || submitting || !currentQId) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (hasBlockingDialog()) return;

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const moveNext = isRTL ? event.key === 'ArrowLeft' : event.key === 'ArrowRight';
        const targetIndex = moveNext
          ? examState.currentIndex + 1
          : examState.currentIndex - 1;
        if (targetIndex >= 0 && targetIndex < total) {
          event.preventDefault();
          onJumpTo(targetIndex);
        }
        return;
      }

      if (matchesShortcutKey(event, 'KeyG', 'g')) {
        event.preventDefault();
        onToggleFlag(currentQId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    submitDialogOpen,
    exitDialogOpen,
    submitting,
    currentQId,
    isRTL,
    examState.currentIndex,
    total,
    onJumpTo,
    onToggleFlag,
  ]);

  const answeredCount = examState.questionIds.filter((id) =>
    isResponseFilled(examState.answers[id])
  ).length;
  const unansweredCount = total - answeredCount;
  const completionPct = total > 0 ? Math.round((answeredCount / total) * 100) : 0;
  const remainingSec =
    examState.durationSec > 0
      ? Math.max(0, examState.durationSec - liveElapsedSec)
      : liveElapsedSec;
  const isTimeLow = examState.durationSec > 0 && remainingSec <= 120;

  return (
    <div className="relative flex min-h-full w-full flex-col">
      {/* Grounded Exam Arena Backdrop (Clean dot-grid in Classic; living embossed flank watermarks in Heraldic) */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none fixed inset-0 top-14 z-0 overflow-hidden select-none',
          !heraldicThemeEnabled && 'sd-stage-classic-backdrop'
        )}
      >
        {heraldicThemeEnabled ? (
          <>
            <div
              dir="ltr"
              className="sd-heraldic-watermark sd-heraldic-watermark--arena absolute bottom-4 left-4 hidden xl:block"
            >
              <DragonBanner
                height={208}
                animated={visualEffectsEnabled}
                initialWind="breeze"
                interactive={false}
                planted
              />
            </div>
            <div
              dir="ltr"
              className="sd-heraldic-watermark sd-heraldic-watermark--arena absolute right-4 bottom-2 hidden xl:block"
            >
              <FlameCastle
                height={216}
                animated={visualEffectsEnabled}
                flameState="normal"
                interactive={false}
              />
            </div>
          </>
        ) : null}
      </div>

      {/* Full-Width Edge-to-Edge Sticky Exam Telemetry Bar */}
      <header className="sticky top-0 z-[var(--z-sticky)] w-full border-b border-hairline bg-surface-card">
        <div className="mx-auto flex w-full max-w-[1520px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            {onExitSaveLater || onExitDiscard ? (
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<IconClose size={14} />}
                disabled={submitting}
                onClick={() => setExitDialogOpen(true)}
                className="text-ink-secondary hover:text-ink"
              >
                {t('mock.exitWithoutSubmit')}
              </Button>
            ) : null}

            {examTitle ? (
              <BidiText
                as="span"
                className="hidden max-w-[300px] truncate text-sm font-semibold text-ink md:inline"
              >
                {examTitle}
              </BidiText>
            ) : null}

            <Badge tone="accent" className="font-mono">
              {t('mock.questionProgress', {
                current: examState.currentIndex + 1,
                total,
              })}
            </Badge>

            <span className="text-xs text-ink-secondary">
              {t('mock.answeredLabel')}{' '}
              <strong className="font-mono text-ink">{answeredCount}</strong> ·{' '}
              {t('mock.flaggedLabel')}{' '}
              <strong className="font-mono text-warning">{examState.flaggedIds.length}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              data-testid="mock-exam-timer"
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold',
                isTimeLow
                  ? 'border-danger/45 bg-danger/12 text-danger'
                  : 'border-accent/35 bg-accent/10 text-accent'
              )}
            >
              <IconClock size={14} />
              <span>{formatClock(remainingSec)}</span>
            </span>

            <Button
              variant="primary"
              size="sm"
              disabled={submitting}
              onClick={() => onSubmitDialogOpenChange(true)}
            >
              {t('mock.submitExamBtn')}
            </Button>
          </div>
        </div>

        {/* Continuous completion progress strip */}
        <div
          role="progressbar"
          aria-label={t('mock.examProgressAria')}
          aria-valuenow={completionPct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1 w-full bg-track"
        >
          <div
            className="h-full bg-accent transition-[width] duration-300"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </header>

      {/* Spacious Full-Width Exam Stage: Question Area + Docked Question Navigator */}
      <div className="relative z-10 mx-auto grid w-full max-w-[1520px] flex-1 grid-cols-1 items-start gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:px-8">
        <div className="flex flex-col gap-4 lg:col-span-8 xl:col-span-9">
          {currentQ ? (
            <DoubleBezelPlate
              padding="lg"
              className={cn(heraldicThemeEnabled && 'sd-heraldic-plate relative overflow-hidden')}
            >
              <div className="flex min-h-[460px] flex-col justify-between gap-6 p-1 text-start sm:p-2">
                <div className="space-y-6">
                  {(() => {
                    const promptDir = detectDir(currentQ.prompt, uiDir);
                    return (
                      <>
                        <div
                          dir={promptDir}
                          className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-4"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              dir="ltr"
                              className="inline-flex h-7 min-w-7 items-center justify-center rounded-[8px] bg-surface-subtle px-2 font-mono text-xs font-bold tabular-nums text-ink-secondary"
                            >
                              #{examState.currentIndex + 1}
                            </span>
                            <Badge tone="neutral">
                              <bdi dir={uiDir}>{t(QUESTION_TYPE_LABEL_KEYS[currentQ.qtype])}</bdi>
                            </Badge>
                          </div>

                          <button
                            type="button"
                            dir={uiDir}
                            aria-pressed={isFlagged}
                            onClick={() => onToggleFlag(currentQ.id)}
                            className={cn(
                              'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                              isFlagged
                                ? 'border-warning bg-warning/16 text-ink'
                                : 'border-control text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                            )}
                          >
                            <IconFlag size={15} filled={isFlagged} />
                            <span>
                              {isFlagged ? t('mock.flaggedActive') : t('mock.flagForReview')}
                            </span>
                            {showKeyboardHints ? <Kbd>G</Kbd> : null}
                          </button>
                        </div>

                        <div dir={promptDir} className="space-y-6 text-start">
                          <h1 className="text-xl font-semibold leading-relaxed text-ink sm:text-[22px]">
                            <BidiText dir={promptDir}>{currentQ.prompt}</BidiText>
                          </h1>

                          <QuestionInteractiveBody
                            question={currentQ}
                            mode="mock"
                            locked={false}
                            submittedResponse={currentResp}
                            onSubmit={(res) => onUpdateAnswer(currentQ.id, res)}
                            shortcutsDisabled={submitDialogOpen || exitDialogOpen}
                            shuffleSeed={examState.questionIds.join('|')}
                          />
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
                  <Button
                    variant="secondary"
                    size="md"
                    leadingIcon={<PrevIcon size={15} />}
                    disabled={examState.currentIndex === 0}
                    onClick={() => onJumpTo(examState.currentIndex - 1)}
                  >
                    {t('common.previous')}
                  </Button>

                  {showKeyboardHints ? (
                    <span className="hidden text-xs text-ink-muted sm:inline">
                      {t('mock.shortcutsHint')}
                    </span>
                  ) : null}

                  {examState.currentIndex < total - 1 ? (
                    <Button
                      variant="primary"
                      size="md"
                      trailingIcon={<NextIcon size={15} />}
                      onClick={() => onJumpTo(examState.currentIndex + 1)}
                    >
                      {t('common.next')}
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => onSubmitDialogOpenChange(true)}
                    >
                      {t('mock.reviewAndSubmit')}
                    </Button>
                  )}
                </div>
              </div>
            </DoubleBezelPlate>
          ) : (
            <WorkstationSkeleton />
          )}
        </div>

        {/* Question Navigator Grid — padded cleanly so focus/active rings never clip */}
        <aside className="lg:sticky lg:top-20 lg:col-span-4 xl:col-span-3">
          <DoubleBezelPlate
            padding="md"
            className={cn(heraldicThemeEnabled && 'sd-heraldic-plate relative overflow-hidden')}
          >
            <div className="space-y-4 text-start">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm font-bold text-ink">
                  <IconGrid size={16} className="text-accent" />
                  <span>{t('mock.navigatorTitle')}</span>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-ink-muted">
                  {answeredCount}/{total} ({completionPct}%)
                </span>
              </div>

              {/* Quick 3-metric summary row */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-[10px] border border-hairline bg-surface-subtle/70 px-2 py-2">
                  <div className="font-mono text-sm font-bold text-success">{answeredCount}</div>
                  <div className="text-[11px] text-ink-muted">{t('mock.legendAnswered')}</div>
                </div>
                <div className="rounded-[10px] border border-hairline bg-surface-subtle/70 px-2 py-2">
                  <div className="font-mono text-sm font-bold text-ink">{unansweredCount}</div>
                  <div className="text-[11px] text-ink-muted">{t('mock.legendUnanswered')}</div>
                </div>
                <div className="rounded-[10px] border border-hairline bg-surface-subtle/70 px-2 py-2">
                  <div className="font-mono text-sm font-bold text-warning">
                    {examState.flaggedIds.length}
                  </div>
                  <div className="text-[11px] text-ink-muted">{t('mock.legendFlagged')}</div>
                </div>
              </div>

              <SegmentedControl
                ariaLabel={t('mock.navigatorTitle')}
                value={navFilter}
                onChange={onNavFilterChange}
                fullWidth
                options={[
                  { value: 'all', label: t('common.all') },
                  { value: 'unanswered', label: t('mock.navRemaining', { count: unansweredCount }) },
                  {
                    value: 'flagged',
                    label: t('mock.navFlagged', { count: examState.flaggedIds.length }),
                  },
                ]}
              />

              <div
                role="navigation"
                aria-label={t('mock.navigatorAria')}
                className="sd-scroll-quiet grid max-h-[340px] grid-cols-5 gap-2 overflow-y-auto p-1.5"
              >
                {examState.questionIds.map((qId, idx) => {
                  const answered = isResponseFilled(examState.answers[qId]);
                  const flagged = examState.flaggedIds.includes(qId);
                  const isCurrent = idx === examState.currentIndex;

                  if (navFilter === 'unanswered' && answered) return null;
                  if (navFilter === 'flagged' && !flagged) return null;

                  return (
                    <button
                      key={qId}
                      type="button"
                      aria-label={t('mock.jumpToQuestionAria', { num: idx + 1 })}
                      aria-current={isCurrent ? 'step' : undefined}
                      onClick={() => onJumpTo(idx)}
                      className={cn(
                        'relative flex h-10 cursor-pointer items-center justify-center rounded-[9px] border text-sm font-semibold tabular-nums transition-all focus-visible:outline-2 focus-visible:outline-accent',
                        isCurrent && 'ring-2 ring-accent ring-offset-1 ring-offset-surface-card',
                        flagged
                          ? 'border-warning bg-warning/16 text-warning'
                          : answered
                            ? 'border-success bg-success/14 text-success'
                            : 'border-control bg-surface-subtle text-ink-secondary hover:text-ink'
                      )}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[3px] bg-success/50" />{' '}
                  {t('mock.legendAnswered')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[3px] bg-warning/55" />{' '}
                  {t('mock.legendFlagged')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[3px] bg-surface-subtle ring-1 ring-control/60" />{' '}
                  {t('mock.legendUnanswered')}
                </span>
              </div>
            </div>
          </DoubleBezelPlate>
        </aside>
      </div>

      {/* Final Submit Confirmation Dialog */}
      <DialogRoot open={submitDialogOpen} onOpenChange={onSubmitDialogOpenChange}>
        <DialogContent
          title={t('mock.submitDialogTitle')}
          description={t('mock.submitDialogDesc')}
          size="md"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-[10px] border border-hairline bg-surface-subtle p-3">
                <div className="font-mono text-lg font-bold text-success">{answeredCount}</div>
                <div className="text-xs text-ink-muted">{t('mock.legendAnswered')}</div>
              </div>
              <div className="rounded-[10px] border border-hairline bg-surface-subtle p-3">
                <div className="font-mono text-lg font-bold text-danger">{unansweredCount}</div>
                <div className="text-xs text-ink-muted">{t('mock.legendUnanswered')}</div>
              </div>
              <div className="rounded-[10px] border border-hairline bg-surface-subtle p-3">
                <div className="font-mono text-lg font-bold text-warning">
                  {examState.flaggedIds.length}
                </div>
                <div className="text-xs text-ink-muted">{t('mock.legendFlagged')}</div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
              <Button variant="ghost" onClick={() => onSubmitDialogOpenChange(false)}>
                {t('mock.continueSolving')}
              </Button>
              <Button variant="primary" disabled={submitting} onClick={onFinalize}>
                {submitting ? t('mock.grading') : t('mock.confirmSubmit')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </DialogRoot>

      {/* Exit Without Submitting Dialog */}
      <DialogRoot open={exitDialogOpen} onOpenChange={setExitDialogOpen}>
        <DialogContent
          title={t('mock.exitDialogTitle')}
          description={t('mock.exitDialogDesc')}
          size="sm"
        >
          <div className="space-y-4">
            <div className="flex flex-col gap-2">
              {onExitSaveLater ? (
                <Button
                  variant="secondary"
                  className="w-full justify-center"
                  onClick={() => {
                    setExitDialogOpen(false);
                    onExitSaveLater();
                  }}
                >
                  {t('mock.exitSaveLater')}
                </Button>
              ) : null}
              {onExitDiscard ? (
                <Button
                  variant="danger"
                  className="w-full justify-center"
                  onClick={() => {
                    setExitDialogOpen(false);
                    onExitDiscard();
                  }}
                >
                  {t('mock.exitDiscard')}
                </Button>
              ) : null}
            </div>

            <div className="flex justify-end border-t border-hairline pt-3">
              <Button variant="ghost" onClick={() => setExitDialogOpen(false)}>
                {t('mock.continueSolving')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </DialogRoot>
    </div>
  );
}
