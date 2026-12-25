import type {
  ApiEnvelope,
  ApiErrorPayload,
  BridgeErrorCode,
  FileAssociationStatus,
  PyWebViewBridgeApi,
  SyncStatus,
} from '@/types';

const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_READY_TIMEOUT_MS = 15_000;

export class BridgeError extends Error {
  public readonly code: BridgeErrorCode | string;
  public readonly details?: unknown;
  public readonly method: string;
  public readonly messageKey?: string;
  public readonly params?: Record<string, string | number>;

  constructor(
    code: BridgeErrorCode | string,
    message: string,
    method: string,
    details?: unknown,
    messageKey?: string,
    params?: Record<string, string | number>
  ) {
    super(message);
    this.name = 'BridgeError';
    this.code = code;
    this.method = method;
    this.details = details;
    this.messageKey = messageKey;
    this.params = params;
  }
}

export interface BridgeSyncSnapshot {
  status: SyncStatus;
  pendingCount: number;
  lastReconciledAt: number | null;
  lastError: ApiErrorPayload | null;
  lastMethod: string | null;
}

type SyncListener = (snapshot: BridgeSyncSnapshot) => void;

type BridgeMethodName = keyof PyWebViewBridgeApi;
type BridgeMethodArgs<M extends BridgeMethodName> = Parameters<PyWebViewBridgeApi[M]>;
type BridgeMethodUnwrappedReturn<M extends BridgeMethodName> =
  Awaited<ReturnType<PyWebViewBridgeApi[M]>> extends ApiEnvelope<infer T> ? T : never;

function isApiEnvelope(value: unknown): value is ApiEnvelope<unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.ok === 'boolean' && 'data' in record && 'error' in record;
}

/**
 * PyWebView initializes `window.pywebview = { api: {} }` before asynchronously
 * binding Python BridgeAPI methods and dispatching `pywebviewready`. Verify that
 * core RPC methods (`ping`) are actually attached before treating the bridge as ready.
 */
function isRealBridgeApiReady(api: unknown): api is PyWebViewBridgeApi {
  if (typeof api !== 'object' || api === null) return false;
  return typeof (api as Partial<PyWebViewBridgeApi>).ping === 'function';
}

export class BridgeClient {
  private customTransport: PyWebViewBridgeApi | null = null;
  private readyPromise: Promise<PyWebViewBridgeApi> | null = null;
  private pendingCount = 0;
  private status: SyncStatus = 'idle';
  private lastReconciledAt: number | null = null;
  private lastError: ApiErrorPayload | null = null;
  private lastMethod: string | null = null;
  private readonly listeners = new Set<SyncListener>();
  private readonly defaultTimeoutMs: number;
  private readonly readyTimeoutMs: number;

  constructor(options?: { timeoutMs?: number; readyTimeoutMs?: number }) {
    this.defaultTimeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.readyTimeoutMs = options?.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
  }

  /** Inject a deterministic transport (primarily for Vitest tests). */
  public setTransport(transport: PyWebViewBridgeApi | null): void {
    this.customTransport = transport;
    this.readyPromise = null;
  }

  public getSyncSnapshot(): BridgeSyncSnapshot {
    return {
      status: this.status,
      pendingCount: this.pendingCount,
      lastReconciledAt: this.lastReconciledAt,
      lastError: this.lastError,
      lastMethod: this.lastMethod,
    };
  }

