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
    targetTopicId?: string | null
  ) => bridge.importSdtfBundle(text, targetSubjectId, targetChapterId, targetTopicId),

  saveTextFile,
  openTextFile,
  copyToClipboard,
};
