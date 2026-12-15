import { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  BidiText,
  Button,
  DoubleBezelPlate,
  EmptyState,
  IconCheck,
  IconCheckCircle,
  IconMerge,
  IconSplit,
  SegmentedControl,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { useViewEntranceLoader } from '@/hooks';
import { catalogService } from '@/services';
import { useCatalogStore, useUIStore, type OrganizeMode } from '@/stores';
import type { TopicWithDetails } from '@/types';
import { OrganizeExplorerPane } from './OrganizeExplorerPane';

export function OrganizeView() {
  useViewEntranceLoader(500);

  const { t } = useI18n();
  const route = useUIStore((s) => s.route);
  const pushToast = useUIStore((s) => s.pushToast);

  const subjects = useCatalogStore((s) => s.subjects);
  const chaptersBySubject = useCatalogStore((s) => s.chaptersBySubject);
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const loadSubjectDetail = useCatalogStore((s) => s.loadSubjectDetail);
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);

  const [mode, setMode] = useState<OrganizeMode>(route.organizeMode ?? 'browse_edit');
  const [subjectId, setSubjectId] = useState<string>(
    route.subjectId ?? subjects[0]?.id ?? ''
  );
  const [chapterId, setChapterId] = useState<string>(route.chapterId ?? '');
  const [topics, setTopics] = useState<TopicWithDetails[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(false);

  // Split chapter state
  const [splitTopicIds, setSplitTopicIds] = useState<string[]>([]);
  const [newChapterName, setNewChapterName] = useState('');
  const [moveGlossary, setMoveGlossary] = useState(true);

  // Merge state (chapters or topics)
  const [targetId, setTargetId] = useState<string>('');
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [archiveSources, setArchiveSources] = useState(true);

  const [busy, setBusy] = useState(false);

  const subjectChapters = useMemo(
    () => (subjectId ? chaptersBySubject[subjectId] ?? [] : []),
    [chaptersBySubject, subjectId]
  );

  // Sync route context if navigated into Organize with specific mode/subject/chapter
  useEffect(() => {
    if (route.organizeMode) {
      setMode(route.organizeMode);
    }
    if (route.subjectId) {
      setSubjectId(route.subjectId);
    }
    if (route.chapterId) {
      setChapterId(route.chapterId);
    }
  }, [route.organizeMode, route.subjectId, route.chapterId]);

  // Ensure valid subject selection
  useEffect(() => {
    if (!subjectId && subjects[0]) {
      setSubjectId(subjects[0].id);
    }
  }, [subjectId, subjects]);

  // Ensure valid chapter selection whenever subject changes
  useEffect(() => {
    if (subjectChapters.length === 0) {
      setChapterId('');
      return;
    }
    if (!subjectChapters.some((ch) => ch.id === chapterId)) {
      setChapterId(subjectChapters[0]!.id);
    }
  }, [subjectChapters, chapterId]);

  // Load topics for split_chapter or merge_topics
  useEffect(() => {
    if (!chapterId || mode === 'merge_chapters' || mode === 'browse_edit') {
      setTopics([]);
      return;
    }
    let cancelled = false;
    setLoadingTopics(true);
    catalogService
      .listTopics(chapterId, 'active', true)
      .then((list) => {
        if (!cancelled) {
          setTopics(Array.isArray(list) ? list : []);
        }
      })
      .catch(() => {
        if (!cancelled) setTopics([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTopics(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chapterId, mode]);

  // Reset selections cleanly when switching mode / subject / chapter
  useEffect(() => {
    setSplitTopicIds([]);
    setSourceIds([]);
    const activeChapter = subjectChapters.find((c) => c.id === chapterId);
    setNewChapterName(
      activeChapter
        ? `${activeChapter.name} ${t('catalog.splitWizard.defaultPart2Suffix')}`
        : ''
    );
  }, [mode, subjectId, chapterId, subjectChapters, t]);

  useEffect(() => {
    if (mode === 'merge_chapters') {
      const firstId = subjectChapters[0]?.id ?? '';
      setTargetId((prev) =>
        subjectChapters.some((ch) => ch.id === prev) ? prev : firstId
      );
      setSourceIds([]);
    } else if (mode === 'merge_topics') {
      const firstId = topics[0]?.id ?? '';
      setTargetId((prev) => (topics.some((tp) => tp.id === prev) ? prev : firstId));
      setSourceIds([]);
    }
  }, [mode, subjectChapters, topics]);

  const toggleSplitTopic = (id: string) => {
    setSplitTopicIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleMergeSource = (id: string) => {
    if (id === targetId) return;
    setSourceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const splitQuestionCount = useMemo(
    () =>
      topics
        .filter((tp) => splitTopicIds.includes(tp.id))
        .reduce((acc, tp) => acc + (tp.mastery?.total ?? 0), 0),
    [topics, splitTopicIds]
  );

  const mergeItems = useMemo(() => {
    if (mode === 'merge_chapters') {
      return subjectChapters.map((ch) => ({
        id: ch.id,
        title: ch.name,
        count: ch.mastery?.total ?? 0,
      }));
    }
    return topics.map((tp) => ({
      id: tp.id,
      title: tp.title,
      count: tp.mastery?.total ?? 0,
    }));
  }, [mode, subjectChapters, topics]);

  const mergeTargetItem = mergeItems.find((i) => i.id === targetId) ?? null;
  const mergeSourceItems = mergeItems.filter((i) => i.id !== targetId);
  const mergeMovingQuestions = mergeSourceItems
    .filter((i) => sourceIds.includes(i.id))
    .reduce((acc, i) => acc + i.count, 0);

  const handleExecuteSplit = async () => {
    if (!chapterId || splitTopicIds.length === 0 || !newChapterName.trim()) return;
    setBusy(true);
    try {
      const res = await catalogService.splitChapter(chapterId, {
        new_chapter_name: newChapterName.trim(),
        topic_ids: splitTopicIds,
        question_ids: [],
        move_related_glossary: moveGlossary,
        create_snapshot: true,
      });
      await refreshCatalog();
      if (subjectId) await loadSubjectDetail(subjectId);
      setSplitTopicIds([]);
      pushToast({
        tone: 'success',
        title: t('organize.splitSuccess', { name: res.new_chapter.name }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('organize.operationError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteMerge = async () => {
    if (!targetId || sourceIds.length === 0) return;
    setBusy(true);
    try {
      if (mode === 'merge_chapters') {
        const res = await catalogService.mergeChapters(sourceIds, targetId, archiveSources);
        await refreshCatalog();
        if (subjectId) await loadSubjectDetail(subjectId);
        pushToast({
          tone: 'success',
          title: t('organize.mergeSuccess', { name: res.target_chapter.name }),
        });
      } else {
        const res = await catalogService.mergeTopics(sourceIds, targetId, archiveSources);
        await refreshCatalog();
        if (chapterId) await loadChapterDetail(chapterId);
        const refreshedTopics = await catalogService.listTopics(chapterId, 'active', true);
        setTopics(Array.isArray(refreshedTopics) ? refreshedTopics : []);
        pushToast({
          tone: 'success',
          title: t('organize.mergeSuccess', { name: res.target_topic.title }),
        });
      }
      setSourceIds([]);
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('organize.operationError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setBusy(false);
    }
  };

  if (subjects.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <EmptyState
          icon={<IconSplit size={24} />}
          title={t('organize.noSubjects')}
          description={t('organize.subtitle')}
        />
      </div>
    );
  }

  if (mode === 'browse_edit') {
    return (
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
        {/* Compact Full-Width Top Workstation Bar */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-surface-subtle/50 px-4 py-2 sm:px-5">
          <div className="flex items-center gap-3">
            <h1 className="text-base font-bold text-ink">{t('organize.title')}</h1>
            <SegmentedControl
              ariaLabel={t('organize.title')}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'browse_edit', label: t('organize.modeBrowseEdit') },
                { value: 'split_chapter', label: t('organize.modeSplitChapter') },
                { value: 'merge_chapters', label: t('organize.modeMergeChapters') },
                { value: 'merge_topics', label: t('organize.modeMergeTopics') },
              ]}
            />
          </div>
        </header>

        <OrganizeExplorerPane
          initialSubjectId={subjectId}
          initialChapterId={chapterId}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <header className="space-y-1.5 text-start">
        <h1 className="text-2xl font-bold text-ink">{t('organize.title')}</h1>
        <p className="text-sm text-ink-secondary">{t('organize.subtitle')}</p>
      </header>

      {/* Mode Switcher + Scope Pickers */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel={t('organize.title')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'browse_edit', label: t('organize.modeBrowseEdit') },
            { value: 'split_chapter', label: t('organize.modeSplitChapter') },
            { value: 'merge_chapters', label: t('organize.modeMergeChapters') },
            { value: 'merge_topics', label: t('organize.modeMergeTopics') },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Select
            ariaLabel={t('organize.selectSubject')}
            size="sm"
            value={subjectId}
            onChange={setSubjectId}
            className="min-w-[180px]"
            options={subjects.map((sub) => ({
              value: sub.id,
              label: sub.name,
              badge: sub.code || undefined,
            }))}
          />

          {mode !== 'merge_chapters' && subjectChapters.length > 0 ? (
            <Select
              ariaLabel={t('organize.selectChapter')}
              size="sm"
              value={chapterId}
              onChange={setChapterId}
              className="min-w-[200px]"
              options={subjectChapters.map((ch) => ({
                value: ch.id,
                label: ch.name,
                badge: String(ch.mastery?.total ?? 0),
              }))}
            />
          ) : null}
        </div>
      </div>

      {/* MODE 1: SPLIT CHAPTER */}
      {mode === 'split_chapter' ? (
        <DoubleBezelPlate padding="lg">
          <div className="space-y-5 text-start">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">
                {t('organize.step1SplitSelect')}
              </h2>
              <div className="flex items-center gap-2">
                {topics.length >= 2 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setSplitTopicIds(
                        topics.slice(Math.floor(topics.length / 2)).map((tp) => tp.id)
                      )
                    }
                  >
                    {t('organize.selectSecondHalf')}
                  </Button>
                ) : null}
                {splitTopicIds.length > 0 ? (
                  <Button variant="ghost" size="sm" onClick={() => setSplitTopicIds([])}>
                    {t('organize.clearSelection')}
                  </Button>
                ) : null}
              </div>
            </div>

            {loadingTopics ? (
              <p className="py-8 text-center text-sm text-ink-muted">
                {t('organize.loadingTopics')}
              </p>
            ) : topics.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-muted">
                {t('organize.needTwoTopics')}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {topics.map((tp) => {
                  const selected = splitTopicIds.includes(tp.id);
                  return (
                    <button
                      key={tp.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleSplitTopic(tp.id)}
                      className={cn(
                        'flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border px-3.5 py-3 text-start transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                        selected
                          ? 'border-accent bg-accent/12 text-ink'
                          : 'border-hairline bg-surface-subtle/60 text-ink-secondary hover:border-control hover:text-ink'
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors',
                            selected
                              ? 'border-accent bg-accent text-accent-fg'
                              : 'border-control bg-surface-card text-transparent'
                          )}
                        >
                          <IconCheck size={12} />
                        </span>
                        <BidiText as="span" className="truncate text-sm font-medium text-ink">
                          {tp.title}
                        </BidiText>
                      </span>
                      <Badge tone={selected ? 'accent' : 'neutral'} className="shrink-0 tabular-nums">
                        {t('common.questionsCount', { count: tp.mastery?.total ?? 0 })}
                      </Badge>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-2 border-t border-hairline pt-4">
              <label
                htmlFor="org-new-chapter-name"
                className="block text-sm font-semibold text-ink"
              >
                {t('organize.step2SplitName')}
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  id="org-new-chapter-name"
                  type="text"
                  value={newChapterName}
                  onChange={(e) => setNewChapterName(e.target.value)}
                  placeholder={t('organize.newChapterNamePlaceholder')}
                  className="h-10 min-w-[260px] flex-1 rounded-[10px] border border-control bg-surface-subtle px-3 text-sm text-ink focus:border-accent focus:outline-none"
                />
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={moveGlossary}
                    onChange={(e) => setMoveGlossary(e.target.checked)}
                    className="h-4 w-4 accent-accent"
                  />
                  <span>{t('organize.moveGlossary')}</span>
                </label>
              </div>
            </div>

            {splitTopicIds.length > 0 ? (
              <div className="flex items-center gap-2 rounded-[10px] border border-success/30 bg-success/10 px-3.5 py-2.5 text-xs text-ink">
                <IconCheckCircle size={16} className="shrink-0 text-success" />
                <span>
                  {t('organize.previewSplit', {
                    name: newChapterName.trim() || '—',
                    count: splitQuestionCount,
                  })}
                </span>
              </div>
            ) : null}

            <div className="flex justify-end border-t border-hairline pt-4">
              <Button
                variant="primary"
                size="md"
                leadingIcon={<IconSplit size={15} />}
                disabled={busy || splitTopicIds.length === 0 || !newChapterName.trim()}
                onClick={() => void handleExecuteSplit()}
              >
                {busy ? t('organize.executing') : t('organize.executeSplit')}
              </Button>
            </div>
          </div>
        </DoubleBezelPlate>
      ) : (
        /* MODE 2 & 3: MERGE CHAPTERS OR TOPICS */
        <DoubleBezelPlate padding="lg">
          {loadingTopics && mode === 'merge_topics' ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              {t('organize.loadingTopics')}
            </p>
          ) : mergeItems.length < 2 ? (
            <EmptyState
              icon={<IconMerge size={24} />}
              title={
                mode === 'merge_chapters'
                  ? t('organize.needTwoChapters')
                  : t('organize.needTwoTopics')
              }
              description={t('organize.subtitle')}
            />
          ) : (
            <div className="space-y-6 text-start">
              {/* Step 1: Clickable Target Cards */}
              <div className="space-y-2.5">
                <h2 className="text-base font-semibold text-ink">
                  {t('organize.step1PickTarget')}
                </h2>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {mergeItems.map((item) => {
                    const isTarget = item.id === targetId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={isTarget}
                        onClick={() => {
                          setTargetId(item.id);
                          setSourceIds((prev) => prev.filter((id) => id !== item.id));
                        }}
                        className={cn(
                          'flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border px-3.5 py-3 text-start transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                          isTarget
                            ? 'border-accent bg-accent/14 text-ink ring-1 ring-inset ring-accent'
                            : 'border-hairline bg-surface-subtle/60 text-ink-secondary hover:border-control hover:text-ink'
                        )}
                      >
                        <BidiText as="span" className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                          {item.title}
                        </BidiText>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {isTarget ? (
                            <Badge tone="accent">{t('organize.targetBadge')}</Badge>
                          ) : null}
                          <Badge tone="neutral" className="tabular-nums">
                            {t('common.questionsCount', { count: item.count })}
                          </Badge>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Clickable Source Cards */}
              <div className="space-y-2.5 border-t border-hairline pt-4">
                <h2 className="text-base font-semibold text-ink">
                  {t('organize.step2PickSources')}
                </h2>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {mergeSourceItems.map((item) => {
                    const selected = sourceIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleMergeSource(item.id)}
                        className={cn(
                          'flex cursor-pointer items-center justify-between gap-3 rounded-[12px] border px-3.5 py-3 text-start transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                          selected
                            ? 'border-accent bg-accent/12 text-ink'
                            : 'border-hairline bg-surface-subtle/60 text-ink-secondary hover:border-control hover:text-ink'
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              'flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors',
                              selected
                                ? 'border-accent bg-accent text-accent-fg'
                                : 'border-control bg-surface-card text-transparent'
                            )}
                          >
                            <IconCheck size={12} />
                          </span>
                          <BidiText as="span" className="truncate text-sm font-medium text-ink">
                            {item.title}
                          </BidiText>
                        </span>
                        <Badge tone={selected ? 'accent' : 'neutral'} className="shrink-0 tabular-nums">
                          {t('common.questionsCount', { count: item.count })}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Disposition */}
              <div className="space-y-2 rounded-[12px] border border-hairline bg-surface-subtle/60 p-3.5">
                <span className="block text-xs font-semibold text-ink">
                  {t('organize.afterMergeLabel')}
                </span>
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                    <input
                      type="radio"
                      name="org-merge-disposition"
                      checked={archiveSources}
                      onChange={() => setArchiveSources(true)}
                      className="accent-accent"
                    />
                    <span>{t('organize.archiveOld')}</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                    <input
                      type="radio"
                      name="org-merge-disposition"
                      checked={!archiveSources}
                      onChange={() => setArchiveSources(false)}
                      className="accent-accent"
                    />
                    <span>{t('organize.trashOld')}</span>
                  </label>
                </div>
              </div>

              {sourceIds.length > 0 && mergeTargetItem ? (
                <div className="flex items-center gap-2 rounded-[10px] border border-success/30 bg-success/10 px-3.5 py-2.5 text-xs text-ink">
                  <IconCheckCircle size={16} className="shrink-0 text-success" />
                  <span>
                    {t('organize.previewMerge', {
                      count: mergeMovingQuestions,
                      sources: sourceIds.length,
                      target: mergeTargetItem.title,
                    })}
                  </span>
                </div>
              ) : null}

              <div className="flex justify-end border-t border-hairline pt-4">
                <Button
                  variant="primary"
                  size="md"
                  leadingIcon={<IconMerge size={15} />}
                  disabled={busy || sourceIds.length === 0 || !targetId}
                  onClick={() => void handleExecuteMerge()}
                >
                  {busy ? t('organize.executing') : t('organize.executeMerge')}
                </Button>
              </div>
            </div>
          )}
        </DoubleBezelPlate>
      )}
    </div>
  );
}
