import { StudyDrillFlame, type StreakTier } from '@/components/brand';
import {
  Badge,
  BidiText,
  DialogContent,
  DialogRoot,
  IconArrowRight,
  IconFolder,
  MasteryBar,
  SubjectGlyph,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import type { ChapterWithStats, StudyAnalytics, SubjectWithStats } from '@/types';

function calcPercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export interface ProgressDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  analytics: StudyAnalytics | null;
  subjects: SubjectWithStats[];
  chaptersBySubject: Record<string, ChapterWithStats[]>;
  onOpenSubject: (subjectId: string) => void;
  onOpenChapter: (subjectId: string, chapterId: string) => void;
}

export function ProgressDetailsDialog({
  open,
  onOpenChange,
  analytics,
  subjects,
  chaptersBySubject,
  onOpenSubject,
  onOpenChapter,
}: ProgressDetailsDialogProps) {
  const { t } = useI18n();
  const dailyStreak = analytics?.daily_streak ?? 0;
  const bestStreak = analytics?.best_daily_streak ?? 0;
  const bestSessionStreak = analytics?.best_session_streak ?? 0;
  const tierCounts = analytics?.session_streak_tiers ?? { '10': 0, '15': 0, '20': 0 };
  const flameVaultItems: ReadonlyArray<{
    key: '10' | '15' | '20';
    tier: Exclude<StreakTier, 0 | 1>;
    thresholdLabel: string;
    name: string;
    count: number;
    flameHeight: number;
  }> = [
    {
      key: '10',
      tier: 2,
      thresholdLabel: '10+',
      name: t('session.streakTier2Tag'),
      count: tierCounts['10'] ?? 0,
      flameHeight: 38,
    },
    {
      key: '15',
      tier: 3,
      thresholdLabel: '15+',
      name: t('session.streakTier3Tag'),
      count: tierCounts['15'] ?? 0,
      flameHeight: 46,
    },
    {
      key: '20',
      tier: 4,
      thresholdLabel: '20+',
      name: t('session.streakTier4Tag'),
      count: tierCounts['20'] ?? 0,
      flameHeight: 56,
    },
  ];
  const totalBankedFlames = flameVaultItems.reduce((sum, item) => sum + item.count, 0);
  const activeDays = analytics?.active_days_total ?? 0;
  const totalAnswered = analytics?.total_answered_all_time ?? 0;
  const todayDone = analytics?.today_answered ?? 0;
  const dailyGoal = analytics?.daily_goal ?? 5;
  const longTerm = analytics?.long_term_retained ?? 0;
  const shortTerm = analytics?.short_term_only ?? 0;
  const retentionRate = analytics?.retention_rate ?? null;
  const recent7dAcc = analytics?.recent_7d_accuracy ?? null;
  const mockAvg = analytics?.mock_avg_score ?? null;

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('library.analytics.dialogTitle')}
        description={t('library.analytics.dialogDesc')}
        size="xl"
        className="max-w-5xl"
      >
        <div className="space-y-5">
          {/* Top 4 Key Study Telemetry Tiles */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-[12px] border border-hairline bg-surface-subtle p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-ink-muted">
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
                <span>{t('library.analytics.dailyStreakLabel')}</span>
              </div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
                {t('library.analytics.daysUnit', { count: dailyStreak })}
              </div>
              <div className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
                {t('library.analytics.todayProgress', { done: todayDone, goal: dailyGoal })}
              </div>
            </div>

            <div className="rounded-[12px] border border-hairline bg-surface-subtle p-3.5">
              <div className="text-xs text-ink-muted">{t('library.analytics.bestStreak')}</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
                {t('library.analytics.daysUnit', { count: bestStreak })}
              </div>
              <div className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
                {t('library.analytics.activeDays')}: {activeDays}
              </div>
            </div>

            <div className="rounded-[12px] border border-hairline bg-surface-subtle p-3.5">
              <div className="text-xs text-ink-muted">{t('library.analytics.recent7d')}</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
                {recent7dAcc !== null ? `${recent7dAcc}%` : '—'}
              </div>
              <div className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
                {t('library.analytics.totalAnswered')}: {totalAnswered}
              </div>
            </div>

            <div className="rounded-[12px] border border-hairline bg-surface-subtle p-3.5">
              <div className="text-xs text-ink-muted">{t('library.analytics.mockAvg')}</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
                {mockAvg !== null ? `${mockAvg}%` : '—'}
              </div>
              <div className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
                {analytics?.mock_count ?? 0} {t('library.mockExamBtn')}
              </div>
            </div>
          </div>

          {/* Balanced 2-Column Row: Banked Flame Vault (10+ / 15+ / 20+) + Long-Term Retention */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div
              data-testid="analytics-flame-streak-card"
              className="flex flex-col justify-between gap-3 rounded-[14px] border border-hairline bg-surface-subtle/80 px-4 py-3.5 md:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-ink">
                    {t('library.analytics.flameStreakLabel')}
                  </span>
                  {totalBankedFlames > 0 ? (
                    <span className="text-[11px] font-semibold text-accent tabular-nums">
                      {t('library.analytics.flameBankedTotal', { count: totalBankedFlames })}
                    </span>
                  ) : null}
                </div>
                <span className="text-[11px] font-medium text-ink-muted tabular-nums">
                  {bestSessionStreak > 0
                    ? t('library.analytics.flameBestCaption', { count: bestSessionStreak })
                    : t('library.analytics.flameNoneCaption')}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {flameVaultItems.map((item) => {
                  const earned = item.count > 0;
                  return (
                    <div
                      key={item.key}
                      data-testid={`flame-vault-tier-${item.key}`}
                      data-earned-count={item.count}
                      className={cn(
                        'sd-vault-pedestal relative flex flex-col items-center justify-end overflow-hidden rounded-[12px] border px-2 pt-3 pb-2.5 text-center transition-all',
                        earned
                          ? item.tier === 4
                            ? 'sd-vault-pedestal--t4 border-amber-400/55 bg-gradient-to-b from-emerald-500/[0.12] via-emerald-600/[0.06] to-amber-400/[0.08]'
                            : item.tier === 3
                              ? 'sd-vault-pedestal--t3 border-emerald-500/45 bg-gradient-to-b from-emerald-500/[0.1] to-transparent'
                              : 'sd-vault-pedestal--t2 border-amber-500/40 bg-gradient-to-b from-amber-500/[0.09] to-transparent'
                          : 'border-hairline/80 bg-surface-card/45'
                      )}
                    >
                      {/* Escalating Radial Prestige Halo proportional to tier value (10+ < 15+ < 20+) */}
                      <div className="relative flex h-[60px] w-full items-end justify-center pb-1">
                        {earned ? (
                          <span
                            aria-hidden="true"
                            className={cn(
                              'sd-vault-halo sd-vault-halo--live pointer-events-none absolute bottom-0 rounded-full blur-xl',
                              `sd-vault-halo--t${item.tier}`
                            )}
                          />
                        ) : null}
                        <div
                          className={cn(
                            'relative z-10',
                            !earned && 'opacity-35 saturate-[0.25]'
                          )}
                        >
                          <StudyDrillFlame
                            height={item.flameHeight}
                            tier={item.tier}
                            live={earned}
                            showEmbers={earned}
                          />
                        </div>
                      </div>

                      <div className="relative z-10 mt-1 flex items-baseline justify-center gap-1.5">
                        <span
                          dir="ltr"
                          className={cn(
                            'font-mono text-base font-black leading-none tabular-nums',
                            earned
                              ? item.tier === 4
                                ? 'text-emerald-700 dark:text-amber-300'
                                : item.tier === 3
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-amber-700 dark:text-amber-300'
                              : 'text-ink-muted'
                          )}
                        >
                          ×{item.count}
                        </span>
                        <span
                          dir="ltr"
                          className="font-mono text-[10.5px] font-bold tabular-nums text-ink-muted"
                        >
                          ({item.thresholdLabel})
                        </span>
                      </div>

                      <span
                        className={cn(
                          'relative z-10 mt-0.5 text-[10.5px] font-semibold leading-tight',
                          earned ? 'text-ink' : 'text-ink-muted'
                        )}
                      >
                        {item.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-[14px] border border-hairline bg-surface-subtle/75 px-4 py-3.5 md:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">
                  {t('library.analytics.retentionRate')}
                </span>
                {retentionRate !== null ? (
                  <Badge tone="accent" className="tabular-nums">
                    {retentionRate}%
                  </Badge>
                ) : null}
              </div>

              {/* Dual Editorial Recall Wells filling the card cleanly with visual ratio */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[11px] border border-success/30 bg-success/[0.08] px-3 py-2.5 text-start">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-success">
                    <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
                    <span className="truncate">{t('library.analytics.longTermLabel')}</span>
                  </div>
                  <div className="mt-1.5 text-2xl font-black leading-none tabular-nums text-ink">
                    {longTerm}
                  </div>
                </div>

                <div className="rounded-[11px] border border-warning/35 bg-warning/[0.09] px-3 py-2.5 text-start">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-warning">
                    <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
                    <span className="truncate">{t('library.analytics.shortTermLabel')}</span>
                  </div>
                  <div className="mt-1.5 text-2xl font-black leading-none tabular-nums text-ink">
                    {shortTerm}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                {(() => {
                  const recallTotal = longTerm + shortTerm;
                  const longPct = recallTotal > 0 ? Math.round((longTerm / recallTotal) * 100) : 0;
                  const shortPct = recallTotal > 0 ? 100 - longPct : 0;
                  return (
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-track">
                      {longPct > 0 ? (
                        <div
                          className="h-full bg-success transition-[width] duration-500"
                          style={{ width: `${longPct}%` }}
                        />
                      ) : null}
                      {shortPct > 0 ? (
                        <div
                          className="h-full bg-warning/85 transition-[width] duration-500"
                          style={{ width: `${shortPct}%` }}
                        />
                      ) : null}
                    </div>
                  );
                })()}
                <p className="text-[11px] leading-relaxed text-ink-secondary">
                  {retentionRate === null && longTerm === 0
                    ? t('library.analytics.noSpacedYet')
                    : t('library.analytics.retentionNote')}
                </p>
              </div>
            </div>
          </div>

          {/* Expanded Per-Subject & Full-Card Chapter Breakdown (single smooth dialog scroll, zero inner trap) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">
                {t('library.analytics.bySubjectTitle')}
              </h3>
              <span className="text-xs font-medium text-ink-muted tabular-nums">
                {t('library.subjectsSectionTitle', { count: subjects.length })}
              </span>
            </div>

            <div className="space-y-3.5">
              {subjects.map((sub) => {
                const pct = calcPercent(sub.mastery.mastered, sub.mastery.total);
                const chapters = chaptersBySubject[sub.id] ?? [];
                const retainedCount = analytics?.retained_by_subject[sub.id] ?? 0;
                const subMock = analytics?.mock_by_subject[sub.id];
                const isGeneral = sub.id === 'general';
                const badgeColor = isGeneral ? '#64748b' : sub.color;

                return (
                  <section
                    key={sub.id}
                    className="rounded-[14px] border border-hairline bg-surface-card p-4 shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        onOpenSubject(sub.id);
                      }}
                      className="group flex w-full cursor-pointer items-start justify-between gap-3 text-start"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]"
                          style={{ backgroundColor: `${badgeColor}20`, color: badgeColor }}
                        >
                          <SubjectGlyph
                            icon={isGeneral ? 'inbox' : sub.icon}
                            subjectId={sub.id}
                            size={19}
                          />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[15px] font-bold text-ink transition-colors group-hover:text-accent">
                              <BidiText>{sub.name}</BidiText>
                            </span>
                            {sub.code ? (
                              <span
                                dir="ltr"
                                className="rounded-[6px] bg-surface-subtle px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-ink-muted"
                              >
                                {sub.code}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                            <span className="tabular-nums">
                              {t('library.masteryBreakdown', {
                                mastered: sub.mastery.mastered,
                                learning: sub.mastery.learning,
                                weak: sub.mastery.weak,
                              })}
                            </span>
                            {retainedCount > 0 ? (
                              <span className="font-semibold text-success tabular-nums">
                                {t('library.analytics.retainedChip', { count: retainedCount })}
                              </span>
                            ) : null}
                            {subMock && subMock.avg_score !== null ? (
                              <span className="font-semibold text-accent tabular-nums">
                                {t('library.analytics.mockChip', { pct: subMock.avg_score })}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5 pt-0.5">
                        <div className="text-end">
                          <div className="text-base font-extrabold leading-none tabular-nums text-ink">
                            {pct}%
                          </div>
                          <div dir="ltr" className="mt-1 font-mono text-[11px] tabular-nums text-ink-muted">
                            {sub.mastery.mastered}/{sub.mastery.total}
                          </div>
                        </div>
                        <IconArrowRight
                          size={15}
                          className="text-ink-muted transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                        />
                      </div>
                    </button>

                    <div className="mt-3">
                      <MasteryBar mastery={sub.mastery} barClassName="h-2" />
                    </div>

                    {chapters.length > 0 ? (
                      <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {chapters.map((ch) => {
                          const chPct = calcPercent(ch.mastery.mastered, ch.mastery.total);
                          return (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => {
                                onOpenChange(false);
                                onOpenChapter(sub.id, ch.id);
                              }}
                              className="group flex flex-col gap-2 rounded-[11px] border border-hairline bg-surface-subtle/70 px-3.5 py-2.5 text-start transition-colors hover:border-accent/60 hover:bg-surface-subtle"
                            >
                              <div className="flex items-start justify-between gap-2.5">
                                <div className="flex min-w-0 items-start gap-2">
                                  <IconFolder
                                    size={14}
                                    className="mt-0.5 shrink-0 text-ink-muted transition-colors group-hover:text-accent"
                                  />
                                  <span className="line-clamp-2 text-xs font-semibold leading-snug text-ink">
                                    <BidiText>{ch.name}</BidiText>
                                  </span>
                                </div>
                                <span
                                  dir="ltr"
                                  className="shrink-0 font-mono text-xs font-bold tabular-nums text-ink"
                                >
                                  {chPct}%
                                </span>
                              </div>

                              <div className="flex items-center gap-2.5">
                                <div className="min-w-0 flex-1">
                                  <MasteryBar mastery={ch.mastery} barClassName="h-1.5" />
                                </div>
                                <span
                                  dir="ltr"
                                  className="shrink-0 font-mono text-[10.5px] tabular-nums text-ink-muted"
                                >
                                  {ch.mastery.mastered}/{ch.mastery.total}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-ink-muted">{t('library.card.noChapters')}</p>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      </DialogContent>
    </DialogRoot>
  );
}
