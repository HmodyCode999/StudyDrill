import type {
  CatalogCounts,
  Chapter,
  ChapterCreatePayload,
  ChapterDetail,
  ChapterUpdatePayload,
  ChapterWithStats,
  EmptyTrashResult,
  EntityStatus,
  EntityType,
  FullBackupPayload,
  GlossaryTerm,
  GlossaryTermUpsertPayload,
  LifecycleItems,
  MasterySummary,
  MergeChaptersResult,
  MergeTopicsResult,
  OpenTextDialogResult,
  PurgeResult,
  ReorderResult,
  ReorderableEntityType,
  SaveTextDialogResult,
  SnapshotInfo,
  SplitChapterPayload,
  SplitChapterResult,
  SplitTopicPayload,
  Subject,
  SubjectCreatePayload,
  SubjectDetail,
  SubjectUpdatePayload,
  SubjectWithStats,
  Topic,
  TopicCreatePayload,
  TopicPrimer,
  TopicPrimerPayload,
  TopicUpdatePayload,
  TopicWithDetails,
} from './catalog';
import type {
  ActiveSession,
  ActiveSessionSavePayload,
  ChapterStats,
  MockExam,
  MockExamSavePayload,
  Question,
  QuestionCreatePayload,
  QuestionListFilters,
  QuestionProgress,
  QuestionUpdatePayload,
  SessionType,
} from './question';
import type {
  AiGuideData,
  ExternalSdtfFile,
  ExternalSdtfOpenResult,
  ExternalSdtfSaveAsResult,
  ExternalSdtfWriteResult,
  FileAssociationStatus,
  PromptBuildOptions,
  PromptBuildResult,
  PromptMode,
  SdtfExportResult,
  SdtfImportBundleOptions,
  SdtfImportResult,
  SdtfParseResult,
  SdtfSyncResult,
} from './sdtf';

export type SyncStatus = 'idle' | 'pending' | 'reconciled' | 'error';

export type BridgeErrorCode =
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'DATABASE_ERROR'
  | 'INTERNAL_ERROR'
  | 'TIMEOUT'
  | 'BRIDGE_UNAVAILABLE'
  | 'NO_WINDOW'
  | 'INVALID_RESPONSE';

export interface ApiErrorPayload {
  code: BridgeErrorCode | string;
  message: string;
  details?: unknown;
}

export interface ApiSuccessEnvelope<T> {
  ok: true;
  data: T;
  error: null;
}

export interface ApiFailureEnvelope {
  ok: false;
  data: null;
  error: ApiErrorPayload;
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiFailureEnvelope;

export interface PingData {
  status: 'ok';
  app_version: string;
  db_path: string;
  journal_mode: string;
  counts: CatalogCounts;
}

export type PreferencesMap = Record<string, unknown>;

export interface StudyAnalytics {
  daily_goal: number;
  daily_streak: number;
  best_daily_streak: number;
  best_session_streak?: number;
  last_session_streak?: number;
  best_session_streak_tier?: number;
  session_streak_tiers?: { '10': number; '15': number; '20': number };
  today_answered: number;
  active_days_total: number;
  total_answered_all_time: number;
  answered_7d: number;
  recent_7d_accuracy: number | null;
  spaced_reviews: number;
  long_term_retained: number;
  short_term_only: number;
  retention_rate: number | null;
  mock_count: number;
  mock_avg_score: number | null;
  retained_by_subject: Record<string, number>;
  mock_by_subject: Record<string, { count: number; avg_score: number | null }>;
}

export interface PyWebViewBridgeApi {
  // System Health & Preferences
  ping(): Promise<ApiEnvelope<PingData>>;
  get_preferences(): Promise<ApiEnvelope<PreferencesMap>>;
  set_preference(
    key: string,
    value: unknown
  ): Promise<ApiEnvelope<{ key: string; value: unknown }>>;
  set_native_theme(
    theme: 'dark' | 'light' | 'paper'
  ): Promise<ApiEnvelope<{ theme: string; applied: boolean }>>;
  delete_preference(key: string): Promise<ApiEnvelope<{ deleted: boolean }>>;

