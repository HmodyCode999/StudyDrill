import type { PrimerCompare, PrimerPoint } from './catalog';
import type { QuestionPayload, QuestionType } from './question';

export type SdtfSourceFormat = 'sdtf';

export type SdtfSeverity = 'error' | 'warning';

export type SdtfDiagnosticCategory =
  | 'syntax'
  | 'structure'
  | 'answer'
  | 'directive'
  | 'style';

export interface SdtfDiagnostic {
  severity: SdtfSeverity;
  code: string;
  line: number;
  column?: number;
  endColumn?: number;
  offendingText?: string;
  category?: SdtfDiagnosticCategory;
  message: string;
  messageKey?: string;
  hintKey?: string;
  params?: Record<string, string | number>;
}

export interface SdtfParsedSubject {
  id: string;
  name: string;
  name_en: string;
  code: string;
  icon?: string;
  color?: string;
  description?: string;
  line: number;
}

export interface SdtfParsedGuide {
  id: string;
  title: string;
  content: string;
  line: number;
}

export interface SdtfParsedChapter {
  id: string;
  name: string;
  name_en: string;
  description?: string;
  guides?: SdtfParsedGuide[];
  subject_id: string | null;
  line: number;
}

export interface SdtfParsedPrimer {
  summary: string;
  points: PrimerPoint[];
  compare: PrimerCompare[];
}

export interface SdtfParsedTopic {
  title: string;
  slug: string;
  chapter_id: string | null;
  subject_id: string | null;
  line: number;
  primer: SdtfParsedPrimer | null;
}

export interface SdtfParsedGlossary {
  term: string;
  ar: string;
  definition: string;
  example: string;
  topic_slug: string | null;
  chapter_id?: string | null;
  line: number;
}

export interface SdtfParsedQuestion {
  id: string | null;
  qtype: QuestionType;
  prompt: string;
  payload: QuestionPayload;
  explanation: string;
  hint: string;
  ref: string;
  source: string;
  tags: string[];
  topic_slug: string | null;
  chapter_id: string | null;
  subject_id: string | null;
  norm_hash: string;
  answer_hash: string;
  start_line: number;
  end_line: number;
}

export interface SdtfParseStats {
  total_questions: number;
  by_type: Record<QuestionType, number>;
  topics: number;
  primers: number;
  glossary: number;
  error_count: number;
  warning_count: number;
}

export interface SdtfParseResult {
  source_format: SdtfSourceFormat;
  valid: boolean;
  subjects: SdtfParsedSubject[];
  chapters: SdtfParsedChapter[];
  topics: SdtfParsedTopic[];
  glossary: SdtfParsedGlossary[];
  questions: SdtfParsedQuestion[];
  errors: SdtfDiagnostic[];
  warnings: SdtfDiagnostic[];
  stats: SdtfParseStats;
}

export interface SdtfExportResult {
  scope_type: 'subject' | 'chapter' | 'topic';
  scope_id: string;
  text: string;
  line_count: number;
}

export interface SdtfSyncResult {
  ok: boolean;
  dry_run: boolean;
  source_format: SdtfSourceFormat;
  chapter_id: string;
  topic_id: string | null;
  created_ids: string[];
  updated_ids: string[];
  unchanged_ids: string[];
  trashed_ids: string[];
  answer_key_changed_ids: string[];
  answer_key_changed_details: Array<{
    id: string;
    prompt: string;
    old_answer_hash: string;
    new_answer_hash: string;
  }>;
  progress_reset_ids: string[];
  topics_upserted: number;
  primers_upserted: number;
  glossary_upserted: number;
  snapshot_id: string | null;
  errors: SdtfDiagnostic[];
  warnings: SdtfDiagnostic[];
}

export interface SdtfImportBundleOptions {
  force_new_subject?: boolean;
  force_new_chapters?: boolean;
  selected_chapter_ids?: string[] | null;
  subject_overrides?: {
    name?: string;
    name_en?: string;
    code?: string;
    icon?: string;
    color?: string;
    description?: string;
  } | null;
}

export interface SdtfImportResult {
  ok: boolean;
  source_format: SdtfSourceFormat;
  created_subjects: string[];
  created_chapters: string[];
  created_topics: string[];
  created_questions: string[];
  resolved_subject_id?: string | null;
  resolved_chapter_id?: string | null;
  primers_upserted: number;
  glossary_upserted: number;
  guides_upserted?: number;
  errors: SdtfDiagnostic[];
  warnings: SdtfDiagnostic[];
}

export type PromptMode =
  | 'new_subject'
  | 'new_chapter'
  | 'add_content'
  | 'audit_upgrade';

export type PromptDistributionMode = 'auto' | 'total' | 'per_type' | 'percent';

export interface PromptQuestionDistribution {
  mode: PromptDistributionMode;
  type_counts?: Partial<Record<QuestionType, number>>;
  type_percents?: Partial<Record<QuestionType, number>>;
}

export interface PromptBuildOptions {
  user_notes?: string;
  target_question_count?: number | null;
  question_types?: QuestionType[] | null;
  question_distribution?: PromptQuestionDistribution | null;
  style_sample_count?: number;
  include_full_spec?: boolean;
  audit_limit?: number | null;
  audit_offset?: number;
  exam_language?: string;
  explanation_language?: string;
}

export interface PromptBuildResult {
  mode: PromptMode;
  prompt_text: string;
  ai_md_version: string;
  context_summary: {
    subject_id: string | null;
    chapter_id: string | null;
    topic_id: string | null;
    existing_topics_count: number;
    style_samples_count: number;
    char_count: number;
    estimated_tokens: number;
    exam_language?: string;
    explanation_language?: string;
  };
}

export interface AiGuideData {
  path: string;
  content: string;
}

export interface ExternalSdtfFile {
  path: string;
  filename: string;
  directory: string;
  content: string;
  readonly: boolean;
  mtime_ms: number;
  size_bytes: number;
}

export interface ExternalSdtfOpenResult {
  opened: boolean;
  cancelled: boolean;
  file: ExternalSdtfFile | null;
}

export interface ExternalSdtfWriteResult {
  saved: boolean;
  path: string;
  bytes_written: number;
  mtime_ms: number;
}

export interface ExternalSdtfSaveAsResult {
  saved: boolean;
  cancelled: boolean;
  file: ExternalSdtfFile | null;
}

export interface FileAssociationStatus {
  supported: boolean;
  registered: boolean;
  changed?: boolean;
  notified?: boolean;
  extension?: string;
  prog_id?: string;
  icon_path?: string | null;
  command?: string | null;
  expected_command?: string;
  error?: string;
}
