import type { EntityStatus, MasteryStatus, MasterySummary } from './catalog';

export type QuestionType = 'mcq' | 'multi' | 'tf' | 'short' | 'order' | 'flash';

export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

export type OptionFeedbackMap = Record<string, string>;

export interface McqPayload {
  options: string[];
  answer: number;
  option_feedback: OptionFeedbackMap;
}

export interface MultiPayload {
  options: string[];
  answers: number[];
  option_feedback: OptionFeedbackMap;
}

export interface TfPayload {
  answer: boolean;
  option_feedback: OptionFeedbackMap;
}

export interface ShortPayload {
  accepted: string[];
}

export interface OrderPayload {
  items: string[];
}

export interface FlashPayload {
  bullets: string[];
}

export type QuestionPayload =
  | McqPayload
  | MultiPayload
  | TfPayload
  | ShortPayload
  | OrderPayload
  | FlashPayload;

export interface QuestionProgress {
  question_id: string;
  attempts: number;
  correct: number;
  wrong: number;
  streak: number;
  guessed_count: number;
  last_result: 'correct' | 'wrong' | 'guessed' | null;
  last_answered_at: number;
  updated_at: string;
  mastery_status: MasteryStatus;
}

export interface Question {
  id: string;
  subject_id: string;
  chapter_id: string;
  topic_id: string | null;
  qtype: QuestionType;
  prompt: string;
  payload: QuestionPayload;
  explanation: string;
  hint: string;
  source: string;
  ref: string;
  tags: string[];
  content_hash: string;
  answer_hash: string;
  sort_order: number;
  is_starred: boolean;
  is_flagged: boolean;
  status: EntityStatus;
  archived_at: string | null;
  trashed_at: string | null;
  created_at: string;
  updated_at: string;
  progress?: QuestionProgress | null;
}

export interface QuestionListFilters {
  subject_id?: string | null;
  chapter_id?: string | null;
  topic_id?: string | null;
  qtype?: QuestionType | null;
  source?: string | null;
  status?: EntityStatus | null;
  starred_only?: boolean;
  flagged_only?: boolean;
  tag?: string | null;
  search_query?: string | null;
  limit?: number | null;
  offset?: number;
  include_progress?: boolean;
}

export interface QuestionCreatePayload {
  id?: string;
  question_id?: string;
  subject_id?: string;
  chapter_id: string;
  topic_id?: string | null;
  qtype: QuestionType;
  prompt: string;
  payload: QuestionPayload;
  explanation?: string;
  hint?: string;
  source?: string;
  ref?: string;
  tags?: string[];
  sort_order?: number;
  is_starred?: boolean;
  is_flagged?: boolean;
}

export interface QuestionUpdatePayload {
  topic_id?: string | null;
  qtype?: QuestionType;
  prompt?: string;
  payload?: QuestionPayload;
  explanation?: string;
  hint?: string;
  source?: string;
  ref?: string;
  tags?: string[];
  sort_order?: number;
  is_starred?: boolean;
  is_flagged?: boolean;
}

export interface ConfusedTermPair {
  term_a: string;
  term_b: string;
  questions: number;
  attempts: number;
  correct: number;
  wrong: number;
  accuracy: number | null;
}

export interface TopicMasteryBreakdown {
  topic_id: string;
  slug: string;
  title: string;
  mastery: MasterySummary;
}

export interface ChapterStats {
  chapter_id: string;
  mastery: MasterySummary;
  by_type: Record<QuestionType, number>;
  topics: TopicMasteryBreakdown[];
  confused_terms: ConfusedTermPair[];
}

export type SessionType = 'drill' | 'mock';

export interface ActiveSession {
  id: string;
  session_type: SessionType;
  title: string;
  subject_id: string | null;
  chapter_id: string | null;
  mode: string;
  mode_arg: string | null;
  state: Record<string, unknown>;
  started_at: string;
  updated_at: string;
}

export interface ActiveSessionSavePayload {
  id?: string;
  session_id?: string;
  session_type: SessionType;
  title?: string;
  subject_id?: string | null;
  chapter_id?: string | null;
  mode?: string;
  mode_arg?: string | null;
  state: Record<string, unknown>;
}

export interface MockExam {
  id: string;
  subject_id: string;
  chapter_ids: string[];
  title: string;
  total_questions: number;
  correct_count: number;
  score_percent: number;
  duration_sec: number;
  elapsed_sec: number;
  results: Record<string, unknown>[];
  topic_breakdown: Record<string, unknown>;
  completed_at: string;
}

export interface MockExamSavePayload {
  id?: string;
  subject_id: string;
  chapter_ids: string[];
  title?: string;
  total_questions: number;
  correct_count: number;
  duration_sec: number;
  elapsed_sec: number;
  results: Record<string, unknown>[];
  topic_breakdown?: Record<string, unknown>;
}
