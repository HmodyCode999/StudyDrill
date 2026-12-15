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
import type { ExamCountdown } from '@/engine/theme';
import type { ActiveSession, SubjectWithStats } from '@/types';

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
  activeDrillSession: ActiveSession | null;
  activeMockSession: ActiveSession | null;
  upcomingExams: Array<{ subject: SubjectWithStats; countdown: ExamCountdown }>;
  firstSubjectId: string | null;
  onOpenMock: (subjectId: string | null) => void;
  onResumeDrill: (subjectId: string | null, chapterId: string | null) => void;
  onOpenSubject: (subjectId: string) => void;
}

export function LibraryHeroBanner({
  totals,
  activeDrillSession,
  activeMockSession,
  upcomingExams,
  firstSubjectId,
  onOpenMock,
  onResumeDrill,
  onOpenSubject,
}: LibraryHeroBannerProps) {
  const { t } = useI18n();
  const newCount = Math.max(0, totals.questions - totals.mastered - totals.learning - totals.weak);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
      <DoubleBezelPlate className="md:col-span-7" padding="md">
        <div className="flex h-full flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-accent/14 text-accent">
                <IconBooks size={19} />
              </span>
              <h2 className="text-base font-bold text-ink">{t('library.summaryTitle')}</h2>
            </div>
            <Badge tone="accent" className="tabular-nums">
              {t('common.masteryPct', { pct: totals.masteryPct })}
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricTile label={t('library.totalQuestions')} value={totals.questions} />
            <MetricTile label={t('library.activeSubjects')} value={totals.subjects} />
            <MetricTile label={t('library.chapters')} value={totals.chapters} />
            <MetricTile label={t('library.topics')} value={totals.topics} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-ink-muted">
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
            />
          </div>
        </div>
      </DoubleBezelPlate>

      <DoubleBezelPlate className="md:col-span-5" padding="md">
        <div className="flex h-full flex-col justify-between gap-4">
          {activeMockSession || activeDrillSession ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-accent/14 text-accent">
                    <IconPlay size={18} />
                  </span>
                  <h2 className="text-base font-bold text-ink">
                    {t('library.activeSessionTitle')}
                  </h2>
                </div>
                <Badge tone="warning" className="font-mono">
                  {activeMockSession ? 'MOCK' : 'DRILL'}
                </Badge>
              </div>

              <div className="rounded-[10px] border border-hairline bg-surface-subtle/75 px-3.5 py-3 text-start">
                <p className="text-sm font-semibold text-ink">
                  <BidiText>{(activeMockSession ?? activeDrillSession)?.title ?? ''}</BidiText>
                </p>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="primary"
                  size="md"
                  className="w-full justify-center"
                  leadingIcon={<IconPlay size={15} />}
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
              </div>
            </>
          ) : upcomingExams.length > 0 ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-success/14 text-success">
                    <IconCalendar size={19} />
                  </span>
                  <h2 className="text-base font-bold text-ink">
                    {t('library.upcomingExamsTitle')}
                  </h2>
                </div>
                <span className="text-xs font-semibold tabular-nums text-ink-muted">
                  {upcomingExams.length}
                </span>
              </div>

              <div className="space-y-2">
                {upcomingExams.slice(0, 2).map(({ subject, countdown }) => (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => onOpenSubject(subject.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-control bg-surface-subtle px-3 py-2 text-start transition-colors hover:border-accent hover:bg-surface-card"
                  >
                    <div className="min-w-0 flex-1">
                      <BidiText as="span" className="block truncate text-sm font-semibold text-ink">
                        {subject.name}
                      </BidiText>
                      <span dir="ltr" className="font-mono text-xs text-ink-muted">
                        {countdown.formattedDate}
                      </span>
                    </div>
                    <Badge tone={countdown.tone} className="shrink-0 tabular-nums">
                      {t(countdown.messageKey as TranslationKey, countdown.params)}
                    </Badge>
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-end">
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<IconExam size={14} />}
                  onClick={() => onOpenMock(upcomingExams[0]?.subject.id ?? null)}
                >
                  {t('library.mockExamBtn')}
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-accent/14 text-accent">
                    <IconExam size={19} />
                  </span>
                  <h2 className="text-base font-bold text-ink">
                    {t('library.mockStationTitle')}
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <MetricTile label={t('library.weakQuestions')} value={totals.weak} />
                <MetricTile label={t('library.learningQuestions')} value={totals.learning} />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  variant="secondary"
                  size="sm"
                  trailingIcon={<IconArrowRight size={14} className="rtl:-scale-x-100" />}
                  onClick={() => onOpenMock(firstSubjectId)}
                >
                  {t('library.startMockExam')}
                </Button>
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
    <div className="rounded-[10px] border border-hairline bg-surface-subtle p-3 text-start">
      <div className="text-xl font-bold tabular-nums text-ink">{value}</div>
      <div className="mt-0.5 truncate text-xs text-ink-muted">{label}</div>
    </div>
  );
}
