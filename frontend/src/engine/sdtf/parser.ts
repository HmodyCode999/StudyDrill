/**
 * Deterministic, synchronous (< 5ms) SDTF v1 (StudyDrill Plain-Text Format) parser.
 * Parity contract: 100% aligned with `backend/parser/sdtf_parser.py` and verified
 * against `tests/fixtures/sdtf_golden.json`. Pure engine: zero DOM or locale strings.
 */

import type {
  OptionFeedbackMap,
  QuestionPayload,
  QuestionType,
  SdtfDiagnostic,
  SdtfParsedChapter,
  SdtfParsedGlossary,
  SdtfParsedPrimer,
  SdtfParsedQuestion,
  SdtfParsedSubject,
  SdtfParsedTopic,
  SdtfParseResult,
} from '@/types';
import {
  computeAnswerHash,
  computeNormHash,
  normalizeExistingHashes,
  type ExistingHashInput,
} from './hash';
import {
  applyDuplicateChecks,
  buildParseResult,
  checkAnswerLengthBias,
  computeLineSpan,
  ID_TAG_RE,
  makeDiagnostic,
  normalizeOptionText,
  OPTION_LETTERS,
  parseBoolToken,
  SLUG_ID_RE,
  slugify,
  splitPipes,
  stripOuterFence,
} from './linter';

const SUBJECT_HEADER_RE = /^\s*#\s*Subject\s*:\s*(.+?)\s*$/i;
const CHAPTER_HEADER_RE = /^\s*##\s*Chapter\s*:\s*(.+?)\s*$/i;
const TOPIC_HEADER_RE = /^\s*###\s*Topic\s*:\s*(.+?)\s*$/i;
const MALFORMED_HEADER_RE = /^\s*(#{1,6})\s*(Subject|Chapter|Topic)(?:\s*:\s*(.*)|\s+(.*)|\s*)$/i;
const MISSING_HASH_HEADER_RE = /^\s*(Subject|Chapter|Topic)\s*:\s*(.*)$/i;
const UNKNOWN_HASH_HEADER_RE = /^\s*(#{1,6})\s+(.+?)\s*$/;

const SUMMARY_RE = /^\s*Summary\s*:\s*(.+?)\s*$/i;
const POINT_RE = /^\s*Point\s*:\s*(.+?)\s*$/i;
const COMPARE_RE = /^\s*Compare\s*:\s*(.+?)\s*$/i;
const TERM_RE = /^\s*Term\s*:\s*(.+?)\s*$/i;
const ICON_RE = /^\s*Icon\s*:\s*(.+?)\s*$/i;
const COLOR_RE = /^\s*Color\s*:\s*(.+?)\s*$/i;
const DESC_RE = /^\s*Desc\s*:\s*(.+?)\s*$/i;
const GUIDE_START_RE = /^\s*<<<Guide\s*:\s*(.+?)\s*$/i;
const GUIDE_END_RE = /^\s*>>>\s*$/;
const EMPTY_PRIMER_DIRECTIVE_RE = /^\s*(Summary|Point|Compare|Term)\s*:\s*$/i;
const MALFORMED_PRIMER_DIRECTIVE_RE = /^\s*(Summary|Point|Compare|Term)\s*([=\-\u2013])\s*(.*)$/i;

const MALFORMED_ID_TAG_RE = /^\s*\[@id\b.*$/i;
const Q_PREFIX_RE = /^\s*Q\s*:\s*(.+)$/;
const OPTION_RE = /^\s*(\*)?([A-H]):\s*(.*)$/;
const MALFORMED_OPTION_STAR_RE = /^\s*(\*\s+|\*{2,}\s*)([A-H]):\s*(.*)$/;
const MALFORMED_OPTION_DELIM_RE = /^\s*(\*)?([A-H])\s*([).\-\u2013])\s+(.+)$/;
const OPTION_OUT_OF_RANGE_RE = /^\s*(\*)?([I-PR-Z]):\s*(.*)$/;
const FEEDBACK_RE = /^\s*([a-h]):\s*(.*)$/;
const ORDER_RE = /^\s*(\d+): ?(.+)$/;
const MALFORMED_ORDER_DELIM_RE = /^\s*(\d+)\s*([).\-\u2013])\s+(.+)$/;
const NEXT_ORDER_LOOKAHEAD_RE = /^\s*\d+\s*[:).\-\u2013]\s+.+$/;
const BULLET_RE = /^\s*-\s+(.+)$/;
const EMPTY_BULLET_RE = /^\s*-\s*$/;

const ANS_RE = /^\s*(?:Ans|Answer)\s*:\s*(.+?)\s*$/i;
const EMPTY_ANS_RE = /^\s*(Ans|Answer)\s*:\s*$/i;
const EMPTY_META_DIRECTIVE_RE = /^\s*(Ans|Answer|Explain|Hint|Ref|Tags|Source)\s*:\s*$/i;
const ORPHAN_META_DIRECTIVE_RE = /^\s*(Ans|Answer|Hint|Ref|Tags|Source)\s*:\s*(.+?)\s*$/i;
const MALFORMED_META_DIRECTIVE_RE =
  /^\s*(Ans|Answer|Explain|Hint|Ref|Tags|Source)(?:\s*([=\-\u2013])\s*(.*)|\s+(.+))$/i;
const EXPLAIN_RE = /^\s*Explain\s*:\s*(.*)$/i;
const HINT_RE = /^\s*Hint\s*:\s*(.*)$/i;
const REF_RE = /^\s*Ref\s*:\s*(.*)$/i;
const TAGS_RE = /^\s*Tags\s*:\s*(.*)$/i;
const SOURCE_RE = /^\s*Source\s*:\s*(.*)$/i;

const SEPARATOR_RE = /^\s*-{3,}\s*$/;
const VS_MAXSPLIT_RE = /^(.*?)\s+vs\.?\s+(.*)$/i;
// Includes Arabic comma (\u060c) to match Python parser token separators.
const ANS_TOKEN_SPLIT_RE = /[\s,&\u060c]+/;
const TAGS_SPLIT_RE = /[,\u060c]/;

interface OptionEntry {
  letter: string;
  text: string;
  starred: boolean;
  line: number;
}

