import { DragonBanner, FlameCastle, getStreakTier, StudyDrillFlame } from '@/components/brand';
import {
  Badge,
  BidiText,
  Button,
  DoubleBezelPlate,
  IconArrowRight,
  IconBooks,
  IconCalendar,
  IconExam,
  IconPlay,
  MasteryBar,
} from '@/components/primitives';
import { useI18n, type TranslationKey } from '@/engine/i18n';
import { cn, type ExamCountdown } from '@/engine/theme';
import { useUIStore } from '@/stores';
import type { ActiveSession, StudyAnalytics, SubjectWithStats } from '@/types';

export interface LibraryTotals {
  questions: number;
  subjects: number;
  chapters: number;
  topics: number;
  primers: number;
  glossary: number;
  mastered: number;
  learning: number;
  weak: number;
  masteryPct: number;
}

export interface LibraryHeroBannerProps {
  totals: LibraryTotals;
  analytics?: StudyAnalytics | null;
  activeDrillSession: ActiveSession | null;
  activeMockSession: ActiveSession | null;
  upcomingExams: Array<{ subject: SubjectWithStats; countdown: ExamCountdown }>;
  firstSubjectId: string | null;
  onOpenDetails?: () => void;
  onOpenMock: (subjectId: string | null) => void;
  onResumeDrill: (subjectId: string | null, chapterId: string | null) => void;
  onOpenSubject: (subjectId: string) => void;
}

