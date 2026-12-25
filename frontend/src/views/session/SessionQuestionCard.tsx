import { getStreakTier, StreakHearthFrame, StudyDrillFlame } from '@/components/brand';
import { QuestionInteractiveBody } from '@/components/drill';
import {
  StreakBadgeInteractive,
  StreakBreakStage,
  StreakMilestoneStage,
  type StreakBreakSignal,
} from '@/components/feedback';
import {
  Badge,
  BidiText,
  Button,
  DialogContent,
  DialogRoot,
  IconBook,
  IconCheckCircle,
  IconClose,
  IconFlag,
  IconKeyboard,
  IconLightbulb,
  IconStar,
  IconVolumeOff,
  IconVolumeOn,
  IconWarning,
  Kbd,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  detectDir,
} from '@/components/primitives';
import {
  isObjectiveQuestion,
  QUESTION_TYPE_LABEL_KEYS,
  type UserQuestionResponse,
} from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { useUIStore, type DrillSessionState } from '@/stores';
import type { Question, TopicWithDetails } from '@/types';
import { SessionFeedbackPanel } from './SessionFeedbackPanel';

export interface AnswerOutcomeSignal {
  nonce: number;
  isCorrect: boolean;
  streak: number;
  isMilestone: boolean;
}

export interface SessionQuestionCardProps {
  drillState: DrillSessionState;
  currentQuestion: Question;
  currentTopic: TopicWithDetails | null;
  isCurrentRetry: boolean;
  sessionStreak?: number;
  pulseCounter?: number;
  answerOutcome?: AnswerOutcomeSignal | null;
  milestoneSignal?: { nonce: number; streak: number } | null;
  streakBreakSignal?: StreakBreakSignal | null;
  defaultStreakPopoverOpen?: boolean;
  exitArmed: boolean;
  hintRevealed: boolean;
  editOpen: boolean;
  primerOpen: boolean;
  shortcutsOpen?: boolean;
  onShortcutsOpenChange?: (open: boolean) => void;
  onExitClick: () => void;
  onOpenPrimer: () => void;
  onPrimerOpenChange: (open: boolean) => void;
  onToggleStar: () => void;
  onToggleFlag: () => void;
  onOpenEdit: () => void;
  onToggleHint: () => void;
  onToggleUnsure: () => void;
  onSubmitResponse: (res: UserQuestionResponse) => void;
  onOverrideShortAnswer: () => void;
  onAdvance: () => void;
}

