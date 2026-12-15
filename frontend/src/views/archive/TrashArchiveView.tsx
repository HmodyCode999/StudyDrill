import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  DialogContent,
  DialogRoot,
  IconArchive,
  IconClock,
  IconDatabase,
  IconTrash,
  IconWarning,
  Tabs,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { formatBytes, formatRelativeDate } from '@/engine/theme';
import { lifecycleService } from '@/services';
import { useCatalogStore, useUIStore, type ArchiveTab } from '@/stores';
import type { EntityType, FullBackupPayload, SnapshotInfo } from '@/types';
import {
  ENTITY_LABEL_KEYS,
  LifecycleItemsTab,
  type LifecycleRow,
} from './LifecycleItemsTab';
import { BackupsTab, SnapshotsTab } from './SnapshotsBackupsTab';

export interface TrashArchiveViewProps {
  section?: 'all' | 'archive' | 'backups';
  embedded?: boolean;
}

function defaultTabForSection(
  section: 'all' | 'archive' | 'backups',
  requested?: ArchiveTab
): ArchiveTab {
  if (section === 'backups') {
    return requested === 'snapshots' ? 'snapshots' : 'backups';
  }
  if (section === 'archive') {
    return requested === 'archived' ? 'archived' : 'trashed';
  }
  return requested ?? 'trashed';
}

