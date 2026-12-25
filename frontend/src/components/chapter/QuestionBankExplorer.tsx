import { useCallback, useEffect, useMemo, useState } from 'react';
import { QuestionEditDialog } from '@/components/drill';
import { Badge, Button, IconFlag, MasteryBar } from '@/components/primitives';
import { getQuestionMasteryStatus, QUESTION_TYPE_LABEL_KEYS } from '@/engine/drill';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { useDrillLauncher } from '@/hooks';
import { catalogService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { ChapterDetail, MasteryStatus, Question, QuestionType, Topic } from '@/types';
import { QuestionBankList } from './QuestionBankList';
import { QuestionBankToolbar } from './QuestionBankToolbar';

const PAGE_SIZE = 40;

export interface QuestionBankExplorerProps {
  chapter: ChapterDetail;
  onMutated?: () => void;
}

export function QuestionBankExplorer({ chapter, onMutated }: QuestionBankExplorerProps) {
  const { t } = useI18n();
  const chapters = useCatalogStore((s) => s.chapters);
  const subjects = useCatalogStore((s) => s.subjects);
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);
  const launchDrill = useDrillLauncher();
  const pushToast = useUIStore((s) => s.pushToast);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<MasteryStatus | 'all'>('all');
  const [qtypeFilter, setQtypeFilter] = useState<QuestionType | 'all'>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [starredOnly, setStarredOnly] = useState(false);
  const [flaggedOnly, setFlaggedOnly] = useState(false);

  // Selection, pagination & modals
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveTargetChapterId, setMoveTargetChapterId] = useState(chapter.id);
  const [moveTargetTopics, setMoveTargetTopics] = useState<Topic[]>([]);
  const [moveTargetTopicId, setMoveTargetTopicId] = useState('');
  const [busyBulk, setBusyBulk] = useState(false);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const list = await catalogService.listQuestions({
        chapter_id: chapter.id,
        status: 'active',
        include_progress: true,
      });
      setQuestions(list);
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.bank.loadError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setLoading(false);
    }
  }, [chapter.id, pushToast, t]);

  useEffect(() => {
    setSelectedIds(new Set());
    setPage(0);
    void loadQuestions();
  }, [loadQuestions]);

  // Load topics for Move modal target chapter
  useEffect(() => {
    if (!moveOpen || !moveTargetChapterId) return;
    let cancelled = false;
    catalogService
      .listTopics(moveTargetChapterId, 'active', false)
      .then((list) => {
        if (!cancelled) {
          setMoveTargetTopics(list);
          setMoveTargetTopicId('');
        }
      })
      .catch(() => {
        if (!cancelled) setMoveTargetTopics([]);
      });
    return () => {
      cancelled = true;
    };
  }, [moveOpen, moveTargetChapterId]);

  const topicMap = useMemo(
    () => new Map(chapter.topics.map((topic) => [topic.id, topic.title])),
    [chapter.topics]
  );

  const chapterNameMap = useMemo(
    () => new Map(chapters.map((c) => [c.id, c.name])),
    [chapters]
  );

  const subjectNameMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s.name])),
    [subjects]
  );

  const filteredQuestions = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    const list = questions.filter((q) => {
      const status = getQuestionMasteryStatus(q.progress);
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (qtypeFilter !== 'all' && q.qtype !== qtypeFilter) return false;
      if (topicFilter !== 'all') {
        if (topicFilter === '__none' && q.topic_id !== null) return false;
        if (topicFilter !== '__none' && q.topic_id !== topicFilter) return false;
      }
      if (starredOnly && !q.is_starred) return false;
      if (flaggedOnly && !q.is_flagged) return false;

      if (!qLower) return true;
      if (q.prompt.toLowerCase().includes(qLower)) return true;
      if (q.id.toLowerCase().includes(qLower)) return true;
      if (q.explanation.toLowerCase().includes(qLower)) return true;
      if (q.ref.toLowerCase().includes(qLower)) return true;
      if (q.tags.some((tag) => tag.toLowerCase().includes(qLower))) return true;
      return JSON.stringify(q.payload).toLowerCase().includes(qLower);
    });
    // Starred questions always float to the top so high-priority items stay immediately visible
    return list.sort((a, b) => Number(b.is_starred) - Number(a.is_starred));
  }, [
    questions,
    searchQuery,
    statusFilter,
    qtypeFilter,
    topicFilter,
    starredOnly,
    flaggedOnly,
  ]);

  const flaggedCount = useMemo(
    () => questions.filter((q) => q.is_flagged).length,
    [questions]
  );

  const typeCounts = useMemo(() => {
    const counts = new Map<QuestionType, number>();
    for (const q of questions) {
      counts.set(q.qtype, (counts.get(q.qtype) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [questions]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = useMemo(
    () => filteredQuestions.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filteredQuestions, safePage]
  );

  useEffect(() => {
    setPage(0);
  }, [searchQuery, statusFilter, qtypeFilter, topicFilter, starredOnly, flaggedOnly]);

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFilteredSelected =
    filteredQuestions.length > 0 &&
    filteredQuestions.every((q) => selectedIds.has(q.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredQuestions.map((q) => q.id)));
    }
  };

  const handleToggleRowFlag = async (
    q: Question,
    field: 'is_starred' | 'is_flagged'
  ) => {
    const nextVal = !q[field];
    setQuestions((prev) =>
      prev.map((item) => (item.id === q.id ? { ...item, [field]: nextVal } : item))
    );
    try {
      await catalogService.setQuestionFlags(
        q.id,
        field === 'is_starred' ? nextVal : null,
        field === 'is_flagged' ? nextVal : null
      );
    } catch {
      setQuestions((prev) => prev.map((item) => (item.id === q.id ? q : item)));
    }
  };

  const handleBulkDrill = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    await launchDrill({
      title: t('chapter.bank.customDrillTitle', { count: ids.length }),
      subjectId: chapter.subject_id,
      chapterId: chapter.id,
      mode: 'custom_selection',
      questionIds: ids,
    });
  };

  const handleBulkResetProgress = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBusyBulk(true);
    try {
      const res = await catalogService.resetProgress(ids);
      await loadQuestions();
      await loadChapterDetail(chapter.id);
      await refreshCatalog();
      onMutated?.();
      setSelectedIds(new Set());
      pushToast({
        tone: 'success',
        title: t('chapter.bank.resetProgressSuccess', { count: res.reset_count }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.bank.resetProgressError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setBusyBulk(false);
    }
  };

  const handleBulkMove = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || !moveTargetChapterId) return;
    setBusyBulk(true);
    try {
      await catalogService.bulkMoveQuestions(
        ids,
        moveTargetChapterId,
        moveTargetTopicId || null
      );
      setMoveOpen(false);
      setSelectedIds(new Set());
      await loadQuestions();
      await loadChapterDetail(chapter.id);
      await refreshCatalog();
      onMutated?.();
      pushToast({
        tone: 'success',
        title: t('chapter.bank.moveSuccess', { count: ids.length }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.bank.moveError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setBusyBulk(false);
    }
  };

  const handleBulkTrash = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBusyBulk(true);
    try {
      await catalogService.bulkSetQuestionsStatus(ids, 'trashed');
      setSelectedIds(new Set());
      await loadQuestions();
      await loadChapterDetail(chapter.id);
      await refreshCatalog();
      onMutated?.();
      pushToast(
        {
          tone: 'warning',
          title: t('chapter.bank.trashSuccess', { count: ids.length }),
          action: {
            label: t('common.undo'),
            onClick: async () => {
              await catalogService.bulkSetQuestionsStatus(ids, 'active');
              await loadQuestions();
              await loadChapterDetail(chapter.id);
              await refreshCatalog();
              pushToast({
                tone: 'success',
                title: t('chapter.bank.restoreSuccess', { count: ids.length }),
              });
            },
          },
        },
        7000
      );
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.bank.trashError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setBusyBulk(false);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setQtypeFilter('all');
    setTopicFilter('all');
    setStarredOnly(false);
    setFlaggedOnly(false);
  };

  return (
    <div className="space-y-3.5 pb-16">
      {/* Compact Mastery & Question Type Distribution Strip (moved from removed Progress tab) */}
      {questions.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-hairline bg-surface-card px-3.5 py-2.5">
          <div className="min-w-[200px] flex-1 space-y-1.5">
            <MasteryBar mastery={chapter.mastery} showLegend barClassName="h-1.5" />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {typeCounts.map(([qt, count]) => (
              <button
                key={qt}
                type="button"
                onClick={() => setQtypeFilter((prev) => (prev === qt ? 'all' : qt))}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-hairline bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink"
              >
                <span>{t(QUESTION_TYPE_LABEL_KEYS[qt])}</span>
                <span className="font-mono font-bold tabular-nums text-ink">{count}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Flagged Review Reminder Banner */}
      {flaggedCount > 0 ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-danger/35 bg-danger/8 px-3.5 py-2 text-xs"
        >
          <div className="flex items-center gap-2 font-semibold text-danger">
            <IconFlag size={14} filled />
            <span>{t('chapter.bank.flaggedBanner', { count: flaggedCount })}</span>
            <Badge tone="danger" className="font-mono text-[11px]">
              {flaggedCount}
            </Badge>
          </div>
          <Button
            variant={flaggedOnly ? 'ghost' : 'secondary'}
            size="sm"
            className="h-7 px-2.5 text-xs"
            onClick={() => setFlaggedOnly((prev) => !prev)}
          >
            {flaggedOnly
              ? t('chapter.bank.flaggedBannerClear')
              : t('chapter.bank.flaggedBannerBtn')}
          </Button>
        </div>
      ) : null}

      <QuestionBankToolbar
        chapter={chapter}
        chapters={chapters}
        subjectNameMap={subjectNameMap}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        qtypeFilter={qtypeFilter}
        onQtypeFilterChange={setQtypeFilter}
        topicFilter={topicFilter}
        onTopicFilterChange={setTopicFilter}
        starredOnly={starredOnly}
        onToggleStarredOnly={() => setStarredOnly((prev) => !prev)}
        flaggedOnly={flaggedOnly}
        onToggleFlaggedOnly={() => setFlaggedOnly((prev) => !prev)}
        filteredCount={filteredQuestions.length}
        totalCount={questions.length}
        allFilteredSelected={allFilteredSelected}
        onToggleSelectAllFiltered={toggleSelectAllFiltered}
        selectedCount={selectedIds.size}
        onClearSelection={() => setSelectedIds(new Set())}
        busyBulk={busyBulk}
        onBulkDrill={() => void handleBulkDrill()}
        onOpenMove={() => {
          setMoveTargetChapterId(chapter.id);
          setMoveOpen(true);
        }}
        onBulkResetProgress={() => void handleBulkResetProgress()}
        onBulkTrash={() => void handleBulkTrash()}
        moveOpen={moveOpen}
        onMoveOpenChange={setMoveOpen}
        moveTargetChapterId={moveTargetChapterId}
        onMoveTargetChapterIdChange={setMoveTargetChapterId}
        moveTargetTopics={moveTargetTopics}
        moveTargetTopicId={moveTargetTopicId}
        onMoveTargetTopicIdChange={setMoveTargetTopicId}
        onConfirmMove={() => void handleBulkMove()}
      />

      <QuestionBankList
        loading={loading}
        scope="chapter"
        pageItems={pageItems}
        selectedIds={selectedIds}
        expandedId={expandedId}
        topicMap={topicMap}
        chapterNameMap={chapterNameMap}
        safePage={safePage}
        totalPages={totalPages}
        onResetFilters={resetFilters}
        onToggleSelect={toggleSelectOne}
        onToggleExpand={(id) => setExpandedId((prev) => (prev === id ? null : id))}
        onToggleFlag={(q, field) => void handleToggleRowFlag(q, field)}
        onEditQuestion={setEditingQuestion}
        onPageChange={setPage}
      />

      <QuestionEditDialog
        open={editingQuestion !== null}
        onOpenChange={(next) => {
          if (!next) setEditingQuestion(null);
        }}
        question={editingQuestion}
        topics={chapter.topics}
        onSaved={(updated) => {
          setQuestions((prev) =>
            prev.map((q) => (q.id === updated.id ? updated : q))
          );
          onMutated?.();
        }}
      />
    </div>
  );
}
