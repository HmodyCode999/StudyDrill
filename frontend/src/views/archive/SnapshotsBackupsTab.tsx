import { BrandInlineLoader } from '@/components/brand';
import {
  Badge,
  Button,
  DoubleBezelPlate,
  EmptyState,
  IconClock,
  IconDatabase,
  IconDownload,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconUndo,
  IconUpload,
} from '@/components/primitives';
import { useI18n, type TranslationKey } from '@/engine/i18n';
import { formatBytes, formatRelativeDate } from '@/engine/theme';
import type { SnapshotInfo } from '@/types';

const SNAPSHOT_REASON_KEYS: Record<string, TranslationKey> = {
  manual: 'snapshots.reasons.manual',
  manual_backup: 'snapshots.reasons.manual_backup',
  pre_split_chapter: 'snapshots.reasons.pre_split_chapter',
  pre_split_topic: 'snapshots.reasons.pre_split_topic',
  pre_merge_chapters: 'snapshots.reasons.pre_merge_chapters',
  pre_merge_topics: 'snapshots.reasons.pre_merge_topics',
  pre_sdtf_sync: 'snapshots.reasons.pre_sdtf_sync',
  pre_purge_subject: 'snapshots.reasons.pre_purge_subject',
  pre_purge_chapter: 'snapshots.reasons.pre_purge_chapter',
  pre_purge_topic: 'snapshots.reasons.pre_purge_topic',
  pre_purge_question: 'snapshots.reasons.pre_purge_question',
  pre_empty_trash: 'snapshots.reasons.pre_empty_trash',
  pre_restore: 'snapshots.reasons.pre_restore',
};

export interface SnapshotsTabProps {
  snapshots: SnapshotInfo[];
  loading: boolean;
  snapshotLabel: string;
  onSnapshotLabelChange: (val: string) => void;
  busyAction: boolean;
  onCreateSnapshot: (fmt: 'json' | 'sqlite_file') => void;
  onRefresh: () => void;
  onRequestRestore: (snap: SnapshotInfo) => void;
  onDeleteSnapshot: (snap: SnapshotInfo) => void;
}

export function SnapshotsTab({
  snapshots,
  loading,
  snapshotLabel,
  onSnapshotLabelChange,
  busyAction,
  onCreateSnapshot,
  onRefresh,
  onRequestRestore,
  onDeleteSnapshot,
}: SnapshotsTabProps) {
  const { t, locale } = useI18n();

  return (
    <div className="space-y-4">
      <DoubleBezelPlate padding="md">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[240px] flex-1 space-y-1.5 text-start">
            <label htmlFor="snap-label" className="block text-xs font-semibold text-ink">
              {t('archive.createSnapshotLabel')}
            </label>
            <input
              id="snap-label"
              type="text"
              value={snapshotLabel}
              onChange={(e) => onSnapshotLabelChange(e.target.value)}
              placeholder={t('archive.snapshotLabelPlaceholder')}
              className="h-10 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              leadingIcon={<IconPlus size={14} />}
              disabled={busyAction}
              onClick={() => onCreateSnapshot('json')}
            >
              {t('archive.createSnapshotBtn')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<IconDatabase size={14} />}
              disabled={busyAction}
              onClick={() => onCreateSnapshot('sqlite_file')}
            >
              {t('archive.createDbCopyBtn')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconRefresh size={14} />}
              disabled={loading}
              onClick={onRefresh}
            >
              {t('common.refresh')}
            </Button>
          </div>
        </div>
      </DoubleBezelPlate>

      {loading ? (
        <BrandInlineLoader size="sm" label={t('archive.snapshotsLoading')} />
      ) : snapshots.length === 0 ? (
        <EmptyState
          icon={<IconClock size={24} />}
          title={t('archive.snapshotsEmptyTitle')}
          description={t('archive.snapshotsEmptyDesc')}
        />
      ) : (
        <div className="space-y-2">
          {snapshots.map((snap) => {
            const reasonKey = SNAPSHOT_REASON_KEYS[snap.reason];
            return (
              <DoubleBezelPlate key={snap.id} padding="sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 text-start">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={snap.snapshot_format === 'json' ? 'accent' : 'success'}
                        className="text-xs"
                      >
                        {snap.snapshot_format === 'json'
                          ? t('archive.badgeQuickSnapshot')
                          : t('archive.badgeDbFile')}
                      </Badge>
                      <Badge tone="neutral">{reasonKey ? t(reasonKey) : snap.reason}</Badge>
                      <span className="truncate text-xs font-semibold text-ink">
                        {snap.label || snap.id}
                      </span>
                    </div>
                    <p className="mt-1 text-xs tabular-nums text-ink-muted">
                      {formatBytes(snap.size_bytes)} ·{' '}
                      {formatRelativeDate(snap.created_at, locale)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {snap.snapshot_format === 'json' ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={<IconUndo size={14} />}
                        onClick={() => onRequestRestore(snap)}
                      >
                        {t('archive.restoreSnapshotBtn')}
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      leadingIcon={<IconTrash size={14} />}
                      onClick={() => onDeleteSnapshot(snap)}
                    >
                      {t('common.delete')}
                    </Button>
                  </div>
                </div>
              </DoubleBezelPlate>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface BackupsTabProps {
  busyAction: boolean;
  onExportBackup: () => void;
  onPickBackupFile: () => void;
}

export function BackupsTab({
  busyAction,
  onExportBackup,
  onPickBackupFile,
}: BackupsTabProps) {
  const { t } = useI18n();

  return (
    <div className="max-w-2xl">
      <DoubleBezelPlate padding="md">
        <div className="flex flex-col justify-between gap-5 text-start">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent/14 text-accent">
                <IconDatabase size={18} />
              </span>
              <h2 className="text-base font-semibold text-ink">
                {t('archive.backupTitle')}
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-ink-secondary">
              {t('archive.backupDesc')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-hairline pt-4">
            <Button
              variant="primary"
              size="md"
              leadingIcon={<IconDownload size={15} />}
              disabled={busyAction}
              onClick={onExportBackup}
            >
              {t('archive.exportBackupBtn')}
            </Button>
            <Button
              variant="secondary"
              size="md"
              leadingIcon={<IconUpload size={15} />}
              disabled={busyAction}
              onClick={onPickBackupFile}
            >
              {t('archive.restoreBackupBtn')}
            </Button>
          </div>
        </div>
      </DoubleBezelPlate>
    </div>
  );
}
