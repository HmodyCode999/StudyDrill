export type EntityStatus = 'active' | 'archived' | 'trashed';

export type EntityType =
  | 'subject'
  | 'chapter'
  | 'topic'
  | 'question'
  | 'glossary_term';

export type ReorderableEntityType = 'subject' | 'chapter' | 'topic' | 'question';

export type MasteryStatus = 'new' | 'learning' | 'mastered' | 'weak';

export interface MasterySummary {
  total: number;
  mastered: number;
  learning: number;
  weak: number;
  new: number;
}

export interface CatalogCounts {
  subjects: number;
  chapters: number;
  topics: number;
  primers: number;
  glossary_terms: number;
  questions: number;
}

export interface Subject {
  id: string;
  name: string;
  name_en: string;
  code: string;
  description: string;
  icon: string;
  color: string;
  exam_date: string | null;
  sort_order: number;
  status: EntityStatus;
  archived_at: string | null;
  trashed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubjectWithStats extends Subject {
  chapter_count: number;
  question_count: number;
  mastery: MasterySummary;
}

export interface SubjectCreatePayload {
  id?: string;
  subject_id?: string;
  name: string;
  name_en?: string;
  code?: string;
  description?: string;
  icon?: string;
  color?: string;
  exam_date?: string | null;
  sort_order?: number | null;
}

export interface SubjectUpdatePayload {
  name?: string;
  name_en?: string;
  code?: string;
  description?: string;
  icon?: string;
  color?: string;
  exam_date?: string | null;
  sort_order?: number;
}

export interface Chapter {
  id: string;
  subject_id: string;
  num: number;
  name: string;
  name_en: string;
  description: string;
  meta: Record<string, unknown>;
  sort_order: number;
  status: EntityStatus;
  archived_at: string | null;
  trashed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChapterWithStats extends Chapter {
  topic_count: number;
  mastery: MasterySummary;
}

export interface ChapterCreatePayload {
  id?: string;
  chapter_id?: string;
  subject_id: string;
  name: string;
  num?: number | null;
  name_en?: string;
  description?: string;
  meta?: Record<string, unknown>;
  sort_order?: number | null;
}

export interface ChapterUpdatePayload {
  name?: string;
  name_en?: string;
  description?: string;
  num?: number;
  meta?: Record<string, unknown>;
  sort_order?: number;
}

export interface PrimerPoint {
  term: string;
  ar: string;
  def: string;
  example: string;
}

export interface PrimerCompare {
  a: string;
  b: string;
  diff: string;
}

export interface TopicPrimer {
  topic_id: string;
  summary: string;
  points: PrimerPoint[];
  compare: PrimerCompare[];
  updated_at: string;
}

export interface TopicPrimerPayload {
  summary: string;
  points?: PrimerPoint[];
  compare?: PrimerCompare[];
}

export interface Topic {
  id: string;
  chapter_id: string;
  slug: string;
  title: string;
  sort_order: number;
  status: EntityStatus;
  archived_at: string | null;
  trashed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TopicWithDetails extends Topic {
  primer: TopicPrimer | null;
  mastery: MasterySummary;
}

export interface TopicCreatePayload {
  id?: string;
  topic_id?: string;
  chapter_id: string;
  title: string;
  slug?: string | null;
  sort_order?: number | null;
}

export interface TopicUpdatePayload {
  title?: string;
  slug?: string;
  sort_order?: number;
}

export interface SubjectDetail extends Subject {
  chapters: ChapterWithStats[];
  mastery: MasterySummary;
}

export interface ChapterDetail extends Chapter {
  topics: TopicWithDetails[];
  glossary_count: number;
  mastery: MasterySummary;
}

export type GlossarySource = 'explicit' | 'custom' | 'sdtf';

export interface GlossaryTerm {
  id: string;
  subject_id: string;
  chapter_id: string;
  topic_id: string | null;
  term: string;
  ar: string;
  definition: string;
  example: string;
  source: GlossarySource | string;
  sort_order: number;
  status: EntityStatus;
  archived_at: string | null;
  trashed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GlossaryTermUpsertPayload {
  id?: string;
  subject_id?: string;
  chapter_id: string;
  topic_id?: string | null;
  term: string;
  ar?: string;
  definition?: string;
  example?: string;
  source?: GlossarySource;
}

export interface SnapshotInfo {
  id: string;
  reason: string;
  label: string;
  entity_type: string;
  entity_id: string | null;
  snapshot_format: 'json' | 'sqlite_file';
  file_path: string | null;
  size_bytes: number;
  created_at: string;
  payload?: FullBackupPayload | null;
}

export interface FullBackupPayload {
  format_version: number;
  exported_at: string;
  tables: Record<string, Record<string, unknown>[]>;
}

export interface LifecycleItems {
  status: 'archived' | 'trashed';
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  questions: import('./question').Question[];
  glossary_terms: GlossaryTerm[];
}

export interface ReorderResult {
  entity_type: ReorderableEntityType;
  parent_id: string | null;
  ordered_ids: string[];
  count: number;
}

export interface SplitChapterPayload {
  new_chapter_name: string;
  topic_ids?: string[];
  question_ids?: string[];
  new_chapter_id?: string;
  new_chapter_name_en?: string;
  new_chapter_description?: string;
  new_chapter_num?: number;
  move_related_glossary?: boolean;
  create_snapshot?: boolean;
}

export interface SplitTopicPayload {
  new_topic_title: string;
  question_ids: string[];
  new_topic_slug?: string;
  create_snapshot?: boolean;
}

export interface PurgeResult {
  purged: boolean;
  entity_type: EntityType;
  entity_id: string;
  snapshot_id: string | null;
}

export interface EmptyTrashResult {
  purged_counts: {
    subjects: number;
    chapters: number;
    topics: number;
    questions: number;
    glossary_terms: number;
  };
  total_purged: number;
  snapshot_id: string | null;
}

export interface SaveTextDialogResult {
  saved: boolean;
  cancelled: boolean;
  path: string | null;
  bytes_written: number;
}

export interface OpenTextDialogResult {
  opened: boolean;
  cancelled: boolean;
  path: string | null;
  filename: string | null;
  content: string | null;
}

export interface SplitChapterResult {
  source_chapter_id: string;
  new_chapter: Chapter;
  moved_topic_ids: string[];
  cloned_topic_ids: string[];
  moved_question_ids: string[];
  moved_question_count: number;
  moved_glossary_ids: string[];
  remaining_question_count: number;
  snapshot_id: string | null;
}

export interface MergeChaptersResult {
  target_chapter: Chapter;
  merged_chapter_ids: string[];
  source_final_status: EntityStatus;
  moved_topics_count: number;
  merged_topics_count: number;
  moved_questions_count: number;
  moved_glossary_count: number;
  snapshot_id: string | null;
}

export interface MergeTopicsResult {
  target_topic: Topic;
  merged_topic_ids: string[];
  source_final_status: EntityStatus;
  moved_questions_count: number;
  moved_glossary_count: number;
  snapshot_id: string | null;
}
