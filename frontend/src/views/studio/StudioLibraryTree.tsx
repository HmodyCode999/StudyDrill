import { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  BidiText,
  IconCaretDown,
  IconDragHandle,
  IconFolder,
  IconLayers,
  SubjectGlyph,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import type { ChapterWithStats, SubjectWithStats } from '@/types';

export interface StudioLibraryTreeProps {
  subjects: SubjectWithStats[];
  chaptersBySubject: Record<string, ChapterWithStats[]>;
  selectedSubjectId: string;
  selectedChapterId: string;
  onSelectRoot: () => void;
  onSelectSubject: (subjectId: string) => void;
  onSelectChapter: (subjectId: string, chapterId: string) => void;
  onMoveChapter: (chapter: ChapterWithStats, targetSubject: SubjectWithStats) => Promise<void>;
}

function DraggableChapterRow({
  chapter,
  subjectId,
  isSelected,
  onSelect,
}: {
  chapter: ChapterWithStats;
  subjectId: string;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `studio-ch:${chapter.id}`,
    data: { chapter, sourceSubjectId: subjectId },
  });

  return (
    <li
      ref={setNodeRef}
      className={cn(
        'group flex items-center gap-1 rounded-[7px] px-1.5 py-1 text-xs transition-colors',
        isSelected
          ? 'bg-accent/14 font-semibold text-ink'
          : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink',
        isDragging && 'opacity-40'
      )}
    >
      <button
        type="button"
        {...listeners}
        {...attributes}
        aria-label={chapter.name}
        className="flex h-5 w-4 shrink-0 cursor-grab items-center justify-center rounded text-ink-muted opacity-55 transition-opacity hover:text-ink active:cursor-grabbing group-hover:opacity-100"
      >
        <IconDragHandle size={12} />
      </button>

      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 text-start"
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <IconFolder
            size={12}
            className={isSelected ? 'shrink-0 text-accent' : 'shrink-0 text-ink-muted'}
          />
          <BidiText as="span" className="min-w-0 flex-1 truncate">
            {chapter.name}
          </BidiText>
        </span>
        <span className="shrink-0 font-mono text-[10px] tabular-nums text-ink-muted">
          {chapter.mastery?.total ?? 0}
        </span>
      </button>
    </li>
  );
}

