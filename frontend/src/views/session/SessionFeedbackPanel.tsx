import { getStreakTier, StudyDrillFlame } from '@/components/brand';
import { AnswerBurstOverlay } from '@/components/feedback';
import {
  BidiText,
  Button,
  IconCheckCircle,
  IconErrorCircle,
  detectDir,
} from '@/components/primitives';
import { getCanonicalAnswerText } from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import type { DrillSessionState } from '@/stores';
import type { Question } from '@/types';

export interface SessionFeedbackPanelProps {
  question: Question;
  feedback: NonNullable<DrillSessionState['lastFeedback']>;
  sessionStreak?: number;
  pulseCounter?: number;
  visualEffectsEnabled?: boolean;
  onOverrideShortAnswer: () => void;
}

export function SessionFeedbackPanel({
  question,
  feedback,
  sessionStreak = 0,
  pulseCounter = 0,
  visualEffectsEnabled = true,
  onOverrideShortAnswer,
}: SessionFeedbackPanelProps) {
  const { t, isRTL } = useI18n();
  const uiDir = isRTL ? 'rtl' : 'ltr';
  const explainDir = question.explanation ? detectDir(question.explanation, uiDir) : uiDir;

  const title = feedback.isCorrect
    ? feedback.wasRetry
      ? t('session.verdictRetrySuccess')
      : t('session.verdictCorrect')
    : t('session.verdictWrongTitle');

  const help = !feedback.isCorrect
    ? t('session.verdictWrongHelp')
    : feedback.isGuessed && !feedback.wasRetry
      ? t('session.verdictGuessedHelp')
      : null;

  const hasCanonicalAnswer =
    !feedback.isCorrect && (question.qtype === 'short' || question.qtype === 'order');
  const hasBodyBelow = Boolean(hasCanonicalAnswer || question.explanation);
  const showOverrideBtn = Boolean(!feedback.isCorrect && feedback.canOverride);
  const inlineRef = Boolean(question.ref && !hasBodyBelow);

  return (
    <section
      role="status"
      className={cn(
        'sd-anim-feedback-in rounded-[14px] border bg-surface-card p-5 text-start',
        feedback.isCorrect
          ? 'border-success/45 bg-success/[0.06]'
          : 'border-danger/45 bg-danger/[0.06]'
      )}
    >
      <div
        className={cn(
          'flex flex-wrap justify-between gap-3',
          help ? 'items-start' : 'items-center'
        )}
      >
        <div className="space-y-1">
          <h2
            className={cn(
              'flex flex-wrap items-center gap-2.5 text-lg font-bold',
              feedback.isCorrect ? 'text-success' : 'text-danger'
            )}
          >
            <span className="relative inline-flex items-center justify-center">
              {feedback.isCorrect ? (
                <IconCheckCircle
                  size={24}
                  className={cn(visualEffectsEnabled && 'sd-verdict-icon-pop')}
                />
              ) : (
                <IconErrorCircle
                  size={24}
                  className={cn(visualEffectsEnabled && 'sd-anim-wrong-shake')}
                />
              )}
              {feedback.isCorrect ? (
                <AnswerBurstOverlay
                  triggerKey={pulseCounter}
                  variant={sessionStreak >= 3 ? 'milestone' : 'correct'}
                  enabled={visualEffectsEnabled}
                />
              ) : null}
            </span>
            <span>{title}</span>

            {feedback.isCorrect ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex items-center rounded-full bg-success/18 px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-success">
                  {t('session.verdictPointGain')}
                </span>
                {sessionStreak >= 2 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-bold tabular-nums text-accent">
                    <StudyDrillFlame
                      height={18}
                      tier={getStreakTier(sessionStreak)}
                      live={visualEffectsEnabled}
                      showEmbers={visualEffectsEnabled && sessionStreak >= 5}
                    />
                    {t('session.verdictStreakChip', { count: sessionStreak })}
                  </span>
                ) : null}
              </span>
            ) : null}
          </h2>
          {help ? <p className="ps-9 text-sm text-ink-secondary">{help}</p> : null}
        </div>

        {showOverrideBtn || inlineRef ? (
          <div className="flex flex-wrap items-center gap-2.5">
            {inlineRef ? (
              <span
                data-testid="feedback-ref-inline"
                className="font-mono text-xs text-ink-muted"
              >
                <bdi dir="ltr">Ref: {question.ref}</bdi>
              </span>
            ) : null}
            {showOverrideBtn ? (
              <Button variant="secondary" size="sm" onClick={onOverrideShortAnswer}>
                {t('session.overrideBtn')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {hasCanonicalAnswer ? (
        <p className="mt-4 text-sm font-semibold text-ink">
          {t('common.canonicalAnswer')}{' '}
          <bdi dir="auto" className="text-success">
            {getCanonicalAnswerText(question, {
              trueLabel: t('common.trueLabel'),
              falseLabel: t('common.falseLabel'),
            })}
          </bdi>
        </p>
      ) : null}

      {question.explanation ? (
        <div
          dir={explainDir}
          className="mt-4 space-y-1.5 border-t border-hairline pt-4 text-start"
        >
          <div className="text-xs font-semibold text-ink-muted">
            <bdi dir={uiDir}>{t('common.explain')}</bdi>
          </div>
          <BidiText
            as="p"
            dir={explainDir}
            className="block text-start text-base leading-loose text-ink"
          >
            {question.explanation}
          </BidiText>
        </div>
      ) : null}

      {question.ref && !inlineRef ? (
        <p className="mt-3 font-mono text-xs text-ink-muted">
          <bdi dir="ltr">Ref: {question.ref}</bdi>
        </p>
      ) : null}
    </section>
  );
}
