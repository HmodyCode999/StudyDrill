import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Badge,
  BidiText,
  Button,
  DoubleBezelPlate,
  IconArchive,
  IconArrowRight,
  IconCalendar,
  IconDotsMore,
  IconDragHandle,
  IconEdit,
  IconFolder,
  IconPin,
  IconPlus,
  IconTrash,
  MasteryBar,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  SubjectGlyph,
} from '@/components/primitives';
import { useI18n, type TranslationKey } from '@/engine/i18n';
import { cn, computeExamCountdown } from '@/engine/theme';
import type { ChapterWithStats, SubjectWithStats } from '@/types';

function calcPercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

const MENU_ITEM_CLASS =
  'flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-start text-sm text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink';

export interface SortableSubjectCardProps {
  subject: SubjectWithStats;
  chapters: ChapterWithStats[];
  pinned?: boolean;
  onTogglePin?: () => void;
  onOpen: () => void;
  onOpenChapter?: (chapterId: string) => void;
  onOpenStudio: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onTrash: () => void;
}

export function SortableSubjectCard({
  subject,
  chapters,
  pinned = false,
  onTogglePin,
  onOpen,
  onOpenStudio,
  onEdit,
  onArchive,
  onTrash,
}: SortableSubjectCardProps) {
  const { t } = useI18n();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: subject.id });

  const [menuOpen, setMenuOpen] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : undefined,
  };

  const pct = calcPercent(subject.mastery.mastered, subject.mastery.total);
  const countdown = computeExamCountdown(subject.exam_date);
  const isGeneral = subject.id === 'general';
  const badgeColor = isGeneral ? '#64748b' : subject.color;

  return (
    <div ref={setNodeRef} style={style}>
      <DoubleBezelPlate
        as="article"
        interactive={!isDragging}
        padding="sm"
        className={cn(
          'h-full',
          isGeneral && 'border-dashed border-control/90 bg-surface-subtle/55',
          isDragging && 'bg-surface-float ring-2 ring-accent'
        )}
      >
        <div className="flex h-full flex-col justify-between gap-3 p-1">
          {/* Card Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <button
                type="button"
                aria-label={t('library.card.dragAria', { name: subject.name })}
                title={t('library.card.dragTitle')}
                className="mt-1 inline-flex h-7 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-[7px] text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-accent"
                {...attributes}
                {...listeners}
              >
                <IconDragHandle size={15} />
              </button>

              <button
                type="button"
                onClick={onOpen}
                className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-start focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]"
                  style={{
                    backgroundColor: `${badgeColor}20`,
                    color: badgeColor,
                  }}
                >
                  <SubjectGlyph
                    icon={isGeneral ? 'inbox' : subject.icon}
                    subjectId={subject.id}
                    size={20}
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="truncate text-sm font-bold text-ink">
                      <BidiText>{subject.name}</BidiText>
                    </h3>
                    {isGeneral ? (
                      <Badge tone="neutral">{t('library.card.defaultCategoryBadge')}</Badge>
                    ) : subject.code ? (
                      <Badge tone="neutral">
                        <bdi dir="ltr">{subject.code}</bdi>
                      </Badge>
                    ) : null}
                  </div>
                  {subject.name_en ? (
                    <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                      <bdi dir="ltr">{subject.name_en}</bdi>
                    </p>
                  ) : null}
                </div>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {onTogglePin ? (
                <button
                  type="button"
                  onClick={onTogglePin}
                  aria-pressed={pinned}
                  aria-label={
                    pinned ? t('library.card.unpinSubject') : t('library.card.pinSubject')
                  }
                  title={
                    pinned ? t('library.card.unpinSubject') : t('library.card.pinSubject')
                  }
                  className={cn(
                    'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[9px] transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                    pinned
                      ? 'bg-accent/14 text-accent hover:bg-accent/20'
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
                    aria-label={t('library.card.menuAria', { name: subject.name })}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[9px] text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <IconDotsMore size={17} />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-56 p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onEdit();
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <IconEdit size={16} className="text-ink-muted" />
                    <span>{t('library.card.editDataColor')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenStudio();
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <IconPlus size={16} className="text-accent" />
                    <span>{t('library.card.addChapterStudio')}</span>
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
                    <span>{t('library.card.archiveSubject')}</span>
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
                    <span>{t('library.card.trashSubject')}</span>
                  </button>
                </PopoverContent>
              </PopoverRoot>
            </div>
          </div>

          {/* Compact Stats + Mastery Bar (icon + count instead of cluttered chapter pills) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface-subtle px-2 py-0.5 text-[11px] font-medium tabular-nums text-ink-secondary"
                  title={t('library.chapters')}
                >
                  <IconFolder size={12} className="text-ink-muted" />
                  <span>{chapters.length || subject.chapter_count}</span>
                </span>
                <span className="text-[11px] font-medium tabular-nums text-ink-secondary">
                  {subject.question_count} {t('common.questionUnit')}
                </span>
                {countdown ? (
                  <Badge tone={countdown.tone} className="tabular-nums">
                    <IconCalendar size={11} className="me-1" />
                    {t(countdown.messageKey as TranslationKey, countdown.params)}
                  </Badge>
                ) : null}
              </div>
              <span className="font-semibold tabular-nums text-ink">{pct}%</span>
            </div>
            <MasteryBar mastery={subject.mastery} barClassName="h-1.5" />
          </div>

          {/* Compact Footer Action */}
          <div className="flex items-center justify-between gap-2 border-t border-hairline pt-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              leadingIcon={<IconEdit size={13} />}
              onClick={onEdit}
            >
              {t('common.customize')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="h-7 px-2.5 text-xs"
              trailingIcon={<IconArrowRight size={13} className="rtl:-scale-x-100" />}
              onClick={onOpen}
            >
              {t('library.card.openSubject')}
            </Button>
          </div>
        </div>
      </DoubleBezelPlate>
    </div>
  );
}