export function SessionQuestionCard({
  drillState,
  currentQuestion,
  currentTopic,
  isCurrentRetry,
  sessionStreak = 0,
  pulseCounter = 0,
  answerOutcome = null,
  milestoneSignal = null,
  streakBreakSignal = null,
  defaultStreakPopoverOpen = false,
  exitArmed,
  hintRevealed,
  editOpen,
  primerOpen,
  shortcutsOpen = false,
  onShortcutsOpenChange,
  onExitClick,
  onOpenPrimer,
  onPrimerOpenChange,
  onToggleStar,
  onToggleFlag,
  onToggleHint,
  onToggleUnsure,
  onSubmitResponse,
  onOverrideShortAnswer,
  onAdvance,
}: SessionQuestionCardProps) {
  const { t, isRTL } = useI18n();
  const showKeyboardHints = useUIStore((s) => s.showKeyboardHints);
  const setShowKeyboardHints = useUIStore((s) => s.setShowKeyboardHints);
  const soundEnabled = useUIStore((s) => s.soundEnabled);
  const toggleSoundEnabled = useUIStore((s) => s.toggleSoundEnabled);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);

  const uiDir = isRTL ? 'rtl' : 'ltr';
  const promptDir = detectDir(currentQuestion.prompt, uiDir);
  const isLastQuestion = drillState.queue.length === 0;

  const progressPct =
    drillState.total > 0 ? Math.round((drillState.done / drillState.total) * 100) : 0;
  const feedback = drillState.answered ? drillState.lastFeedback : null;
  const activeMilestone =
    milestoneSignal ??
    (feedback?.isCorrect && answerOutcome?.isMilestone
      ? { nonce: answerOutcome.nonce, streak: answerOutcome.streak }
      : null);
  const showMilestone = Boolean(visualEffectsEnabled && activeMilestone);
  const showBreak = Boolean(
    visualEffectsEnabled && streakBreakSignal && streakBreakSignal.lostStreak >= 3
  );
  const cardFxClass =
    visualEffectsEnabled && feedback && answerOutcome
      ? feedback.isCorrect
        ? 'sd-card-flash-correct'
        : 'sd-card-flash-wrong'
      : undefined;

  return (
    <div className="flex min-h-full flex-col">
      {/* Sticky session bar */}
      <header className="sticky top-0 z-[var(--z-sticky)] border-b border-hairline bg-surface-card">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Button
            variant={exitArmed ? 'danger' : 'ghost'}
            size="sm"
            leadingIcon={<IconClose size={15} />}
            onClick={onExitClick}
          >
            {exitArmed ? t('session.confirmEnd') : t('session.end')}
          </Button>

          <div
            className="h-2.5 flex-1 overflow-hidden rounded-full bg-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={drillState.total}
            aria-valuenow={drillState.done}
            aria-label={t('session.progressAria')}
          >
            <div
              key={visualEffectsEnabled ? `prog-${pulseCounter}` : 'prog-static'}
              className={cn(
                'h-full rounded-full bg-accent transition-[width] duration-300 ease-[var(--ease-spring)]',
                visualEffectsEnabled && pulseCounter > 0 && 'sd-progress-sheen'
              )}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="relative flex shrink-0 items-center gap-2">
            {/* Progress count pill */}
            <span
              dir="ltr"
              className="inline-flex h-8 items-center rounded-full border border-hairline bg-surface-subtle px-2.5 text-xs font-bold tabular-nums text-ink"
            >
              {drillState.done} / {drillState.total}
            </span>

            {/* Live Score pill — clearly visible so correct count is never missed */}
            <span
              key={visualEffectsEnabled ? `score-${drillState.firstCorrect}-${pulseCounter}` : 'score'}
              data-testid="session-score-pill"
              title={t('session.scoreTooltip')}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border border-success/30 bg-success/12 px-2.5 text-xs font-bold tabular-nums text-success',
                visualEffectsEnabled && pulseCounter > 0 && 'sd-score-bump'
              )}
            >
              <IconCheckCircle size={15} />
              <span>{t('session.scorePill', { count: drillState.firstCorrect })}</span>
            </span>

            {/* Tactile +1 float indicator on correct progress */}
            {visualEffectsEnabled && pulseCounter > 0 ? (
              <span
                key={pulseCounter}
                aria-hidden="true"
                className="sd-anim-float-up pointer-events-none absolute -top-3 start-2 font-mono text-sm font-extrabold text-success"
              >
                +1
              </span>
            ) : null}

            {/* Interactive streak badge: hover/click progression card + shatter state on loss */}
            <StreakBadgeInteractive
              sessionStreak={sessionStreak}
              visualEffectsEnabled={visualEffectsEnabled}
              milestoneBurstNonce={showMilestone && activeMilestone ? activeMilestone.nonce : 0}
              breakSignal={streakBreakSignal}
              defaultOpen={defaultStreakPopoverOpen}
            />
          </div>

          <button
            type="button"
            onClick={toggleSoundEnabled}
            aria-label={soundEnabled ? t('session.muteSoundAria') : t('session.unmuteSoundAria')}
            title={soundEnabled ? t('session.muteSoundAria') : t('session.unmuteSoundAria')}
            aria-pressed={soundEnabled}
            className={cn(
              'inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-accent',
              soundEnabled
                ? 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                : 'bg-surface-subtle text-ink-muted hover:text-ink'
            )}
          >
            {soundEnabled ? <IconVolumeOn size={17} /> : <IconVolumeOff size={17} />}
          </button>

          {currentTopic?.primer ? (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconBook size={16} />}
              onClick={onOpenPrimer}
            >
              {t('session.primerBtn')}
            </Button>
          ) : null}
        </div>
      </header>

      {/* Outer viewport heraldic flank watermarks + living streak fire arena (keeps question card 100% clean) */}
      {heraldicThemeEnabled ? (
        <StreakHearthFrame
          streak={sessionStreak}
          animated={visualEffectsEnabled}
          breakNonce={streakBreakSignal?.nonce ?? 0}
          lostStreak={streakBreakSignal?.lostStreak ?? 0}
        />
      ) : sessionStreak >= 1 ? (
        /* Classic Mode: Quiet minimalist living 5-tier Streak Flame Pillar in the wide outer right margin */
        <div
          aria-hidden="true"
          dir="ltr"
          className="pointer-events-none fixed right-7 bottom-12 z-0 hidden flex-col items-center gap-1.5 select-none xl:flex"
        >
          <div className="relative flex flex-col items-center">
            <span
              className={cn(
                'sd-beacon-streak-halo pointer-events-none absolute bottom-0 h-20 w-20 rounded-full blur-xl',
                `sd-beacon-streak-halo--t${getStreakTier(sessionStreak)}`
              )}
            />
            <StudyDrillFlame
              height={78 + getStreakTier(sessionStreak) * 7}
              tier={getStreakTier(sessionStreak)}
              live={visualEffectsEnabled}
              showEmbers={visualEffectsEnabled && getStreakTier(sessionStreak) >= 1}
              className="relative z-10 opacity-90"
            />
          </div>
          <span className="rounded-full border border-hairline bg-surface-card/80 px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-ink-secondary shadow-xs backdrop-blur-xs">
            {sessionStreak}×
          </span>
        </div>
      ) : null}

      {/* Fixed top-anchored grounded reading stage: spacious clean card, zero vertical jump */}
      <main className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 pt-6 pb-28 sm:px-6 sm:pt-8 lg:px-8">
        <div
          key={currentQuestion.id}
          className={cn(
            'relative overflow-hidden rounded-[16px] border border-hairline bg-surface-card p-5 transition-colors sm:p-8',
            heraldicThemeEnabled && 'sd-heraldic-plate',
            cardFxClass
          )}
        >
          {/* Topic · type */}
          <p className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3 text-sm text-ink-muted">
            <span className="flex flex-wrap items-center gap-x-2">
              {currentTopic ? (
                <>
                  <BidiText className="font-medium text-ink-secondary">{currentTopic.title}</BidiText>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <span>{t(QUESTION_TYPE_LABEL_KEYS[currentQuestion.qtype])}</span>
            </span>
            {isCurrentRetry ? (
              <span className="flex items-center gap-2">
                <Badge tone="warning">{t('session.retryBadge')}</Badge>
              </span>
            ) : null}
          </p>

          {/* Direction island */}
          <div dir={promptDir} className="space-y-5 text-start">
            <h1 className="text-xl font-semibold leading-relaxed text-ink sm:text-[22px]">
              <BidiText>{currentQuestion.prompt}</BidiText>
            </h1>

          {/* Pre-answer chips + question tools */}
          <div dir={uiDir} className="flex min-h-9 flex-wrap items-center gap-2">
            {!drillState.answered ? (
              <>
                {currentQuestion.hint ? (
                  <button
                    type="button"
                    onClick={onToggleHint}
                    aria-pressed={hintRevealed}
                    className={cn(
                      'inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                      hintRevealed
                        ? 'border-warning bg-warning/14 text-ink'
                        : 'border-control text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                    )}
                  >
                    <IconLightbulb size={16} />
                    <span>{hintRevealed ? t('session.hideHint') : t('session.hintLabel')}</span>
                    {!hintRevealed && showKeyboardHints ? <Kbd>H</Kbd> : null}
                  </button>
                ) : null}

                {isObjectiveQuestion(currentQuestion.qtype) ? (
                  <button
                    type="button"
                    aria-pressed={drillState.unsure}
                    title={t('session.unsureHelp')}
                    onClick={onToggleUnsure}
                    className={cn(
                      'inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                      drillState.unsure
                        ? 'border-warning bg-warning/14 text-ink'
                        : 'border-control text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                    )}
                  >
                    <IconWarning size={16} />
                    <span>{t('session.unsureLabel')}</span>
                    {showKeyboardHints ? <Kbd>U</Kbd> : null}
                  </button>
                ) : null}
              </>
            ) : null}

            <div className="ms-auto flex items-center gap-0.5">
              <button
                type="button"
                aria-label={t('session.starAria')}
                aria-pressed={currentQuestion.is_starred}
                title={t('session.starTitle')}
                onClick={onToggleStar}
                className={cn(
                  'inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                  currentQuestion.is_starred
                    ? 'bg-warning/16 text-warning'
                    : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
                )}
              >
                <IconStar size={18} filled={currentQuestion.is_starred} />
              </button>
            </div>
          </div>

          {hintRevealed && currentQuestion.hint && !drillState.answered ? (
            <div
              dir={detectDir(currentQuestion.hint, uiDir)}
              className="sd-anim-feedback-in rounded-[10px] bg-warning/12 px-4 py-3 text-start text-sm leading-relaxed text-ink"
            >
              <strong className="me-1.5">
                <bdi dir={uiDir}>{t('common.hint')}</bdi>
              </strong>
              <BidiText>{currentQuestion.hint}</BidiText>
            </div>
          ) : null}

          {/* Interactive 6-Type Question Body */}
          <QuestionInteractiveBody
            question={currentQuestion}
            mode="drill"
            locked={drillState.answered}
            submittedResponse={feedback?.response ?? null}
            onSubmit={onSubmitResponse}
            shortcutsDisabled={editOpen || primerOpen}
            shuffleSeed={String(drillState.startedAtMs)}
          />
          </div>
        </div>

        {/* Independent Feedback Card (slides in smoothly without shifting question above) */}
        {feedback ? (
          <div className="mt-6">
            <SessionFeedbackPanel
              question={currentQuestion}
              feedback={feedback}
              sessionStreak={sessionStreak}
              pulseCounter={pulseCounter}
              visualEffectsEnabled={visualEffectsEnabled}
              onOverrideShortAnswer={onOverrideShortAnswer}
            />
          </div>
        ) : showKeyboardHints ? (
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2 text-xs text-ink-muted">
            <span className="rounded-full bg-surface-subtle px-2.5 py-1">
              {t('session.legendAnswer')}
            </span>
            <span className="rounded-full bg-surface-subtle px-2.5 py-1">
              {t('session.legendUnsure')}
            </span>
            <span className="rounded-full bg-surface-subtle px-2.5 py-1">
              {t('session.legendStar')}
            </span>
            <span className="rounded-full bg-surface-subtle px-2.5 py-1">
              {t('session.legendFlag')}
            </span>
            {currentQuestion.hint ? (
              <span className="rounded-full bg-surface-subtle px-2.5 py-1">
                {t('session.legendHint')}
              </span>
            ) : null}
          </div>
        ) : null}
      </main>

      {/* Quiet Corner Tools: Flag for review + Keyboard Shortcuts (anchored steadily at bottom-5) */}
      <div className="fixed end-5 bottom-5 z-[var(--z-sticky)] flex items-center gap-2">
        <button
          type="button"
          aria-label={t('session.flagAria')}
          aria-pressed={currentQuestion.is_flagged}
          title={t('session.flagTitle')}
          onClick={onToggleFlag}
          className={cn(
            'inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-accent',
            currentQuestion.is_flagged
              ? 'border-danger/50 bg-danger/15 text-danger'
              : 'border-hairline bg-surface-card text-ink-muted hover:border-control hover:text-ink'
          )}
        >
          <IconFlag size={16} filled={currentQuestion.is_flagged} />
        </button>

        <PopoverRoot open={shortcutsOpen} onOpenChange={onShortcutsOpenChange}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={t('session.shortcutsBtnAria')}
              title={t('session.shortcutsBtnAria')}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-hairline bg-surface-card text-ink-muted shadow-sm transition-colors hover:border-control hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <IconKeyboard size={17} />
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" align="end" className="w-72 p-3.5 text-start">
            <div className="flex items-center justify-between border-b border-hairline pb-2">
              <span className="text-xs font-semibold text-ink">
                {t('session.shortcutsPopoverTitle')}
              </span>
            </div>

            <ul className="mt-2.5 space-y-1.5 text-xs text-ink-secondary">
              <li className="flex items-center justify-between gap-2">
                <span>{t('help.shortcutAnswer')}</span>
                <Kbd>1–4</Kbd>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>{t('session.unsureLabel')}</span>
                <Kbd>U</Kbd>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>{t('session.hintLabel')}</span>
                <Kbd>H</Kbd>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>{t('session.starTitle').replace(' (B)', '')}</span>
                <Kbd>B</Kbd>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>{t('session.flagTitle').replace(' (G)', '')}</span>
                <Kbd>G</Kbd>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>{t('session.shortcutNextKey')}</span>
                <Kbd>Enter</Kbd>
              </li>
            </ul>

            <label className="mt-3 flex cursor-pointer items-center justify-between gap-2 border-t border-hairline pt-2.5 text-xs text-ink">
              <span>{t('session.shortcutsShowInline')}</span>
              <input
                type="checkbox"
                checked={showKeyboardHints}
                onChange={(e) => setShowKeyboardHints(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
            </label>
          </PopoverContent>
        </PopoverRoot>
      </div>

      {/* Floating Advance Button: hovers cleanly above the arena without shifting footer or flames */}
      {feedback ? (
        <div className="sd-anim-fade pointer-events-none fixed inset-x-0 bottom-5 z-[var(--z-sticky)] flex justify-center px-4 sm:px-6">
          <Button
            variant="primary"
            size="lg"
            className="pointer-events-auto w-full max-w-lg shadow-xl ring-1 ring-white/15"
            trailingIcon={showKeyboardHints ? <Kbd>Enter</Kbd> : undefined}
            onClick={onAdvance}
          >
            {isLastQuestion ? t('session.resultsLabel') : t('session.nextLabel')}
          </Button>
        </div>
      ) : null}

      {/* 3-Tier Streak Milestone Celebration Stage (5 / 10 / 15+) */}
      <StreakMilestoneStage
        triggerKey={showMilestone && activeMilestone ? activeMilestone.nonce : 0}
        streak={activeMilestone?.streak ?? sessionStreak}
        enabled={visualEffectsEnabled}
      />

      {/* Dramatic Streak Shatter / Extinguish Stage on loss */}
      <StreakBreakStage
        triggerKey={showBreak && streakBreakSignal ? streakBreakSignal.nonce : 0}
        lostStreak={streakBreakSignal?.lostStreak ?? 0}
        enabled={visualEffectsEnabled}
      />

      {/* Topic Primer Peek Dialog */}
      <DialogRoot open={primerOpen} onOpenChange={onPrimerOpenChange}>
        <DialogContent
          title={currentTopic?.title ?? t('session.primerDialogFallback')}
          size="lg"
        >
          {currentTopic?.primer ? (
            <div className="space-y-5 text-start">
              {currentTopic.primer.summary ? (
                <BidiText as="p" className="block text-sm leading-relaxed text-ink">
                  {currentTopic.primer.summary}
                </BidiText>
              ) : null}

              {currentTopic.primer.points.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-ink">
                    {t('session.primerPointsHeading')}
                  </h3>
                  <ul className="divide-y divide-hairline border-y border-hairline">
                    {currentTopic.primer.points.map((pt, idx) => (
                      <li
                        key={`${pt.term}-${idx}`}
                        dir={detectDir(pt.def || pt.term, uiDir)}
                        className="py-3 text-start text-sm"
                      >
                        <div className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                          <bdi dir="ltr">{pt.term}</bdi>
                          {pt.ar ? <span className="font-normal text-accent">({pt.ar})</span> : null}
                        </div>
                        {pt.def ? (
                          <p className="mt-1 leading-relaxed text-ink-secondary">
                            <BidiText>{pt.def}</BidiText>
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {currentTopic.primer.compare.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-ink">
                    {t('session.primerCompareHeading')}
                  </h3>
                  <ul className="divide-y divide-hairline border-y border-hairline">
                    {currentTopic.primer.compare.map((cp, idx) => (
                      <li
                        key={idx}
                        dir={detectDir(cp.diff, uiDir)}
                        className="py-3 text-start text-sm"
                      >
                        <div dir="ltr" className="font-semibold text-accent">
                          {cp.a} vs {cp.b}
                        </div>
                        <p className="mt-1 leading-relaxed text-ink-secondary">
                          <BidiText>{cp.diff}</BidiText>
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </DialogRoot>
    </div>
  );
}
