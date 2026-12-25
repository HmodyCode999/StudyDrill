import { useEffect, useMemo, useState } from 'react';
import type { DragEndEvent } from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import {
  ChapterGlossaryTab,
  ChapterStudyGuideTab,
  QuestionBankExplorer,
} from '@/components/chapter';
import {
  BidiText,
  Button,
  IconFileCode,
  IconPin,
  SegmentedControl,
  Tabs,
  WorkstationSkeleton,
  type TabItem,
} from '@/components/primitives';
import {
  getQuestionMasteryStatus,
  isObjectiveQuestion,
  pickPreExamQuestions,
  pickWeightedQuestions,
  shuffleArray,
} from '@/engine/drill';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { extractStudyGuides } from '@/engine/studyGuide';
import { useDrillLauncher } from '@/hooks';
import { catalogService } from '@/services';
import { useCatalogStore, useSessionStore, useUIStore } from '@/stores';
import type { Question, TopicWithDetails } from '@/types';
import { ChapterDrillTab, type PoolTypeFilter } from './ChapterDrillTab';

type ChapterTab = 'drill' | 'study_guide' | 'bank';
type GuideSubTab = 'guide' | 'glossary';

export interface ChapterViewProps {
  chapterId: string | null;
  initialTopicId?: string | null;
}

