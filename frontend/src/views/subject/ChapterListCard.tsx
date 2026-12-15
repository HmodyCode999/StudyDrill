import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  BidiText,
  Button,
  DoubleBezelPlate,
  IconArchive,
  IconArrowRight,
  IconDotsMore,
  IconDownload,
  IconDragHandle,
  IconEdit,
  IconPin,
  IconSplit,
  IconTrash,
  MasteryBar,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import type { ChapterWithStats } from '@/types';

const LARGE_CHAPTER_THRESHOLD = 150;

const MENU_ITEM_CLASS =
  'flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-start text-sm text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink';

function calcPercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export interface SortableChapterCardProps {
  chapter: ChapterWithStats;
  accentColor: string;
  pinned?: boolean;
  onTogglePin?: () => void;
  onOpen: () => void;
  onSplit: () => void;
  onEdit: () => void;
  onExport: () => void;
  onArchive: () => void;
  onTrash: () => void;
}

export function SortableChapterCard({
  chapter,
  pinned = false,
  onTogglePin,
  onOpen,
  onSplit,
  onEdit,
  onExport,
  onArchive,
  onTrash,
}: SortableChapterCardProps) {
  const { t } = useI18n();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: chapter.id });

  const [menuOpen, setMenuOpen] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : undefined,
  };

  const pct = calcPercent(chapter.mastery.mastered, chapter.mastery.total);
  const isLarge = chapter.mastery.total >= LARGE_CHAPTER_THRESHOLD;

  return (
    <div ref={setNodeRef} style={style}>
      <DoubleBezelPlate
        as="article"
        interactive={!isDragging}
        padding="md"
        className={cn('h-full', isDragging && 'bg-surface-float ring-2 ring-accent')}
      >
        <div className="flex h-full flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={t('subject.card.dragAria', { name: chapter.name })}
                  className="inline-flex h-8 w-7 cursor-grab touch-none items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-subtle hover:text-ink active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-accent"
                  {...attributes}
                  {...listeners}
                >
                  <IconDragHandle size={16} />
                </button>
                <span className="text-xs tabular-nums text-ink-muted">
                  {t('common.topicsCount', { count: chapter.topic_count })}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {onTogglePin ? (
                  <button
                    type="button"
                    onClick={onTogglePin}
                    aria-pressed={pinned}
                    aria-label={
                      pinned
                        ? t('subject.card.unpinChapter')
                        : t('subject.card.pinChapter')
                    }
                    title={
                      pinned
                        ? t('subject.card.unpinChapter')
                        : t('subject.card.pinChapter')
                    }
                    className={cn(
                      'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                      pinned
                        ? 'bg-accent/14 text-accent hover:bg-accent/22'
                        : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
                    )}
                  >
                    <IconPin size={15} filled={pinned} />
                  </button>
                ) : null}

                <PopoverRoot open={menuOpen} onOpenChange={setMenuOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label={t('subject.card.menuAria', { name: chapter.name })}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] text-ink-muted hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <IconDotsMore size={17} />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-56 p-1.5">
                    {onTogglePin ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onTogglePin();
                        }}
                        className={MENU_ITEM_CLASS}
                      >
                        <IconPin
                          size={16}
                          filled={pinned}
                          className={pinned ? 'text-accent' : 'text-ink-muted'}
                        />
                        <span>
                          {pinned
                            ? t('subject.card.unpinChapter')
                            : t('subject.card.pinChapter')}
                        </span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onSplit();
                      }}
                      className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-start text-sm font-medium text-accent transition-colors hover:bg-accent/10"
                    >
                      <IconSplit size={16} />
                      <span>{t('subject.card.splitWizard')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onEdit();
                      }}
                      className={MENU_ITEM_CLASS}
                    >
                      <IconEdit size={16} className="text-ink-muted" />
                      <span>{t('subject.card.editChapter')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onExport();
                      }}
                      className={MENU_ITEM_CLASS}
                    >
                      <IconDownload size={16} className="text-ink-muted" />
                      <span>{t('subject.card.exportChapter')}</span>
                    </button>
                    <div className="my-1 h-px bg-hairline" />
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onArchive();
                      }}
                      className={MENU_ITEM_CLASS}
                    >
                      <IconArchive size={16} className="text-ink-muted" />
                      <span>{t('subject.card.archiveChapter')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onTrash();
                      }}
                      className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-start text-sm text-danger transition-colors hover:bg-danger/10"
                    >
                      <IconTrash size={16} />
                      <span>{t('subject.card.trashChapter')}</span>
                    </button>
                  </PopoverContent>
                </PopoverRoot>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpen}
              className="block w-full cursor-pointer text-start focus-visible:outline-2 focus-visible:outline-accent"
            >
              <h3 className="text-base font-bold leading-snug text-ink transition-colors hover:text-accent">
                <BidiText>{chapter.name}</BidiText>
              </h3>
              {chapter.name_en ? (
                <p className="mt-1 truncate text-xs text-ink-muted">
                  <bdi dir="ltr">{chapter.name_en}</bdi>
                </p>
              ) : null}
            </button>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span className="tabular-nums">
                  {t('subject.card.masteryLine', {
                    mastered: chapter.mastery.mastered,
                    weak: chapter.mastery.weak,
                  })}
                </span>
                <span className="font-semibold tabular-nums text-ink">{pct}%</span>
              </div>
              <MasteryBar mastery={chapter.mastery} barClassName="h-1.5" />
            </div>

            <div className="flex items-center justify-between border-t border-hairline pt-3">
              <span className="text-xs font-semibold tabular-nums text-ink-secondary">
                {t('common.questionsCount', { count: chapter.mastery.total })}
              </span>
              <div className="flex items-center gap-1.5">
                {isLarge ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={<IconSplit size={13} />}
                    onClick={onSplit}
                    title={t('subject.card.largeChapterSplit', { count: chapter.mastery.total })}
                  >
                    {t('subject.card.splitShort')}
                  </Button>
                ) : null}
                <Button
                  variant="secondary"
                  size="sm"
                  trailingIcon={<IconArrowRight size={14} className="rtl:-scale-x-100" />}
                  onClick={onOpen}
                >
                  {t('common.open')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DoubleBezelPlate>
    </div>
  );
}
