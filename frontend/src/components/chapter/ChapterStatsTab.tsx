import { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  BidiText,
  Button,
  DoubleBezelPlate,
  EmptyState,
  IconChartBar,
  IconPlay,
  IconTarget,
  MasteryBar,
} from '@/components/primitives';
import { pickWeightedQuestions, QUESTION_TYPE_LABEL_KEYS } from '@/engine/drill';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { useDrillLauncher } from '@/hooks';
import { catalogService } from '@/services';
import { useUIStore } from '@/stores';
import type { ChapterDetail, ChapterStats, ConfusedTermPair, QuestionType } from '@/types';

export interface ChapterStatsTabProps {
  chapter: ChapterDetail;
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function ChapterStatsTab({ chapter }: ChapterStatsTabProps) {
  const { t } = useI18n();
  const launchDrill = useDrillLauncher();
  const pushToast = useUIStore((s) => s.pushToast);

  const [stats, setStats] = useState<ChapterStats | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const data = await catalogService.getChapterStats(chapter.id);
      setStats(data);
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.stats.loadError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setLoading(false);
    }
  }, [chapter.id, pushToast, t]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleDrillTopic = async (topicId: string, title: string) => {
    const qs = await catalogService.listQuestions({
      chapter_id: chapter.id,
      topic_id: topicId,
      status: 'active',
      include_progress: true,
    });
    const ids = pickWeightedQuestions(qs, 20);
    if (ids.length === 0) return;
    await launchDrill({
      title: t('chapter.stats.drillTopicTitle', { title }),
      subjectId: chapter.subject_id,
      chapterId: chapter.id,
      mode: 'topic',
      modeArg: topicId,
      questionIds: ids,
    });
  };

  const handleDrillConfusedPair = async (pair: ConfusedTermPair) => {
    const allChapterQs = await catalogService.listQuestions({
      chapter_id: chapter.id,
      status: 'active',
      include_progress: true,
    });
    const matched = allChapterQs.filter((q) => {
      const tagSet = new Set(q.tags.map((tag) => tag.toLowerCase()));
      return (
        tagSet.has(pair.term_a.toLowerCase()) && tagSet.has(pair.term_b.toLowerCase())
      );
    });
    if (matched.length === 0) {
      pushToast({ tone: 'info', title: t('chapter.stats.noPairQuestions') });
      return;
    }
    await launchDrill({
      title: t('chapter.stats.drillPairTitle', { termA: pair.term_a, termB: pair.term_b }),
      subjectId: chapter.subject_id,
      chapterId: chapter.id,
      mode: 'confused_pair',
      modeArg: `${pair.term_a}|${pair.term_b}`,
      questionIds: matched.map((q) => q.id),
    });
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-xs text-ink-muted">
        {t('chapter.stats.loading')}
      </div>
    );
  }

  if (!stats) {
    return (
      <EmptyState
        icon={<IconChartBar size={24} />}
        title={t('chapter.stats.emptyTitle')}
        description={t('chapter.stats.emptyDesc')}
      />
    );
  }

  const m = stats.mastery;

  return (
    <div className="space-y-5">
      {/* Mastery Distribution + Question Types */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <DoubleBezelPlate className="lg:col-span-7" padding="md">
          <div className="space-y-4 text-start">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-ink">
                {t('chapter.stats.masteryDistTitle')}
              </h2>
              <Badge tone="accent" className="tabular-nums">
                {t('common.masteredPct', { pct: pct(m.mastered, m.total) })}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <StatTile label={t('mastery.mastered')} value={m.mastered} tone="success" />
              <StatTile label={t('mastery.learning')} value={m.learning} tone="warning" />
              <StatTile label={t('mastery.weak')} value={m.weak} tone="danger" />
              <StatTile label={t('mastery.new')} value={m.new} tone="neutral" />
            </div>

            <MasteryBar mastery={m} barClassName="h-2.5" />
          </div>
        </DoubleBezelPlate>

        <DoubleBezelPlate className="lg:col-span-5" padding="md">
          <div className="space-y-3 text-start">
            <h2 className="text-base font-bold text-ink">
              {t('chapter.stats.qtypeDistTitle')}
            </h2>
            <div className="space-y-2.5">
              {(Object.entries(stats.by_type) as Array<[QuestionType, number]>)
                .filter(([, count]) => count > 0)
                .sort((a, b) => b[1] - a[1])
                .map(([qt, count]) => (
                  <div key={qt} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-ink-secondary">
                        {t(QUESTION_TYPE_LABEL_KEYS[qt])}
                      </span>
                      <span className="font-semibold tabular-nums text-ink">{count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-track">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${pct(count, m.total)}%` }}
                      />
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </DoubleBezelPlate>
      </div>

      {/* Confused Terms Radar */}
      <DoubleBezelPlate padding="md">
        <div className="space-y-3 text-start">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <IconTarget size={18} className="text-warning" />
              <h2 className="text-base font-bold text-ink">
                {t('chapter.stats.confusedRadarTitle')}
              </h2>
            </div>
            <Badge tone="neutral" className="tabular-nums">
              {t('common.pairsCount', { count: stats.confused_terms.length })}
            </Badge>
          </div>

          {stats.confused_terms.length === 0 ? (
            <p className="py-4 text-sm text-ink-muted">
              {t('chapter.stats.noConfusedPairs')}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {stats.confused_terms.map((pair) => {
                const accTone =
                  pair.accuracy === null
                    ? 'neutral'
                    : pair.accuracy >= 75
                      ? 'success'
                      : pair.accuracy >= 50
                        ? 'warning'
                        : 'danger';
                return (
                  <div
                    key={`${pair.term_a}-${pair.term_b}`}
                    className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline bg-surface-subtle p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div dir="ltr" className="truncate text-start text-sm font-semibold text-ink">
                        {pair.term_a} <span className="text-accent">vs</span> {pair.term_b}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums text-ink-muted">
                        <span>{t('common.questionsCount', { count: pair.questions })}</span>
                        {pair.attempts > 0 ? (
                          <span>{t('chapter.stats.wrongCount', { count: pair.wrong })}</span>
                        ) : null}
                        <Badge tone={accTone} className="tabular-nums">
                          {pair.accuracy !== null
                            ? `${pair.accuracy}%`
                            : t('chapter.stats.notTested')}
                        </Badge>
                      </div>
                    </div>

                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<IconPlay size={13} />}
                      onClick={() => void handleDrillConfusedPair(pair)}
                    >
                      {t('common.drill')}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DoubleBezelPlate>

      {/* Per-Topic Mastery Breakdown */}
      {stats.topics.length > 0 ? (
        <DoubleBezelPlate padding="md">
          <div className="space-y-3 text-start">
            <h2 className="text-base font-bold text-ink">
              {t('chapter.stats.topicMasteryTitle')}
            </h2>
            <ul className="divide-y divide-hairline border-y border-hairline">
              {[...stats.topics]
                .sort(
                  (a, b) =>
                    pct(a.mastery.mastered, a.mastery.total) -
                    pct(b.mastery.mastered, b.mastery.total)
                )
                .map((topic) => {
                  const p = pct(topic.mastery.mastered, topic.mastery.total);
                  return (
                    <li
                      key={topic.topic_id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-[180px] flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <BidiText as="span" className="font-semibold text-ink">
                            {topic.title}
                          </BidiText>
                          <span className="tabular-nums text-ink-secondary">
                            {topic.mastery.mastered}/{topic.mastery.total} ({p}%)
                          </span>
                        </div>
                        <MasteryBar mastery={topic.mastery} barClassName="h-1.5" />
                      </div>

                      <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={<IconPlay size={13} />}
                        disabled={topic.mastery.total === 0}
                        onClick={() => void handleDrillTopic(topic.topic_id, topic.title)}
                      >
                        {t('common.drill')}
                      </Button>
                    </li>
                  );
                })}
            </ul>
          </div>
        </DoubleBezelPlate>
      ) : null}
    </div>
  );
}

function StatTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
}) {
  return (
    <div className="rounded-[10px] border border-hairline bg-surface-subtle p-3">
      <div
        className={`text-xl font-bold tabular-nums ${
          tone === 'success'
            ? 'text-success'
            : tone === 'warning'
              ? 'text-warning'
              : tone === 'danger'
                ? 'text-danger'
                : 'text-ink'
        }`}
      >
        {value}
      </div>
      <div className="mt-0.5 text-xs text-ink-muted">{label}</div>
    </div>
  );
}