  // Catalog
  list_subjects(
    status?: EntityStatus | null,
    include_stats?: boolean
  ): Promise<ApiEnvelope<SubjectWithStats[]>>;
  get_subject(subject_id: string): Promise<ApiEnvelope<SubjectDetail>>;
  create_subject(payload: SubjectCreatePayload): Promise<ApiEnvelope<Subject>>;
  update_subject(
    subject_id: string,
    payload: SubjectUpdatePayload
  ): Promise<ApiEnvelope<Subject>>;

  list_chapters(
    subject_id?: string | null,
    status?: EntityStatus | null,
    include_stats?: boolean
  ): Promise<ApiEnvelope<ChapterWithStats[]>>;
  get_chapter(chapter_id: string): Promise<ApiEnvelope<ChapterDetail>>;
  create_chapter(payload: ChapterCreatePayload): Promise<ApiEnvelope<Chapter>>;
  update_chapter(
    chapter_id: string,
    payload: ChapterUpdatePayload
  ): Promise<ApiEnvelope<Chapter>>;

  list_topics(
    chapter_id: string,
    status?: EntityStatus | null,
    include_primers?: boolean
  ): Promise<ApiEnvelope<TopicWithDetails[]>>;
  create_topic(payload: TopicCreatePayload): Promise<ApiEnvelope<Topic>>;
  update_topic(
    topic_id: string,
    payload: TopicUpdatePayload
  ): Promise<ApiEnvelope<Topic>>;
  get_topic_primer(topic_id: string): Promise<ApiEnvelope<TopicPrimer | null>>;
  upsert_topic_primer(
    topic_id: string,
    payload: TopicPrimerPayload
  ): Promise<ApiEnvelope<TopicPrimer>>;

  // Questions
  list_questions(filters?: QuestionListFilters | null): Promise<ApiEnvelope<Question[]>>;
  get_question(question_id: string): Promise<ApiEnvelope<Question>>;
  create_question(payload: QuestionCreatePayload): Promise<ApiEnvelope<Question>>;
  update_question(
    question_id: string,
    payload: QuestionUpdatePayload
  ): Promise<ApiEnvelope<Question>>;
  set_question_flags(
    question_id: string,
    is_starred?: boolean | null,
    is_flagged?: boolean | null
  ): Promise<ApiEnvelope<Question>>;
  find_duplicate_questions(
    qtype: string,
    prompt: string,
    chapter_id?: string | null,
    exclude_question_id?: string | null
  ): Promise<ApiEnvelope<Question[]>>;

  // Glossary
  list_glossary(
    chapter_id?: string | null,
    subject_id?: string | null,
    topic_id?: string | null,
    search_query?: string | null,
    combined?: boolean
  ): Promise<ApiEnvelope<GlossaryTerm[]>>;
  upsert_glossary_term(
    payload: GlossaryTermUpsertPayload
  ): Promise<ApiEnvelope<GlossaryTerm>>;
  delete_glossary_term(term_id: string): Promise<ApiEnvelope<{ deleted: boolean }>>;

  // Progress, Stats, Sessions & Mock Exams
  record_attempt(
    question_id: string,
    is_correct: boolean,
    is_guessed?: boolean
  ): Promise<ApiEnvelope<QuestionProgress>>;
  reset_progress(question_ids: string[]): Promise<ApiEnvelope<{ reset_count: number }>>;
  get_mastery_summary(
    subject_id?: string | null,
    chapter_id?: string | null,
    topic_id?: string | null
  ): Promise<ApiEnvelope<MasterySummary>>;
  get_study_analytics(daily_goal?: number): Promise<ApiEnvelope<StudyAnalytics>>;
  record_session_streak(
    ending_streak: number,
    scope_key?: string | null
  ): Promise<
    ApiEnvelope<{
      last_streak: number;
      best_streak: number;
      best_tier: number;
      tier_counts: { '10': number; '15': number; '20': number };
    }>
  >;
  get_progress_map(
    question_ids?: string[] | null
  ): Promise<ApiEnvelope<Record<string, QuestionProgress>>>;
  get_chapter_stats(chapter_id: string): Promise<ApiEnvelope<ChapterStats>>;

