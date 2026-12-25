import { bridge, bridgeClient } from '@/engine/platform/bridgeClient';
import { openTextFile, saveTextFile } from '@/engine/platform/nativeFileIO';
import type { EntityType, FullBackupPayload } from '@/types';

export const lifecycleService = {
  isBridgePresent: () => bridgeClient.isBridgePresent(),
  waitForBridgeReady: (timeoutMs?: number) => bridgeClient.waitForReady(timeoutMs),

  // Preferences & native window chrome
  getPreferences: () => bridge.getPreferences(),
  setPreference: (key: string, value: unknown) => bridge.setPreference(key, value),
  setNativeTheme: (theme: 'dark' | 'light' | 'paper') => bridge.setNativeTheme(theme),
  deletePreference: (key: string) => bridge.deletePreference(key),
  getFileAssociationStatus: () => bridge.getFileAssociationStatus(),
  registerFileAssociation: () => bridge.registerFileAssociation(),
  setHasUnsavedChanges: (dirty: boolean) => bridge.setUnsavedChanges(dirty),
  confirmAppClose: () => bridge.confirmAppClose(),

  // Lifecycle state transitions
  archiveEntity: (entityType: EntityType, entityId: string) =>
    bridge.archiveEntity(entityType, entityId),
  trashEntity: (entityType: EntityType, entityId: string) =>
    bridge.trashEntity(entityType, entityId),
  restoreEntity: (entityType: EntityType, entityId: string) =>
    bridge.restoreEntity(entityType, entityId),
  purgeEntity: (entityType: EntityType, entityId: string, createSnapshot = true) =>
    bridge.purgeEntity(entityType, entityId, createSnapshot),
  purgeQuestionsBulk: (questionIds: string[], createSnapshot = true) =>
    bridge.purgeQuestionsBulk(questionIds, createSnapshot),
  emptyTrash: (createSnapshot = true) => bridge.emptyTrash(createSnapshot),
  listLifecycleItems: (status: 'archived' | 'trashed' = 'trashed') =>
    bridge.listLifecycleItems(status),

  // Snapshots & Backups
  listSnapshots: (reason?: string | null, limit = 50) =>
    bridge.listSnapshots(reason, limit),
  createSnapshot: (
    reason = 'manual',
    label = '',
    fmt: 'json' | 'sqlite_file' = 'json'
  ) => bridge.createSnapshot(reason, label, fmt),
  restoreSnapshot: (snapshotId: string) => bridge.restoreSnapshot(snapshotId),
  deleteSnapshot: (snapshotId: string) => bridge.deleteSnapshot(snapshotId),
  exportFullBackup: () => bridge.exportFullBackup(),
  restoreFullBackup: (payload: FullBackupPayload) => bridge.restoreFullBackup(payload),

  // File dialogs
  saveTextFile,
  openTextFile,
};
