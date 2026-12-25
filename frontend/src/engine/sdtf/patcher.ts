/**
 * Surgical line-range SDTF v1 patcher for direct Visual Card editing.
 * Preserves surrounding headers, primers, comments, [@id] tags, and unrelated blocks untouched.
 */

import type { SdtfParsedGlossary, SdtfParsedQuestion, TfPayload } from '@/types';
import { OPTION_LETTERS } from './linter';
import { serializeQuestionToSdtf } from './serializer';

const ARABIC_TRUE_RE = /:\s*(\u0635\u062d|\u0635\u0648\u0627\u0628)\s*$/;
const ARABIC_FALSE_RE = /:\s*(\u063a\u0644\u0637|\u062e\u0637\u0623|\u062e\u0637\u0627)\s*$/;
const SUMMARY_LINE_RE = /^\s*Summary\s*:/i;
const HEADER_START_RE = /^\s*#{1,3}\s*(?:Subject|Chapter|Topic)\s*:/i;

function normalizeLines(sourceText: string): string[] {
  return (sourceText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
}

function escapePipe(value: string): string {
  return value.replace(/\|/g, '\\|').trim();
}

function serializeTfPreservingLocale(
  question: SdtfParsedQuestion,
  originalBlockLines: readonly string[]
): string {
  const trueMatch = originalBlockLines.map((l) => ARABIC_TRUE_RE.exec(l)).find(Boolean);
  const falseMatch = originalBlockLines.map((l) => ARABIC_FALSE_RE.exec(l)).find(Boolean);
  if (!trueMatch && !falseMatch) {
    return serializeQuestionToSdtf(question, { includeId: true });
  }

  const trueLabel = trueMatch?.[1] ?? '\u0635\u062d';
  const falseLabel = falseMatch?.[1] ?? '\u063a\u0644\u0637';
  const payload = question.payload as TfPayload;
  const fb = payload.option_feedback ?? {};
  const lines: string[] = [];

  if (question.id) {
    lines.push(`[@id: ${question.id}]`);
  }
  lines.push(question.prompt.trim());
  lines.push(`${payload.answer ? '*' : ''}A: ${trueLabel}`);
  const trueFb = (fb.A ?? fb.a ?? '').trim();
  if (trueFb) lines.push(`a: ${trueFb}`);
  lines.push(`${payload.answer ? '' : '*'}B: ${falseLabel}`);
  const falseFb = (fb.B ?? fb.b ?? '').trim();
  if (falseFb) lines.push(`b: ${falseFb}`);

  if (question.hint?.trim()) lines.push(`Hint: ${question.hint.trim()}`);
  if (question.explanation?.trim()) lines.push(`Explain: ${question.explanation.trim()}`);
  if (question.ref?.trim()) lines.push(`Ref: ${question.ref.trim()}`);
  if (question.source?.trim()) lines.push(`Source: ${question.source.trim()}`);
  if (question.tags.length > 0) lines.push(`Tags: ${question.tags.join(', ')}`);

  return lines.join('\n');
}

export function replaceQuestionInSdtf(
  sourceText: string,
  original: Pick<SdtfParsedQuestion, 'start_line' | 'end_line'>,
  updated: SdtfParsedQuestion
): string {
  const lines = normalizeLines(sourceText);
  const startIdx = Math.max(0, Math.min(original.start_line - 1, lines.length));
  const endIdx = Math.max(startIdx, Math.min(original.end_line - 1, lines.length - 1));
  const originalSlice = lines.slice(startIdx, endIdx + 1);

  const serialized =
    updated.qtype === 'tf'
      ? serializeTfPreservingLocale(updated, originalSlice)
      : serializeQuestionToSdtf(updated, { includeId: true });

  const replacementLines = serialized.split('\n');
  lines.splice(startIdx, endIdx - startIdx + 1, ...replacementLines);
  return lines.join('\n');
}

export function deleteQuestionInSdtf(
  sourceText: string,
  target: Pick<SdtfParsedQuestion, 'start_line' | 'end_line'>
): string {
  const lines = normalizeLines(sourceText);
  const startIdx = Math.max(0, Math.min(target.start_line - 1, lines.length - 1));
  const endIdx = Math.max(startIdx, Math.min(target.end_line - 1, lines.length - 1));

  let removeStart = startIdx;
  let removeCount = endIdx - startIdx + 1;

  // Also remove one adjacent blank separator line so deletion does not leave triple gaps
  if (removeStart + removeCount < lines.length && lines[removeStart + removeCount]!.trim() === '') {
    removeCount += 1;
  } else if (removeStart > 0 && lines[removeStart - 1]!.trim() === '') {
    removeStart -= 1;
    removeCount += 1;
  }

  lines.splice(removeStart, removeCount);
  return lines.join('\n').replace(/^\n+|\n+$/g, '');
}

export function appendQuestionToSdtf(
  sourceText: string,
  question: Omit<
    SdtfParsedQuestion,
    'norm_hash' | 'answer_hash' | 'start_line' | 'end_line' | 'topic_slug' | 'chapter_id' | 'subject_id'
  >
): string {
  const block = serializeQuestionToSdtf(question, { includeId: Boolean(question.id) });
  const trimmed = (sourceText || '').replace(/\r\n/g, '\n').trimEnd();
  if (!trimmed) return block;
  return `${trimmed}\n\n${block}`;
}

export function updateTopicHeaderInSdtf(
  sourceText: string,
  topicLine: number,
  nextTitle: string,
  nextSlug?: string
): string {
  const lines = normalizeLines(sourceText);
  const idx = topicLine - 1;
  if (idx < 0 || idx >= lines.length) return sourceText;
  const cleanTitle = escapePipe(nextTitle);
  if (!cleanTitle) return sourceText;
  const cleanSlug = (nextSlug ?? '').trim();
  lines[idx] = cleanSlug ? `### Topic: ${cleanTitle} | ${cleanSlug}` : `### Topic: ${cleanTitle}`;
  return lines.join('\n');
}

export function updateTopicSummaryInSdtf(
  sourceText: string,
  topicLine: number,
  nextSummary: string
): string {
  const lines = normalizeLines(sourceText);
  const startIdx = topicLine - 1;
  if (startIdx < 0 || startIdx >= lines.length) return sourceText;

  // Scan immediately after ### Topic: until blank line or next header
  let summaryIdx = -1;
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const trimmed = lines[i]!.trim();
    if (!trimmed || HEADER_START_RE.test(trimmed)) break;
    if (SUMMARY_LINE_RE.test(trimmed)) {
      summaryIdx = i;
      break;
    }
  }

  const clean = nextSummary.trim();
  if (summaryIdx >= 0) {
    if (clean) {
      lines[summaryIdx] = `Summary: ${clean}`;
    } else {
      lines.splice(summaryIdx, 1);
    }
  } else if (clean) {
    lines.splice(startIdx + 1, 0, `Summary: ${clean}`);
  }
  return lines.join('\n');
}