export function TrashArchiveView({
  section = 'all',
  embedded = false,
}: TrashArchiveViewProps = {}) {
  const { t, locale } = useI18n();
  const route = useUIStore((s) => s.route);
  const pushToast = useUIStore((s) => s.pushToast);
  const showGlobalLoader = useUIStore((s) => s.showGlobalLoader);
  const hideGlobalLoader = useUIStore((s) => s.hideGlobalLoader);

  const archivedItems = useCatalogStore((s) => s.archivedItems);
  const trashedItems = useCatalogStore((s) => s.trashedItems);
  const restoreEntity = useCatalogStore((s) => s.restoreEntity);
  const trashEntity = useCatalogStore((s) => s.trashEntity);
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);

  const [tab, setTab] = useState<ArchiveTab>(() =>
    defaultTabForSection(section, route.archiveTab)
  );
  const [entityFilter, setEntityFilter] = useState<EntityType | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Snapshots state
  const [snapshots, setSnapshots] = useState<SnapshotInfo[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // Confirm dialogs state
  const [confirmPurge, setConfirmPurge] = useState<LifecycleRow | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [confirmRestoreSnap, setConfirmRestoreSnap] = useState<SnapshotInfo | null>(null);
  const [pendingBackupRestore, setPendingBackupRestore] = useState<{
    filename: string;
    payload: FullBackupPayload;
  } | null>(null);

  useEffect(() => {
    setTab(defaultTabForSection(section, route.archiveTab));
  }, [section, route.archiveTab]);

  const loadSnapshots = useCallback(async () => {
    setLoadingSnapshots(true);
    try {
      const list = await lifecycleService.listSnapshots(null, 50);
      setSnapshots(list);
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('archive.snapshotsLoadError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setLoadingSnapshots(false);
    }
  }, [pushToast, t]);

  useEffect(() => {
    if (tab === 'snapshots') {
      void loadSnapshots();
    }
  }, [tab, loadSnapshots]);

  const buildRows = useCallback(
    (source: typeof trashedItems): LifecycleRow[] => {
      if (!source) return [];
      return [
        ...source.subjects.map((s) => ({
          type: 'subject' as const,
          id: s.id,
          title: s.name,
          subtitle: s.code ? `${s.code} · ${s.id}` : s.id,
          timestamp: source.status === 'trashed' ? s.trashed_at : s.archived_at,
        })),
        ...source.chapters.map((c) => ({
          type: 'chapter' as const,
          id: c.id,
          title: c.name,
          subtitle: t('archive.chapterSubtitle', { subjectId: c.subject_id, id: c.id }),
          timestamp: source.status === 'trashed' ? c.trashed_at : c.archived_at,
        })),
        ...source.topics.map((topic) => ({
          type: 'topic' as const,
          id: topic.id,
          title: topic.title,
          subtitle: t('archive.topicSubtitle', {
            slug: topic.slug,
            chapterId: topic.chapter_id,
          }),
          timestamp: source.status === 'trashed' ? topic.trashed_at : topic.archived_at,
        })),
        ...source.questions.map((q) => ({
          type: 'question' as const,
          id: q.id,
          title: q.prompt,
          subtitle: `${q.qtype.toUpperCase()} · ${q.chapter_id} · ${q.id}`,
          timestamp: source.status === 'trashed' ? q.trashed_at : q.archived_at,
        })),
        ...source.glossary_terms.map((g) => ({
          type: 'glossary_term' as const,
          id: g.id,
          title: g.term,
          subtitle: g.ar || g.chapter_id,
          timestamp: source.status === 'trashed' ? g.trashed_at : g.archived_at,
        })),
      ];
    },
    [t]
  );

  const trashedRows = useMemo(() => buildRows(trashedItems), [buildRows, trashedItems]);
  const archivedRows = useMemo(() => buildRows(archivedItems), [buildRows, archivedItems]);

  const activeRows = tab === 'trashed' ? trashedRows : archivedRows;

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeRows.filter((row) => {
      if (entityFilter !== 'all' && row.type !== entityFilter) return false;
      if (!q) return true;
      return (
        row.title.toLowerCase().includes(q) ||
        row.subtitle.toLowerCase().includes(q) ||
        row.id.toLowerCase().includes(q)
      );
    });
  }, [activeRows, entityFilter, searchQuery]);

  const handleRestoreRow = async (row: LifecycleRow) => {
    const ok = await restoreEntity(row.type, row.id);
    if (ok) {
      pushToast({
        tone: 'success',
        title: t('archive.restoredEntityToast', {
          entity: t(ENTITY_LABEL_KEYS[row.type]),
          title: row.title.slice(0, 48),
        }),
      });
    }
  };

  const handleMoveArchivedToTrash = async (row: LifecycleRow) => {
    const ok = await trashEntity(row.type, row.id);
    if (ok) {
      pushToast(
        {
          tone: 'warning',
          title: t('archive.movedToTrashToast', {
            entity: t(ENTITY_LABEL_KEYS[row.type]),
          }),
          action: {
            label: t('common.undo'),
            onClick: async () => {
              await lifecycleService.archiveEntity(row.type, row.id);
              await refreshCatalog();
              pushToast({ tone: 'success', title: t('archive.returnedToArchiveToast') });
            },
          },
        },
        7000
      );
    }
  };

  const handlePurgeConfirmed = async () => {
    if (!confirmPurge) return;
    setBusyAction(true);
    try {
      const res = await lifecycleService.purgeEntity(confirmPurge.type, confirmPurge.id, true);
      await refreshCatalog();
      setConfirmPurge(null);
      pushToast({
        tone: 'info',
        title: t('archive.purgedToast'),
        description: res.snapshot_id
          ? t('archive.safetySnapshotSaved', { id: res.snapshot_id })
          : undefined,
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('archive.purgeError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleEmptyTrashConfirmed = async () => {
    setBusyAction(true);
    try {
      const res = await lifecycleService.emptyTrash(true);
      await refreshCatalog();
      setConfirmEmptyTrash(false);
      pushToast({
        tone: 'success',
        title: t('archive.emptyTrashSuccess', { count: res.total_purged }),
        description: res.snapshot_id
          ? t('archive.emptyTrashSnapshot', { id: res.snapshot_id })
          : undefined,
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('archive.emptyTrashError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateSnapshot = async (fmt: 'json' | 'sqlite_file') => {
    setBusyAction(true);
    try {
      const label =
        snapshotLabel.trim() ||
        (fmt === 'json' ? t('archive.defaultSnapshotLabel') : t('archive.defaultDbCopyLabel'));
      const created = await lifecycleService.createSnapshot(
        fmt === 'json' ? 'manual' : 'manual_backup',
        label,
        fmt
      );
      setSnapshotLabel('');
      await loadSnapshots();
      pushToast({
        tone: 'success',
        title:
          fmt === 'json'
            ? t('archive.snapshotCreated')
            : t('archive.dbCopyCreated'),
        description: `${created.id} (${formatBytes(created.size_bytes)})`,
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('archive.snapshotCreateError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestoreSnapshotConfirmed = async () => {
    if (!confirmRestoreSnap) return;
    setBusyAction(true);
    showGlobalLoader(t('archive.restoring'));
    try {
      await lifecycleService.restoreSnapshot(confirmRestoreSnap.id);
      await refreshCatalog();
      await loadSnapshots();
      setConfirmRestoreSnap(null);
      pushToast({
        tone: 'success',
        title: t('archive.snapshotRestoredTitle'),
        description: t('archive.safetyPreviousSaved'),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('archive.snapshotRestoreError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      hideGlobalLoader();
      setBusyAction(false);
    }
  };

  const handleDeleteSnapshot = async (snap: SnapshotInfo) => {
    try {
      await lifecycleService.deleteSnapshot(snap.id);
      await loadSnapshots();
      pushToast({
        tone: 'info',
        title: t('archive.snapshotDeletedToast', { id: snap.id }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('archive.snapshotDeleteError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  const handleExportBackup = async () => {
    setBusyAction(true);
    try {
      const payload = await lifecycleService.exportFullBackup();
      const stamp = new Date().toISOString().slice(0, 10);
      const saved = await lifecycleService.saveTextFile(
        JSON.stringify(payload, null, 2),
        `studydrill_backup_${stamp}.sdbackup`,
        ['StudyDrill Backup (*.sdbackup)', 'All files (*.*)']
      );
      if (saved.saved) {
        pushToast({
          tone: 'success',
          title: t('archive.exportBackupSuccess'),
          description: saved.path ?? undefined,
        });
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('archive.exportBackupError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handlePickBackupFile = async () => {
    try {
      const opened = await lifecycleService.openTextFile(
        ['StudyDrill Backup (*.sdbackup)', 'All files (*.*)'],
        '.sdbackup'
      );
      if (opened.cancelled || !opened.content) return;
      const parsed = JSON.parse(opened.content) as FullBackupPayload;
      if (!parsed || parsed.format_version !== 3 || !parsed.tables) {
        pushToast({
          tone: 'danger',
          title: t('archive.invalidBackupTitle'),
          description: t('archive.invalidBackupDesc'),
        });
        return;
      }
      setPendingBackupRestore({
        filename: opened.filename ?? 'backup.sdbackup',
        payload: parsed,
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('archive.backupReadError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  const handleConfirmBackupRestore = async () => {
    if (!pendingBackupRestore) return;
    setBusyAction(true);
    showGlobalLoader(t('archive.restoring'));
    try {
      await lifecycleService.restoreFullBackup(pendingBackupRestore.payload);
      await refreshCatalog();
      setPendingBackupRestore(null);
      pushToast({
        tone: 'success',
        title: t('archive.backupRestoredTitle'),
        description: t('archive.backupRestoredDesc'),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('archive.backupRestoreError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      hideGlobalLoader();
      setBusyAction(false);
    }
  };

  const tabItems = useMemo(() => {
    const archiveTabs = [
      {
        id: 'trashed' as const,
        label: t('archive.tabTrash', { count: trashedRows.length }),
        icon: <IconTrash size={15} />,
      },
      {
        id: 'archived' as const,
        label: t('archive.tabArchive', { count: archivedRows.length }),
        icon: <IconArchive size={15} />,
      },
    ];
    const backupTabs = [
      {
        id: 'backups' as const,
        label: t('archive.tabBackups'),
        icon: <IconDatabase size={15} />,
      },
      {
        id: 'snapshots' as const,
        label: t('archive.tabSnapshots', { count: snapshots.length }),
        icon: <IconClock size={15} />,
      },
    ];
    if (section === 'archive') return archiveTabs;
    if (section === 'backups') return backupTabs;
    return [...archiveTabs, backupTabs[1]!, backupTabs[0]!];
  }, [section, t, trashedRows.length, archivedRows.length, snapshots.length]);

  const headingTitle =
    section === 'backups' ? t('archive.tabBackups') : t('archive.title');

  return (
    <div
      className={
        embedded
          ? 'space-y-5'
          : 'mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8'
      }
    >
      {/* Header & Tabs */}
      <header className="space-y-4">
        {!embedded ? (
          <div className="text-start">
            <h1 className="text-2xl font-bold text-ink">{headingTitle}</h1>
          </div>
        ) : null}

        <Tabs
          ariaLabel={headingTitle}
          value={tab}
          onChange={setTab}
          items={tabItems}
        />
      </header>

      {/* TAB 1 & 2: Trash / Archive */}
      {tab === 'trashed' || tab === 'archived' ? (
        <LifecycleItemsTab
          mode={tab}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          entityFilter={entityFilter}
          onEntityFilterChange={setEntityFilter}
          filteredRows={filteredRows}
          totalTrashedCount={trashedRows.length}
          onOpenEmptyTrash={() => setConfirmEmptyTrash(true)}
          onRestoreRow={(row) => void handleRestoreRow(row)}
          onMoveArchivedToTrash={(row) => void handleMoveArchivedToTrash(row)}
          onRequestPurge={setConfirmPurge}
        />
      ) : null}

      {/* TAB 3: Automatic & Manual Snapshots */}
      {tab === 'snapshots' ? (
        <SnapshotsTab
          snapshots={snapshots}
          loading={loadingSnapshots}
          snapshotLabel={snapshotLabel}
          onSnapshotLabelChange={setSnapshotLabel}
          busyAction={busyAction}
          onCreateSnapshot={(fmt) => void handleCreateSnapshot(fmt)}
          onRefresh={() => void loadSnapshots()}
          onRequestRestore={setConfirmRestoreSnap}
          onDeleteSnapshot={(snap) => void handleDeleteSnapshot(snap)}
        />
      ) : null}

      {/* TAB 4: Full Portable Backup */}
      {tab === 'backups' ? (
        <BackupsTab
          busyAction={busyAction}
          onExportBackup={() => void handleExportBackup()}
          onPickBackupFile={() => void handlePickBackupFile()}
        />
      ) : null}

      {/* Confirm Permanent Purge Dialog */}
      <DialogRoot
        open={confirmPurge !== null}
        onOpenChange={(next) => {
          if (!next) setConfirmPurge(null);
        }}
      >
        <DialogContent
          title={t('archive.confirmPurgeTitle')}
          description={t('archive.confirmPurgeDesc')}
          size="sm"
        >
          {confirmPurge ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-[10px] border border-danger/30 bg-danger/10 p-3 text-xs text-ink-secondary">
                <IconWarning size={16} className="mt-0.5 shrink-0 text-danger" />
                <div>
                  {t('archive.confirmPurgeBodyBefore', {
                    entity: t(ENTITY_LABEL_KEYS[confirmPurge.type]),
                  })}{' '}
                  <strong className="text-ink">«{confirmPurge.title}»</strong>{' '}
                  {t('archive.confirmPurgeBodyAfter')}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  onClick={() => setConfirmPurge(null)}
                  disabled={busyAction}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="danger"
                  disabled={busyAction}
                  onClick={() => void handlePurgeConfirmed()}
                >
                  {busyAction ? t('common.deleting') : t('archive.permanentDelete')}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </DialogRoot>

      {/* Confirm Empty Trash Dialog */}
      <DialogRoot open={confirmEmptyTrash} onOpenChange={setConfirmEmptyTrash}>
        <DialogContent
          title={t('archive.confirmEmptyTitle')}
          description={t('archive.confirmEmptyDesc')}
          size="sm"
        >
          <div className="space-y-4">
            <p className="text-xs text-ink-secondary">
              {t('archive.confirmEmptyBodyBefore')}{' '}
              <strong className="text-ink">
                {t('common.itemsCount', { count: trashedRows.length })}
              </strong>{' '}
              {t('archive.confirmEmptyBodyAfter')}
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => setConfirmEmptyTrash(false)}
                disabled={busyAction}
              >
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={busyAction}
                onClick={() => void handleEmptyTrashConfirmed()}
              >
                {busyAction ? t('archive.emptying') : t('archive.emptyTrashBtn')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </DialogRoot>

      {/* Confirm Snapshot Restore Dialog */}
      <DialogRoot
        open={confirmRestoreSnap !== null}
        onOpenChange={(next) => {
          if (!next) setConfirmRestoreSnap(null);
        }}
      >
        <DialogContent
          title={t('archive.confirmRestoreSnapTitle')}
          description={t('archive.confirmRestoreSnapDesc')}
          size="sm"
        >
          {confirmRestoreSnap ? (
            <div className="space-y-4">
              <p className="text-xs text-ink-secondary">
                {t('archive.confirmRestoreSnapBody')}{' '}
                <span className="font-mono text-ink">{confirmRestoreSnap.id}</span> (
                {formatRelativeDate(confirmRestoreSnap.created_at, locale)})?
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  onClick={() => setConfirmRestoreSnap(null)}
                  disabled={busyAction}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="primary"
                  disabled={busyAction}
                  onClick={() => void handleRestoreSnapshotConfirmed()}
                >
                  {busyAction ? t('archive.restoring') : t('archive.confirmRestoreBtn')}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </DialogRoot>

      {/* Confirm Full Backup Restore Dialog */}
      <DialogRoot
        open={pendingBackupRestore !== null}
        onOpenChange={(next) => {
          if (!next) setPendingBackupRestore(null);
        }}
      >
        <DialogContent
          title={t('archive.confirmBackupTitle')}
          description={t('archive.confirmBackupDesc')}
          size="sm"
        >
          {pendingBackupRestore ? (
            <div className="space-y-4">
              <p className="text-xs text-ink-secondary">
                {t('archive.selectedFileLabel')}{' '}
                <strong className="font-mono text-ink">
                  {pendingBackupRestore.filename}
                </strong>
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  onClick={() => setPendingBackupRestore(null)}
                  disabled={busyAction}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="primary"
                  disabled={busyAction}
                  onClick={() => void handleConfirmBackupRestore()}
                >
                  {busyAction ? t('archive.restoring') : t('archive.restoreNowBtn')}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </DialogRoot>
    </div>
  );
}