export function ChapterView({ chapterId, initialTopicId = null }: ChapterViewProps) {
  const { t } = useI18n();
  const activeChapterDetail = useCatalogStore((s) => s.activeChapterDetail);
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);
  const reorderTopics = useCatalogStore((s) => s.reorderTopics);
  const trashEntity = useCatalogStore((s) => s.trashEntity);
  const restoreEntity = useCatalogStore((s) => s.restoreEntity);

  const activeDrillSession = useSessionStore((s) => s.activeDrillSession);
  const launchDrill = useDrillLauncher();

  const navigate = useUIStore((s) => s.navigate);
  const pushToast = useUIStore((s) => s.pushToast);
  const pinnedChapterIds = useUIStore((s) => s.pinnedChapterIds);
  const togglePinChapter = useUIStore((s) => s.togglePinChapter);

  const [activeTab, setActiveTab] = useState<ChapterTab>('drill');
  const [guideSubTab, setGuideSubTab] = useState<GuideSubTab>('guide');
  const [flaggedCount, setFlaggedCount] = useState(0);

  const [sessionSize, setSessionSize] = useState<number>(20);
  const [typeFilter, setTypeFilter] = useState<PoolTypeFilter>('all');
  const [launching, setLaunching] = useState(false);

  const refreshFlaggedCount = (cid: string) => {
    void catalogService
      .listQuestions({ chapter_id: cid, status: 'active', include_progress: false })
      .then((list) => {
        setFlaggedCount(list.filter((q) => q.is_flagged).length);
      })
      .catch(() => {
        setFlaggedCount(0);
      });
  };

  useEffect(() => {
    setActiveTab('drill');
    setGuideSubTab('guide');
    if (chapterId) {
      void loadChapterDetail(chapterId);
      refreshFlaggedCount(chapterId);
    }
  }, [chapterId, initialTopicId, loadChapterDetail]);

  const topics = activeChapterDetail?.topics ?? [];
  const topicIds = useMemo(() => topics.map((topic) => topic.id), [topics]);

  if (!chapterId || !activeChapterDetail || activeChapterDetail.id !== chapterId) {
    return <WorkstationSkeleton />;
  }

  const chapter = activeChapterDetail;
  const hasResumeForChapter =
    activeDrillSession !== null && activeDrillSession.chapter_id === chapter.id;

  const studyGuidesCount = extractStudyGuides(chapter.meta).length;

  // Streamlined 3-tab chapter workflow: Drill | Study Guide & Terms | Question Bank (with Flagged red dot)
  const tabItems: readonly TabItem<ChapterTab>[] = [
    { id: 'drill', label: t('chapter.tabDrill') },
    { id: 'study_guide', label: t('chapter.tabStudyGuide') },
    {
      id: 'bank',
      label: t('chapter.tabBank', { count: chapter.mastery.total }),
      alertCount: flaggedCount,
    },
  ];

  const filterByType = (list: Question[]): Question[] => {
    if (typeFilter === 'obj') return list.filter((q) => isObjectiveQuestion(q.qtype));
    if (typeFilter === 'flash') return list.filter((q) => q.qtype === 'flash');
    return list;
  };

  const handleLaunchChapterDrill = async (mode: 'smart' | 'weak' | 'cram') => {
    setLaunching(true);
    try {
      const raw = await catalogService.listQuestions({
        chapter_id: chapter.id,
        status: 'active',
        include_progress: true,
      });
      const pool = filterByType(raw);
      let picked: string[] = [];
      let title = chapter.name;

      if (mode === 'weak') {
        const weak = pool.filter((q) => getQuestionMasteryStatus(q.progress) === 'weak');
        picked = shuffleArray(weak.map((q) => q.id)).slice(
          0,
          sessionSize === 0 ? weak.length : sessionSize
        );
        title = t('chapter.drillTitleWeak', { name: chapter.name });
      } else if (mode === 'cram') {
        picked = pickPreExamQuestions(pool, sessionSize, true);
        title = t('chapter.drillTitleCram', { name: chapter.name });
      } else {
        picked = pickWeightedQuestions(pool, sessionSize);
        title = t('chapter.drillTitleSmart', { name: chapter.name });
      }

      if (picked.length === 0) {
        pushToast({
          tone: 'info',
          title:
            mode === 'weak'
              ? t('chapter.noWeakQuestions')
              : t('chapter.noFilteredQuestions'),
        });
        return;
      }

      await launchDrill({
        title,
        subjectId: chapter.subject_id,
        chapterId: chapter.id,
        mode: `chapter_${mode}`,
        questionIds: picked,
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.launchDrillError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setLaunching(false);
    }
  };

  const handleLaunchTopicDrill = async (topic: TopicWithDetails) => {
    setLaunching(true);
    try {
      const raw = await catalogService.listQuestions({
        chapter_id: chapter.id,
        topic_id: topic.id,
        status: 'active',
        include_progress: true,
      });
      const pool = filterByType(raw);
      const picked = pickWeightedQuestions(pool, sessionSize);
      if (picked.length === 0) {
        pushToast({ tone: 'info', title: t('chapter.noTopicQuestions') });
        return;
      }
      await launchDrill({
        title: topic.title,
        subjectId: chapter.subject_id,
        chapterId: chapter.id,
        mode: 'topic',
        modeArg: topic.id,
        questionIds: picked,
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.launchTopicError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setLaunching(false);
    }
  };

  const handleTopicDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = topics.findIndex((topic) => topic.id === active.id);
    const newIndex = topics.findIndex((topic) => topic.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const orderedIds = arrayMove(topics, oldIndex, newIndex).map((topic) => topic.id);
    const ok = await reorderTopics(chapter.id, orderedIds);
    if (ok) {
      pushToast({ tone: 'success', title: t('chapter.reorderTopicsSuccess') });
    } else {
      pushToast({ tone: 'danger', title: t('chapter.reorderTopicsError') });
    }
  };

  const handleTrashTopic = async (topic: TopicWithDetails) => {
    const ok = await trashEntity('topic', topic.id);
    if (ok) {
      await loadChapterDetail(chapter.id);
      pushToast(
        {
          tone: 'warning',
          title: t('chapter.trashedTopic', { name: topic.title }),
          action: {
            label: t('common.undo'),
            onClick: async () => {
              const restored = await restoreEntity('topic', topic.id);
              if (restored) {
                await loadChapterDetail(chapter.id);
                pushToast({
                  tone: 'success',
                  title: t('chapter.restoredTopic', { name: topic.title }),
                });
              }
            },
          },
        },
        7000
      );
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 lg:px-8">
      {/* Chapter Header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 text-start">
          <h1 className="text-2xl font-bold text-ink">
            <BidiText>{chapter.name}</BidiText>
          </h1>
          {chapter.name_en ? (
            <p className="mt-0.5 text-sm text-ink-muted">
              <bdi dir="ltr">{chapter.name_en}</bdi>
            </p>
          ) : null}
          <p className="mt-1.5 text-xs tabular-nums text-ink-secondary">
            {t('common.questionsCount', { count: chapter.mastery.total })}
            {' · '}
            {t('common.topicsCount', { count: topics.length })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={pinnedChapterIds.includes(chapter.id) ? 'secondary' : 'ghost'}
            size="sm"
            leadingIcon={
              <IconPin
                size={15}
                filled={pinnedChapterIds.includes(chapter.id)}
                className={pinnedChapterIds.includes(chapter.id) ? 'text-accent' : undefined}
              />
            }
            aria-pressed={pinnedChapterIds.includes(chapter.id)}
            onClick={() => togglePinChapter(chapter.id, chapter.subject_id)}
          >
            {pinnedChapterIds.includes(chapter.id)
              ? t('chapter.pinnedInSidebar')
              : t('chapter.pinToSidebar')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<IconFileCode size={15} />}
            onClick={() =>
              navigate({
                view: 'organize',
                subjectId: chapter.subject_id,
                chapterId: chapter.id,
              })
            }
          >
            {t('chapter.openInStudio')}
          </Button>
        </div>
      </header>

      <Tabs
        items={tabItems}
        value={activeTab}
        onChange={setActiveTab}
        ariaLabel={t('chapter.tabsAria')}
      />

      {/* TAB 1: Smart Drill & Sortable Topics + Primers */}
      {activeTab === 'drill' ? (
        <ChapterDrillTab
          chapter={chapter}
          topics={topics}
          topicIds={topicIds}
          activeDrillSession={activeDrillSession}
          hasResumeForChapter={hasResumeForChapter}
          sessionSize={sessionSize}
          onSessionSizeChange={setSessionSize}
          typeFilter={typeFilter}
          onTypeFilterChange={setTypeFilter}
          launching={launching}
          onResumeSession={() =>
            navigate({
              view: 'session',
              subjectId: chapter.subject_id,
              chapterId: chapter.id,
            })
          }
          onLaunchChapterDrill={(mode) => void handleLaunchChapterDrill(mode)}
          onLaunchTopicDrill={(topic) => void handleLaunchTopicDrill(topic)}
          onEditTopicSdtf={(topicId) =>
            navigate({
              view: 'organize',
              subjectId: chapter.subject_id,
              chapterId: chapter.id,
              topicId: topicId ?? null,
            })
          }
          onTrashTopic={(topic) => void handleTrashTopic(topic)}
          onTopicDragEnd={(event) => void handleTopicDragEnd(event)}
        />
      ) : null}

      {/* TAB 2: Study Guide + Glossary Terms Combined */}
      {activeTab === 'study_guide' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl
              ariaLabel={t('chapter.tabStudyGuide')}
              value={guideSubTab}
              onChange={setGuideSubTab}
              options={[
                {
                  value: 'guide',
                  label: t('chapter.tabStudyGuideSub', { count: studyGuidesCount }),
                },
                {
                  value: 'glossary',
                  label: t('chapter.tabGlossary', { count: chapter.glossary_count }),
                },
              ]}
            />
          </div>

          {guideSubTab === 'guide' ? (
            <ChapterStudyGuideTab
              chapter={chapter}
              onOpenStudio={() =>
                navigate({
                  view: 'organize',
                  subjectId: chapter.subject_id,
                  chapterId: chapter.id,
                })
              }
            />
          ) : (
            <ChapterGlossaryTab chapter={chapter} />
          )}
        </div>
      ) : null}

      {/* TAB 3: Question Bank Explorer (with Mastery/Type strip & Flagged Alerts) */}
      {activeTab === 'bank' ? (
        <QuestionBankExplorer
          chapter={chapter}
          onMutated={() => {
            void loadChapterDetail(chapter.id);
            refreshFlaggedCount(chapter.id);
          }}
        />
      ) : null}
    </div>
  );
}
