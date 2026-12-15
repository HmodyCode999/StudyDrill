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
import {
  ChapterEditorDialog,
  MergeWizard,
  SplitChapterWizard,
  SubjectEditorDialog,
} from '@/components/catalog';
import {
  ActionPillButton,
  EmptyState,
  IconFolder,
  IconPlus,
  WorkstationSkeleton,
} from '@/components/primitives';
import { formatErrorWithI18n, formatSdtfDiagnostic, useI18n } from '@/engine/i18n';
import { computeExamCountdown } from '@/engine/theme';
import { studioService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { ChapterWithStats } from '@/types';
import { SortableChapterCard } from './ChapterListCard';
import { SubjectHeaderCard } from './SubjectHeaderCard';

function calcPercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export interface SubjectViewProps {
  subjectId: string | null;
}

export function SubjectView({ subjectId }: SubjectViewProps) {
  const { t } = useI18n();
  const activeSubjectDetail = useCatalogStore((s) => s.activeSubjectDetail);
  const loadSubjectDetail = useCatalogStore((s) => s.loadSubjectDetail);
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const reorderChapters = useCatalogStore((s) => s.reorderChapters);
  const archiveEntity = useCatalogStore((s) => s.archiveEntity);
  const trashEntity = useCatalogStore((s) => s.trashEntity);
  const restoreEntity = useCatalogStore((s) => s.restoreEntity);

  const navigate = useUIStore((s) => s.navigate);
  const pushToast = useUIStore((s) => s.pushToast);
  const pinnedSubjectIds = useUIStore((s) => s.pinnedSubjectIds);
  const togglePinSubject = useUIStore((s) => s.togglePinSubject);
  const pinnedChapterIds = useUIStore((s) => s.pinnedChapterIds);
  const togglePinChapter = useUIStore((s) => s.togglePinChapter);

  const [subjectEditorOpen, setSubjectEditorOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<ChapterWithStats | null>(null);
  const [splittingChapter, setSplittingChapter] = useState<ChapterWithStats | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    if (subjectId) {
      void loadSubjectDetail(subjectId);
    }
  }, [subjectId, loadSubjectDetail]);

  const chapters = activeSubjectDetail?.chapters ?? [];
  const chapterIds = useMemo(() => chapters.map((c) => c.id), [chapters]);

  if (!subjectId || !activeSubjectDetail || activeSubjectDetail.id !== subjectId) {
    return <WorkstationSkeleton />;
  }

  const subject = activeSubjectDetail;
  const countdown = computeExamCountdown(subject.exam_date);
  const subjectMasteryPct = calcPercent(subject.mastery.mastered, subject.mastery.total);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = chapters.findIndex((c) => c.id === active.id);
    const newIndex = chapters.findIndex((c) => c.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const orderedIds = arrayMove(chapters, oldIndex, newIndex).map((c) => c.id);
    const ok = await reorderChapters(subject.id, orderedIds);
    if (ok) {
      pushToast({ tone: 'success', title: t('subject.reorderSuccess') });
    } else {
      pushToast({
        tone: 'danger',
        title: t('subject.reorderError'),
        description: t('subject.reorderErrorDesc'),
      });
    }
  };

  const handleExportSubject = async () => {
    setExporting(true);
    try {
      const exported = await studioService.exportSdtf(
        'subject',
        subject.id,
        true,
        true,
        true,
        true
      );
      const saved = await studioService.saveTextFile(
        exported.text,
        `${subject.id}_package.sdtf`,
        ['SDTF Package (*.sdtf;*.txt)', 'All files (*.*)']
      );
      if (saved.saved) {
        pushToast({
          tone: 'success',
          title: t('subject.exportSubjectSuccess'),
          description: saved.path ?? `${subject.id}_package.sdtf`,
        });
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('subject.exportSubjectError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setExporting(false);
    }
  };

  const handleExportChapter = async (ch: ChapterWithStats) => {
    try {
      const exported = await studioService.exportSdtf(
        'chapter',
        ch.id,
        true,
        true,
        true,
        true
      );
      const saved = await studioService.saveTextFile(
        exported.text,
        `${subject.id}_${ch.id}.sdtf`,
        ['SDTF Package (*.sdtf;*.txt)', 'All files (*.*)']
      );
      if (saved.saved) {
        pushToast({
          tone: 'success',
          title: t('subject.exportChapterSuccess', { name: ch.name }),
          description: saved.path ?? `${subject.id}_${ch.id}.sdtf`,
        });
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('subject.exportChapterError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  const handleImportPackage = async () => {
    setImporting(true);
    try {
      const opened = await studioService.openTextFile(
        ['SDTF Files (*.sdtf;*.txt)', 'All files (*.*)'],
        '.sdtf,.txt'
      );
      if (opened.cancelled || !opened.content) return;

      const result = await studioService.importSdtfBundle(
        opened.content,
        subject.id,
        null,
        null
      );
      if (!result.ok) {
        const firstErr = result.errors[0];
        pushToast({
          tone: 'danger',
          title: t('subject.importSyntaxError'),
          description: firstErr
            ? `${t('common.lineNumber', { line: firstErr.line })}: ${formatSdtfDiagnostic(firstErr, t)}`
            : t('subject.importSyntaxFallback'),
        });
        return;
      }

      await refreshCatalog();
      await loadSubjectDetail(subject.id);
      pushToast({
        tone: 'success',
        title: t('subject.importSuccessTitle', { filename: opened.filename ?? 'SDTF' }),
        description: t('subject.importSuccessDesc', {
          chapters: result.created_chapters.length,
          topics: result.created_topics.length,
          questions: result.created_questions.length,
        }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('subject.importFailed'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setImporting(false);
    }
  };

  const handleArchiveChapter = async (ch: ChapterWithStats) => {
    const ok = await archiveEntity('chapter', ch.id);
    if (ok) {
      await loadSubjectDetail(subject.id);
      pushToast(
        {
          tone: 'info',
          title: t('subject.archivedChapter', { name: ch.name }),
          action: {
            label: t('common.undo'),
            onClick: async () => {
              const restored = await restoreEntity('chapter', ch.id);
              if (restored) {
                await loadSubjectDetail(subject.id);
                pushToast({
                  tone: 'success',
                  title: t('subject.restoredChapter', { name: ch.name }),
                });
              }
            },
          },
        },
        7000
      );
    }
  };

  const handleTrashChapter = async (ch: ChapterWithStats) => {
    const ok = await trashEntity('chapter', ch.id);
    if (ok) {
      await loadSubjectDetail(subject.id);
      pushToast(
        {
          tone: 'warning',
          title: t('subject.trashedChapter', { name: ch.name }),
          action: {
            label: t('common.undo'),
            onClick: async () => {
              const restored = await restoreEntity('chapter', ch.id);
              if (restored) {
                await loadSubjectDetail(subject.id);
                pushToast({
                  tone: 'success',
                  title: t('subject.restoredChapter', { name: ch.name }),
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
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <SubjectHeaderCard
        subject={subject}
        chaptersCount={chapters.length}
        subjectMasteryPct={subjectMasteryPct}
        countdown={countdown}
        importing={importing}
        exporting={exporting}
        pinned={pinnedSubjectIds.includes(subject.id)}
        onTogglePin={() => togglePinSubject(subject.id)}
        onEditSubject={() => setSubjectEditorOpen(true)}
        onStartReview={() =>
          navigate({
            view: 'session',
            subjectId: subject.id,
            sessionMode: 'review',
          })
        }
        onStartCram={() =>
          navigate({
            view: 'session',
            subjectId: subject.id,
            sessionMode: 'cram',
          })
        }
        onStartMock={() =>
          navigate({
            view: 'mock',
            subjectId: subject.id,
            sessionMode: 'mock',
          })
        }
        onOpenMerge={() =>
          navigate({
            view: 'organize',
            subjectId: subject.id,
            organizeMode: 'merge_chapters',
          })
        }
        onImportPackage={() => void handleImportPackage()}
        onExportSubject={() => void handleExportSubject()}
        onAddChapter={() => navigate({ view: 'studio', subjectId: subject.id })}
      />

      {/* Sortable Chapters Grid */}
      <section aria-labelledby="chapters-heading" className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="chapters-heading" className="text-base font-bold text-ink">
            {t('subject.chaptersHeading', { count: chapters.length })}
          </h2>
        </div>

        {chapters.length === 0 ? (
          <EmptyState
            icon={<IconFolder size={24} />}
            title={t('subject.emptyTitle')}
            description={t('subject.emptyDesc')}
            action={
              <ActionPillButton
                icon={<IconPlus size={15} />}
                onClick={() => navigate({ view: 'studio', subjectId: subject.id })}
              >
                {t('subject.emptyAction')}
              </ActionPillButton>
            }
          />
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={(event) => void handleDragEnd(event)}
          >
            <SortableContext items={chapterIds} strategy={rectSortingStrategy}>
              <div
                className={
                  chapters.length === 1
                    ? 'grid max-w-2xl grid-cols-1 gap-4'
                    : chapters.length === 2
                      ? 'grid grid-cols-1 gap-4 md:grid-cols-2'
                      : 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3'
                }
              >
                {chapters.map((ch) => (
                  <SortableChapterCard
                    key={ch.id}
                    chapter={ch}
                    accentColor={subject.color}
                    pinned={pinnedChapterIds.includes(ch.id)}
                    onTogglePin={() => togglePinChapter(ch.id, subject.id)}
                    onOpen={() =>
                      navigate({
                        view: 'chapter',
                        subjectId: subject.id,
                        chapterId: ch.id,
                      })
                    }
                    onSplit={() => setSplittingChapter(ch)}
                    onEdit={() => setEditingChapter(ch)}
                    onExport={() => void handleExportChapter(ch)}
                    onArchive={() => void handleArchiveChapter(ch)}
                    onTrash={() => void handleTrashChapter(ch)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </section>

      {/* Dialogs & Wizards */}
      <SubjectEditorDialog
        open={subjectEditorOpen}
        onOpenChange={setSubjectEditorOpen}
        subject={subject}
        onSaved={() => void loadSubjectDetail(subject.id)}
      />

      <ChapterEditorDialog
        open={editingChapter !== null}
        onOpenChange={(next) => {
          if (!next) setEditingChapter(null);
        }}
        chapter={editingChapter}
      />

      <SplitChapterWizard
        open={splittingChapter !== null}
        onOpenChange={(next) => {
          if (!next) setSplittingChapter(null);
        }}
        chapter={splittingChapter}
      />

      <MergeWizard
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        mode="chapters"
        subjectId={subject.id}
        chapters={chapters}
      />
    </div>
  );
}
