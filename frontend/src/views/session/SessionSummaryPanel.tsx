import { StudyDrillEmblem } from '@/components/brand';
import {
  Badge,
  BidiText,
  Button,
  DoubleBezelPlate,
  IconArrowRight,
  IconErrorCircle,
  IconRefresh,
  detectDir,
} from '@/components/primitives';
import { formatClock, getCanonicalAnswerText, QUESTION_TYPE_LABEL_KEYS } from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import { OPTION_LETTERS } from '@/engine/sdtf';
import type { DrillSessionState } from '@/stores';
import type { McqPayload, MultiPayload, Question } from '@/types';

export interface SessionSummaryPanelProps {
  sessionTitle: string;
  drillState: DrillSessionState;
  missedQuestions: Question[];
  onRetryMissed: () => void;
  onFinishAndLeave: () => void;
}

interface AnswerRow {
  letter: string | null;
  text: string;
}

function splitOptionPrefix(answer: string): AnswerRow {
  const match = answer.match(/^([A-F]):\s*(.*)$/s);
  if (match && match[1] && match[2] !== undefined) {
    return { letter: match[1], text: match[2] };
  }
  return { letter: null, text: answer };
}

function extractCorrectAnswerRows(
  q: Question,
  tfLabels: { trueLabel: string; falseLabel: string }
): AnswerRow[] {
  if (q.qtype === 'mcq') {
    const p = q.payload as McqPayload;
    const letter = OPTION_LETTERS[p.answer] ?? String(p.answer + 1);
    return [{ letter, text: p.options?.[p.answer] ?? '' }];
  }
  if (q.qtype === 'multi') {
    const p = q.payload as MultiPayload;
    const answers = p.answers ?? [];
    if (answers.length > 0) {
      return answers.map((idx) => ({
        letter: OPTION_LETTERS[idx] ?? String(idx + 1),
        text: p.options?.[idx] ?? '',
      }));
    }
  }
  return [splitOptionPrefix(getCanonicalAnswerText(q, tfLabels))];
}

