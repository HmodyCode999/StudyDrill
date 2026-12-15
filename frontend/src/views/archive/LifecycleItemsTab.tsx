import {
  Badge,
  Button,
  DoubleBezelPlate,
  EmptyState,
  IconArchive,
  IconSearch,
  IconTrash,
  IconUndo,
} from '@/components/primitives';
import { useI18n, type TranslationKey } from '@/engine/i18n';
import { cn, formatRelativeDate } from '@/engine/theme';
import type { EntityType } from '@/types';

export const ENTITY_LABEL_KEYS: Record<EntityType, TranslationKey> = {
  subject: 'entities.subject',
  chapter: 'entities.chapter',
  topic: 'entities.topic',
  question: 'entities.question',
  glossary_term: 'entities.glossary_term',
};

export interface LifecycleRow {
  type: EntityType;
  id: string;
  title: string;
  subtitle: string;
  timestamp: string | null;
}

export interface LifecycleItemsTabProps {
  mode: 'trashed' | 'archived';
  searchQuery: string;
  onSearchChange: (q: string) => void;
  entityFilter: EntityType | 'all';
  onEntityFilterChange: (ft: EntityType | 'all') => void;
  filteredRows: LifecycleRow[];
  totalTrashedCount: number;
  onOpenEmptyTrash: () => void;
  onRestoreRow: (row: LifecycleRow) => void;
  onMoveArchivedToTrash: (row: LifecycleRow) => void;
  onRequestPurge: (row: LifecycleRow) => void;
}

export function LifecycleItemsTab({
  mode,
  searchQuery,
  onSearchChange,
  entityFilter,
  onEntityFilterChange,
  filteredRows,
  totalTrashedCount,
  onOpenEmptyTrash,
  onRestoreRow,
  onMoveArchivedToTrash,
  onRequestPurge,
}: LifecycleItemsTabProps) {
  const { t, locale } = useI18n();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px]">
            <IconSearch
              size={15}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('archive.searchPlaceholder')}
              className="h-9 w-full rounded-[10px] border border-control bg-surface-card ps-9 pe-3 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1">
            {(['all', 'subject', 'chapter', 'topic', 'question', 'glossary_term'] as const).map(
              (ft) => (
                <button
                  key={ft}
                  type="button"
                  onClick={() => onEntityFilterChange(ft)}
                  className={cn(
                    'cursor-pointer rounded-full border px-2.5 py-1 text-xs transition-colors',
                    entityFilter === ft
                      ? 'border-accent bg-accent/14 font-semibold text-accent'
                      : 'border-hairline bg-surface-subtle text-ink-secondary hover:text-ink'
                  )}
                >
                  {ft === 'all' ? t('common.all') : t(ENTITY_LABEL_KEYS[ft])}
                </button>
              )
            )}
          </div>
        </div>

        {mode === 'trashed' && totalTrashedCount > 0 ? (
          <Button
            variant="danger"
            size="sm"
            leadingIcon={<IconTrash size={14} />}
            onClick={onOpenEmptyTrash}
          >
            {t('archive.emptyTrashBtn')}
          </Button>
        ) : null}
      </div>

      {filteredRows.length === 0 ? (
        <EmptyState
          icon={mode === 'trashed' ? <IconTrash size={24} /> : <IconArchive size={24} />}
          title={
            mode === 'trashed'
              ? t('archive.emptyTrashTitle')
              : t('archive.emptyArchiveTitle')
          }
          description={
            mode === 'trashed'
              ? t('archive.emptyTrashDesc')
              : t('archive.emptyArchiveDesc')
          }
        />
      ) : (
        <div className="space-y-2">
          {filteredRows.map((row) => (
            <DoubleBezelPlate key={`${row.type}-${row.id}`} padding="sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 text-start">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral">{t(ENTITY_LABEL_KEYS[row.type])}</Badge>
                    <p className="truncate text-sm font-medium text-ink">{row.title}</p>
                  </div>
                  <p className="mt-1 font-mono text-xs text-ink-muted">
                    {row.subtitle}
                    {row.timestamp ? ` · ${formatRelativeDate(row.timestamp, locale)}` : ''}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<IconUndo size={14} />}
                    onClick={() => onRestoreRow(row)}
                  >
                    {t('archive.restoreToActive')}
                  </Button>

                  {mode === 'archived' ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      leadingIcon={<IconTrash size={14} />}
                      onClick={() => onMoveArchivedToTrash(row)}
                    >
                      {t('archive.moveToTrash')}
                    </Button>
                  ) : (
                    <Button
                      variant="danger"
                      size="sm"
                      leadingIcon={<IconTrash size={14} />}
                      onClick={() => onRequestPurge(row)}
                    >
                      {t('archive.permanentDelete')}
                    </Button>
                  )}
                </div>
              </div>
            </DoubleBezelPlate>
          ))}
        </div>
      )}
    </div>
  );
}