interface QuestionBlock {
  startLine: number;
  endLine: number;
  explicitId: string | null;
  subjectId: string | null;
  chapterId: string | null;
  topicSlug: string | null;
  promptLines: string[];
  bodyKind: 'choice' | 'order' | 'flash' | null;
  options: OptionEntry[];
  optionsByLetter: Map<string, number>;
  optionNormTexts: Map<string, number>;
  optionFeedback: Map<string, string>;
  orderItems: Array<{ num: number; text: string; line: number }>;
  flashBullets: Array<{ text: string; line: number }>;
  ansValue: string | null;
  ansLine: number | null;
  explanationLines: string[];
  hint: string;
  ref: string;
  source: string;
  tags: string[];
  hasFatalError: boolean;
}

function createQuestionBlock(
  lineNo: number,
  context: {
    explicitId?: string | null;
    subjectId: string | null;
    chapterId: string | null;
    topicSlug: string | null;
  }
): QuestionBlock {
  return {
    startLine: lineNo,
    endLine: lineNo,
    explicitId: context.explicitId ?? null,
    subjectId: context.subjectId,
    chapterId: context.chapterId,
    topicSlug: context.topicSlug,
    promptLines: [],
    bodyKind: null,
    options: [],
    optionsByLetter: new Map(),
    optionNormTexts: new Map(),
    optionFeedback: new Map(),
    orderItems: [],
    flashBullets: [],
    ansValue: null,
    ansLine: null,
    explanationLines: [],
    hint: '',
    ref: '',
    source: '',
    tags: [],
    hasFatalError: false,
  };
}

function hasBodyOrMeta(block: QuestionBlock): boolean {
  return Boolean(
    block.bodyKind ||
      block.options.length > 0 ||
      block.orderItems.length > 0 ||
      block.flashBullets.length > 0 ||
      block.ansValue !== null ||
      block.explanationLines.length > 0 ||
      block.hint ||
      block.ref ||
      block.tags.length > 0 ||
      block.source
  );
}

function parseChoiceAnswerLetters(
  ansRaw: string,
  optionsByLetter: Map<string, number>,
  lineNo: number,
  errors: SdtfDiagnostic[]
): string[] | null {
  const tokens = ansRaw
    .split(ANS_TOKEN_SPLIT_RE)
    .map((tok) => tok.trim().toUpperCase())
    .filter(Boolean);

  if (tokens.length === 0) {
    errors.push(
      makeDiagnostic(
        'error',
        'INVALID_ANSWER_LETTER',
        lineNo,
        'Empty Ans: specification.',
        'sdtf.diag.INVALID_ANSWER_LETTER_EMPTY'
      )
    );
    return null;
  }

  const letters: string[] = [];
  for (const tok of tokens) {
    if (tok.length !== 1 || !OPTION_LETTERS.includes(tok)) {
      errors.push(
        makeDiagnostic(
          'error',
          'INVALID_ANSWER_LETTER',
          lineNo,
          `Invalid answer letter '${tok}' in 'Ans: ${ansRaw}'.`,
          'sdtf.diag.INVALID_ANSWER_LETTER_TOKEN',
          { token: tok, ansRaw }
        )
      );
      return null;
    }
    if (!optionsByLetter.has(tok)) {
      errors.push(
        makeDiagnostic(
          'error',
          'INVALID_ANSWER_LETTER',
          lineNo,
          `Answer letter '${tok}' does not match any declared option.`,
          'sdtf.diag.INVALID_ANSWER_LETTER_UNDECLARED',
          { token: tok }
        )
      );
      return null;
    }
    if (!letters.includes(tok)) {
      letters.push(tok);
    }
  }
  return letters;
}

function buildQuestionDto(
  block: QuestionBlock,
  qtype: QuestionType,
  prompt: string,
  payload: QuestionPayload,
  explanation: string
): SdtfParsedQuestion {
  return {
    id: block.explicitId,
    qtype,
    prompt,
    payload,
    explanation,
    hint: block.hint.trim(),
    ref: block.ref.trim(),
    source: block.source.trim(),
    tags: [...block.tags],
    topic_slug: block.topicSlug,
    chapter_id: block.chapterId,
    subject_id: block.subjectId,
    norm_hash: computeNormHash(qtype, prompt),
    answer_hash: computeAnswerHash(qtype, payload),
    start_line: block.startLine,
    end_line: block.endLine,
  };
}