export function SessionSummaryPanel({
  sessionTitle,
  drillState,
  missedQuestions,
  onRetryMissed,
  onFinishAndLeave,
}: SessionSummaryPanelProps) {
  const { t, isRTL } = useI18n();
  const uiDir = isRTL ? 'rtl' : 'ltr';

  const accuracy =
    drillState.firstAttempts > 0
      ? Math.round((drillState.firstCorrect / drillState.firstAttempts) * 100)
      : 0;
  const elapsedSec = Math.max(
    1,
    Math.floor((Date.now() - drillState.startedAtMs) / 1000)
  );

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-8 sm:px-6">
      <DoubleBezelPlate padding="lg">
        <div className="space-y-5 text-start">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <StudyDrillEmblem
                height={66}
                mode="flame"
                showEmbers={accuracy >= 70}
              />
              <div>
                <Badge tone="accent">
                  <BidiText>{sessionTitle || t('session.defaultTitle')}</BidiText>
                </Badge>
                <h1 className="mt-2 text-2xl font-bold text-ink">
                  {t('session.summaryTitle')}
                </h1>
              </div>
            </div>
            <div className="text-end">
              <div className="text-3xl font-bold tabular-nums text-ink">{accuracy}%</div>
              <div className="text-xs tabular-nums text-ink-muted">
                {t('session.elapsedTime', { clock: formatClock(elapsedSec) })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-[10px] border border-hairline bg-surface-subtle p-3">
              <div className="text-xl font-bold tabular-nums text-success">
                {drillState.firstCorrect}
              </div>
              <div className="text-xs text-ink-muted">
                {t('session.firstAttemptCorrect')}
              </div>
            </div>
            <div className="rounded-[10px] border border-hairline bg-surface-subtle p-3">
              <div className="text-xl font-bold tabular-nums text-danger">
                {missedQuestions.length}
              </div>
              <div className="text-xs text-ink-muted">{t('session.mistakesToReview')}</div>
            </div>
            <div className="rounded-[10px] border border-hairline bg-surface-subtle p-3">
              <div className="text-xl font-bold tabular-nums text-ink">
                {drillState.done}/{drillState.total}
              </div>
              <div className="text-xs text-ink-muted">{t('session.completed')}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-hairline pt-4">
            {missedQuestions.length > 0 ? (
              <Button
                variant="primary"
                leadingIcon={<IconRefresh size={15} />}
                onClick={onRetryMissed}
              >
                {t('session.retryMistakesBtn', { count: missedQuestions.length })}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              trailingIcon={<IconArrowRight size={14} className="rtl:-scale-x-100" />}
              onClick={onFinishAndLeave}
            >
              {t('session.finishAndReturn')}
            </Button>
          </div>
        </div>
      </DoubleBezelPlate>

      {missedQuestions.length > 0 ? (
        <DoubleBezelPlate padding="md">
          <h2 className="mb-3.5 text-start text-sm font-semibold text-ink">
            {t('session.missedHeading', { count: missedQuestions.length })}
          </h2>
          <div className="space-y-3">
            {missedQuestions.map((q, idx) => {
              const answerRows = extractCorrectAnswerRows(q, {
                trueLabel: t('common.trueLabel'),
                falseLabel: t('common.falseLabel'),
              });
              const promptDir = detectDir(q.prompt, uiDir);
              const explainDir = q.explanation ? detectDir(q.explanation, uiDir) : uiDir;
              return (
                <article
                  key={q.id}
                  className="overflow-hidden rounded-[12px] border border-hairline border-s-[3px] border-s-danger bg-surface-card text-start"
                >
                  <div
                    dir={promptDir}
                    className="flex items-center justify-between gap-2 border-b border-hairline bg-surface-subtle/50 px-4 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        dir="ltr"
                        className="inline-flex h-6 min-w-6 items-center justify-center rounded-[6px] bg-surface-card px-1.5 font-mono text-xs font-semibold tabular-nums text-ink-secondary ring-1 ring-hairline"
                      >
                        #{idx + 1}
                      </span>
                      <Badge tone="neutral">
                        <bdi dir={uiDir}>{t(QUESTION_TYPE_LABEL_KEYS[q.qtype])}</bdi>
                      </Badge>
                    </div>
                    <span
                      dir={uiDir}
                      className="inline-flex items-center gap-1 rounded-full bg-danger/12 px-2.5 py-0.5 text-xs font-semibold text-danger"
                    >
                      <IconErrorCircle size={13} />
                      <span>{t('mock.statusWrong')}</span>
                    </span>
                  </div>

                  <div className="space-y-3 p-4">
                    <div dir={promptDir} className="text-start">
                      <BidiText
                        as="p"
                        dir={promptDir}
                        className="block text-start text-base font-semibold leading-relaxed text-ink"
                      >
                        {q.prompt}
                      </BidiText>
                    </div>

                    <div
                      dir={promptDir}
                      className="rounded-[10px] border border-success/25 bg-success/8 px-3.5 py-2.5 text-start"
                    >
                      <div className="mb-1.5 text-xs font-semibold text-success">
                        <bdi dir={uiDir}>{t('common.correctAnswer')}</bdi>
                      </div>
                      <div className="space-y-1.5">
                        {answerRows.map((row, rowIdx) => (
                          <div
                            key={rowIdx}
                            className="flex items-start gap-2 text-start text-sm font-medium leading-relaxed text-ink"
                          >
                            {row.letter ? (
                              <span
                                dir="ltr"
                                className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-[5px] bg-success/16 px-1.5 font-mono text-xs font-bold text-success"
                              >
                                {row.letter}
                              </span>
                            ) : null}
                            <span className="min-w-0 flex-1 text-start">
                              <BidiText>{row.text}</BidiText>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {q.explanation ? (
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
                          className="block text-start text-sm leading-relaxed text-ink-secondary"
                        >
                          {q.explanation}
                        </BidiText>
                      </div>
                    ) : null}

                    {q.ref ? (
                      <p dir={promptDir} className="text-start text-xs text-ink-muted">
                        <bdi dir="ltr">Ref: {q.ref}</bdi>
                      </p>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </DoubleBezelPlate>
      ) : null}
    </div>
  );
}
