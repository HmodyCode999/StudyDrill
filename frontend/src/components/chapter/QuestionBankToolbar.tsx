import {
  Badge,
  Button,
  DialogContent,
  DialogRoot,
  DoubleBezelPlate,
  IconFlag,
  IconFolder,
  IconPlay,
  IconSearch,
  IconStar,
  IconTrash,
  IconUndo,
  SegmentedControl,
  Select,
} from '@/components/primitives';
import { MASTERY_LABEL_KEYS, QUESTION_TYPE_LABEL_KEYS } from '@/engine/drill';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import type { Chapter, ChapterDetail, MasteryStatus, QuestionType, Topic } from '@/types';

export interface QuestionBankToolbarProps {
  chapter: ChapterDetail;
  chapters: Chapter[];
  subjectNameMap: Map<string, string>;
  scope: 'chapter' | 'all';
  onScopeChange: (scope: 'chapter' | 'all') => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: MasteryStatus | 'all';
  onStatusFilterChange: (st: MasteryStatus | 'all') => void;
  qtypeFilter: QuestionType | 'all';
  onQtypeFilterChange: (qt: QuestionType | 'all') => void;
  topicFilter: string;
  onTopicFilterChange: (topicId: string) => void;
  starredOnly: boolean;
  onToggleStarredOnly: () => void;
  flaggedOnly: boolean;
  onToggleFlaggedOnly: () => void;
  filteredCount: number;
  totalCount: number;
  allFilteredSelected: boolean;
  onToggleSelectAllFiltered: () => void;
  selectedCount: number;
  onClearSelection: () => void;
  busyBulk: boolean;
  onBulkDrill: () => void;
  onOpenMove: () => void;
  onBulkResetProgress: () => void;
  onBulkTrash: () => void;
  moveOpen: boolean;
  onMoveOpenChange: (open: boolean) => void;
  moveTargetChapterId: string;
  onMoveTargetChapterIdChange: (id: string) => void;
  moveTargetTopics: Topic[];
  moveTargetTopicId: string;
  onMoveTargetTopicIdChange: (id: string) => void;
  onConfirmMove: () => void;
}