function finalizeBlock(
  block: QuestionBlock,
  errors: SdtfDiagnostic[],
  warnings: SdtfDiagnostic[]
): SdtfParsedQuestion | null {
  const prompt = block.promptLines.join('\n').trim();
  if (!prompt) {
    if (!block.hasFatalError) {
      errors.push(
        makeDiagnostic(
          'error',
          'MISSING_PROMPT',
          block.startLine,
          'Question block is missing a prompt before its answer/options.'
        )
      );
    }
    return null;
  }

  if (block.hasFatalError) {
    return null;
  }

  const explanation = block.explanationLines.join('\n').trim();

  if (block.bodyKind === 'choice') {
    if (block.options.length < 2) {
      errors.push(
        makeDiagnostic(
          'error',
          'TOO_FEW_OPTIONS',
          block.startLine,
          'Choice question must declare at least 2 options.'
        )
      );
      return null;
    }

    const starredLetters = block.options
      .filter((opt) => opt.starred)
      .map((opt) => opt.letter);
    let ansLetters: string[] | null = null;
    if (block.ansValue !== null) {
      ansLetters = parseChoiceAnswerLetters(
        block.ansValue,
        block.optionsByLetter,
        block.ansLine ?? block.endLine,
        errors
      );
      if (ansLetters === null) return null;
    }

    let correctLetters: string[];
    if (starredLetters.length > 0 && ansLetters !== null) {
      const starredSet = new Set(starredLetters);
      const ansSet = new Set(ansLetters);
      const setsEqual =
        starredSet.size === ansSet.size &&
        Array.from(starredSet).every((letter) => ansSet.has(letter));
      if (!setsEqual) {
        errors.push(
          makeDiagnostic(
            'error',
            'ANSWER_CONFLICT',
            block.ansLine ?? block.endLine,
            `Answer conflict: starred option(s) [${starredLetters.join(', ')}] disagree with 'Ans: ${block.ansValue}' ([${ansLetters.join(', ')}]).`,
            'sdtf.diag.ANSWER_CONFLICT',
            {
              starred: starredLetters.join(', '),
              ansRaw: block.ansValue ?? '',
              ansLetters: ansLetters.join(', '),
            }
          )
        );
        return null;
      }
      correctLetters = starredLetters;
    } else if (starredLetters.length > 0) {
      correctLetters = starredLetters;
    } else if (ansLetters !== null) {
      correctLetters = ansLetters;
    } else {
      errors.push(
        makeDiagnostic(
          'error',
          'MISSING_ANSWER',
          block.startLine,
          "Missing correct answer: mark option(s) with '*' or provide an 'Ans:' line."
        )
      );
      return null;
    }

    const expectedLetters = OPTION_LETTERS.slice(0, block.options.length).split('');
    const actualLetters = block.options.map((opt) => opt.letter);
    const isContiguous =
      actualLetters.length === expectedLetters.length &&
      actualLetters.every((letter, idx) => letter === expectedLetters[idx]);
    if (!isContiguous) {
      warnings.push(
        makeDiagnostic(
          'warning',
          'NON_CONTIGUOUS_OPTION_LETTERS',
          block.options[0]!.line,
          `Option letters [${actualLetters.join(', ')}] are not contiguous starting at A.`,
          'sdtf.diag.NON_CONTIGUOUS_OPTION_LETTERS',
          { letters: actualLetters.join(', ') }
        )
      );
    }

    if (block.options.length === 2) {
      const opt0 = block.options[0]!;
      const opt1 = block.options[1]!;
      const b0 = parseBoolToken(opt0.text);
      const b1 = parseBoolToken(opt1.text);
      if (b0 !== null && b1 !== null && b0 !== b1) {
        if (correctLetters.length !== 1) {
          errors.push(
            makeDiagnostic(
              'error',
              'ANSWER_CONFLICT',
              block.startLine,
              'True/False question cannot have multiple correct answers.',
              'sdtf.diag.ANSWER_CONFLICT_TF'
            )
          );
          return null;
        }
        const chosenIdx = block.optionsByLetter.get(correctLetters[0]!)!;
        const tfAnswer = Boolean(chosenIdx === 0 ? b0 : b1);
        const trueLetter = b0 ? opt0.letter : opt1.letter;
        const falseLetter = b0 ? opt1.letter : opt0.letter;
        const tfFeedback: OptionFeedbackMap = {};
        if (block.optionFeedback.has(trueLetter)) {
          tfFeedback.A = block.optionFeedback.get(trueLetter)!;
        }
        if (block.optionFeedback.has(falseLetter)) {
          tfFeedback.B = block.optionFeedback.get(falseLetter)!;
        }
        return buildQuestionDto(
          block,
          'tf',
          prompt,
          { answer: tfAnswer, option_feedback: tfFeedback },
          explanation
        );
      }
    }

    const canonicalFeedback: OptionFeedbackMap = {};
    block.options.forEach((opt, idx) => {
      const fb = block.optionFeedback.get(opt.letter);
      if (fb !== undefined) {
        canonicalFeedback[OPTION_LETTERS[idx]!] = fb;
      }
    });

    const optionsList = block.options.map((opt) => opt.text);
    const optionLines = block.options.map((opt) => opt.line);
    const answerIndices = correctLetters
      .map((letter) => block.optionsByLetter.get(letter)!)
      .sort((a, b) => a - b);

    if (answerIndices.length === 1) {
      const ansIdx = answerIndices[0]!;
      const biasWarning = checkAnswerLengthBias(optionsList, ansIdx, optionLines);
      if (biasWarning) {
        warnings.push(biasWarning);
      }
      return buildQuestionDto(
        block,
        'mcq',
        prompt,
        {
          options: optionsList,
          answer: ansIdx,
          option_feedback: canonicalFeedback,
        },
        explanation
      );
    }

    return buildQuestionDto(
      block,
      'multi',
      prompt,
      {
        options: optionsList,
        answers: answerIndices,
        option_feedback: canonicalFeedback,
      },
      explanation
    );
  }

  if (block.bodyKind === 'order') {
    if (block.orderItems.length < 2) {
      errors.push(
        makeDiagnostic(
          'error',
          'TOO_FEW_ORDER_ITEMS',
          block.startLine,
          'Ordering question requires at least 2 numbered items (1:, 2:, ...).'
        )
      );
      return null;
    }
    const nums = block.orderItems.map((item) => item.num);
    const isSequential = nums.every((num, idx) => num === idx + 1);
    if (!isSequential) {
      warnings.push(
        makeDiagnostic(
          'warning',
          'NON_SEQUENTIAL_ORDER_NUMBERS',
          block.orderItems[0]!.line,
          `Ordering step numbers [${nums.join(', ')}] are not sequential starting from 1.`,
          'sdtf.diag.NON_SEQUENTIAL_ORDER_NUMBERS',
          { numbers: nums.join(', ') }
        )
      );
    }
    return buildQuestionDto(
      block,
      'order',
      prompt,
      { items: block.orderItems.map((item) => item.text) },
      explanation
    );
  }

  if (block.bodyKind === 'flash') {
    return buildQuestionDto(
      block,
      'flash',
      prompt,
      { bullets: block.flashBullets.map((b) => b.text) },
      explanation
    );
  }

  if (block.ansValue !== null) {
    const rawAns = block.ansValue.trim();
    if (!rawAns.includes('|')) {
      const boolVal = parseBoolToken(rawAns);
      if (boolVal !== null) {
        return buildQuestionDto(
          block,
          'tf',
          prompt,
          { answer: boolVal, option_feedback: {} },
          explanation
        );
      }
    }
    const accepted = splitPipes(rawAns).filter(Boolean);
    if (accepted.length === 0) {
      errors.push(
        makeDiagnostic(
          'error',
          'MISSING_ANSWER',
          block.ansLine ?? block.startLine,
          "Short-answer 'Ans:' line must contain at least one accepted answer.",
          'sdtf.diag.MISSING_ANSWER_SHORT'
        )
      );
      return null;
    }
    return buildQuestionDto(block, 'short', prompt, { accepted }, explanation);
  }

  const snippet = prompt.slice(0, 60);
  errors.push(
    makeDiagnostic(
      'error',
      'UNRECOGNIZED_QUESTION_BLOCK',
      block.startLine,
      'Incomplete text block: expected options (A:/B:), an answer line (Ans:), ordering steps (1:/2:), or flashcard bullets (- ).',
      'sdtf.diag.UNRECOGNIZED_QUESTION_BLOCK',
      undefined,
      { offendingText: snippet }
    )
  );
  return null;
}

function parsePointOrTermFields(rawValue: string): [string, string, string, string] {
  const parts = splitPipes(rawValue);
  if (parts.length === 1) return [parts[0] ?? '', '', '', ''];
  if (parts.length === 2) return [parts[0] ?? '', '', parts[1] ?? '', ''];
  if (parts.length === 3) return [parts[0] ?? '', parts[1] ?? '', parts[2] ?? '', ''];
  return [parts[0] ?? '', parts[1] ?? '', parts[2] ?? '', parts.slice(3).join(' | ')];
}

