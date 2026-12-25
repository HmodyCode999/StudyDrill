import {
  DragonBanner,
  FlameCastle,
  getStreakTier,
  GoldenDragon,
  StudyDrillEmblem,
  StudyDrillFlame,
} from '@/components/brand';
import {
  Badge,
  BidiText,
  Button,
  DoubleBezelPlate,
  IconArrowRight,
  IconCheckCircle,
  IconClock,
  IconErrorCircle,
  IconRefresh,
  detectDir,
} from '@/components/primitives';
import { formatClock, getCanonicalAnswerText, QUESTION_TYPE_LABEL_KEYS } from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import { OPTION_LETTERS } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import { useUIStore, type DrillSessionState } from '@/stores';
import type { McqPayload, MultiPayload, Question } from '@/types';

export interface SessionSummaryPanelProps {
  sessionTitle: string;
  drillState: DrillSessionState;
  endingStreak?: number;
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
  endingStreak = 0,
  missedQuestions,
  onRetryMissed,
  onFinishAndLeave,
}: SessionSummaryPanelProps) {
  const { t, isRTL } = useI18n();
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);
  const uiDir = isRTL ? 'rtl' : 'ltr';

  const accuracy =
    drillState.firstAttempts > 0
      ? Math.round((drillState.firstCorrect / drillState.firstAttempts) * 100)
      : 0;
  const elapsedSec = Math.max(
    1,
    Math.floor((Date.now() - drillState.startedAtMs) / 1000)
  );
  const avgSecPerQuestion = Math.max(
    1,
    Math.round(elapsedSec / Math.max(1, drillState.done || drillState.total))
  );
  const isFlawless = missedQuestions.length === 0 && accuracy === 100;
  const bannerWind = accuracy >= 85 ? 'gust' : accuracy >= 50 ? 'breeze' : 'calm';
  const safeEndingStreak = Math.max(0, endingStreak);
  const endingTier = getStreakTier(safeEndingStreak);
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

  const verdictText = isFlawless
    ? t('session.verdictFlawless')
    : accuracy >= 80
      ? t('session.verdictStrong')
      : accuracy >= 50
        ? t('session.verdictPassing')
        : t('session.verdictKeepGoing');

  // SVG circular accuracy gauge geometry
  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - Math.min(100, Math.max(0, accuracy)) / 100);
  const ringStrokeClass =
    accuracy >= 80
      ? 'stroke-success'
      : accuracy >= 50
        ? 'stroke-warning'
        : 'stroke-danger';

  return (
    <div
      className={cn(
        'relative flex min-h-full w-full flex-col overflow-hidden',
        missedQuestions.length === 0 && 'justify-center'
      )}
    >
      {/* Grounded Atmospheric Backdrop: Clean geometric dot-grid in Classic; living embossed heraldic flanks in Dragon Mode */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none fixed inset-0 z-0 overflow-hidden select-none',
          !heraldicThemeEnabled && 'sd-stage-classic-backdrop'
        )}
      >
        {heraldicThemeEnabled ? (
          <>
            <span className="sd-stage-heraldic-glow" />
            <div
              dir="ltr"
              className="sd-heraldic-watermark sd-heraldic-watermark--arena absolute bottom-5 left-5 hidden lg:block"
            >
              <DragonBanner
                height={230}
                animated={visualEffectsEnabled}
                initialWind={bannerWind}
                interactive={false}
                planted
              />
            </div>
            <div
              dir="ltr"
              className="sd-heraldic-watermark sd-heraldic-watermark--arena absolute right-4 bottom-2 hidden lg:block"
            >
              <FlameCastle
                height={240}
                animated={visualEffectsEnabled}
                flameState="normal"
                interactive={false}
              />
            </div>
            {accuracy >= 85 ? (
              <div
                dir="ltr"
                className="sd-heraldic-watermark absolute top-8 right-10 hidden xl:block"
              >
                <GoldenDragon
                  height={128}
                  animated={visualEffectsEnabled}
                  initialMotion="fly"
                  fireOn={false}
                  interactive={false}
                />
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="relative z-10 mx-auto w-full max-w-4xl space-y-5 px-4 py-8 sm:px-6">
        <DoubleBezelPlate
          padding="lg"
          className={cn(heraldicThemeEnabled && 'sd-heraldic-plate relative overflow-hidden')}
        >
          <div className="relative z-10 space-y-6 text-start">
            {/* Top Showcase Row: Emblem + Verdict | Circular Accuracy Ring + Optional Heraldic Banner */}
            <div className="flex flex-wrap items-center justify-between gap-5">
              <div className="flex min-w-0 items-center gap-4">
                <StudyDrillEmblem
                  height={76}
                  mode="flame"
                  variant={heraldicThemeEnabled ? 'heraldic' : 'classic'}
                  showEmbers={accuracy >= 70}
                />
                <div className="min-w-0">
                  <Badge tone="accent">
                    <BidiText>{sessionTitle || t('session.defaultTitle')}</BidiText>
                  </Badge>
                  <h1 className="mt-2 text-2xl font-bold text-ink sm:text-[26px]">
                    {t('session.summaryTitle')}
                  </h1>
                  <p className="mt-1 text-sm font-medium text-ink-secondary">
                    {verdictText}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                {/* Crisp Circular SVG Accuracy Ring (works in both Classic & Heraldic modes) */}
                <div className="relative flex h-[106px] w-[106px] shrink-0 items-center justify-center">
                  {heraldicThemeEnabled && accuracy >= 50 ? (
                    <span className="sd-results-victory-glow" aria-hidden="true" />
                  ) : null}
                  <svg
                    viewBox="0 0 100 100"
                    className="relative z-10 h-full w-full -rotate-90"
                    aria-hidden="true"
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="7.5"
                      className="stroke-track"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="7.5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      className={cn(ringStrokeClass, 'transition-[stroke-dashoffset] duration-700')}
                    />
                  </svg>
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center text-center">
                    <span
                      dir="ltr"
                      className="text-2xl font-black leading-none tabular-nums text-ink"
                    >
                      {accuracy}%
                    </span>
                    <span className="mt-1 flex items-center gap-1 text-[10.5px] font-mono tabular-nums text-ink-muted">
                      <IconClock size={10} />
                      {formatClock(elapsedSec)}
                    </span>
                  </div>
                </div>

                {heraldicThemeEnabled ? (
                  <div
                    data-testid="results-heraldic-banner"
                    dir="ltr"
                    aria-hidden="true"
                    className="pointer-events-none -my-5 hidden shrink-0 select-none sm:block"
                  >
                    <DragonBanner
                      height={132}
                      animated={visualEffectsEnabled}
                      initialWind={bannerWind}
                      interactive={false}
                      planted
                    />
                  </div>
                ) : null}
              </div>
            </div>

            {/* 4 Balanced Telemetry Metric Tiles */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-[12px] border border-hairline bg-surface-subtle p-3.5">
                <div className="text-2xl font-bold tabular-nums text-success">
                  {drillState.firstCorrect}
                </div>
                <div className="mt-0.5 text-xs text-ink-muted">
                  {t('session.firstAttemptCorrect')}
                </div>
              </div>
              <div className="rounded-[12px] border border-hairline bg-surface-subtle p-3.5">
                <div className="text-2xl font-bold tabular-nums text-danger">
                  {missedQuestions.length}
                </div>
                <div className="mt-0.5 text-xs text-ink-muted">
                  {t('session.mistakesToReview')}
                </div>
              </div>
              <div className="rounded-[12px] border border-hairline bg-surface-subtle p-3.5">
                <div className="text-2xl font-bold tabular-nums text-ink">
                  {drillState.done}/{drillState.total}
                </div>
                <div className="mt-0.5 text-xs text-ink-muted">
                  {t('session.completed')}
                </div>
              </div>
              <div className="rounded-[12px] border border-hairline bg-surface-subtle p-3.5">
                <div className="text-2xl font-bold tabular-nums text-accent">
                  {t('session.pacePerQuestion', { sec: avgSecPerQuestion })}
                </div>
                <div className="mt-0.5 text-xs text-ink-muted">
                  {t('session.avgPaceLabel')}
                </div>
              </div>
            </div>

            {/* Earned Finishing Flame Strip (only counts streaks held upon exiting) */}
            <div
              data-testid="summary-ending-streak"
              data-ending-streak={safeEndingStreak}
              className={cn(
                'flex items-center justify-between gap-3 rounded-[12px] border px-4 py-2.5',
                safeEndingStreak >= 5
                  ? endingTier >= 3
                    ? 'border-emerald-500/35 bg-emerald-500/[0.07]'
                    : 'border-amber-500/35 bg-amber-500/[0.07]'
                  : 'border-hairline bg-surface-subtle/60'
              )}
            >
              <div className="flex items-center gap-3">
                <StudyDrillFlame
                  height={safeEndingStreak >= 5 ? 30 : 24}
                  tier={endingTier}
                  live={visualEffectsEnabled && safeEndingStreak >= 3}
                  showEmbers={visualEffectsEnabled && safeEndingStreak >= 5}
                  className={cn(safeEndingStreak < 3 && 'opacity-50')}
                />
                <div className="text-start">
                  <div className="text-[11px] font-semibold text-ink-muted">
                    {t('session.endingStreakTitle')}
                  </div>
                  <div className="text-sm font-bold text-ink">
                    {safeEndingStreak >= 3
                      ? t('session.endingStreakEarned', {
                          count: safeEndingStreak,
                          tier: endingTierLabel,
                        })
                      : t('session.endingStreakNone')}
                  </div>
                </div>
              </div>
              {safeEndingStreak >= 3 ? (
                <span
                  dir="ltr"
                  className={cn(
                    'font-mono text-xl font-black tabular-nums',
                    endingTier >= 3 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  )}
                >
                  ×{safeEndingStreak}
                </span>
              ) : null}
            </div>

            {/* Visual Accuracy Split Bar + Flawless Mastery Celebration Strip when 0 mistakes */}
            <div className="space-y-3">
              <div className="h-2 w-full overflow-hidden rounded-full bg-track">
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-700',
                    accuracy >= 80
                      ? 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                      : accuracy >= 50
                        ? 'bg-gradient-to-r from-amber-600 to-amber-400'
                        : 'bg-gradient-to-r from-rose-600 to-rose-400'
                  )}
                  style={{ width: `${Math.max(4, accuracy)}%` }}
                />
              </div>

              {missedQuestions.length === 0 ? (
                <div className="flex items-center gap-3 rounded-[12px] border border-success/30 bg-success/[0.08] px-4 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-success/16 text-success">
                    <IconCheckCircle size={20} />
                  </span>
                  <div className="min-w-0 text-start">
                    <div className="text-sm font-bold text-ink">{verdictText}</div>
                    <p className="text-xs leading-relaxed text-ink-secondary">
                      {t('session.flawlessDesc')}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-hairline pt-4">
              <div className="text-xs font-mono tabular-nums text-ink-muted">
                {t('session.elapsedTime', { clock: formatClock(elapsedSec) })}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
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
                  variant={missedQuestions.length === 0 ? 'primary' : 'secondary'}
                  trailingIcon={<IconArrowRight size={14} className="rtl:-scale-x-100" />}
                  onClick={onFinishAndLeave}
                >
                  {t('session.finishAndReturn')}
                </Button>
              </div>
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
    </div>
  );
}
