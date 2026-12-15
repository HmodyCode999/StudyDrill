import type {
  QuestionType,
  SdtfDiagnostic,
  SdtfParsedChapter,
  SdtfParsedGlossary,
  SdtfParsedQuestion,
  SdtfParsedSubject,
  SdtfParsedTopic,
  SdtfParseResult,
  SdtfSeverity,
  SdtfSourceFormat,
} from '@/types';

export const OPTION_LETTERS = 'ABCDEFGH';

export const BIAS_MIN_CORRECT_LEN = 40;
export const BIAS_AVG_RATIO = 1.6;
export const BIAS_MAX_RATIO = 1.25;

export const ID_TAG_RE = /^\s*\[@id\s*:\s*(.*?)\s*\]\s*$/i;
export const FENCE_OPEN_RE = /^\s*```[A-Za-z0-9_-]*\s*$/;
export const FENCE_CLOSE_RE = /^\s*```\s*$/;
export const SLUG_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const SLUG_CLEAN_RE = /[^a-z0-9_-]+/g;
const WS_RE = /\s+/g;
const UNESCAPED_PIPE_RE = /(?<!\\)\|/;

// SDTF grammar tokens matching Python `backend/parser/sdtf_parser.py` (Arabic/English True/False literals).
const TRUE_TOKENS = new Set(['true', '\u0635\u062d', '\u0635\u0648\u0627\u0628']);
const FALSE_TOKENS = new Set([
  'false',
  '\u063a\u0644\u0637',
  '\u062e\u0637\u0623',
  '\u062e\u0637\u0627',
]);

export const VALID_QTYPES = new Set<QuestionType>([
  'mcq',
  'multi',
  'tf',
  'short',
  'order',
  'flash',
]);

export function splitPipes(text: string): string[] {
  return text.split(UNESCAPED_PIPE_RE).map((part) => part.replace(/\\\|/g, '|').trim());
}

export function slugify(raw: string, fallback = 'topic'): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(SLUG_CLEAN_RE, '-')
    .replace(/^[-_]+|[-_]+$/g, '');
  return cleaned || fallback;
}

export function normalizeOptionText(text: string): string {
  return text.trim().replace(WS_RE, ' ').toLowerCase();
}

export function parseBoolToken(token: string): boolean | null {
  const cleaned = token.trim().toLowerCase();
  if (TRUE_TOKENS.has(cleaned)) return true;
  if (FALSE_TOKENS.has(cleaned)) return false;
  return null;
}

export function stripOuterFence(rawText: string): { cleanText: string; lineOffset: number } {
  const text = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = text.split('\n');

  let firstIdx: number | null = null;
  let lastIdx: number | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.trim().length > 0) {
      firstIdx = i;
      break;
    }
  }
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i]!.trim().length > 0) {
      lastIdx = i;
      break;
    }
  }

  if (
    firstIdx !== null &&
    lastIdx !== null &&
    lastIdx > firstIdx &&
    FENCE_OPEN_RE.test(lines[firstIdx]!) &&
    FENCE_CLOSE_RE.test(lines[lastIdx]!)
  ) {
    return {
      cleanText: lines.slice(firstIdx + 1, lastIdx).join('\n'),
      lineOffset: firstIdx + 1,
    };
  }

  return { cleanText: text, lineOffset: 0 };
}

export function makeDiagnostic(
  severity: SdtfSeverity,
  code: string,
  line: number,
  message: string,
  messageKey?: string,
  params?: Record<string, string | number>
): SdtfDiagnostic {
  const diag: SdtfDiagnostic = {
    severity,
    code,
    line: Math.trunc(line),
    message,
    messageKey: messageKey ?? `sdtf.diag.${code}`,
  };
  if (params) {
    diag.params = params;
  }
  return diag;
}