export function LibraryHeroBanner({
  totals,
  analytics = null,
  activeDrillSession,
  activeMockSession,
  upcomingExams,
  firstSubjectId,
  onOpenDetails,
  onOpenMock,
  onResumeDrill,
  onOpenSubject,
}: LibraryHeroBannerProps) {
  const { t } = useI18n();
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);
  const newCount = Math.max(0, totals.questions - totals.mastered - totals.learning - totals.weak);
  const dailyStreak = analytics?.daily_streak ?? 0;
  const bestFlameStreak = analytics?.best_session_streak ?? 0;
  const lastFlameStreak = analytics?.last_session_streak ?? 0;
  const tierCounts = analytics?.session_streak_tiers ?? { '10': 0, '15': 0, '20': 0 };
  const totalBankedFlames = (tierCounts['10'] ?? 0) + (tierCounts['15'] ?? 0) + (tierCounts['20'] ?? 0);
  const bestFlameTier =
    (tierCounts['20'] ?? 0) > 0
      ? 4
      : (tierCounts['15'] ?? 0) > 0
        ? 3
        : (tierCounts['10'] ?? 0) > 0
          ? 2
          : getStreakTier(bestFlameStreak);
  const todayDone = analytics?.today_answered ?? 0;
  const dailyGoal = analytics?.daily_goal ?? 5;
  const longTerm = analytics?.long_term_retained ?? 0;

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
      {/* Compact Clickable Overview & Streaks Card */}
      <DoubleBezelPlate
        className={cn('md:col-span-7', heraldicThemeEnabled && 'sd-heraldic-plate relative overflow-hidden')}
        padding="sm"
      >
        {heraldicThemeEnabled ? (
          <div
            aria-hidden="true"
            dir="ltr"
            className="sd-heraldic-watermark pointer-events-none absolute -end-2 -bottom-4 z-0 hidden select-none md:block"
          >
            <DragonBanner
              height={118}
              animated={visualEffectsEnabled}
              initialWind="breeze"
              interactive={false}
              planted
            />
          </div>
        ) : null}
        <div
          role={onOpenDetails ? 'button' : undefined}
          tabIndex={onOpenDetails ? 0 : undefined}
          onClick={onOpenDetails}
          onKeyDown={
            onOpenDetails
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenDetails();
                  }
                }
              : undefined
          }
          className="relative z-10 flex h-full cursor-pointer flex-col justify-between gap-3 rounded-[10px] p-1 text-start transition-colors hover:bg-surface-subtle/40 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-accent/14 text-accent">
                <IconBooks size={17} />
              </span>
              <h2 className="text-sm font-bold text-ink">{t('library.summaryTitle')}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="accent" className="tabular-nums">
                {t('common.masteryPct', { pct: totals.masteryPct })}
              </Badge>
              {onOpenDetails ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary">
                  <span>{t('library.analytics.viewDetails')}</span>
                  <IconArrowRight size={11} className="rtl:-scale-x-100" />
                </span>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-[9px] border border-hairline bg-surface-subtle px-2.5 py-2 text-start">
              <div className="flex items-center gap-1.5">
                <StudyDrillFlame
                  height={18}
                  tier={
                    dailyStreak >= 14
                      ? 4
                      : dailyStreak >= 7
                        ? 3
                        : dailyStreak >= 3
                          ? 2
                          : dailyStreak >= 1
                            ? 1
                            : 0
                  }
                  live={dailyStreak > 0}
                  showEmbers={dailyStreak >= 3}
                />
                <span className="text-base font-bold tabular-nums text-ink">
                  {t('library.analytics.daysUnit', { count: dailyStreak })}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] tabular-nums text-ink-muted">
                {t('library.analytics.todayProgress', { done: todayDone, goal: dailyGoal })}
              </div>
            </div>

            <div
              data-testid="library-flame-streak-tile"
              className="rounded-[9px] border border-hairline bg-surface-subtle px-2.5 py-2 text-start"
            >
              <div className="flex items-center gap-1.5">
                <StudyDrillFlame
                  height={18}
                  tier={bestFlameTier}
                  live={visualEffectsEnabled && bestFlameStreak >= 3}
                  showEmbers={visualEffectsEnabled && bestFlameStreak >= 5}
                  className={cn(bestFlameStreak < 3 && 'opacity-55')}
                />
                <span className="truncate text-base font-bold tabular-nums text-ink">
                  {bestFlameStreak > 0
                    ? t('library.analytics.flameBestValue', { count: bestFlameStreak })
                    : '—'}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] tabular-nums text-ink-muted">
                {totalBankedFlames > 0
                  ? t('library.analytics.flameBankedTotal', { count: totalBankedFlames })
                  : lastFlameStreak > 0
                    ? t('library.analytics.flameLastCaption', { count: lastFlameStreak })
                    : t('library.analytics.flameStreakLabel')}
              </div>
            </div>

            <MetricTile
              label={t('library.analytics.longTermLabel')}
              value={longTerm}
            />
            <MetricTile label={t('library.totalQuestions')} value={totals.questions} />
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
              <span className="tabular-nums">
                {t('library.masteryBreakdown', {
                  mastered: totals.mastered,
                  learning: totals.learning,
                  weak: totals.weak,
                })}
              </span>
              <span className="tabular-nums">
                {t('common.termsCount', { count: totals.glossary })}
              </span>
            </div>
            <MasteryBar
              mastery={{
                total: totals.questions,
                mastered: totals.mastered,
                learning: totals.learning,
                weak: totals.weak,
                new: newCount,
              }}
              barClassName="h-1.5"
            />
          </div>
        </div>
      </DoubleBezelPlate>

      {/* Compact Right Card: Resume Session / Upcoming Exams / Quick Mock (zero clipping) */}
      <DoubleBezelPlate
        className={cn(
          'md:col-span-5',
          heraldicThemeEnabled && 'sd-heraldic-plate relative overflow-hidden'
        )}
        padding="sm"
      >
        {heraldicThemeEnabled ? (
          <div
            aria-hidden="true"
            dir="ltr"
            className="sd-heraldic-watermark pointer-events-none absolute -end-2 -bottom-3 z-0 hidden select-none md:block"
          >
            <FlameCastle
              height={102}
              animated={visualEffectsEnabled}
              flameState="normal"
              interactive={false}
            />
          </div>
        ) : null}
        <div className="relative z-10 flex h-full flex-col justify-between gap-2.5 p-1">
          {activeMockSession || activeDrillSession ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-accent/14 text-accent">
                    <IconPlay size={16} />
                  </span>
                  <h2 className="truncate text-sm font-bold text-ink">
                    {t('library.activeSessionTitle')}
                  </h2>
                </div>
                <Badge tone="warning" className="shrink-0 font-mono">
                  {activeMockSession ? 'MOCK' : 'DRILL'}
                </Badge>
              </div>

              <div className="rounded-[9px] border border-hairline bg-surface-subtle/75 px-3 py-2 text-start">
                <p className="truncate text-sm font-semibold text-ink">
                  <BidiText>{(activeMockSession ?? activeDrillSession)?.title ?? ''}</BidiText>
                </p>
              </div>

              <Button
                variant="primary"
                size="sm"
                className="w-full justify-center"
                leadingIcon={<IconPlay size={14} />}
                onClick={() =>
                  activeMockSession
                    ? onOpenMock(activeMockSession.subject_id)
                    : onResumeDrill(
                        activeDrillSession?.subject_id ?? null,
                        activeDrillSession?.chapter_id ?? null
                      )
                }
              >
                {t('library.resumeNow')}
              </Button>
            </>
          ) : upcomingExams.length > 0 ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-success/14 text-success">
                    <IconCalendar size={17} />
                  </span>
                  <h2 className="truncate text-sm font-bold text-ink">
                    {t('library.upcomingExamsTitle')}
                  </h2>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-7 shrink-0 px-2.5 text-xs"
                  leadingIcon={<IconExam size={13} />}
                  onClick={() => onOpenMock(upcomingExams[0]?.subject.id ?? null)}
                >
                  {t('library.mockExamBtn')}
                </Button>
              </div>

              <div className="space-y-1.5">
                {upcomingExams.slice(0, 2).map(({ subject, countdown }) => (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => onOpenSubject(subject.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[9px] border border-control bg-surface-subtle px-2.5 py-1.5 text-start transition-colors hover:border-accent hover:bg-surface-card"
                  >
                    <div className="min-w-0 flex-1">
                      <BidiText as="span" className="block truncate text-xs font-semibold text-ink">
                        {subject.name}
                      </BidiText>
                      <span dir="ltr" className="font-mono text-[11px] text-ink-muted">
                        {countdown.formattedDate}
                      </span>
                    </div>
                    <Badge tone={countdown.tone} className="shrink-0 tabular-nums">
                      {t(countdown.messageKey as TranslationKey, countdown.params)}
                    </Badge>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-accent/14 text-accent">
                    <IconExam size={17} />
                  </span>
                  <h2 className="truncate text-sm font-bold text-ink">
                    {t('library.mockStationTitle')}
                  </h2>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-7 shrink-0 px-2.5 text-xs"
                  trailingIcon={<IconArrowRight size={13} className="rtl:-scale-x-100" />}
                  onClick={() => onOpenMock(firstSubjectId)}
                >
                  {t('library.startMockExam')}
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <MetricTile label={t('library.weakQuestions')} value={totals.weak} />
                <MetricTile label={t('library.learningQuestions')} value={totals.learning} />
              </div>
            </>
          )}
        </div>
      </DoubleBezelPlate>
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[9px] border border-hairline bg-surface-subtle px-2.5 py-2 text-start">
      <div className="text-base font-bold tabular-nums text-ink">{value}</div>
      <div className="mt-0.5 truncate text-[11px] text-ink-muted">{label}</div>
    </div>
  );
}
