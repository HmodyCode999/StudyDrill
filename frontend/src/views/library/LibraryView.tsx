import { useEffect, useMemo, useState } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { SubjectEditorDialog } from '@/components/catalog';
import {
  ActionPillButton,
  Button,
  EmptyState,
  IconBooks,
  IconPlus,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { computeExamCountdown } from '@/engine/theme';
import { catalogService } from '@/services';
import { useCatalogStore, useSessionStore, useUIStore } from '@/stores';
import type { StudyAnalytics, Subject, SubjectWithStats } from '@/types';
import { LibraryHeroBanner } from './LibraryHeroBanner';
import { ProgressDetailsDialog } from './ProgressDetailsDialog';
import { SortableSubjectCard } from './SubjectBentoCard';

function calcPercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function LibraryView() {
  const { t } = useI18n();
  const subjects = useCatalogStore((s) => s.subjects);
  const chaptersBySubject = useCatalogStore((s) => s.chaptersBySubject);
  const health = useCatalogStore((s) => s.health);
  const archiveEntity = useCatalogStore((s) => s.archiveEntity);
  const trashEntity = useCatalogStore((s) => s.trashEntity);
  const restoreEntity = useCatalogStore((s) => s.restoreEntity);
  const reorderSubjects = useCatalogStore((s) => s.reorderSubjects);

  const navigate = useUIStore((s) => s.navigate);
  const pushToast = useUIStore((s) => s.pushToast);
  const pinnedSubjectIds = useUIStore((s) => s.pinnedSubjectIds);
  const togglePinSubject = useUIStore((s) => s.togglePinSubject);
  const activeDrillSession = useSessionStore((s) => s.activeDrillSession);
  const activeMockSession = useSessionStore((s) => s.activeMockSession);

  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [analytics, setAnalytics] = useState<StudyAnalytics | null>(null);
  const [progressDialogOpen, setProgressDialogOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void catalogService
      .getStudyAnalytics(5)
      .then((res) => {
        if (!cancelled) setAnalytics(res);
      })
      .catch(() => {
        // Non-blocking analytics hydration
      });
    return () => {
      cancelled = true;
    };
  }, [subjects]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const totals = useMemo(() => {
    let totalQuestions = 0;
    let totalMastered = 0;
    let totalLearning = 0;
    let totalWeak = 0;
    for (const sub of subjects) {
      totalQuestions += sub.mastery.total;
      totalMastered += sub.mastery.mastered;
      totalLearning += sub.mastery.learning;
      totalWeak += sub.mastery.weak;
    }
    return {
      questions: health?.counts.questions ?? totalQuestions,
      subjects: health?.counts.subjects ?? subjects.length,
      chapters: health?.counts.chapters ?? 0,
      topics: health?.counts.topics ?? 0,
      primers: health?.counts.primers ?? 0,
      glossary: health?.counts.glossary_terms ?? 0,
      mastered: totalMastered,
      learning: totalLearning,
      weak: totalWeak,
      masteryPct: calcPercent(totalMastered, totalQuestions),
    };
  }, [subjects, health]);

  const upcomingExams = useMemo(() => {
    return subjects
      .map((sub) => ({
        subject: sub,
        countdown: computeExamCountdown(sub.exam_date),
      }))
      .filter(
        (
          item
        ): item is {
          subject: SubjectWithStats;
          countdown: NonNullable<ReturnType<typeof computeExamCountdown>>;
        } => item.countdown !== null && item.countdown.daysRemaining >= 0
      )
      .sort((a, b) => a.countdown.daysRemaining - b.countdown.daysRemaining);
  }, [subjects]);

  const subjectIds = useMemo(() => subjects.map((s) => s.id), [subjects]);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = subjects.findIndex((s) => s.id === active.id);
    const newIndex = subjects.findIndex((s) => s.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const reordered = arrayMove(subjects, oldIndex, newIndex).map((s) => s.id);
    const ok = await reorderSubjects(reordered);
    if (ok) {
      pushToast({ tone: 'success', title: t('library.reorderSuccess') });
    } else {
      pushToast({
        tone: 'danger',
        title: t('library.reorderError'),
        description: t('library.reorderErrorDesc'),
      });
    }
  };

  const handleArchiveSubject = async (sub: SubjectWithStats) => {
    const ok = await archiveEntity('subject', sub.id);
    if (ok) {
      pushToast(
        {
          tone: 'info',
          title: t('library.archivedTitle', { name: sub.name }),
          description: t('library.archivedDesc'),
          action: {
            label: t('common.undo'),
            onClick: async () => {
              const restored = await restoreEntity('subject', sub.id);
              if (restored) {
                pushToast({
                  tone: 'success',
                  title: t('library.restoredTitle', { name: sub.name }),
                });
              }
            },
          },
        },
        7000
      );
    }
  };

  const handleTrashSubject = async (sub: SubjectWithStats) => {
    const ok = await trashEntity('subject', sub.id);
    if (ok) {
      pushToast(
        {
          tone: 'warning',
          title: t('library.trashedTitle', { name: sub.name }),
          description: t('library.trashedDesc'),
          action: {
            label: t('common.undo'),
            onClick: async () => {
              const restored = await restoreEntity('subject', sub.id);
              if (restored) {
                pushToast({
                  tone: 'success',
                  title: t('library.restoredTitle', { name: sub.name }),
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
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-4 sm:px-6 lg:px-8">
      {/* Workstation Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-start">
          <h1
            className="font-bold tracking-tight text-ink"
            style={{ fontSize: 'var(--text-display)', lineHeight: 1.15 }}
          >
            {t('library.title')}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<IconPlus size={14} />}
            onClick={() => {
              setEditingSubject(null);
              setEditorOpen(true);
            }}
          >
            {t('library.newSubjectBtn')}
          </Button>
          <ActionPillButton
            icon={<IconPlus size={15} />}
            onClick={() => navigate({ view: 'studio' })}
          >
            {t('library.studioBtn')}
          </ActionPillButton>
        </div>
      </div>

      {/* Compact Overview, Streaks & Upcoming Exams Row */}
      <LibraryHeroBanner
        totals={totals}
        analytics={analytics}
        activeDrillSession={activeDrillSession}
        activeMockSession={activeMockSession}
        upcomingExams={upcomingExams}
        firstSubjectId={subjects[0]?.id ?? null}
        onOpenDetails={() => setProgressDialogOpen(true)}
        onOpenMock={(subjectId) => navigate({ view: 'mock', subjectId })}
        onResumeDrill={(subjectId, chapterId) =>
          navigate({ view: 'session', subjectId, chapterId })
        }
        onOpenSubject={(subjectId) => navigate({ view: 'subject', subjectId })}
      />

      {/* Sortable Subjects Bento Grid */}
      <section aria-labelledby="subjects-heading" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="subjects-heading" className="text-sm font-semibold text-ink">
            {t('library.subjectsSectionTitle', { count: subjects.length })}
          </h2>
        </div>

        {subjects.length === 0 ? (
          <EmptyState
            icon={<IconBooks size={24} />}
            title={t('library.emptyTitle')}
            description={t('library.emptyDesc')}
            action={
              <ActionPillButton
                icon={<IconPlus size={15} />}
                onClick={() => navigate({ view: 'studio' })}
              >
                {t('library.emptyAction')}
              </ActionPillButton>
            }
          />
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={(event) => void handleDragEnd(event)}
          >
            <SortableContext items={subjectIds} strategy={rectSortingStrategy}>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {subjects.map((sub) => (
                  <SortableSubjectCard
                    key={sub.id}
                    subject={sub}
                    chapters={chaptersBySubject[sub.id] ?? []}
                    pinned={pinnedSubjectIds.includes(sub.id)}
                    onTogglePin={() => togglePinSubject(sub.id)}
                    onOpen={() => navigate({ view: 'subject', subjectId: sub.id })}
                    onOpenChapter={(chapterId) =>
                      navigate({
                        view: 'chapter',
                        subjectId: sub.id,
                        chapterId,
                      })
                    }
                    onOpenStudio={() => navigate({ view: 'studio', subjectId: sub.id })}
                    onEdit={() => {
                      setEditingSubject(sub);
                      setEditorOpen(true);
                    }}
                    onArchive={() => void handleArchiveSubject(sub)}
                    onTrash={() => void handleTrashSubject(sub)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </section>

      <SubjectEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        subject={editingSubject}
      />

      <ProgressDetailsDialog
        open={progressDialogOpen}
        onOpenChange={setProgressDialogOpen}
        analytics={analytics}
        subjects={subjects}
        chaptersBySubject={chaptersBySubject}
        onOpenSubject={(subjectId) => navigate({ view: 'subject', subjectId })}
        onOpenChapter={(subjectId, chapterId) =>
          navigate({ view: 'chapter', subjectId, chapterId })
        }
      />
    </div>
  );
}
