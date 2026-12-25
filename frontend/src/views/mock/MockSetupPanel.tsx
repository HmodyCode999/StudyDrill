import { DragonFlag, RedKeepCastle } from '@/components/brand';
import {
  Badge,
  BidiText,
  Button,
  DialogContent,
  DialogRoot,
  DoubleBezelPlate,
  EmptyState,
  IconCheckCircle,
  IconClock,
  IconExam,
  IconPlay,
  IconTarget,
  IconTrash,
  SegmentedControl,
  Select,
} from '@/components/primitives';
import { formatClock } from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import { cn, formatRelativeDate } from '@/engine/theme';
import { useUIStore } from '@/stores';
import type {
  ActiveSession,
  ChapterWithStats,
  MockExam,
  SubjectWithStats,
} from '@/types';

export interface MockSetupPanelProps {
  subjects: SubjectWithStats[];
  selectedSubjectId: string;
  onSelectSubject: (id: string) => void;
  activeMockSession: ActiveSession | null;
  onDiscardSavedMock: () => void;
  onResumeSavedMock: () => void;
  subjectChapters: ChapterWithStats[];
  chapterObjectiveCounts: Record<string, number>;
  chapterWeights: Record<string, number>;
  onChapterWeightsChange: (
    updater: (prev: Record<string, number>) => Record<string, number>
  ) => void;
  activeWeightSum: number;
  availablePoolCount: number;
  questionCount: number;
  onQuestionCountChange: (cnt: number) => void;
  durationMin: number;
  onDurationMinChange: (mins: number) => void;
  effectiveTargetCount: number;
  onStartExam: () => void;
  history: MockExam[];
  inspectingExam: MockExam | null;
  onInspectExam: (exam: MockExam | null) => void;
  onDeleteHistoryExam: (examId: string) => void;
  onDrillExamMistakes: (exam: MockExam) => void;
}