  get_active_session(session_type?: SessionType): Promise<ApiEnvelope<ActiveSession | null>>;
  save_active_session(
    payload: ActiveSessionSavePayload
  ): Promise<ApiEnvelope<ActiveSession>>;
  clear_active_session(
    session_id?: string | null,
    session_type?: SessionType | null
  ): Promise<ApiEnvelope<{ cleared_count: number }>>;

  save_mock_exam(payload: MockExamSavePayload): Promise<ApiEnvelope<MockExam>>;
  list_mock_exams(
    subject_id?: string | null,
    limit?: number
  ): Promise<ApiEnvelope<MockExam[]>>;
  get_mock_exam(exam_id: string): Promise<ApiEnvelope<MockExam>>;
  delete_mock_exam(exam_id: string): Promise<ApiEnvelope<{ deleted: boolean }>>;

  // SDTF Engine
  parse_sdtf(
    text: string,
    chapter_id?: string | null
  ): Promise<ApiEnvelope<SdtfParseResult>>;
  export_sdtf(
    scope_type: 'subject' | 'chapter' | 'topic',
    scope_id: string,
    include_ids?: boolean,
    include_headers?: boolean,
    include_primers?: boolean,
    include_glossary?: boolean
  ): Promise<ApiEnvelope<SdtfExportResult>>;
  preview_sdtf_sync(
    text: string,
    chapter_id: string,
    topic_id?: string | null,
    delete_missing?: boolean
  ): Promise<ApiEnvelope<SdtfSyncResult>>;
  apply_sdtf_sync(
    text: string,
    chapter_id: string,
    topic_id?: string | null,
    delete_missing?: boolean,
    reset_progress_on_answer_change?: boolean,
    reset_question_ids?: string[] | null
  ): Promise<ApiEnvelope<SdtfSyncResult>>;
  import_sdtf_bundle(
    text: string,
    target_subject_id?: string | null,
    target_chapter_id?: string | null,
    target_topic_id?: string | null,
    options?: SdtfImportBundleOptions | null
  ): Promise<ApiEnvelope<SdtfImportResult>>;

  // AI.md & Prompt Builder
  get_ai_guide(): Promise<ApiEnvelope<AiGuideData>>;
  get_app_help_doc(): Promise<ApiEnvelope<AiGuideData>>;
  build_ai_prompt(
    mode?: PromptMode,
    subject_id?: string | null,
    chapter_id?: string | null,
    topic_id?: string | null,
    options?: PromptBuildOptions | null
  ): Promise<ApiEnvelope<PromptBuildResult>>;

