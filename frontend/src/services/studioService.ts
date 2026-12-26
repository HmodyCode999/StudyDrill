import { bridge } from '@/engine/platform/bridgeClient';
import { copyToClipboard, openTextFile, saveTextFile } from '@/engine/platform/nativeFileIO';

export const studioService = {
  parseSdtfRemote: (text: string, chapterId?: string | null) =>
    bridge.parseSdtf(text, chapterId),

  exportSdtf: (
    scopeType: 'subject' | 'chapter' | 'topic',
    scopeId: string,
    includeIds = true,
    includeHeaders = true,
    includePrimers = true,
    includeGlossary = true
  ) =>
    bridge.exportSdtf(
      scopeType,
      scopeId,
      includeIds,
      includeHeaders,
      includePrimers,
      includeGlossary
    ),

  previewSdtfSync: (
    text: string,
    chapterId: string,
    topicId?: string | null,
    deleteMissing = false
  ) => bridge.previewSdtfSync(text, chapterId, topicId, deleteMissing),

  applySdtfSync: (
    text: string,
    chapterId: string,
    topicId?: string | null,
    deleteMissing = false,
    resetProgressOnAnswerChange = false,
    resetQuestionIds?: string[] | null
  ) =>
    bridge.applySdtfSync(
      text,
      chapterId,
      topicId,
      deleteMissing,
      resetProgressOnAnswerChange,
      resetQuestionIds
    ),

  importSdtfBundle: (
    text: string,
    targetSubjectId?: string | null,
    targetChapterId?: string | null,
    targetTopicId?: string | null,
    options?: import('@/types').SdtfImportBundleOptions | null
  ) =>
    options !== undefined
      ? bridge.importSdtfBundle(text, targetSubjectId, targetChapterId, targetTopicId, options)
      : bridge.importSdtfBundle(text, targetSubjectId, targetChapterId, targetTopicId),

  consumePendingExternalFile: () => bridge.consumePendingExternalFile(),
  openExternalSdtf: (filePath?: string | null) => bridge.openExternalSdtf(filePath),
  writeExternalSdtf: (
    filePath: string,
    content: string,
    expectedMtimeMs?: number | null,
    force = false
  ) =>
    expectedMtimeMs !== undefined || force
      ? bridge.writeExternalSdtf(filePath, content, expectedMtimeMs ?? null, force)
      : bridge.writeExternalSdtf(filePath, content),
  saveExternalSdtfAs: (content: string, defaultFilename?: string) =>
    bridge.saveExternalSdtfAs(content, defaultFilename),

  saveTextFile,
  openTextFile,
  copyToClipboard,
};