  public subscribeSync(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.getSyncSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public isBridgePresent(): boolean {
    if (this.customTransport) return true;
    return typeof window !== 'undefined' && isRealBridgeApiReady(window.pywebview?.api);
  }

  public hasMethod(method: keyof PyWebViewBridgeApi): boolean {
    const api =
      this.customTransport ??
      (typeof window !== 'undefined' ? window.pywebview?.api : undefined);
    return Boolean(api && typeof api[method] === 'function');
  }

  public waitForReady(timeoutMs = this.readyTimeoutMs): Promise<PyWebViewBridgeApi> {
    if (this.customTransport) {
      return Promise.resolve(this.customTransport);
    }
    if (typeof window !== 'undefined' && isRealBridgeApiReady(window.pywebview?.api)) {
      return Promise.resolve(window.pywebview.api);
    }
    if (this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = new Promise<PyWebViewBridgeApi>((resolve, reject) => {
      if (typeof window === 'undefined') {
        this.readyPromise = null;
        reject(
          new BridgeError(
            'BRIDGE_UNAVAILABLE',
            'PyWebView bridge is not available outside a browser/WebView context.',
            'waitForReady',
            undefined,
            'bridge.unavailable'
          )
        );
        return;
      }

      let settled = false;
      const cleanup = () => {
        window.removeEventListener('pywebviewready', onReady);
        window.clearInterval(pollTimer);
        window.clearTimeout(timeoutTimer);
      };

      const succeed = (api: PyWebViewBridgeApi) => {
        if (settled) return;
        settled = true;
        cleanup();
        this.readyPromise = null;
        resolve(api);
      };

      const fail = () => {
        if (settled) return;
        settled = true;
        cleanup();
        this.readyPromise = null;
        reject(
          new BridgeError(
            'BRIDGE_UNAVAILABLE',
            'Could not connect to desktop engine (PyWebView Bridge). Ensure the app is launched via app.py.',
            'waitForReady',
            undefined,
            'bridge.unavailable'
          )
        );
      };

      const onReady = () => {
        if (isRealBridgeApiReady(window.pywebview?.api)) {
          succeed(window.pywebview.api);
        }
      };

      window.addEventListener('pywebviewready', onReady);

      const pollTimer = window.setInterval(() => {
        if (isRealBridgeApiReady(window.pywebview?.api)) {
          succeed(window.pywebview.api);
        }
      }, 40);

      const timeoutTimer = window.setTimeout(fail, timeoutMs);
    });

    return this.readyPromise;
  }

  public async invoke<M extends BridgeMethodName>(
    method: M,
    args: BridgeMethodArgs<M>,
    options?: { timeoutMs?: number }
  ): Promise<BridgeMethodUnwrappedReturn<M>> {
    const timeoutMs = options?.timeoutMs ?? this.defaultTimeoutMs;
    this.pendingCount += 1;
    this.status = 'pending';
    this.lastMethod = String(method);
    this.emitSync();

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const api = await this.waitForReady();
      const fn = api[method] as
        | ((...callArgs: unknown[]) => Promise<ApiEnvelope<BridgeMethodUnwrappedReturn<M>>>)
        | undefined;
      if (typeof fn !== 'function') {
        throw new BridgeError(
          'BRIDGE_UNAVAILABLE',
          `Bridge method '${String(method)}' is not exposed by backend.`,
          String(method),
          undefined,
          'bridge.methodMissing',
          { method: String(method) }
        );
      }

      const rawResult = await Promise.race([
        Promise.resolve(fn.apply(api, args as unknown[])),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(
              new BridgeError(
                'TIMEOUT',
                `Local backend timed out after ${timeoutMs}ms for '${String(method)}'.`,
                String(method),
                undefined,
                'bridge.timeout',
                { timeoutMs, method: String(method) }
              )
            );
          }, timeoutMs);
        }),
      ]);

      if (!isApiEnvelope(rawResult)) {
        throw new BridgeError(
          'INVALID_RESPONSE',
          `Malformed bridge response envelope for '${String(method)}'.`,
          String(method),
          rawResult,
          'bridge.invalidResponse',
          { method: String(method) }
        );
      }

      if (!rawResult.ok) {
        const errPayload = rawResult.error ?? {
          code: 'INTERNAL_ERROR',
          message: `Backend error while invoking '${String(method)}'.`,
        };
        throw new BridgeError(
          errPayload.code,
          errPayload.message,
          String(method),
          errPayload.details
        );
      }

      this.pendingCount = Math.max(0, this.pendingCount - 1);
      this.lastReconciledAt = Date.now();
      this.lastError = null;
      this.status = this.pendingCount > 0 ? 'pending' : 'reconciled';
      this.emitSync();

      return rawResult.data as BridgeMethodUnwrappedReturn<M>;
    } catch (err) {
      this.pendingCount = Math.max(0, this.pendingCount - 1);
      const bridgeErr =
        err instanceof BridgeError
          ? err
          : new BridgeError(
              'INTERNAL_ERROR',
              err instanceof Error ? err.message : String(err),
              String(method)
            );
      this.lastError = {
        code: bridgeErr.code,
        message: bridgeErr.message,
        details: bridgeErr.details,
      };
      this.status = 'error';
      this.emitSync();
      throw bridgeErr;
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
    }
  }

  private emitSync(): void {
    const snap = this.getSyncSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}