  // Structural Ops & Lifecycle
  reorder_entities(
    entity_type: ReorderableEntityType,
    ordered_ids: string[],
    parent_id?: string | null
  ): Promise<ApiEnvelope<ReorderResult>>;
  split_chapter(
    source_chapter_id: string,
    payload: SplitChapterPayload
  ): Promise<ApiEnvelope<SplitChapterResult>>;
  split_topic(
    source_topic_id: string,
    payload: SplitTopicPayload
  ): Promise<ApiEnvelope<Record<string, unknown>>>;
  merge_chapters(
    source_chapter_ids: string[],
    target_chapter_id: string,
    archive_sources?: boolean
  ): Promise<ApiEnvelope<MergeChaptersResult>>;
  merge_topics(
    source_topic_ids: string[],
    target_topic_id: string,
    archive_sources?: boolean
  ): Promise<ApiEnvelope<MergeTopicsResult>>;
  move_chapter(
    chapter_id: string,
    target_subject_id: string,
    create_snapshot?: boolean
  ): Promise<
    ApiEnvelope<{
      moved: boolean;
      chapter: Chapter | null;
      source_subject_id: string;
      target_subject_id: string;
      moved_question_count: number;
      snapshot_id: string | null;
    }>
  >;
  bulk_move_questions(
    question_ids: string[],
    target_chapter_id: string,
    target_topic_id?: string | null
  ): Promise<ApiEnvelope<Record<string, unknown>>>;
  archive_entity(
    entity_type: EntityType,
    entity_id: string
  ): Promise<ApiEnvelope<Record<string, unknown>>>;
  trash_entity(
    entity_type: EntityType,
    entity_id: string
  ): Promise<ApiEnvelope<Record<string, unknown>>>;
  restore_entity(
    entity_type: EntityType,
    entity_id: string
  ): Promise<ApiEnvelope<Record<string, unknown>>>;
  bulk_set_questions_status(
    question_ids: string[],
    status: EntityStatus
  ): Promise<ApiEnvelope<Record<string, unknown>>>;
  purge_entity(
    entity_type: EntityType,
    entity_id: string,
    create_snapshot?: boolean
  ): Promise<ApiEnvelope<PurgeResult>>;
  purge_questions_bulk(
    question_ids: string[],
    create_snapshot?: boolean
  ): Promise<ApiEnvelope<{ purged_count: number; snapshot_id: string | null }>>;
  empty_trash(create_snapshot?: boolean): Promise<ApiEnvelope<EmptyTrashResult>>;
  list_lifecycle_items(
    status?: 'archived' | 'trashed'
  ): Promise<ApiEnvelope<LifecycleItems>>;

  // Snapshots & Backups
  list_snapshots(
    reason?: string | null,
    limit?: number
  ): Promise<ApiEnvelope<SnapshotInfo[]>>;
  create_snapshot(
    reason?: string,
    label?: string,
    fmt?: 'json' | 'sqlite_file'
  ): Promise<ApiEnvelope<SnapshotInfo>>;
  restore_snapshot(snapshot_id: string): Promise<ApiEnvelope<Record<string, unknown>>>;
  delete_snapshot(snapshot_id: string): Promise<ApiEnvelope<{ deleted: boolean }>>;
  export_full_backup(): Promise<ApiEnvelope<FullBackupPayload>>;
  restore_full_backup(
    payload: FullBackupPayload
  ): Promise<ApiEnvelope<Record<string, unknown>>>;

  // Native Windows File Dialogs
  save_text_dialog(
    content: string,
    default_filename?: string,
    file_types?: string[] | null
  ): Promise<ApiEnvelope<SaveTextDialogResult>>;
  open_text_dialog(
    file_types?: string[] | null
  ): Promise<ApiEnvelope<OpenTextDialogResult>>;

  // External .sdtf File Lifecycle & Windows OS Association
  consume_pending_external_file(): Promise<ApiEnvelope<{ file: ExternalSdtfFile | null }>>;
  open_external_sdtf(file_path?: string | null): Promise<ApiEnvelope<ExternalSdtfOpenResult>>;
  write_external_sdtf(
    file_path: string,
    content: string,
    expected_mtime_ms?: number | null,
    force?: boolean
  ): Promise<ApiEnvelope<ExternalSdtfWriteResult>>;
  save_external_sdtf_as(
    content: string,
    default_filename?: string
  ): Promise<ApiEnvelope<ExternalSdtfSaveAsResult>>;
  get_file_association_status(): Promise<ApiEnvelope<FileAssociationStatus>>;
  register_file_association(): Promise<ApiEnvelope<FileAssociationStatus>>;
  set_unsaved_changes(dirty: boolean): Promise<ApiEnvelope<{ dirty: boolean }>>;
  confirm_app_close(): Promise<ApiEnvelope<{ closing: boolean }>>;
}

declare global {
  interface Window {
    pywebview?: {
      api?: PyWebViewBridgeApi;
      state?: Record<string, unknown>;
    };
  }
}
