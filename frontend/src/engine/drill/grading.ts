import { OPTION_LETTERS } from '@/engine/sdtf';
import type {
  FlashPayload,
  MasteryStatus,
  McqPayload,
  MultiPayload,
  OrderPayload,
  Question,
  QuestionProgress,
  QuestionType,
  ShortPayload,
  TfPayload,
} from '@/types';

export type QuestionTypeLabelKey =
  | 'qtype.mcq'
  | 'qtype.multi'
  | 'qtype.tf'
  | 'qtype.short'
  | 'qtype.order'
  | 'qtype.flash';

export type MasteryLabelKey =
  | 'mastery.new'
  | 'mastery.learning'
  | 'mastery.weak'
  | 'mastery.mastered';

export const QUESTION_TYPE_LABEL_KEYS: Record<QuestionType, QuestionTypeLabelKey> = {
  mcq: 'qtype.mcq',
  multi: 'qtype.multi',
  tf: 'qtype.tf',
  short: 'qtype.short',
  order: 'qtype.order',
  flash: 'qtype.flash',
};

export const MASTERY_LABEL_KEYS: Record<MasteryStatus, MasteryLabelKey> = {
  new: 'mastery.new',
  learning: 'mastery.learning',
  weak: 'mastery.weak',
  mastered: 'mastery.mastered',
};

/**
 * Canonical StudyDrill mastery status matching `backend/repositories/progress_repo.py`.
 */
export function getQuestionMasteryStatus(
  progress: QuestionProgress | null | undefined
): MasteryStatus {
  if (!progress || progress.attempts <= 0) return 'new';
  if (progress.streak >= 2) return 'mastered';
  if (progress.streak === 1 || (progress.correct > 0 && progress.wrong === 0)) {
    return 'learning';
  }
  return 'weak';
}

export function isObjectiveQuestion(qtype: QuestionType): boolean {
  return qtype !== 'flash';
}

/**
 * Unicode-aware normalization preserving Arabic/English letters and digits.
 */
export function normalizeAnswerText(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Grades a short-answer response against accepted synonyms.
 * Includes compact (no-whitespace) comparison for code/PySpark tolerance
 * (e.g. `df.filter(col("age")>20)` matches `df.filter(col("age") > 20)`).
 */
export function gradeShortAnswer(userInput: string, accepted: readonly string[]): boolean {
  const userNorm = normalizeAnswerText(userInput);
  if (!userNorm) return false;
  const userCompact = userNorm.replace(/\s+/g, '');

  return accepted.some((candidate) => {
    const accNorm = normalizeAnswerText(candidate);
    if (!accNorm) return false;
    const accCompact = accNorm.replace(/\s+/g, '');
    return (
      userNorm === accNorm ||
      userCompact === accCompact ||
      ` ${userNorm} `.includes(` ${accNorm} `)
    );
  });
}

export type UserQuestionResponse =
  | { kind: 'mcq'; selectedIndex: number }
  | { kind: 'multi'; selectedIndices: number[] }
  | { kind: 'tf'; selectedBool: boolean }
  | { kind: 'short'; text: string }
  | { kind: 'order'; orderedIndices: number[] }
  | { kind: 'flash'; selfCorrect: boolean };

export interface GradeResult {
  isCorrect: boolean;
  canOverride: boolean;
}

export function gradeQuestionResponse(
  question: Question,
  response: UserQuestionResponse
): GradeResult {
  switch (question.qtype) {
    case 'mcq': {
      const payload = question.payload as McqPayload;
      const chosen = response.kind === 'mcq' ? response.selectedIndex : -1;
      return { isCorrect: chosen === payload.answer, canOverride: false };
    }
    case 'multi': {
      const payload = question.payload as MultiPayload;
      const chosen = response.kind === 'multi' ? response.selectedIndices : [];
      const expected = payload.answers ?? [];
      const uniqueChosen = Array.from(new Set(chosen));
      const isCorrect =
        uniqueChosen.length === expected.length &&
        uniqueChosen.every((idx) => expected.includes(idx));
      return { isCorrect, canOverride: false };
    }
    case 'tf': {
      const payload = question.payload as TfPayload;
      const chosen = response.kind === 'tf' ? response.selectedBool : null;
      return { isCorrect: chosen === payload.answer, canOverride: false };
    }
    case 'short': {
      const payload = question.payload as ShortPayload;
      const text = response.kind === 'short' ? response.text : '';
      return {
        isCorrect: gradeShortAnswer(text, payload.accepted ?? []),
        canOverride: true,
      };
    }
    case 'order': {
      const payload = question.payload as OrderPayload;
      const ordered = response.kind === 'order' ? response.orderedIndices : [];
      const expectedLen = (payload.items ?? []).length;
      const isCorrect =
        ordered.length === expectedLen && ordered.every((origIdx, pos) => origIdx === pos);
      return { isCorrect, canOverride: false };
    }
    case 'flash': {
      const selfCorrect = response.kind === 'flash' ? response.selfCorrect : false;
      return { isCorrect: selfCorrect, canOverride: false };
    }
  }
}

export function getOptionFeedbackText(
  optionFeedback: Record<string, string> | undefined,
  index: number
): string {
  if (!optionFeedback) return '';
  const letter = OPTION_LETTERS[index];
  if (!letter) return '';
  return (
    optionFeedback[letter] ??
    optionFeedback[letter.toLowerCase()] ??
    ''
  ).trim();
}

export interface TfCanonicalLabels {
  trueLabel: string;
  falseLabel: string;
}

export function getCanonicalAnswerText(
  question: Question,
  tfLabels: TfCanonicalLabels = { trueLabel: 'True', falseLabel: 'False' }
): string {
  switch (question.qtype) {
    case 'mcq': {
      const p = question.payload as McqPayload;
      const letter = OPTION_LETTERS[p.answer] ?? String(p.answer + 1);
      return `${letter}: ${p.options[p.answer] ?? ''}`;
    }
    case 'multi': {
      const p = question.payload as MultiPayload;
      return (p.answers ?? [])
        .map((idx) => `${OPTION_LETTERS[idx] ?? idx + 1}: ${p.options[idx] ?? ''}`)
        .join(' · ');
    }
    case 'tf': {
      const p = question.payload as TfPayload;
      return p.answer ? tfLabels.trueLabel : tfLabels.falseLabel;
    }
    case 'short': {
      const p = question.payload as ShortPayload;
      return (p.accepted ?? []).join(' / ');
    }
    case 'order': {
      const p = question.payload as OrderPayload;
      return (p.items ?? []).join(' → ');
    }
    case 'flash': {
      const p = question.payload as FlashPayload;
      return (p.bullets ?? []).join(' · ');
    }
  }
}

/**
 * Format duration in seconds into `MM:SS` or `HH:MM:SS`.
 */
export function formatClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(sec / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = sec % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
