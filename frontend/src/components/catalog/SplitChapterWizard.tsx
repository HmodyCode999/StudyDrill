import { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  DialogContent,
  DialogRoot,
  IconCheckCircle,
  IconSearch,
  IconSplit,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { catalogService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type {
  ChapterDetail,
  ChapterWithStats,
  Question,
  SplitChapterResult,
} from '@/types';

export interface SplitChapterWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chapter: ChapterWithStats | null;
  onCompleted?: (result: SplitChapterResult) => void;
}

export function SplitChapterWizard({
  open,
  onOpenChange,
  chapter,
  onCompleted,
}: SplitChapterWizardProps) {
  const { t } = useI18n();
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const loadSubjectDetail = useCatalogStore((s) => s.loadSubjectDetail);
  const pushToast = useUIStore((s) => s.pushToast);

  const [detail, setDetail] = useState<ChapterDetail | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'topics' | 'questions'>('topics');
  const [searchQuery, setSearchQuery] = useState('');
  const [topicFilter, setTopicFilter] = useState<string>('all');

  const [selectedTopicIds, setSelectedTopicIds] = useState<Set<string>>(new Set());
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set());

  const [newName, setNewName] = useState('');
  const [newNameEn, setNewNameEn] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [moveGlossary, setMoveGlossary] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !chapter) return;
    let cancelled = false;

    setLoading(true);
    setError(null);
    setMode('topics');
    setSearchQuery('');
    setTopicFilter('all');
    setSelectedTopicIds(new Set());
    setSelectedQuestionIds(new Set());
    setNewName(`${chapter.name} ${t('catalog.splitWizard.defaultPart2Suffix')}`);
    setNewNameEn(chapter.name_en ? `${chapter.name_en} (Part 2)` : '');
    setNewDesc('');
    setMoveGlossary(true);

    Promise.all([
      catalogService.getChapter(chapter.id),
      catalogService.listQuestions({
        chapter_id: chapter.id,
        status: 'active',
        include_progress: false,
      }),
    ])
      .then(([chDetail, chQuestions]) => {
        if (cancelled) return;
        setDetail(chDetail);
        setQuestions(chQuestions);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(formatErrorWithI18n(err, t, 'catalog.splitWizard.loadError'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, chapter, t]);

  const topicLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const topic of detail?.topics ?? []) {
      map.set(topic.id, topic.title);
    }
    return map;
  }, [detail]);

  const filteredTopics = useMemo(() => {
    const list = detail?.topics ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (topic) => topic.title.toLowerCase().includes(q) || topic.slug.toLowerCase().includes(q)
    );
  }, [detail, searchQuery]);

  const filteredQuestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return questions.filter((item) => {
      if (topicFilter !== 'all' && (item.topic_id ?? '__none__') !== topicFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.prompt.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.qtype.toLowerCase().includes(q)
      );
    });
  }, [questions, searchQuery, topicFilter]);

  const summary = useMemo(() => {
    const movingIds = new Set<string>();
    for (const q of questions) {
      if (q.topic_id && selectedTopicIds.has(q.topic_id)) {
        movingIds.add(q.id);
      }
    }
    for (const qid of selectedQuestionIds) {
      movingIds.add(qid);
    }
    const movingCount = movingIds.size;
    const totalCount = questions.length;
    return {
      movingCount,
      remainingCount: Math.max(0, totalCount - movingCount),
      totalCount,
      topicsCount: selectedTopicIds.size,
      explicitQuestionsCount: selectedQuestionIds.size,
    };
  }, [questions, selectedTopicIds, selectedQuestionIds]);

  const toggleTopic = (topicId: string) => {
    setSelectedTopicIds((prev) => {
      const next = new Set(prev);
      if (next.has(topicId)) next.delete(topicId);
      else next.add(topicId);
      return next;
    });
  };

  const toggleQuestion = (questionId: string) => {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  };

  const handleSelectHalfTopics = () => {
    const topics = detail?.topics ?? [];
    if (topics.length < 2) return;
    const halfStart = Math.floor(topics.length / 2);
    setSelectedTopicIds(new Set(topics.slice(halfStart).map((topic) => topic.id)));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!chapter) return;

    const cleanName = newName.trim();
    if (!cleanName) {
      setError(t('catalog.splitWizard.nameRequired'));
      return;
    }
    if (selectedTopicIds.size === 0 && selectedQuestionIds.size === 0) {
      setError(t('catalog.splitWizard.selectionRequired'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const result = await catalogService.splitChapter(chapter.id, {
        new_chapter_name: cleanName,
        new_chapter_name_en: newNameEn.trim(),
        new_chapter_description: newDesc.trim(),
        topic_ids: Array.from(selectedTopicIds),
        question_ids: Array.from(selectedQuestionIds),
        move_related_glossary: moveGlossary,
        create_snapshot: true,
      });

      await refreshCatalog();
      await loadSubjectDetail(chapter.subject_id);

      pushToast({
        tone: 'success',
        title: t('catalog.splitWizard.splitSuccessTitle', { name: result.new_chapter.name }),
        description: t('catalog.splitWizard.splitSuccessDesc', {
          count: result.moved_question_count,
        }),
      });
      onCompleted?.(result);
      onOpenChange(false);
    } catch (err) {
      setError(formatErrorWithI18n(err, t, 'catalog.splitWizard.splitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={
          chapter
            ? t('catalog.splitWizard.titleWithName', { name: chapter.name })
            : t('catalog.splitWizard.titleFallback')
        }
        description={t('catalog.splitWizard.description')}
        size="xl"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="rounded-[10px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
            >
              {error}
            </div>
          ) : null}

          {/* New Chapter Target Form */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="split-ch-name" className="block text-xs font-medium text-ink">
                {t('catalog.splitWizard.newNameLabel')} <span className="text-danger">*</span>
              </label>
              <input
                id="split-ch-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="h-10 w-full rounded-[10px] border border-control bg-surface-card px-3 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="split-ch-name-en"
                className="block text-xs font-medium text-ink-secondary"
              >
                {t('catalog.splitWizard.newNameEnLabel')}
              </label>
              <input
                id="split-ch-name-en"
                type="text"
                dir="ltr"
                value={newNameEn}
                onChange={(e) => setNewNameEn(e.target.value)}
                className="h-10 w-full rounded-[10px] border border-control bg-surface-card px-3 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          {/* Mode Tabs & Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
            <div className="inline-flex rounded-[10px] bg-surface-subtle p-1">
              <button
                type="button"
                onClick={() => setMode('topics')}
                className={cn(
                  'cursor-pointer rounded-[9px] px-3 py-1.5 text-xs font-medium transition-colors',
                  mode === 'topics'
                    ? 'bg-surface-card text-ink'
                    : 'text-ink-secondary hover:text-ink'
                )}
              >
                {t('catalog.splitWizard.tabTopics', { count: detail?.topics.length ?? 0 })}
              </button>
              <button
                type="button"
                onClick={() => setMode('questions')}
                className={cn(
                  'cursor-pointer rounded-[9px] px-3 py-1.5 text-xs font-medium transition-colors',
                  mode === 'questions'
                    ? 'bg-surface-card text-ink'
                    : 'text-ink-secondary hover:text-ink'
                )}
              >
                {t('catalog.splitWizard.tabQuestions', { count: questions.length })}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {mode === 'topics' && (detail?.topics.length ?? 0) >= 2 ? (
                <Button variant="ghost" size="sm" onClick={handleSelectHalfTopics}>
                  {t('catalog.splitWizard.selectSecondHalf')}
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedTopicIds(new Set());
                  setSelectedQuestionIds(new Set());
                }}
              >
                {t('catalog.splitWizard.clearSelection')}
              </Button>
            </div>
          </div>

          {/* Search & Topic Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <IconSearch
                size={15}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  mode === 'topics'
                    ? t('catalog.splitWizard.searchTopicsPlaceholder')
                    : t('catalog.splitWizard.searchQuestionsPlaceholder')
                }
                className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle ps-9 pe-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>

            {mode === 'questions' ? (
              <Select
                size="sm"
                value={topicFilter}
                onChange={setTopicFilter}
                ariaLabel={t('catalog.splitWizard.filterTopicAria')}
                className="h-9 min-w-[160px] bg-surface-subtle"
                options={[
                  { value: 'all', label: t('catalog.splitWizard.allTopics') },
                  ...(detail?.topics ?? []).map((topic) => ({
                    value: topic.id,
                    label: topic.title,
                    badge: String(topic.mastery.total),
                  })),
                ]}
              />
            ) : null}
          </div>

          {/* Selection List */}
          <div className="max-h-[260px] space-y-1.5 overflow-y-auto rounded-[14px] border border-hairline bg-surface-subtle/60 p-2.5">
            {loading ? (
              <div className="py-10 text-center text-xs text-ink-muted">
                {t('catalog.splitWizard.loading')}
              </div>
            ) : mode === 'topics' ? (
              filteredTopics.length === 0 ? (
                <div className="py-8 text-center text-xs text-ink-muted">
                  {t('catalog.splitWizard.noTopics')}
                </div>
              ) : (
                filteredTopics.map((topic) => {
                  const checked = selectedTopicIds.has(topic.id);
                  return (
                    <label
                      key={topic.id}
                      className={cn(
                        'flex cursor-pointer items-center justify-between gap-3 rounded-[10px] border px-3 py-2.5 transition-colors',
                        checked
                          ? 'border-accent/50 bg-accent/10'
                          : 'border-hairline bg-surface-card hover:border-hairline'
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTopic(topic.id)}
                          className="h-4 w-4 accent-accent"
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-semibold text-ink">
                            {topic.title}
                          </span>
                          <span className="font-mono text-xs text-ink-muted">
                            {t('catalog.splitWizard.topicMeta', {
                              slug: topic.slug,
                              mastered: topic.mastery.mastered,
                            })}
                          </span>
                        </span>
                      </span>
                      <Badge tone={checked ? 'accent' : 'neutral'} className="font-mono">
                        {t('common.questionsCount', { count: topic.mastery.total })}
                      </Badge>
                    </label>
                  );
                })
              )
            ) : filteredQuestions.length === 0 ? (
              <div className="py-8 text-center text-xs text-ink-muted">
                {t('catalog.splitWizard.noQuestions')}
              </div>
            ) : (
              filteredQuestions.slice(0, 150).map((q) => {
                const viaTopic = Boolean(q.topic_id && selectedTopicIds.has(q.topic_id));
                const checked = viaTopic || selectedQuestionIds.has(q.id);
                return (
                  <label
                    key={q.id}
                    className={cn(
                      'flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3 py-2 transition-colors',
                      checked
                        ? 'border-accent/50 bg-accent/10'
                        : 'border-hairline bg-surface-card hover:border-hairline'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={viaTopic}
                      onChange={() => toggleQuestion(q.id)}
                      className="mt-0.5 h-4 w-4 accent-accent"
                    />
                    <span className="min-w-0 flex-1 text-start">
                      <span className="line-clamp-2 text-xs text-ink">{q.prompt}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-xs text-ink-muted">
                        <span>{q.id}</span>
                        <span>· {q.qtype.toUpperCase()}</span>
                        {q.topic_id && topicLookup.get(q.topic_id) ? (
                          <span>· {topicLookup.get(q.topic_id)}</span>
                        ) : null}
                        {viaTopic ? (
                          <span className="text-accent">
                            {t('catalog.splitWizard.includedViaTopic')}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </label>
                );
              })
            )}
          </div>

          {/* Options & Preservation Summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-success/25 bg-success/8 px-3.5 py-2.5">
            <div className="flex items-start gap-2 text-xs text-ink-secondary">
              <IconCheckCircle size={16} className="mt-0.5 shrink-0 text-success" />
              <div>
                <span className="font-semibold text-ink">
                  {t('catalog.splitWizard.movingSummary', { moving: summary.movingCount })}
                </span>{' '}
                {t('catalog.splitWizard.remainingSummary', { remaining: summary.remainingCount })}{' '}
                <span className="font-mono">question_progress</span>{' '}
                {t('catalog.splitWizard.snapshotNote')}
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={moveGlossary}
                onChange={(e) => setMoveGlossary(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              <span>{t('catalog.splitWizard.moveGlossaryLabel')}</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              leadingIcon={<IconSplit size={15} />}
              disabled={submitting || summary.movingCount === 0}
            >
              {submitting
                ? t('catalog.splitWizard.submitting')
                : t('catalog.splitWizard.submit', { count: summary.movingCount })}
            </Button>
          </div>
        </form>
      </DialogContent>
    </DialogRoot>
  );
}