export const bridgeClient = new BridgeClient();

/**
 * Ergonomic typed proxy calling every RPC endpoint exposed in `backend/bridge_api.py`.
 * Intended exclusively for `services/` and `engine/platform/`.
 */
export const bridge = {
  // System & Preferences
  ping: () => bridgeClient.invoke('ping', []),
  getPreferences: () => bridgeClient.invoke('get_preferences', []),
  setPreference: (key: string, value: unknown) =>
    bridgeClient.invoke('set_preference', [key, value]),
  setNativeTheme: (theme: 'dark' | 'light' | 'paper') =>
    bridgeClient.hasMethod('set_native_theme')
      ? bridgeClient.invoke('set_native_theme', [theme])
      : Promise.resolve({ theme, applied: false }),
  deletePreference: (key: string) => bridgeClient.invoke('delete_preference', [key]),

  // Catalog
  listSubjects: (...args: BridgeMethodArgs<'list_subjects'>) =>
    bridgeClient.invoke('list_subjects', args),
  getSubject: (subjectId: string) => bridgeClient.invoke('get_subject', [subjectId]),
  createSubject: (...args: BridgeMethodArgs<'create_subject'>) =>
    bridgeClient.invoke('create_subject', args),
  updateSubject: (...args: BridgeMethodArgs<'update_subject'>) =>
    bridgeClient.invoke('update_subject', args),

  listChapters: (...args: BridgeMethodArgs<'list_chapters'>) =>
    bridgeClient.invoke('list_chapters', args),
  getChapter: (chapterId: string) => bridgeClient.invoke('get_chapter', [chapterId]),
  createChapter: (...args: BridgeMethodArgs<'create_chapter'>) =>
    bridgeClient.invoke('create_chapter', args),
  updateChapter: (...args: BridgeMethodArgs<'update_chapter'>) =>
    bridgeClient.invoke('update_chapter', args),

  listTopics: (...args: BridgeMethodArgs<'list_topics'>) =>
    bridgeClient.invoke('list_topics', args),
  createTopic: (...args: BridgeMethodArgs<'create_topic'>) =>
    bridgeClient.invoke('create_topic', args),
  updateTopic: (...args: BridgeMethodArgs<'update_topic'>) =>
    bridgeClient.invoke('update_topic', args),
  getTopicPrimer: (topicId: string) => bridgeClient.invoke('get_topic_primer', [topicId]),
  upsertTopicPrimer: (...args: BridgeMethodArgs<'upsert_topic_primer'>) =>
    bridgeClient.invoke('upsert_topic_primer', args),

  // Questions
  listQuestions: (...args: BridgeMethodArgs<'list_questions'>) =>
    bridgeClient.invoke('list_questions', args),
  getQuestion: (questionId: string) => bridgeClient.invoke('get_question', [questionId]),
  createQuestion: (...args: BridgeMethodArgs<'create_question'>) =>
    bridgeClient.invoke('create_question', args),
  updateQuestion: (...args: BridgeMethodArgs<'update_question'>) =>
    bridgeClient.invoke('update_question', args),
  setQuestionFlags: (...args: BridgeMethodArgs<'set_question_flags'>) =>
    bridgeClient.invoke('set_question_flags', args),
  findDuplicateQuestions: (...args: BridgeMethodArgs<'find_duplicate_questions'>) =>
    bridgeClient.invoke('find_duplicate_questions', args),

  // Glossary
  listGlossary: (...args: BridgeMethodArgs<'list_glossary'>) =>
    bridgeClient.invoke('list_glossary', args),
  upsertGlossaryTerm: (...args: BridgeMethodArgs<'upsert_glossary_term'>) =>
    bridgeClient.invoke('upsert_glossary_term', args),
  deleteGlossaryTerm: (termId: string) => bridgeClient.invoke('delete_glossary_term', [termId]),

  // Progress, Sessions & Mock Exams
  recordAttempt: (...args: BridgeMethodArgs<'record_attempt'>) =>
    bridgeClient.invoke('record_attempt', args),
  resetProgress: (questionIds: string[]) => bridgeClient.invoke('reset_progress', [questionIds]),
  getMasterySummary: (...args: BridgeMethodArgs<'get_mastery_summary'>) =>
    bridgeClient.invoke('get_mastery_summary', args),
  getStudyAnalytics: (...args: BridgeMethodArgs<'get_study_analytics'>) =>
    bridgeClient.invoke('get_study_analytics', args),
  recordSessionStreak: (endingStreak: number, scopeKey?: string | null) =>
    bridgeClient.hasMethod('record_session_streak')
      ? bridgeClient.invoke('record_session_streak', [endingStreak, scopeKey ?? null])
      : Promise.resolve({
          last_streak: endingStreak,
          best_streak: endingStreak,
          best_tier: 0,
          tier_counts: { '10': 0, '15': 0, '20': 0 },
        }),
  getProgressMap: (...args: BridgeMethodArgs<'get_progress_map'>) =>
    bridgeClient.invoke('get_progress_map', args),
  getChapterStats: (chapterId: string) => bridgeClient.invoke('get_chapter_stats', [chapterId]),

  getActiveSession: (...args: BridgeMethodArgs<'get_active_session'>) =>
    bridgeClient.invoke('get_active_session', args),
  saveActiveSession: (...args: BridgeMethodArgs<'save_active_session'>) =>
    bridgeClient.invoke('save_active_session', args),
  clearActiveSession: (...args: BridgeMethodArgs<'clear_active_session'>) =>
    bridgeClient.invoke('clear_active_session', args),

  saveMockExam: (...args: BridgeMethodArgs<'save_mock_exam'>) =>
    bridgeClient.invoke('save_mock_exam', args),
  listMockExams: (...args: BridgeMethodArgs<'list_mock_exams'>) =>
    bridgeClient.invoke('list_mock_exams', args),
  getMockExam: (examId: string) => bridgeClient.invoke('get_mock_exam', [examId]),
  deleteMockExam: (examId: string) => bridgeClient.invoke('delete_mock_exam', [examId]),

  // SDTF
  parseSdtf: (...args: BridgeMethodArgs<'parse_sdtf'>) =>
    bridgeClient.invoke('parse_sdtf', args),
  exportSdtf: (...args: BridgeMethodArgs<'export_sdtf'>) =>
    bridgeClient.invoke('export_sdtf', args),
  previewSdtfSync: (...args: BridgeMethodArgs<'preview_sdtf_sync'>) =>
    bridgeClient.invoke('preview_sdtf_sync', args),
  applySdtfSync: (...args: BridgeMethodArgs<'apply_sdtf_sync'>) =>
    bridgeClient.invoke('apply_sdtf_sync', args),
  importSdtfBundle: (...args: BridgeMethodArgs<'import_sdtf_bundle'>) =>
    bridgeClient.invoke('import_sdtf_bundle', args),

  // AI.md & Prompt Builder
  getAiGuide: () => bridgeClient.invoke('get_ai_guide', []),
  getAppHelpDoc: () => bridgeClient.invoke('get_app_help_doc', []),
  buildAiPrompt: (...args: BridgeMethodArgs<'build_ai_prompt'>) =>
    bridgeClient.invoke('build_ai_prompt', args),

  // Structural Ops & Lifecycle
  reorderEntities: (...args: BridgeMethodArgs<'reorder_entities'>) =>
    bridgeClient.invoke('reorder_entities', args),
  splitChapter: (...args: BridgeMethodArgs<'split_chapter'>) =>
    bridgeClient.invoke('split_chapter', args),
  splitTopic: (...args: BridgeMethodArgs<'split_topic'>) =>
    bridgeClient.invoke('split_topic', args),
  mergeChapters: (...args: BridgeMethodArgs<'merge_chapters'>) =>
    bridgeClient.invoke('merge_chapters', args),
  mergeTopics: (...args: BridgeMethodArgs<'merge_topics'>) =>
    bridgeClient.invoke('merge_topics', args),
  moveChapter: (...args: BridgeMethodArgs<'move_chapter'>) =>
    bridgeClient.invoke('move_chapter', args),
  bulkMoveQuestions: (...args: BridgeMethodArgs<'bulk_move_questions'>) =>
    bridgeClient.invoke('bulk_move_questions', args),
  archiveEntity: (...args: BridgeMethodArgs<'archive_entity'>) =>
    bridgeClient.invoke('archive_entity', args),
  trashEntity: (...args: BridgeMethodArgs<'trash_entity'>) =>
    bridgeClient.invoke('trash_entity', args),
  restoreEntity: (...args: BridgeMethodArgs<'restore_entity'>) =>
    bridgeClient.invoke('restore_entity', args),
  bulkSetQuestionsStatus: (...args: BridgeMethodArgs<'bulk_set_questions_status'>) =>
    bridgeClient.invoke('bulk_set_questions_status', args),
  purgeEntity: (...args: BridgeMethodArgs<'purge_entity'>) =>
    bridgeClient.invoke('purge_entity', args),
  purgeQuestionsBulk: (...args: BridgeMethodArgs<'purge_questions_bulk'>) =>
    bridgeClient.invoke('purge_questions_bulk', args),
  emptyTrash: (...args: BridgeMethodArgs<'empty_trash'>) =>
    bridgeClient.invoke('empty_trash', args),
  listLifecycleItems: (...args: BridgeMethodArgs<'list_lifecycle_items'>) =>
    bridgeClient.invoke('list_lifecycle_items', args),

  // Snapshots & Backups
  listSnapshots: (...args: BridgeMethodArgs<'list_snapshots'>) =>
    bridgeClient.invoke('list_snapshots', args),
  createSnapshot: (...args: BridgeMethodArgs<'create_snapshot'>) =>
    bridgeClient.invoke('create_snapshot', args),
  restoreSnapshot: (snapshotId: string) =>
    bridgeClient.invoke('restore_snapshot', [snapshotId]),
  deleteSnapshot: (snapshotId: string) =>
    bridgeClient.invoke('delete_snapshot', [snapshotId]),
  exportFullBackup: () => bridgeClient.invoke('export_full_backup', []),
  restoreFullBackup: (...args: BridgeMethodArgs<'restore_full_backup'>) =>
    bridgeClient.invoke('restore_full_backup', args),

  // Native File Dialogs (Windows / PyWebView)
  saveTextDialog: (...args: BridgeMethodArgs<'save_text_dialog'>) =>
    bridgeClient.invoke('save_text_dialog', args, { timeoutMs: 120_000 }),
  openTextDialog: (...args: BridgeMethodArgs<'open_text_dialog'>) =>
    bridgeClient.invoke('open_text_dialog', args, { timeoutMs: 120_000 }),

  // External .sdtf Documents & OS File Association
  consumePendingExternalFile: () =>
    bridgeClient.hasMethod('consume_pending_external_file')
      ? bridgeClient.invoke('consume_pending_external_file', [])
      : Promise.resolve({ file: null }),
  openExternalSdtf: (...args: BridgeMethodArgs<'open_external_sdtf'>) =>
    bridgeClient.invoke('open_external_sdtf', args, { timeoutMs: 120_000 }),
  writeExternalSdtf: (...args: BridgeMethodArgs<'write_external_sdtf'>) =>
    bridgeClient.invoke('write_external_sdtf', args),
  saveExternalSdtfAs: (...args: BridgeMethodArgs<'save_external_sdtf_as'>) =>
    bridgeClient.invoke('save_external_sdtf_as', args, { timeoutMs: 120_000 }),
  getFileAssociationStatus: (): Promise<FileAssociationStatus> =>
    bridgeClient.hasMethod('get_file_association_status')
      ? bridgeClient.invoke('get_file_association_status', [])
      : Promise.resolve({ supported: false, registered: false }),
  registerFileAssociation: (): Promise<FileAssociationStatus> =>
    bridgeClient.hasMethod('register_file_association')
      ? bridgeClient.invoke('register_file_association', [])
      : Promise.resolve({ supported: false, registered: false }),
  setUnsavedChanges: (dirty: boolean): Promise<{ dirty: boolean }> =>
    bridgeClient.hasMethod('set_unsaved_changes')
      ? bridgeClient.invoke('set_unsaved_changes', [dirty])
      : Promise.resolve({ dirty }),
  confirmAppClose: (): Promise<{ closing: boolean }> =>
    bridgeClient.hasMethod('confirm_app_close')
      ? bridgeClient.invoke('confirm_app_close', [])
      : Promise.resolve({ closing: false }),
};
