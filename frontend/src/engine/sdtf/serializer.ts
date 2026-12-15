/**
 * Pure client-side SDTF v1 serializer matching `backend/parser/sdtf_serializer.py`.
 */

import type {
  FlashPayload,
  McqPayload,
  MultiPayload,
  OrderPayload,
  Question,
  SdtfParsedQuestion,
  ShortPayload,
  TfPayload,
} from '@/types';
import { OPTION_LETTERS } from './linter';

type SerializableQuestion = Pick<
  Question | SdtfParsedQuestion,
  'id' | 'qtype' | 'prompt' | 'payload' | 'explanation' | 'hint' | 'ref' | 'source' | 'tags'
>;

function escapePipe(text: string): string {
  return text.replace(/\|/g, '\\|');
}

export function serializeQuestionToSdtf(
  question: SerializableQuestion,
  options?: { includeId?: boolean }
): string {
  const includeId = options?.includeId ?? true;
  const lines: string[] = [];

  if (includeId && question.id) {
    lines.push(`[@id: ${question.id}]`);
  }

  lines.push(question.prompt.trim());

  switch (question.qtype) {
    case 'mcq': {
      const p = question.payload as McqPayload;
      const fb = p.option_feedback ?? {};
      p.options.forEach((opt, idx) => {
        const letter = OPTION_LETTERS[idx];
        if (!letter) return;
        const prefix = idx === p.answer ? '*' : '';
        lines.push(`${prefix}${letter}: ${opt}`);
        const fbText = (fb[letter] ?? fb[letter.toLowerCase()] ?? '').trim();
        if (fbText) {
          lines.push(`${letter.toLowerCase()}: ${fbText}`);
        }
      });
      break;
    }
    case 'multi': {
      const p = question.payload as MultiPayload;
      const fb = p.option_feedback ?? {};
      const answerSet = new Set(p.answers ?? []);
      p.options.forEach((opt, idx) => {
        const letter = OPTION_LETTERS[idx];
        if (!letter) return;
        const prefix = answerSet.has(idx) ? '*' : '';
        lines.push(`${prefix}${letter}: ${opt}`);
        const fbText = (fb[letter] ?? fb[letter.toLowerCase()] ?? '').trim();
        if (fbText) {
          lines.push(`${letter.toLowerCase()}: ${fbText}`);
        }
      });
      break;
    }
    case 'tf': {
      const p = question.payload as TfPayload;
      const fb = p.option_feedback ?? {};
      const trueFb = (fb.A ?? fb.a ?? '').trim();
      const falseFb = (fb.B ?? fb.b ?? '').trim();
      lines.push(`${p.answer ? '*' : ''}A: True`);
      if (trueFb) lines.push(`a: ${trueFb}`);
      lines.push(`${p.answer ? '' : '*'}B: False`);
      if (falseFb) lines.push(`b: ${falseFb}`);
      break;
    }
    case 'short': {
      const p = question.payload as ShortPayload;
      lines.push(`Ans: ${(p.accepted ?? []).map(escapePipe).join(' | ')}`);
      break;
    }
    case 'order': {
      const p = question.payload as OrderPayload;
      (p.items ?? []).forEach((item, idx) => {
        lines.push(`${idx + 1}: ${item}`);
      });
      break;
    }
    case 'flash': {
      const p = question.payload as FlashPayload;
      (p.bullets ?? []).forEach((bullet) => {
        lines.push(`- ${bullet}`);
      });
      break;
    }
  }

  if (question.hint?.trim()) lines.push(`Hint: ${question.hint.trim()}`);
  if (question.explanation?.trim()) lines.push(`Explain: ${question.explanation.trim()}`);
  if (question.ref?.trim()) lines.push(`Ref: ${question.ref.trim()}`);
  if (question.source?.trim()) lines.push(`Source: ${question.source.trim()}`);
  if (question.tags && question.tags.length > 0) {
    lines.push(`Tags: ${question.tags.join(', ')}`);
  }

  return lines.join('\n');
}

export function serializeQuestionsToSdtf(
  questions: readonly SerializableQuestion[],
  options?: { includeId?: boolean }
): string {
  return questions.map((q) => serializeQuestionToSdtf(q, options)).join('\n\n');
}