export function MockSetupPanel({
  subjects,
  selectedSubjectId,
  onSelectSubject,
  activeMockSession,
  onDiscardSavedMock,
  onResumeSavedMock,
  subjectChapters,
  chapterObjectiveCounts,
  chapterWeights,
  onChapterWeightsChange,
  activeWeightSum,
  availablePoolCount,
  questionCount,
  onQuestionCountChange,
  durationMin,
  onDurationMinChange,
  effectiveTargetCount,
  onStartExam,
  history,
  inspectingExam,
  onInspectExam,
  onDeleteHistoryExam,
  onDrillExamMistakes,
}: MockSetupPanelProps) {
  const { t, locale } = useI18n();
  const heraldicThemeEnabled = useUIStore((s) => s.heraldicThemeEnabled);
  const visualEffectsEnabled = useUIStore((s) => s.visualEffectsEnabled);
  const checkedChaptersCount = subjectChapters.filter(
    (ch) => (chapterWeights[ch.id] ?? 0) > 0
  ).length;
  const paceMinutes =
    durationMin > 0 && effectiveTargetCount > 0
      ? Number((durationMin / effectiveTargetCount).toFixed(1))
      : null;

  return (
    <div className="relative min-h-full w-full overflow-hidden">
      {/* Subtle Grounded Workspace Backdrop (dot-grid in Classic; subtle animated flag watermark in Heraldic) */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none fixed inset-0 top-14 z-0 overflow-hidden select-none',
          !heraldicThemeEnabled && 'sd-stage-classic-backdrop'
        )}
      >
        {heraldicThemeEnabled ? (
          <div
            dir="ltr"
            className="sd-heraldic-watermark sd-heraldic-watermark--arena absolute right-6 bottom-6 hidden lg:block"
          >
            <DragonFlag
              height={150}
              animated={visualEffectsEnabled}
              initialWind="breeze"
              interactive={false}
            />
          </div>
        ) : null}
      </div>

      <div className="relative z-10 mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="text-start">
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t('mock.title')}</h1>
        </div>

        <Select
          ariaLabel={t('mock.selectSubjectAria')}
          value={selectedSubjectId}
          onChange={onSelectSubject}
          align="end"
          className="min-w-[220px]"
          options={subjects.map((sub) => ({
            value: sub.id,
            label: sub.name,
            badge: sub.code || undefined,
          }))}
        />
      </div>

      {/* Resume saved mock if available */}
      {activeMockSession ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-accent/40 bg-accent/10 px-4 py-3">
          <span className="text-xs font-semibold text-ink">
            {t('mock.resumeBanner', { title: activeMockSession.title })}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onDiscardSavedMock}>
              {t('mock.discard')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              leadingIcon={<IconPlay size={14} />}
              onClick={onResumeSavedMock}
            >
              {t('mock.resumeExam')}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Configuration Panel */}
        <DoubleBezelPlate
          className={cn(
            'lg:col-span-7',
            heraldicThemeEnabled && 'sd-heraldic-plate relative overflow-hidden'
          )}
          padding="md"
        >
          <div className="space-y-5 text-start">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-ink">
                  {t('mock.chaptersWeightsTitle')}
                </h2>
                <Badge tone="accent" className="tabular-nums">
                  {t('mock.availableObjective', { count: availablePoolCount })}
                </Badge>
              </div>
              {checkedChaptersCount >= 2 ? (
                <p className="text-xs text-ink-muted">{t('mock.weightsHelper')}</p>
              ) : null}
            </div>

            {subjectChapters.length === 0 ? (
              <EmptyState
                icon={<IconExam size={22} />}
                title={t('mock.emptyChaptersTitle')}
                description={t('mock.emptyChaptersDesc')}
              />
            ) : (
              <div className="space-y-2">
                {subjectChapters.map((ch) => {
                  const available = chapterObjectiveCounts[ch.id] ?? 0;
                  const weight = chapterWeights[ch.id] ?? 0;
                  const checked = weight > 0;
                  const sharePct =
                    checked && activeWeightSum > 0
                      ? Math.round((weight / activeWeightSum) * 100)
                      : 0;

                  return (
                    <div
                      key={ch.id}
                      className={cn(
                        'flex flex-wrap items-center justify-between gap-3 rounded-[10px] border px-3 py-2.5 transition-colors',
                        checked
                          ? 'border-accent bg-accent/10'
                          : 'border-hairline bg-surface-subtle text-ink-muted'
                      )}
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={available === 0}
                          onChange={(e) => {
                            onChapterWeightsChange((prev) => ({
                              ...prev,
                              [ch.id]: e.target.checked ? 1 : 0,
                            }));
                          }}
                          className="h-4 w-4 accent-accent"
                        />
                        <span className="min-w-0 flex-1">
                          <BidiText as="span" className="block truncate text-sm font-semibold text-ink">
                            {ch.name}
                          </BidiText>
                          <span className="text-xs tabular-nums text-ink-muted">
                            {t('mock.objectiveCount', { count: available })}
                          </span>
                        </span>
                      </label>

                      {checked && checkedChaptersCount >= 2 ? (
                        <div className="flex items-center gap-2">
                          <label htmlFor={`wt-${ch.id}`} className="text-xs text-ink-muted">
                            {t('mock.weightLabel')}
                          </label>
                          <input
                            id={`wt-${ch.id}`}
                            type="range"
                            min={1}
                            max={5}
                            step={1}
                            value={weight}
                            onChange={(e) =>
                              onChapterWeightsChange((prev) => ({
                                ...prev,
                                [ch.id]: Number(e.target.value),
                              }))
                            }
                            className="w-20 accent-accent"
                          />
                          <Badge tone="neutral" className="tabular-nums">
                            {sharePct}%
                            {effectiveTargetCount > 0
                              ? ` · ${t('mock.estimatedShare', {
                                  count: Math.max(
                                    1,
                                    Math.round((sharePct / 100) * effectiveTargetCount)
                                  ),
                                })}`
                              : ''}
                          </Badge>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Question Count & Duration */}
            <div className="grid grid-cols-1 gap-4 border-t border-hairline pt-4 sm:grid-cols-2">
              <div className="space-y-2">
                <span className="block text-sm font-semibold text-ink">
                  {t('mock.questionCountLabel')}
                </span>
                <SegmentedControl
                  ariaLabel={t('mock.questionCountLabel')}
                  value={questionCount}
                  onChange={onQuestionCountChange}
                  fullWidth
                  options={([10, 20, 40, 60, 0] as const).map((cnt) => ({
                    value: cnt,
                    label: cnt === 0 ? t('common.all') : cnt,
                  }))}
                />
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-semibold text-ink">
                  {t('mock.durationLabel')}
                </span>
                <SegmentedControl
                  ariaLabel={t('mock.durationLabel')}
                  value={durationMin}
                  onChange={onDurationMinChange}
                  fullWidth
                  options={([15, 30, 45, 60, 0] as const).map((mins) => ({
                    value: mins,
                    label: mins === 0 ? t('mock.untimed') : t('mock.minutesShort', { mins }),
                  }))}
                />
              </div>
            </div>

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              leadingIcon={<IconPlay size={16} />}
              disabled={effectiveTargetCount === 0}
              onClick={onStartExam}
            >
              {t('mock.startExamBtn', { count: effectiveTargetCount })}
            </Button>
          </div>
        </DoubleBezelPlate>

        {/* Previous Mock Exams History Log */}
        <DoubleBezelPlate
          className={cn(
            'lg:col-span-5',
            heraldicThemeEnabled && 'sd-heraldic-plate relative overflow-hidden'
          )}
          padding="md"
        >
          {heraldicThemeEnabled ? (
            <div
              aria-hidden="true"
              dir="ltr"
              className="sd-heraldic-watermark pointer-events-none absolute -end-2 -bottom-2 z-0 hidden select-none md:block"
            >
              <RedKeepCastle height={116} burning animated={visualEffectsEnabled} />
            </div>
          ) : null}
          <div className="relative z-10 space-y-3 text-start">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">{t('mock.historyTitle')}</h2>
              <Badge tone="neutral" className="font-mono">
                {history.length}
              </Badge>
            </div>

            {history.length === 0 ? (
              <p className="py-10 text-center text-xs text-ink-muted">
                {t('mock.historyEmpty')}
              </p>
            ) : (
              <div className="max-h-[420px] space-y-2 overflow-y-auto pe-1">
                {history.map((exam) => {
                  const pct = Math.round(exam.score_percent);
                  const tone = pct >= 75 ? 'success' : pct >= 50 ? 'warning' : 'danger';
                  return (
                    <div
                      key={exam.id}
                      className="flex items-center justify-between gap-2 rounded-[10px] border border-hairline bg-surface-subtle/65 p-3"
                    >
                      <button
                        type="button"
                        onClick={() => onInspectExam(exam)}
                        className="min-w-0 flex-1 cursor-pointer text-start"
                      >
                        <div className="flex items-center gap-2">
                          <Badge tone={tone} className="font-mono">
                            {pct}%
                          </Badge>
                          <span className="font-mono text-xs font-semibold text-ink">
                            {exam.correct_count}/{exam.total_questions}
                          </span>
                          <span className="font-mono text-xs text-ink-muted">
                            {formatClock(exam.elapsed_sec)}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-xs text-ink-muted">
                          <bdi>{formatRelativeDate(exam.completed_at, locale)}</bdi> ·{' '}
                          {t('common.chaptersCount', { count: exam.chapter_ids.length })}
                        </div>
                      </button>

                      <button
                        type="button"
                        aria-label={t('mock.deleteHistoryAria', { id: exam.id })}
                        onClick={() => onDeleteHistoryExam(exam.id)}
                        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-ink-muted hover:bg-danger/10 hover:text-danger"
                      >
                        <IconTrash size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DoubleBezelPlate>
      </div>

      {/* Live Exam Briefing Deck: Real Computed Pace, Coverage & Protocol (fills lower workspace cleanly in both modes) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div
          className={cn(
            'relative overflow-hidden rounded-[14px] border border-hairline bg-surface-card p-4 text-start',
            heraldicThemeEnabled && 'sd-heraldic-plate'
          )}
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-accent/14 text-accent">
              <IconClock size={16} />
            </span>
            <span className="text-xs font-semibold text-ink-muted">
              {t('mock.briefingPaceTitle')}
            </span>
          </div>
          <div className="mt-2.5 text-base font-bold tabular-nums text-ink">
            {paceMinutes !== null
              ? t('mock.briefingPaceValue', { mins: paceMinutes })
              : t('mock.briefingPaceUntimed')}
          </div>
          <p className="mt-1 text-xs text-ink-secondary">{t('mock.briefingPaceSub')}</p>
        </div>

        <div
          className={cn(
            'relative overflow-hidden rounded-[14px] border border-hairline bg-surface-card p-4 text-start',
            heraldicThemeEnabled && 'sd-heraldic-plate'
          )}
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-success/14 text-success">
              <IconTarget size={16} />
            </span>
            <span className="text-xs font-semibold text-ink-muted">
              {t('mock.briefingScopeTitle')}
            </span>
          </div>
          <div className="mt-2.5 text-base font-bold tabular-nums text-ink">
            {t('mock.briefingScopeValue', {
              selected: checkedChaptersCount,
              total: subjectChapters.length,
            })}
          </div>
          <p className="mt-1 text-xs tabular-nums text-ink-secondary">
            {t('mock.briefingScopeSub', {
              picked: effectiveTargetCount,
              pool: availablePoolCount,
            })}
          </p>
        </div>

        <div
          className={cn(
            'relative overflow-hidden rounded-[14px] border border-hairline bg-surface-card p-4 text-start',
            heraldicThemeEnabled && 'sd-heraldic-plate'
          )}
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-warning/14 text-warning">
              <IconCheckCircle size={16} />
            </span>
            <span className="text-xs font-semibold text-ink-muted">
              {t('mock.briefingRulesTitle')}
            </span>
          </div>
          <div className="mt-2.5 text-base font-bold text-ink">
            {t('mock.briefingRulesValue')}
          </div>
          <p className="mt-1 text-xs text-ink-secondary">{t('mock.briefingRulesSub')}</p>
        </div>
      </div>

      {/* Past Exam Inspector Dialog */}
      <DialogRoot
        open={inspectingExam !== null}
        onOpenChange={(next) => {
          if (!next) onInspectExam(null);
        }}
      >
        <DialogContent
          title={inspectingExam?.title || t('mock.inspectFallbackTitle')}
          size="md"
        >
          {inspectingExam ? (
            <div className="space-y-4 text-start">
              <div className="flex items-center justify-between rounded-[10px] border border-hairline bg-surface-subtle p-3">
                <div>
                  <div className="font-mono text-xl font-bold text-ink">
                    {inspectingExam.correct_count}/{inspectingExam.total_questions} (
                    {Math.round(inspectingExam.score_percent)}%)
                  </div>
                  <div className="text-xs text-ink-muted">
                    {t('session.elapsedTime', {
                      clock: formatClock(inspectingExam.elapsed_sec),
                    })}{' '}
                    · {formatRelativeDate(inspectingExam.completed_at, locale)}
                  </div>
                </div>
                {inspectingExam.results.some((r) => r.is_correct === false) ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const target = inspectingExam;
                      onInspectExam(null);
                      onDrillExamMistakes(target);
                    }}
                  >
                    {t('mock.drillMistakesShort')}
                  </Button>
                ) : null}
              </div>

              {Object.keys(inspectingExam.topic_breakdown ?? {}).length > 0 ? (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-ink-muted">
                    {t('mock.topicsHeading')}
                  </h3>
                  {Object.entries(
                    inspectingExam.topic_breakdown as Record<
                      string,
                      { title?: string; total?: number; correct?: number }
                    >
                  ).map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between rounded-[9px] bg-surface-subtle/70 px-3 py-1.5 text-xs"
                    >
                      <span>{v.title ?? k}</span>
                      <span className="font-mono">
                        {v.correct ?? 0}/{v.total ?? 0}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </DialogRoot>
      </div>
    </div>
  );
}