function DroppableSubjectFolder({
  subject,
  chapters,
  isOpen,
  isSelected,
  selectedChapterId,
  onToggleOpen,
  onSelectSubject,
  onSelectChapter,
}: {
  subject: SubjectWithStats;
  chapters: ChapterWithStats[];
  isOpen: boolean;
  isSelected: boolean;
  selectedChapterId: string;
  onToggleOpen: () => void;
  onSelectSubject: () => void;
  onSelectChapter: (chapterId: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `studio-sub:${subject.id}`,
    data: { subject },
  });

  return (
    <div
      ref={setNodeRef}
      data-testid={`studio-tree-subject-${subject.id}`}
      className={cn(
        'space-y-0.5 rounded-[9px] p-0.5 transition-colors',
        isOver && 'bg-accent/14 ring-2 ring-accent/60'
      )}
    >
      <div
        className={cn(
          'flex items-center gap-1 rounded-[8px] pe-1 transition-colors',
          isSelected
            ? 'bg-accent/14 text-ink'
            : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
        )}
      >
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          className="flex h-7 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-ink-muted hover:text-ink"
        >
          <IconCaretDown
            size={11}
            className={cn(
              'transition-transform duration-150',
              !isOpen && 'rotate-90 rtl:-rotate-90'
            )}
          />
        </button>

        <button
          type="button"
          onClick={onSelectSubject}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-1 text-start text-xs font-semibold"
        >
          <span
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px]"
            style={{
              backgroundColor: `${subject.color}1F`,
              color: subject.color,
            }}
          >
            <SubjectGlyph icon={subject.icon} subjectId={subject.id} size={11} />
          </span>
          <BidiText as="span" className="min-w-0 flex-1 truncate text-ink">
            {subject.name}
          </BidiText>
          <span className="shrink-0 font-mono text-[10px] tabular-nums text-ink-muted">
            {chapters.length}
          </span>
        </button>
      </div>

      {isOpen && chapters.length > 0 ? (
        <ul className="ms-3 space-y-0.5 border-s border-hairline ps-1.5">
          {chapters.map((ch) => (
            <DraggableChapterRow
              key={ch.id}
              chapter={ch}
              subjectId={subject.id}
              isSelected={selectedChapterId === ch.id}
              onSelect={() => onSelectChapter(ch.id)}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function StudioLibraryTree({
  subjects,
  chaptersBySubject,
  selectedSubjectId,
  selectedChapterId,
  onSelectRoot,
  onSelectSubject,
  onSelectChapter,
  onMoveChapter,
}: StudioLibraryTreeProps) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const sub of subjects) {
      init[sub.id] = sub.id === selectedSubjectId || sub.id === 'general';
    }
    return init;
  });
  const [draggingChapter, setDraggingChapter] = useState<ChapterWithStats | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const ch = event.active.data.current?.chapter as ChapterWithStats | undefined;
    setDraggingChapter(ch ?? null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingChapter(null);
    const { active, over } = event;
    if (!over) return;
    const chapter = active.data.current?.chapter as ChapterWithStats | undefined;
    const sourceSubjectId = active.data.current?.sourceSubjectId as string | undefined;
    const targetSubject = over.data.current?.subject as SubjectWithStats | undefined;
    if (!chapter || !targetSubject || sourceSubjectId === targetSubject.id) return;
    setExpanded((prev) => ({ ...prev, [targetSubject.id]: true }));
    void onMoveChapter(chapter, targetSubject);
  };

  return (
    <aside
      data-testid="studio-library-tree"
      className="flex w-60 shrink-0 flex-col overflow-hidden rounded-[12px] border border-hairline bg-surface-card/80"
    >
      <div className="shrink-0 border-b border-hairline px-3 py-2 text-start">
        <div className="text-xs font-semibold text-ink">{t('studio.view.treeTitle')}</div>
        <p className="mt-0.5 text-[10px] leading-snug text-ink-muted">
          {t('studio.view.treeDragHint')}
        </p>
      </div>

      <div className="sd-scroll-quiet min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        <button
          type="button"
          onClick={onSelectRoot}
          className={cn(
            'flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2 py-1.5 text-start text-xs font-medium transition-colors',
            !selectedSubjectId && !selectedChapterId
              ? 'bg-accent/14 text-accent'
              : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
          )}
        >
          <IconLayers size={13} className="shrink-0" />
          <span className="truncate">{t('studio.view.treeRootItem')}</span>
        </button>

        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="space-y-0.5 pt-1">
            {subjects.map((sub) => {
              const chapters = chaptersBySubject[sub.id] ?? [];
              const isOpen = Boolean(expanded[sub.id]) || selectedSubjectId === sub.id;
              return (
                <DroppableSubjectFolder
                  key={sub.id}
                  subject={sub}
                  chapters={chapters}
                  isOpen={isOpen}
                  isSelected={selectedSubjectId === sub.id && !selectedChapterId}
                  selectedChapterId={selectedChapterId}
                  onToggleOpen={() =>
                    setExpanded((prev) => ({ ...prev, [sub.id]: !isOpen }))
                  }
                  onSelectSubject={() => onSelectSubject(sub.id)}
                  onSelectChapter={(chId) => onSelectChapter(sub.id, chId)}
                />
              );
            })}
          </div>

          <DragOverlay>
            {draggingChapter ? (
              <div className="flex items-center gap-1.5 rounded-[8px] border border-accent bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-ink shadow-lg">
                <IconFolder size={13} className="text-accent" />
                <span className="max-w-[180px] truncate">{draggingChapter.name}</span>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>
    </aside>
  );
}