export function checkAnswerLengthBias(
  options: string[],
  answerIdx: number,
  optionLines: number[]
): SdtfDiagnostic | null {
  if (options.length < 2 || answerIdx < 0 || answerIdx >= options.length) {
    return null;
  }
  const correctLen = options[answerIdx]!.trim().length;
  if (correctLen < BIAS_MIN_CORRECT_LEN) {
    return null;
  }
  const distractorLens: number[] = [];
  for (let i = 0; i < options.length; i++) {
    if (i !== answerIdx) {
      distractorLens.push(options[i]!.trim().length);
    }
  }
  if (distractorLens.length === 0) return null;
  const avgDistractor =
    distractorLens.reduce((acc, v) => acc + v, 0) / distractorLens.length;
  const maxDistractor = Math.max(...distractorLens);
  if (avgDistractor <= 0) return null;

  if (
    correctLen >= avgDistractor * BIAS_AVG_RATIO &&
    correctLen > maxDistractor * BIAS_MAX_RATIO
  ) {
    const lineNo = optionLines[answerIdx] ?? optionLines[0] ?? 1;
    const avgRounded = Math.round(avgDistractor);
    return makeDiagnostic(
      'warning',
      'ANSWER_LENGTH_BIAS',
      lineNo,
      `Correct option (${correctLen} chars) is disproportionately longer than distractors (avg ${avgRounded} chars); consider balancing option lengths.`,
      'sdtf.diag.ANSWER_LENGTH_BIAS',
      { correctLen, avgDistractor: avgRounded }
    );
  }
  return null;
}

export function applyDuplicateChecks(
  questions: SdtfParsedQuestion[],
  warnings: SdtfDiagnostic[],
  existingMap: Map<string, Set<string>>
): void {
  const seenInDoc = new Map<string, number>();

  for (const q of questions) {
    const digest = q.norm_hash;
    const qid = q.id;
    const lineNo = q.start_line || 1;

    const firstLine = seenInDoc.get(digest);
    if (firstLine !== undefined) {
      warnings.push(
        makeDiagnostic(
          'warning',
          'DUPLICATE_QUESTION',
          lineNo,
          `Duplicate question detected (matches question at line ${firstLine}).`,
          'sdtf.diag.DUPLICATE_QUESTION_IN_DOC',
          { firstLine }
        )
      );
      continue;
    }

    seenInDoc.set(digest, lineNo);

    const owners = existingMap.get(digest);
    if (owners && owners.size > 0) {
      const otherOwners = Array.from(owners).filter((owner) => owner && owner !== qid);
      if (otherOwners.length > 0 || qid === null) {
        const refLabel =
          otherOwners.length > 0 ? otherOwners.sort().join(', ') : 'existing bank';
        warnings.push(
          makeDiagnostic(
            'warning',
            'DUPLICATE_QUESTION',
            lineNo,
            `Question already exists in database (${refLabel}).`,
            'sdtf.diag.DUPLICATE_QUESTION_EXISTING',
            { refLabel }
          )
        );
      }
    }
  }
}

export function buildParseResult(args: {
  sourceFormat: SdtfSourceFormat;
  subjects: SdtfParsedSubject[];
  chapters: SdtfParsedChapter[];
  topics: SdtfParsedTopic[];
  glossary: SdtfParsedGlossary[];
  questions: SdtfParsedQuestion[];
  errors: SdtfDiagnostic[];
  warnings: SdtfDiagnostic[];
}): SdtfParseResult {
  const byType: Record<QuestionType, number> = {
    mcq: 0,
    multi: 0,
    tf: 0,
    short: 0,
    order: 0,
    flash: 0,
  };
  for (const q of args.questions) {
    byType[q.qtype] = (byType[q.qtype] ?? 0) + 1;
  }

  const primersCount = args.topics.reduce(
    (count, topic) => count + (topic.primer !== null ? 1 : 0),
    0
  );

  return {
    source_format: args.sourceFormat,
    valid: args.errors.length === 0,
    subjects: args.subjects,
    chapters: args.chapters,
    topics: args.topics,
    glossary: args.glossary,
    questions: args.questions,
    errors: args.errors,
    warnings: args.warnings,
    stats: {
      total_questions: args.questions.length,
      by_type: byType,
      topics: args.topics.length,
      primers: primersCount,
      glossary: args.glossary.length,
      error_count: args.errors.length,
      warning_count: args.warnings.length,
    },
  };
}