export function QuestionBankToolbar({
  chapter,
  chapters,
  subjectNameMap,
  scope,
  onScopeChange,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  qtypeFilter,
  onQtypeFilterChange,
  topicFilter,
  onTopicFilterChange,
  starredOnly,
  onToggleStarredOnly,
  flaggedOnly,
  onToggleFlaggedOnly,
  filteredCount,
  totalCount,
  allFilteredSelected,
  onToggleSelectAllFiltered,
  selectedCount,
  onClearSelection,
  busyBulk,
  onBulkDrill,
  onOpenMove,
  onBulkResetProgress,
  onBulkTrash,
  moveOpen,
  onMoveOpenChange,
  moveTargetChapterId,
  onMoveTargetChapterIdChange,
  moveTargetTopics,
  moveTargetTopicId,
  onMoveTargetTopicIdChange,
  onConfirmMove,
}: QuestionBankToolbarProps) {
  const { t } = useI18n();

  return (
    <>
      <DoubleBezelPlate padding="sm">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[240px] flex-1">
              <IconSearch
                size={15}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t('chapter.bank.searchPlaceholder')}
                aria-label={t('chapter.bank.searchAria')}
                className="h-10 w-full rounded-[10px] border border-control bg-surface-subtle ps-9 pe-3 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            {/* Scope switcher: This chapter vs Global bank */}
            <SegmentedControl
              ariaLabel={t('chapter.bank.searchAria')}
              value={scope}
              onChange={onScopeChange}
              options={[
                { value: 'chapter', label: t('chapter.bank.scopeChapter') },
                { value: 'all', label: t('chapter.bank.scopeAll') },
              ]}
            />

            <Select
              ariaLabel={t('chapter.bank.typeFilterAria')}
              value={qtypeFilter}
              onChange={(val) => onQtypeFilterChange(val as QuestionType | 'all')}
              className="min-w-[140px] bg-surface-subtle"
              options={[
                { value: 'all', label: t('chapter.bank.allTypes') },
                ...(Object.keys(QUESTION_TYPE_LABEL_KEYS) as QuestionType[]).map((qt) => ({
                  value: qt,
                  label: t(QUESTION_TYPE_LABEL_KEYS[qt]),
                })),
              ]}
            />

            {scope === 'chapter' && chapter.topics.length > 0 ? (
              <Select
                ariaLabel={t('chapter.bank.topicFilterAria')}
                value={topicFilter}
                onChange={onTopicFilterChange}
                className="min-w-[160px] max-w-[210px] bg-surface-subtle"
                options={[
                  { value: 'all', label: t('chapter.bank.allTopics') },
                  ...chapter.topics.map((topic) => ({
                    value: topic.id,
                    label: topic.title,
                  })),
                  { value: '__none', label: t('common.noTopic') },
                ]}
              />
            ) : null}
          </div>

          {/* Mastery status & flag pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'new', 'learning', 'weak', 'mastered'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onStatusFilterChange(st)}
                  className={cn(
                    'h-8 cursor-pointer rounded-full border px-3 text-xs font-semibold transition-colors',
                    statusFilter === st
                      ? 'border-accent bg-accent/14 text-ink ring-1 ring-inset ring-accent'
                      : 'border-control bg-surface-subtle text-ink-secondary hover:text-ink'
                  )}
                >
                  {st === 'all' ? t('chapter.bank.allStatuses') : t(MASTERY_LABEL_KEYS[st])}
                </button>
              ))}

              <span className="mx-1 h-4 w-px bg-hairline" />

              <button
                type="button"
                aria-pressed={starredOnly}
                onClick={onToggleStarredOnly}
                className={cn(
                  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors',
                  starredOnly
                    ? 'border-warning bg-warning/16 text-ink'
                    : 'border-control bg-surface-subtle text-ink-secondary hover:text-ink'
                )}
              >
                <IconStar size={13} filled={starredOnly} />
                <span>{t('chapter.bank.starredOnly')}</span>
              </button>

              <button
                type="button"
                aria-pressed={flaggedOnly}
                onClick={onToggleFlaggedOnly}
                className={cn(
                  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors',
                  flaggedOnly
                    ? 'border-danger bg-danger/14 text-ink'
                    : 'border-control bg-surface-subtle text-ink-secondary hover:text-ink'
                )}
              >
                <IconFlag size={13} filled={flaggedOnly} />
                <span>{t('chapter.bank.flaggedOnly')}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs tabular-nums text-ink-muted">
              <span>
                {t('chapter.bank.filteredCount', {
                  filtered: filteredCount,
                  total: totalCount,
                })}
              </span>
              {filteredCount > 0 ? (
                <button
                  type="button"
                  onClick={onToggleSelectAllFiltered}
                  className="cursor-pointer text-xs font-semibold text-accent hover:underline"
                >
                  {allFilteredSelected
                    ? t('chapter.bank.deselectAll')
                    : t('chapter.bank.selectResults')}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </DoubleBezelPlate>

      {/* Bulk Action Bar */}
      {selectedCount > 0 ? (
        <div
          role="region"
          aria-label={t('chapter.bank.bulkRegionAria')}
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-accent/40 bg-accent/10 px-4 py-2.5"
        >
          <div className="flex items-center gap-2">
            <Badge tone="accent" className="font-mono">
              {t('chapter.bank.selectedBadge', { count: selectedCount })}
            </Badge>
            <button
              type="button"
              onClick={onClearSelection}
              className="cursor-pointer text-xs text-ink-secondary hover:text-ink"
            >
              {t('chapter.bank.clearSelection')}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              leadingIcon={<IconPlay size={14} />}
              disabled={busyBulk}
              onClick={onBulkDrill}
            >
              {t('chapter.bank.drillSelected')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<IconFolder size={14} />}
              disabled={busyBulk}
              onClick={onOpenMove}
            >
              {t('chapter.bank.moveBtn')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<IconUndo size={14} />}
              disabled={busyBulk}
              onClick={onBulkResetProgress}
            >
              {t('chapter.bank.resetProgressBtn')}
            </Button>
            <Button
              variant="danger"
              size="sm"
              leadingIcon={<IconTrash size={14} />}
              disabled={busyBulk}
              onClick={onBulkTrash}
            >
              {t('common.delete')}
            </Button>
          </div>
        </div>
      ) : null}

      {/* Bulk Move Dialog */}
      <DialogRoot open={moveOpen} onOpenChange={onMoveOpenChange}>
        <DialogContent
          title={t('chapter.bank.moveDialogTitle', { count: selectedCount })}
          description={t('chapter.bank.moveDialogDesc')}
          size="md"
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="bulk-move-ch" className="block text-xs font-medium text-ink">
                {t('chapter.bank.targetChapterLabel')}
              </label>
              <Select
                id="bulk-move-ch"
                value={moveTargetChapterId}
                onChange={onMoveTargetChapterIdChange}
                className="w-full bg-surface-subtle"
                options={chapters.map((ch) => ({
                  value: ch.id,
                  label: ch.name,
                  description: subjectNameMap.get(ch.subject_id) ?? ch.subject_id,
                }))}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="bulk-move-topic"
                className="block text-xs font-medium text-ink-secondary"
              >
                {t('chapter.bank.targetTopicLabel')}
              </label>
              <Select
                id="bulk-move-topic"
                value={moveTargetTopicId}
                onChange={onMoveTargetTopicIdChange}
                className="w-full bg-surface-subtle"
                options={[
                  { value: '', label: t('common.noSpecificTopic') },
                  ...moveTargetTopics.map((topic) => ({
                    value: topic.id,
                    label: topic.title,
                  })),
                ]}
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
              <Button variant="ghost" onClick={() => onMoveOpenChange(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                disabled={busyBulk || !moveTargetChapterId}
                onClick={onConfirmMove}
              >
                {busyBulk ? t('chapter.bank.moving') : t('chapter.bank.confirmMove')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </DialogRoot>
    </>
  );
}