function parseCompareFields(rawValue: string): [string, string, string] | null {
  const parts = splitPipes(rawValue);
  if (parts.length >= 3) {
    return [parts[0] ?? '', parts[1] ?? '', parts.slice(2).join(' | ')];
  }
  if (parts.length === 2) {
    const leftMatch = VS_MAXSPLIT_RE.exec(parts[0] ?? '');
    if (leftMatch) {
      return [leftMatch[1]!.trim(), leftMatch[2]!.trim(), parts[1] ?? ''];
    }
    return [parts[0] ?? '', '', parts[1] ?? ''];
  }
  return null;
}

export function parseSdtf(
  rawText: string,
  options?: { existingHashes?: ExistingHashInput }
): SdtfParseResult {
  const { cleanText, lineOffset } = stripOuterFence(rawText || '');
  if (!cleanText.trim()) {
    return buildParseResult({
      sourceFormat: 'sdtf',
      subjects: [],
      chapters: [],
      topics: [],
      glossary: [],
      questions: [],
      errors: [],
      warnings: [],
    });
  }

  const subjects: SdtfParsedSubject[] = [];
  const chapters: SdtfParsedChapter[] = [];
  const topics: SdtfParsedTopic[] = [];
  const glossary: SdtfParsedGlossary[] = [];
  const questions: SdtfParsedQuestion[] = [];
  const errors: SdtfDiagnostic[] = [];
  const warnings: SdtfDiagnostic[] = [];

  let currentSubjectId: string | null = null;
  let currentSubject: SdtfParsedSubject | null = null;
  let currentChapterId: string | null = null;
  let currentChapter: SdtfParsedChapter | null = null;
  let currentTopic: SdtfParsedTopic | null = null;
  let activeGuide: { id: string; title: string; line: number; lines: string[] } | null = null;
  let block: QuestionBlock | null = null;

  const flushGuide = () => {
    if (activeGuide === null) return;
    const guideContent = activeGuide.lines.join('\n').trim();
    if (guideContent && currentChapter !== null) {
      if (!currentChapter.guides) currentChapter.guides = [];
      currentChapter.guides.push({
        id: activeGuide.id,
        title: activeGuide.title,
        content: guideContent,
        line: activeGuide.line,
      });
    }
    activeGuide = null;
  };

  const flushBlock = () => {
    if (block === null) return;
    const parsedQ = finalizeBlock(block, errors, warnings);
    if (parsedQ !== null) {
      questions.push(parsedQ);
    }
    block = null;
  };

  const ensurePrimer = (topicObj: SdtfParsedTopic): SdtfParsedPrimer => {
    if (topicObj.primer === null) {
      topicObj.primer = { summary: '', points: [], compare: [] };
    }
    return topicObj.primer;
  };

  const ensureBlock = (lineNo: number): QuestionBlock => {
    if (block === null) {
      block = createQuestionBlock(lineNo, {
        subjectId: currentSubjectId,
        chapterId: currentChapterId,
        topicSlug: currentTopic ? currentTopic.slug : null,
      });
    } else {
      block.endLine = lineNo;
    }
    return block;
  };

  const lines = cleanText.split('\n');
  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx]!;
    const lineNo = idx + 1 + lineOffset;
    const stripped = rawLine.trim();

    if (activeGuide !== null) {
      if (GUIDE_END_RE.test(rawLine)) {
        flushGuide();
      } else {
        const unescaped = rawLine.trimStart().startsWith('\\>>>')
          ? rawLine.replace('\\>>>', '>>>')
          : rawLine;
        activeGuide.lines.push(unescaped);
      }
      continue;
    }

    if (!stripped || SEPARATOR_RE.test(rawLine)) {
      flushBlock();
      continue;
    }

    let m = SUBJECT_HEADER_RE.exec(rawLine);
    if (m) {
      flushBlock();
      const parts = splitPipes(m[1]!);
      const name = parts[0] ?? '';
      let nameEn = '';
      let code = '';
      let subId: string | null = null;
      if (parts.length === 2) {
        if (SLUG_ID_RE.test(parts[1]!)) {
          subId = parts[1]!.toLowerCase();
        } else {
          nameEn = parts[1]!;
        }
      } else if (parts.length === 3) {
        nameEn = parts[1]!;
        code = parts[2]!;
      } else if (parts.length >= 4) {
        nameEn = parts[1]!;
        code = parts[2]!;
        subId = slugify(parts[3]!, 'subject');
      }
      const resolvedId = subId || slugify(nameEn || name, 'subject');
      currentSubjectId = resolvedId;
      currentChapterId = null;
      currentChapter = null;
      currentTopic = null;
      const subObj: SdtfParsedSubject = {
        id: resolvedId,
        name,
        name_en: nameEn,
        code,
        icon: '',
        color: '',
        description: '',
        line: lineNo,
      };
      subjects.push(subObj);
      currentSubject = subObj;
      continue;
    }

    m = CHAPTER_HEADER_RE.exec(rawLine);
    if (m) {
      flushBlock();
      const parts = splitPipes(m[1]!);
      const name = parts[0] ?? '';
      let nameEn = '';
      let chId: string | null = null;
      if (parts.length === 2) {
        if (SLUG_ID_RE.test(parts[1]!)) {
          chId = parts[1]!.toLowerCase();
        } else {
          nameEn = parts[1]!;
        }
      } else if (parts.length >= 3) {
        nameEn = parts[1]!;
        chId = slugify(parts[2]!, 'chapter');
      }
      const resolvedCid = chId || slugify(nameEn || name, 'chapter');
      currentChapterId = resolvedCid;
      currentTopic = null;
      const chObj: SdtfParsedChapter = {
        id: resolvedCid,
        name,
        name_en: nameEn,
        description: '',
        guides: [],
        subject_id: currentSubjectId,
        line: lineNo,
      };
      chapters.push(chObj);
      currentChapter = chObj;
      continue;
    }

    m = TOPIC_HEADER_RE.exec(rawLine);
    if (m) {
      flushBlock();
      const parts = splitPipes(m[1]!);
      const title = parts[0] ?? '';
      const slug =
        parts.length >= 2 && parts[1]
          ? slugify(parts[1], 'topic')
          : slugify(title, 'topic');
      const topicObj: SdtfParsedTopic = {
        title,
        slug,
        chapter_id: currentChapterId,
        subject_id: currentSubjectId,
        line: lineNo,
        primer: null,
      };
      topics.push(topicObj);
      currentTopic = topicObj;
      continue;
    }

    const mBadHdr = MALFORMED_HEADER_RE.exec(rawLine);
    if (mBadHdr) {
      flushBlock();
      const kindLower = mBadHdr[2]!.toLowerCase();
      const expectedPrefix =
        kindLower === 'subject'
          ? '# Subject:'
          : kindLower === 'chapter'
            ? '## Chapter:'
            : '### Topic:';
      const span = computeLineSpan(rawLine);
      errors.push(
        makeDiagnostic(
          'error',
          'MALFORMED_HEADER',
          lineNo,
          `Malformed header '${span.offendingText}'; expected '${expectedPrefix} <title>'.`,
          'sdtf.diag.MALFORMED_HEADER',
          { snippet: span.offendingText, expectedPrefix },
          span
        )
      );
      continue;
    }

    if (block === null || (block.promptLines.length === 0 && !hasBodyOrMeta(block))) {
      const mNoHash = MISSING_HASH_HEADER_RE.exec(rawLine);
      if (mNoHash) {
        flushBlock();
        const kindLower = mNoHash[1]!.toLowerCase();
        const expectedPrefix =
          kindLower === 'subject'
            ? '# Subject:'
            : kindLower === 'chapter'
              ? '## Chapter:'
              : '### Topic:';
        const span = computeLineSpan(rawLine);
        errors.push(
          makeDiagnostic(
            'error',
            'MALFORMED_HEADER',
            lineNo,
            `Header '${span.offendingText}' is missing its '#' prefix; expected '${expectedPrefix} <title>'.`,
            'sdtf.diag.MALFORMED_HEADER',
            { snippet: span.offendingText, expectedPrefix },
            span
          )
        );
        continue;
      }

      const mUnknownHdr = UNKNOWN_HASH_HEADER_RE.exec(rawLine);
      if (mUnknownHdr) {
        flushBlock();
        const span = computeLineSpan(rawLine);
        errors.push(
          makeDiagnostic(
            'error',
            'UNKNOWN_HEADER_SYNTAX',
            lineNo,
            `Unrecognized header '${span.offendingText}'; use '# Subject:', '## Chapter:', or '### Topic:'.`,
            'sdtf.diag.UNKNOWN_HEADER_SYNTAX',
            { snippet: span.offendingText },
            span
          )
        );
        continue;
      }
    }

    m = ID_TAG_RE.exec(rawLine);
    if (m) {
      flushBlock();
      const rawId = m[1]!.trim();
      if (!rawId) {
        const span = computeLineSpan(rawLine);
        errors.push(
          makeDiagnostic(
            'error',
            'INVALID_ID_TAG',
            lineNo,
            'Empty [@id:] tag.',
            'sdtf.diag.INVALID_ID_TAG',
            undefined,
            span
          )
        );
        continue;
      }
      block = createQuestionBlock(lineNo, {
        explicitId: rawId,
        subjectId: currentSubjectId,
        chapterId: currentChapterId,
        topicSlug: currentTopic ? currentTopic.slug : null,
      });
      continue;
    }

    const mBadId = MALFORMED_ID_TAG_RE.exec(rawLine);
    if (mBadId) {
      flushBlock();
      const span = computeLineSpan(rawLine);
      errors.push(
        makeDiagnostic(
          'error',
          'MALFORMED_ID_TAG',
          lineNo,
          `Malformed [@id] tag '${span.offendingText}'; expected '[@id: question-id]'.`,
          'sdtf.diag.MALFORMED_ID_TAG',
          { snippet: span.offendingText },
          span
        )
      );
      continue;
    }

    const inFreshQuestion = block !== null && !hasBodyOrMeta(block);
    if (!inFreshQuestion) {
      const mEmptyDir = EMPTY_PRIMER_DIRECTIVE_RE.exec(rawLine);
      if (mEmptyDir) {
        flushBlock();
        const directive = `${mEmptyDir[1]}:`;
        const span = computeLineSpan(rawLine, directive);
        errors.push(
          makeDiagnostic(
            'error',
            'EMPTY_DIRECTIVE_VALUE',
            lineNo,
            `Directive '${directive}' is missing its value.`,
            'sdtf.diag.EMPTY_DIRECTIVE_VALUE',
            { directive },
            span
          )
        );
        continue;
      }
      const mBadPDir = MALFORMED_PRIMER_DIRECTIVE_RE.exec(rawLine);
      if (mBadPDir) {
        flushBlock();
        const kw = mBadPDir[1]!;
        const badDelim = mBadPDir[2]!;
        const badTok = rawLine.includes(`${kw} ${badDelim}`)
          ? `${kw} ${badDelim}`
          : `${kw}${badDelim}`;
        const span = computeLineSpan(rawLine, badTok);
        errors.push(
          makeDiagnostic(
            'error',
            'MALFORMED_DIRECTIVE',
            lineNo,
            `Use colon ':' after directive ('${kw}: ...') instead of '${badDelim}'.`,
            'sdtf.diag.MALFORMED_DIRECTIVE',
            { directive: kw, fixed: `${kw}:` },
            span
          )
        );
        continue;
      }
      const mSum = SUMMARY_RE.exec(rawLine);
      if (mSum) {
        flushBlock();
        if (currentTopic === null) {
          warnings.push(
            makeDiagnostic(
              'warning',
              'ORPHAN_PRIMER_DIRECTIVE',
              lineNo,
              "'Summary:' appeared before any '### Topic:' header.",
              'sdtf.diag.ORPHAN_PRIMER_DIRECTIVE',
              { directive: 'Summary:' }
            )
          );
        } else {
          ensurePrimer(currentTopic).summary = mSum[1]!.trim();
        }
        continue;
      }

      const mPt = POINT_RE.exec(rawLine);
      if (mPt) {
        flushBlock();
        if (currentTopic === null) {
          warnings.push(
            makeDiagnostic(
              'warning',
              'ORPHAN_PRIMER_DIRECTIVE',
              lineNo,
              "'Point:' appeared before any '### Topic:' header.",
              'sdtf.diag.ORPHAN_PRIMER_DIRECTIVE',
              { directive: 'Point:' }
            )
          );
        } else {
          const [term, ar, def, example] = parsePointOrTermFields(mPt[1]!);
          if (term) {
            ensurePrimer(currentTopic).points.push({ term, ar, def, example });
          }
        }
        continue;
      }

      const mCmp = COMPARE_RE.exec(rawLine);
      if (mCmp) {
        flushBlock();
        if (currentTopic === null) {
          warnings.push(
            makeDiagnostic(
              'warning',
              'ORPHAN_PRIMER_DIRECTIVE',
              lineNo,
              "'Compare:' appeared before any '### Topic:' header.",
              'sdtf.diag.ORPHAN_PRIMER_DIRECTIVE',
              { directive: 'Compare:' }
            )
          );
        } else {
          const parsedCmp = parseCompareFields(mCmp[1]!);
          if (parsedCmp !== null) {
            const [a, b, diff] = parsedCmp;
            ensurePrimer(currentTopic).compare.push({ a, b, diff });
          } else {
            const span = computeLineSpan(rawLine);
            warnings.push(
              makeDiagnostic(
                'warning',
                'MALFORMED_COMPARE_DIRECTIVE',
                lineNo,
                "Compare: directive is missing '|' separator (expected 'Compare: A vs B | difference').",
                'sdtf.diag.MALFORMED_COMPARE_DIRECTIVE',
                undefined,
                span
              )
            );
          }
        }
        continue;
      }

      const mTerm = TERM_RE.exec(rawLine);
      if (mTerm) {
        flushBlock();
        const [term, ar, definition, example] = parsePointOrTermFields(mTerm[1]!);
        if (term) {
          glossary.push({
            term,
            ar,
            definition,
            example,
            topic_slug: currentTopic ? currentTopic.slug : null,
            chapter_id: currentChapterId,
            line: lineNo,
          });
        }
        continue;
      }

      const mGuide = GUIDE_START_RE.exec(rawLine);
      if (mGuide) {
        flushBlock();
        const gParts = splitPipes(mGuide[1]!);
        const gTitle = gParts[0] || 'Guide';
        const gId =
          gParts.length >= 2 && gParts[1]
            ? slugify(gParts[1], 'guide')
            : slugify(gTitle, 'guide');
        activeGuide = {
          id: gId,
          title: gTitle,
          line: lineNo,
          lines: [],
        };
        continue;
      }

      if (currentSubject !== null && currentChapter === null && currentTopic === null) {
        const mIcon = ICON_RE.exec(rawLine);
        if (mIcon) {
          flushBlock();
          currentSubject.icon = mIcon[1]!.trim();
          continue;
        }
        const mColor = COLOR_RE.exec(rawLine);
        if (mColor) {
          flushBlock();
          currentSubject.color = mColor[1]!.trim();
          continue;
        }
      }

      const mDesc = DESC_RE.exec(rawLine);
      if (mDesc) {
        const descVal = mDesc[1]!.trim();
        if (currentChapter !== null && currentTopic === null) {
          flushBlock();
          currentChapter.description = descVal;
          continue;
        }
        if (currentSubject !== null && currentChapter === null && currentTopic === null) {
          flushBlock();
          currentSubject.description = descVal;
          continue;
        }
      }
    }

    const qb = ensureBlock(lineNo);

    if (qb.promptLines.length === 0 && !hasBodyOrMeta(qb)) {
      const mQ = Q_PREFIX_RE.exec(rawLine);
      if (mQ) {
        qb.promptLines.push(mQ[1]!.trim());
        continue;
      }
    }

    const mBadStar = MALFORMED_OPTION_STAR_RE.exec(rawLine);
    if (mBadStar) {
      const badTok = `${mBadStar[1]}${mBadStar[2]}:`;
      const fixedTok = `*${mBadStar[2]}:`;
      const span = computeLineSpan(rawLine, badTok);
      errors.push(
        makeDiagnostic(
          'error',
          'MALFORMED_OPTION_STAR',
          lineNo,
          `Malformed correct-answer marker '${badTok}'; write '${fixedTok}' without spaces or extra stars.`,
          'sdtf.diag.MALFORMED_OPTION_STAR',
          { token: badTok, fixed: fixedTok },
          span
        )
      );
      qb.hasFatalError = true;
      continue;
    }

    const mOpt = OPTION_RE.exec(rawLine);
    if (mOpt) {
      const starred = Boolean(mOpt[1]);
      const letter = mOpt[2]!;
      const optText = mOpt[3]!.trim();
      const marker = starred ? `*${letter}:` : `${letter}:`;
      if (!optText) {
        const span = computeLineSpan(rawLine, marker);
        errors.push(
          makeDiagnostic(
            'error',
            'EMPTY_OPTION_TEXT',
            lineNo,
            `Option '${marker}' has no text after the colon.`,
            'sdtf.diag.EMPTY_OPTION_TEXT',
            { marker },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
      if (qb.bodyKind !== null && qb.bodyKind !== 'choice') {
        const span = computeLineSpan(rawLine, marker);
        errors.push(
          makeDiagnostic(
            'error',
            'MIXED_QUESTION_SYNTAX',
            lineNo,
            `Cannot mix option '${letter}:' with '${qb.bodyKind}' syntax.`,
            'sdtf.diag.MIXED_QUESTION_SYNTAX',
            { token: `${letter}:`, bodyKind: qb.bodyKind },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
      qb.bodyKind = 'choice';
      if (qb.optionsByLetter.has(letter)) {
        const span = computeLineSpan(rawLine, marker);
        errors.push(
          makeDiagnostic(
            'error',
            'DUPLICATE_OPTION_LETTER',
            lineNo,
            `Duplicate option letter '${letter}:' in the same question.`,
            'sdtf.diag.DUPLICATE_OPTION_LETTER',
            { letter },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
      const normOpt = normalizeOptionText(optText);
      const firstOptLine = qb.optionNormTexts.get(normOpt);
      if (firstOptLine !== undefined) {
        const span = computeLineSpan(rawLine, optText);
        errors.push(
          makeDiagnostic(
            'error',
            'DUPLICATE_OPTION',
            lineNo,
            `Duplicate option text '${optText}' (already declared at line ${firstOptLine}).`,
            'sdtf.diag.DUPLICATE_OPTION',
            { optionText: optText, firstLine: firstOptLine },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
      qb.optionsByLetter.set(letter, qb.options.length);
      qb.optionNormTexts.set(normOpt, lineNo);
      qb.options.push({ letter, text: optText, starred, line: lineNo });
      continue;
    }

    if (qb.bodyKind === 'choice') {
      const mOor = OPTION_OUT_OF_RANGE_RE.exec(rawLine);
      if (mOor) {
        const badLetter = mOor[2]!;
        const badTok = `${mOor[1] ? '*' : ''}${badLetter}:`;
        const span = computeLineSpan(rawLine, badTok);
        errors.push(
          makeDiagnostic(
            'error',
            'OPTION_LETTER_OUT_OF_RANGE',
            lineNo,
            `Option letter '${badLetter}:' is out of range (supported options: A: to H:).`,
            'sdtf.diag.OPTION_LETTER_OUT_OF_RANGE',
            { letter: badLetter },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
    }

    if (qb.promptLines.length > 0 || qb.bodyKind === 'choice') {
      const mBadDelim = MALFORMED_OPTION_DELIM_RE.exec(rawLine);
      if (mBadDelim) {
        const star = mBadDelim[1] ? '*' : '';
        const letter = mBadDelim[2]!;
        const delim = mBadDelim[3]!;
        const badTok = `${star}${letter}${delim}`;
        const fixed = `${star}${letter}:`;
        const span = computeLineSpan(rawLine, badTok);
        errors.push(
          makeDiagnostic(
            'error',
            'MALFORMED_OPTION_DELIMITER',
            lineNo,
            `Use colon ':' after option letter ('${fixed}') instead of '${delim}'.`,
            'sdtf.diag.MALFORMED_OPTION_DELIMITER',
            { token: badTok, fixed, delim },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
    }

    const mFb = FEEDBACK_RE.exec(rawLine);
    if (mFb && qb.promptLines.length > 0) {
      const fbLetter = mFb[1]!.toUpperCase();
      const fbText = mFb[2]!.trim();
      const rawFbTok = `${mFb[1]}:`;
      if (!qb.optionsByLetter.has(fbLetter)) {
        const span = computeLineSpan(rawLine, rawFbTok);
        errors.push(
          makeDiagnostic(
            'error',
            'ORPHAN_OPTION_FEEDBACK',
            lineNo,
            `Feedback '${mFb[1]}:' has no matching uppercase option '${fbLetter}:'.`,
            'sdtf.diag.ORPHAN_OPTION_FEEDBACK',
            { rawLetter: mFb[1]!, letter: fbLetter },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
      if (!fbText) {
        const span = computeLineSpan(rawLine, rawFbTok);
        errors.push(
          makeDiagnostic(
            'error',
            'EMPTY_FEEDBACK_TEXT',
            lineNo,
            `Feedback '${mFb[1]}:' has no explanation text after the colon.`,
            'sdtf.diag.EMPTY_FEEDBACK_TEXT',
            { rawLetter: mFb[1]!, letter: fbLetter },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
      if (qb.optionFeedback.has(fbLetter)) {
        const span = computeLineSpan(rawLine, rawFbTok);
        warnings.push(
          makeDiagnostic(
            'warning',
            'DUPLICATE_OPTION_FEEDBACK',
            lineNo,
            `Duplicate feedback for option '${fbLetter}:'; keeping latest.`,
            'sdtf.diag.DUPLICATE_OPTION_FEEDBACK',
            { letter: fbLetter },
            span
          )
        );
      }
      qb.optionFeedback.set(fbLetter, fbText);
      continue;
    }

    const mOrd = ORDER_RE.exec(rawLine);
    if (mOrd) {
      if (qb.bodyKind !== null && qb.bodyKind !== 'order') {
        const tok = `${mOrd[1]}:`;
        const span = computeLineSpan(rawLine, tok);
        errors.push(
          makeDiagnostic(
            'error',
            'MIXED_QUESTION_SYNTAX',
            lineNo,
            `Cannot mix ordering step '${mOrd[1]}:' with '${qb.bodyKind}' syntax.`,
            'sdtf.diag.MIXED_QUESTION_SYNTAX',
            { token: tok, bodyKind: qb.bodyKind },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
      qb.bodyKind = 'order';
      qb.orderItems.push({
        num: Number.parseInt(mOrd[1]!, 10),
        text: mOrd[2]!.trimEnd(),
        line: lineNo,
      });
      continue;
    }

    if (qb.promptLines.length > 0) {
      const mBadOrd = MALFORMED_ORDER_DELIM_RE.exec(rawLine);
      if (mBadOrd) {
        const nextLine = idx + 1 < lines.length ? lines[idx + 1]! : '';
        if (qb.bodyKind === 'order' || NEXT_ORDER_LOOKAHEAD_RE.test(nextLine)) {
          const numStr = mBadOrd[1]!;
          const delim = mBadOrd[2]!;
          const badTok = `${numStr}${delim}`;
          const fixed = `${numStr}:`;
          const span = computeLineSpan(rawLine, badTok);
          errors.push(
            makeDiagnostic(
              'error',
              'MALFORMED_ORDER_DELIMITER',
              lineNo,
              `Use colon ':' for ordering steps ('${fixed} ...') instead of '${delim}'.`,
              'sdtf.diag.MALFORMED_ORDER_DELIMITER',
              { token: badTok, fixed, delim },
              span
            )
          );
          qb.hasFatalError = true;
          continue;
        }
      }
    }

    const mBul = BULLET_RE.exec(rawLine);
    if (mBul) {
      if (qb.bodyKind !== null && qb.bodyKind !== 'flash') {
        const span = computeLineSpan(rawLine, '-');
        errors.push(
          makeDiagnostic(
            'error',
            'MIXED_QUESTION_SYNTAX',
            lineNo,
            `Cannot mix flashcard bullet '-' with '${qb.bodyKind}' syntax.`,
            'sdtf.diag.MIXED_QUESTION_SYNTAX',
            { token: '-', bodyKind: qb.bodyKind },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
      qb.bodyKind = 'flash';
      qb.flashBullets.push({ text: mBul[1]!.trim(), line: lineNo });
      continue;
    }

    if ((qb.promptLines.length > 0 || qb.bodyKind === 'flash') && EMPTY_BULLET_RE.test(rawLine)) {
      const span = computeLineSpan(rawLine, '-');
      errors.push(
        makeDiagnostic(
          'error',
          'EMPTY_BULLET_TEXT',
          lineNo,
          "Flashcard bullet '-' has no text.",
          'sdtf.diag.EMPTY_BULLET_TEXT',
          undefined,
          span
        )
      );
      qb.hasFatalError = true;
      continue;
    }

    if (qb.promptLines.length === 0) {
      const mEmptyMeta = EMPTY_META_DIRECTIVE_RE.exec(rawLine);
      if (mEmptyMeta) {
        const directive = `${mEmptyMeta[1]}:`;
        const span = computeLineSpan(rawLine, directive);
        errors.push(
          makeDiagnostic(
            'error',
            'EMPTY_DIRECTIVE_VALUE',
            lineNo,
            `Directive '${directive}' is missing its value.`,
            'sdtf.diag.EMPTY_DIRECTIVE_VALUE',
            { directive },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
      const mOrphanMeta = ORPHAN_META_DIRECTIVE_RE.exec(rawLine);
      if (mOrphanMeta) {
        const directive = `${mOrphanMeta[1]}:`;
        const span = computeLineSpan(rawLine, directive);
        errors.push(
          makeDiagnostic(
            'error',
            'ORPHAN_QUESTION_DIRECTIVE',
            lineNo,
            `Directive '${directive}' appeared without a question prompt above it.`,
            'sdtf.diag.ORPHAN_QUESTION_DIRECTIVE',
            { directive },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
    }

    if (qb.promptLines.length > 0) {
      const mEmptyAns = EMPTY_ANS_RE.exec(rawLine);
      if (mEmptyAns) {
        const directive = `${mEmptyAns[1]}:`;
        const span = computeLineSpan(rawLine, directive);
        errors.push(
          makeDiagnostic(
            'error',
            'EMPTY_DIRECTIVE_VALUE',
            lineNo,
            `Directive '${directive}' is missing its answer value.`,
            'sdtf.diag.EMPTY_DIRECTIVE_VALUE',
            { directive },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }

      const mAns = ANS_RE.exec(rawLine);
      if (mAns) {
        qb.ansValue = mAns[1]!.trim();
        qb.ansLine = lineNo;
        continue;
      }

      const mExp = EXPLAIN_RE.exec(rawLine);
      if (mExp) {
        const expVal = mExp[1]!.trim();
        if (!expVal) {
          const span = computeLineSpan(rawLine, 'Explain:');
          errors.push(
            makeDiagnostic(
              'error',
              'EMPTY_DIRECTIVE_VALUE',
              lineNo,
              "Directive 'Explain:' is missing its value.",
              'sdtf.diag.EMPTY_DIRECTIVE_VALUE',
              { directive: 'Explain:' },
              span
            )
          );
          qb.hasFatalError = true;
          continue;
        }
        qb.explanationLines.push(expVal);
        continue;
      }

      const mHint = HINT_RE.exec(rawLine);
      if (mHint) {
        const hintVal = mHint[1]!.trim();
        if (!hintVal) {
          const span = computeLineSpan(rawLine, 'Hint:');
          errors.push(
            makeDiagnostic(
              'error',
              'EMPTY_DIRECTIVE_VALUE',
              lineNo,
              "Directive 'Hint:' is missing its value.",
              'sdtf.diag.EMPTY_DIRECTIVE_VALUE',
              { directive: 'Hint:' },
              span
            )
          );
          qb.hasFatalError = true;
          continue;
        }
        qb.hint = hintVal;
        continue;
      }

      const mRef = REF_RE.exec(rawLine);
      if (mRef) {
        const refVal = mRef[1]!.trim();
        if (!refVal) {
          const span = computeLineSpan(rawLine, 'Ref:');
          errors.push(
            makeDiagnostic(
              'error',
              'EMPTY_DIRECTIVE_VALUE',
              lineNo,
              "Directive 'Ref:' is missing its value.",
              'sdtf.diag.EMPTY_DIRECTIVE_VALUE',
              { directive: 'Ref:' },
              span
            )
          );
          qb.hasFatalError = true;
          continue;
        }
        qb.ref = refVal;
        continue;
      }

      const mTags = TAGS_RE.exec(rawLine);
      if (mTags) {
        const parsedTags = mTags[1]!
          .split(TAGS_SPLIT_RE)
          .map((t) => t.trim())
          .filter(Boolean);
        if (parsedTags.length === 0) {
          const span = computeLineSpan(rawLine, 'Tags:');
          errors.push(
            makeDiagnostic(
              'error',
              'EMPTY_DIRECTIVE_VALUE',
              lineNo,
              "Directive 'Tags:' is missing its value.",
              'sdtf.diag.EMPTY_DIRECTIVE_VALUE',
              { directive: 'Tags:' },
              span
            )
          );
          qb.hasFatalError = true;
          continue;
        }
        qb.tags = parsedTags;
        continue;
      }

      const mSrc = SOURCE_RE.exec(rawLine);
      if (mSrc) {
        const srcVal = mSrc[1]!.trim();
        if (!srcVal) {
          const span = computeLineSpan(rawLine, 'Source:');
          errors.push(
            makeDiagnostic(
              'error',
              'EMPTY_DIRECTIVE_VALUE',
              lineNo,
              "Directive 'Source:' is missing its value.",
              'sdtf.diag.EMPTY_DIRECTIVE_VALUE',
              { directive: 'Source:' },
              span
            )
          );
          qb.hasFatalError = true;
          continue;
        }
        qb.source = srcVal;
        continue;
      }

      const mBadMeta = MALFORMED_META_DIRECTIVE_RE.exec(rawLine);
      if (
        mBadMeta &&
        (mBadMeta[2] !== undefined || (hasBodyOrMeta(qb) && qb.explanationLines.length === 0))
      ) {
        const kw = mBadMeta[1]!;
        const span = computeLineSpan(rawLine);
        errors.push(
          makeDiagnostic(
            'error',
            'MALFORMED_DIRECTIVE',
            lineNo,
            `Directive '${kw}' is missing a colon ':' (expected '${kw}: <value>').`,
            'sdtf.diag.MALFORMED_DIRECTIVE',
            { directive: kw, fixed: `${kw}:` },
            span
          )
        );
        qb.hasFatalError = true;
        continue;
      }
    }

    if (!hasBodyOrMeta(qb)) {
      qb.promptLines.push(stripped);
    } else if (qb.explanationLines.length > 0) {
      qb.explanationLines.push(stripped);
    } else {
      const span = computeLineSpan(rawLine);
      errors.push(
        makeDiagnostic(
          'error',
          'UNEXPECTED_LINE',
          lineNo,
          `Unexpected line inside question block: '${stripped}'`,
          'sdtf.diag.UNEXPECTED_LINE',
          { lineText: stripped },
          span
        )
      );
      qb.hasFatalError = true;
    }
  }

  flushGuide();
  flushBlock();

  const existingMap = normalizeExistingHashes(options?.existingHashes);
  applyDuplicateChecks(questions, warnings, existingMap);

  return buildParseResult({
    sourceFormat: 'sdtf',
    subjects,
    chapters,
    topics,
    glossary,
    questions,
    errors,
    warnings,
  });
}

export function parseImport(
  rawText: string,
  options?: { existingHashes?: ExistingHashInput }
): SdtfParseResult {
  return parseSdtf(rawText, options);
}