export function updateGlossaryTermInSdtf(
  sourceText: string,
  termLine: number,
  updated: Pick<SdtfParsedGlossary, 'term' | 'ar' | 'definition' | 'example'>
): string {
  const lines = normalizeLines(sourceText);
  const idx = termLine - 1;
  if (idx < 0 || idx >= lines.length) return sourceText;

  const term = escapePipe(updated.term);
  if (!term) return sourceText;
  const ar = escapePipe(updated.ar);
  const def = escapePipe(updated.definition);
  const example = escapePipe(updated.example);

  const fields = [term];
  if (example) {
    fields.push(ar, def, example);
  } else if (ar) {
    fields.push(ar, def);
  } else if (def) {
    fields.push(def);
  }

  lines[idx] = `Term: ${fields.join(' | ')}`;
  return lines.join('\n');
}

export function remapOptionFeedbackAfterRemoval(
  feedback: Record<string, string> | undefined,
  removedIdx: number,
  totalBefore: number
): Record<string, string> {
  const next: Record<string, string> = {};
  if (!feedback) return next;
  let targetIdx = 0;
  for (let i = 0; i < totalBefore; i += 1) {
    if (i === removedIdx) continue;
    const oldLetter = OPTION_LETTERS[i];
    const newLetter = OPTION_LETTERS[targetIdx];
    if (oldLetter && newLetter) {
      const val = feedback[oldLetter] ?? feedback[oldLetter.toLowerCase()];
      if (val) next[newLetter] = val;
    }
    targetIdx += 1;
  }
  return next;
}
