/**
 * Pure TypeScript multi-platform parser for StudyDrill Study Guides.
 * Normalizes outputs from ChatGPT, Google Gemini, Claude, and standard GFM Markdown
 * into a unified, theme-native StudyGuideBlock AST (zero external deps, zero hardcoded Arabic literals).
 */

import type {
  PracticeQuestionBlock,
  StudyGuideBadgeTone,
  StudyGuideBlock,
  StudyGuideCalloutTone,
  StudyGuideEntry,
  StudyGuideFootnote,
  StudyGuideListBlock,
  StudyGuideListItem,
  StudyGuideMetricItem,
  StudyGuideTableAlign,
} from './types';

export type {
  PracticeQuestionBlock,
  StudyGuideBadgeTone,
  StudyGuideBlock,
  StudyGuideCalloutTone,
  StudyGuideEntry,
  StudyGuideFootnote,
  StudyGuideListBlock,
  StudyGuideListItem,
  StudyGuideMetricItem,
  StudyGuideTableAlign,
} from './types';

const OPENAI_IMAGE_LINE_RE =
  /^!?\[[^\]]*\]\(https?:\/\/images\.openai\.com\/[^)]+\)\s*$/i;
const GENERIC_IMAGE_MD_RE = /^!\[[^\]]*\]\(https?:\/\/[^)]+\)\s*$/i;
const LONE_DIGITS_RE = /^\d{1,2}$/;
// Matches leaked UI copy button text (English or Arabic "copy" / "copy code")
const COPY_ARTIFACT_RE =
  /^(?:copy|copy\s+code|\u0646\u0633\u062E(?:\s+\u0627\u0644\u0643\u0648\u062F)?)$/i;
const QUIZ_HEADER_RE = /^(\d+)\s+Questions?$/i;
const QUIZ_PROGRESS_RE = /^\d+\/\d+(?:\s+answered)?$/i;
// Matches ChatGPT interactive quiz submit button labels (English or Arabic)
const QUIZ_SUBMIT_RE =
  /^(?:\u0635\u062D\u062D\s+\u0625\u062C\u0627\u0628\u0627\u062A\u064A|\u0625\u0631\u0633\u0627\u0644\s+\u0627\u0644\u0625\u062C\u0627\u0628\u0627\u062A|submit(?:\s+answers)?|check\s+answers)$/i;
const FILE_CITATION_RE =
  /^[A-Za-z0-9\u0600-\u06FF _()[\].-]{2,90}\.(?:pdf|md|docx?|pptx?|txt|csv|xlsx?)$/i;
// Matches written or Q&A headers: Q1. ..., Q1: ..., or localized question prefix + number
const WRITTEN_QA_RE = /^(?:Q|\u0633)\s*\d+\s*[.):-]\s+.+/i;
const FENCE_START_RE = /^```([a-zA-Z0-9_-]*)\s*$/;
const MD_HEADING_RE = /^(#{1,6})\s+(.+)$/;
const CHAPTER_PART_HEADING_RE =
  /^(?:Chapter|Unit|Module|Part|Lecture|Section)\s+\d+\s*[:\u2014\u2013-]\s*.+$/i;
const NUMBERED_SECTION_RE = /^(\d{1,2})\.\s+(.+)$/;
const LETTERED_SUBSECTION_RE = /^([A-Z])\.\s+(.+)$/;
const BULLET_RE = /^(?:[-*\u2022\u25AA\u25B8])\s+(.+)$/;
const TASK_PREFIX_RE = /^\[([ xX])\]\s+(.+)$/;
const MD_TABLE_SEP_RE = /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/;
const MCQ_OPTION_RE = /^([A-H])[.)]\s+(.+)$/;
const HR_RE = /^(?:-{3,}|\*{3,}|_{3,})$/;
const STANDALONE_JSON_RE = /^\{.+\}$/;
const LATIN_START_RE = /^[A-Za-z0-9"`(]/;
const HTML_TAG_WRAP_RE = /^<\/?(?:u|b|strong|em|i|mark|span)[^>]*>|<\/(?:u|b|strong|em|i|mark|span)>$/gi;
const FOOTNOTE_DEF_RE = /^\[\^([^\]]+)\]:\s*(.+)$/;
const GH_ADMONITION_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
const DETAILS_OPEN_RE = /^<details(?:\s+open)?\s*>$/i;
const DETAILS_CLOSE_RE = /^<\/details>\s*$/i;
const SUMMARY_RE = /^<summary>(.*?)<\/summary>$/i;
const METRIC_VALUE_RE = /^(?:[$€£¥]?\d+(?:[.,]\d+)?%?(?:\s*(?:ms|s|GB|MB|KB|TB|x|k|M))?)$/i;
// Matches bold answer lead-ins inside blockquotes: "**Answer:**" or localized equivalent
const ANSWER_QUOTE_RE =
  /^(?:\*\*)?(?:Answer|\u0627\u0644\u0625\u062C\u0627\u0628\u0629)\s*[:\u061B](?:\*\*)?\s*/i;

// Semantic badge tone cues (English + Unicode-escaped Arabic keywords from AI study guides)
const BADGE_DANGER_RE =
  /(?:MCQ|Written|Complete|Choose|Trap|Important|High|\u0645\u0646\s+\u0623\u0647\u0645|\u0627\u062D\u062A\u0645\u0627\u0644|\u062E\u0637\u0631|\u0627\u0646\u062A\u0628\u0647|\u062A\u062D\u0630\u064A\u0631)/i;
const BADGE_SUCCESS_RE =
  /(?:\u0627\u0644\u0635\u0641\u0631|\u0645\u0642\u062F\u0645\u0629|\u0628\u062F\u0627\u064A\u0629|\u0623\u0633\u0627\u0633|\u0633\u0647\u0644|Beginner|Start|Easy|Intro)/i;
const BADGE_INFO_RE =
  /(?:\u0627\u0645\u062A\u062D\u0627\u0646|\u0623\u0647\u0645\u064A\u0629|\u0643\u0627\u0645\u0644\u0629|\u0645\u0631\u0627\u062C\u0639\u0629|Exam|Review|Core|Full)/i;

// Emoji / semantic callout prefixes inside blockquotes
const EMOJI_CALLOUT_PREFIXES: Array<{ prefix: string; tone: StudyGuideCalloutTone }> = [
  { prefix: '\u26A0\uFE0F', tone: 'warning' },
  { prefix: '\u26A0', tone: 'warning' },
  { prefix: '\uD83D\uDCA1', tone: 'accent' },
  { prefix: '\u2705', tone: 'success' },
  { prefix: '\u274C', tone: 'danger' },
  { prefix: '\u2139\uFE0F', tone: 'info' },
  { prefix: '\uD83D\uDCCC', tone: 'info' },
  { prefix: '\uD83D\uDD25', tone: 'danger' },
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x20;|&#32;|&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function unescapeMarkdownEscapes(input: string): string {
  return input.replace(/\\([_*[\]()])/g, '$1');
}

function detectBadgeTone(text: string): StudyGuideBadgeTone {
  if (BADGE_DANGER_RE.test(text)) return 'danger';
  if (BADGE_SUCCESS_RE.test(text)) return 'success';
  if (BADGE_INFO_RE.test(text)) return 'info';
  return 'accent';
}

function isFileCitationLine(rawLine: string): string | null {
  const unescaped = unescapeMarkdownEscapes(stripOuterEmphasis(rawLine).text).trim();
  if (
    !unescaped ||
    unescaped.includes(':') ||
    unescaped.includes('\u061F') ||
    unescaped.includes('?')
  ) {
    return null;
  }
  return FILE_CITATION_RE.test(unescaped) ? unescaped : null;
}

/** Auto-infers a sensible language tag for untagged fenced code blocks (common in ChatGPT pastes). */
function inferCodeLanguage(code: string): string {
  const trimmed = code.trim();
  if (!trimmed) return 'text';
  if (/^(?:flowchart|graph)\s+(?:LR|RL|TD|TB)\b/i.test(trimmed)) return 'mermaid';
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Fall through
    }
  }
  if (/^<\w+[^>]*>[\s\S]*<\/\w+>$/.test(trimmed)) return 'html';
  if (/^(?:def |from \w+ import |import \w+)/m.test(trimmed)) return 'python';
  if (/^(?:const |let |var |function |export |interface )/m.test(trimmed)) return 'js';
  if (/^(?:SELECT|INSERT|UPDATE|DELETE|CREATE TABLE)\b/im.test(trimmed)) return 'sql';
  if (/^(?:\+ |- )/m.test(trimmed) && /^\+ /m.test(trimmed) && /^- /m.test(trimmed)) return 'diff';
  return 'text';
}

/** Removes outer Markdown bold/italic/underline wrappers from a single line or title. */
export function stripOuterEmphasis(raw: string): { text: string; wasBold: boolean } {
  let text = raw.trim().replace(HTML_TAG_WRAP_RE, '').trim();
  let wasBold = false;
  let changed = true;

  while (changed) {
    changed = false;
    if (
      text.startsWith('**') &&
      text.endsWith('**') &&
      text.length > 4 &&
      !text.slice(2, -2).includes('**')
    ) {
      text = text.slice(2, -2).trim();
      wasBold = true;
      changed = true;
    } else if (
      text.startsWith('__') &&
      text.endsWith('__') &&
      text.length > 4 &&
      !text.slice(2, -2).includes('__')
    ) {
      text = text.slice(2, -2).trim();
      wasBold = true;
      changed = true;
    } else if (
      text.startsWith('*') &&
      text.endsWith('*') &&
      !text.startsWith('**') &&
      text.length > 2 &&
      !text.slice(1, -1).includes('*')
    ) {
      text = text.slice(1, -1).trim();
      changed = true;
    }
  }

  return { text, wasBold };
}

function getIndentWidth(rawLine: string): number {
  let width = 0;
  for (const ch of rawLine) {
    if (ch === ' ') width += 1;
    else if (ch === '\t') width += 2;
    else break;
  }
  return width;
}

function isMcqQuestionStart(lines: string[], idx: number): boolean {
  const line = stripOuterEmphasis(lines[idx] ?? '').text;
  if (!NUMBERED_SECTION_RE.test(line)) return false;
  const next1 = stripOuterEmphasis(lines[idx + 1] ?? '').text;
  const next2 = stripOuterEmphasis(lines[idx + 2] ?? '').text;
  return /^A[.)]\s+/.test(next1) && /^B[.)]\s+/.test(next2);
}

function parseMcqBlock(
  lines: string[],
  startIdx: number,
  initialTitle: string
): { block: StudyGuideBlock; nextIdx: number } {
  const questions: PracticeQuestionBlock[] = [];
  let i = startIdx;

  while (i < lines.length) {
    const cur = stripOuterEmphasis(lines[i] ?? '').text;
    if (!cur) {
      i += 1;
      continue;
    }
    if (/^\d+\/\d+$/.test(cur)) {
      i += 1;
      continue;
    }
    const qMatch = NUMBERED_SECTION_RE.exec(cur);
    if (!qMatch || !isMcqQuestionStart(lines, i)) {
      break;
    }
    const qNum = Number(qMatch[1]);
    const prompt = qMatch[2]!.trim();
    i += 1;
    const options: Array<{ label: string; text: string }> = [];
    while (i < lines.length) {
      const optLine = stripOuterEmphasis(lines[i] ?? '').text;
      const optMatch = MCQ_OPTION_RE.exec(optLine);
      if (!optMatch) break;
      options.push({ label: optMatch[1]!, text: optMatch[2]!.trim() });
      i += 1;
    }
    questions.push({ number: qNum, prompt, options });
  }

  return {
    block: {
      type: 'practice',
      title: initialTitle,
      questions,
    },
    nextIdx: i,
  };
}

/**
 * Splits a Markdown table row while respecting backtick spans (e.g. `A | B`) and escaped pipes (`\|`).
 */
function splitMdTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  const cells: string[] = [];
  let cur = '';
  let inCode = false;

  for (let idx = 0; idx < trimmed.length; idx += 1) {
    const ch = trimmed[idx]!;
    if (ch === '\\' && trimmed[idx + 1] === '|') {
      cur += '|';
      idx += 1;
      continue;
    }
    if (ch === '`') {
      inCode = !inCode;
      cur += ch;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function parseMdTableAlignments(sepLine: string): StudyGuideTableAlign[] {
  return splitMdTableRow(sepLine).map((cell) => {
    const t = cell.trim();
    const startsColon = t.startsWith(':');
    const endsColon = t.endsWith(':');
    if (startsColon && endsColon) return 'center';
    if (endsColon) return 'right';
    if (startsColon) return 'left';
    return null;
  });
}

function isShortCellLine(line: string): boolean {
  const t = stripOuterEmphasis(line).text;
  if (!t || t.length > 68) return false;
  if (MD_HEADING_RE.test(t) || BULLET_RE.test(t) || FENCE_START_RE.test(t)) return false;
  if (NUMBERED_SECTION_RE.test(t) || LETTERED_SUBSECTION_RE.test(t)) return false;
  if (t.endsWith('.') || t.endsWith('?') || t.endsWith('\u061F')) return false;
  return true;
}

function tryParsePastedThreeColTable(
  lines: string[],
  startIdx: number
): { block: StudyGuideBlock; nextIdx: number } | null {
  const col0 = stripOuterEmphasis(lines[startIdx] ?? '').text;
  const col1 = stripOuterEmphasis(lines[startIdx + 1] ?? '').text;
  const col2 = stripOuterEmphasis(lines[startIdx + 2] ?? '').text;
  if (!isShortCellLine(col0) || !isShortCellLine(col1) || !isShortCellLine(col2)) {
    return null;
  }
  if (col0.endsWith(':') || col1.endsWith(':') || col2.endsWith(':')) return null;

  const nextRow0 = stripOuterEmphasis(lines[startIdx + 3] ?? '').text;
  const isThreeColHeader =
    (col0 === 'ID' && col1 === 'Name' && col2 === 'Age') ||
    (col0.length <= 24 &&
      col1.length <= 24 &&
      col2.length <= 24 &&
      LATIN_START_RE.test(col0) &&
      LATIN_START_RE.test(col1) &&
      LATIN_START_RE.test(col2) &&
      !col0.includes('=') &&
      !col1.includes('=') &&
      !col2.includes('=')) ||
    (col0.length <= 16 &&
      col1.length <= 16 &&
      col2.length <= 16 &&
      /^[A-Z0-9]{2,6}$/.test(nextRow0));

  if (!isThreeColHeader) return null;

  const rows: string[][] = [];
  let i = startIdx + 3;
  while (i + 2 < lines.length) {
    const a = stripOuterEmphasis(lines[i] ?? '').text;
    const b = stripOuterEmphasis(lines[i + 1] ?? '').text;
    const c = stripOuterEmphasis(lines[i + 2] ?? '').text;
    if (!isShortCellLine(a) || !isShortCellLine(b) || !isShortCellLine(c)) break;
    if (a.endsWith(':') || b.endsWith(':') || c.endsWith(':')) break;
    if (a.length > 42 && b.length > 42) break;
    rows.push([a, b, c]);
    i += 3;
  }

  if (rows.length < 2) return null;
  return {
    block: { type: 'table', headers: [col0, col1, col2], rows },
    nextIdx: i,
  };
}

function tryParsePastedTwoColTable(
  lines: string[],
  startIdx: number
): { block: StudyGuideBlock; nextIdx: number } | null {
  const pairs: Array<[string, string]> = [];
  let i = startIdx;

  let headers: [string, string] | null = null;
  const h0 = stripOuterEmphasis(lines[i] ?? '').text;
  const h1 = stripOuterEmphasis(lines[i + 1] ?? '').text;
  const r0 = stripOuterEmphasis(lines[i + 2] ?? '').text;
  const r1 = stripOuterEmphasis(lines[i + 3] ?? '').text;
  if (
    isShortCellLine(h0) &&
    isShortCellLine(h1) &&
    isShortCellLine(r0) &&
    isShortCellLine(r1) &&
    h0.length <= 24 &&
    h1.length <= 24 &&
    !h0.endsWith(':') &&
    !h1.endsWith(':') &&
    LATIN_START_RE.test(r0) &&
    !LATIN_START_RE.test(h1)
  ) {
    headers = [h0, h1];
    i += 2;
  }

  while (i + 1 < lines.length) {
    const left = stripOuterEmphasis(lines[i] ?? '').text;
    const right = stripOuterEmphasis(lines[i + 1] ?? '').text;
    if (!isShortCellLine(left) || !isShortCellLine(right)) break;
    if (left.endsWith(':') || right.endsWith(':')) break;
    if (!LATIN_START_RE.test(left) || left.length > 36) break;
    if (left.includes('=') || left.includes('\u2192')) break;
    if (left.split(/\s+/).length > 5) break;
    pairs.push([left, right]);
    i += 2;
  }

  if (pairs.length < 3) return null;
  return {
    block: {
      type: 'table',
      headers: headers ?? [],
      rows: pairs,
    },
    nextIdx: i,
  };
}

function tryParseInteractiveQuizBlock(
  lines: string[],
  startIdx: number,
  title: string
): { block: StudyGuideBlock; nextIdx: number } | null {
  let i = startIdx;
  const headerPlain = stripOuterEmphasis(lines[i] ?? '').text;
  const headerMatch = QUIZ_HEADER_RE.exec(headerPlain);
  if (!headerMatch) return null;

  i += 1;
  while (i < lines.length && !(lines[i] ?? '').trim()) i += 1;
  if (QUIZ_PROGRESS_RE.test(stripOuterEmphasis(lines[i] ?? '').text)) {
    i += 1;
  }

  const questions: PracticeQuestionBlock[] = [];
  const optionLabels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  while (i < lines.length) {
    while (i < lines.length && !(lines[i] ?? '').trim()) i += 1;
    if (i >= lines.length) break;

    const curLine = (lines[i] ?? '').trim();
    const { text: curPlain } = stripOuterEmphasis(curLine);
    if (QUIZ_SUBMIT_RE.test(curPlain)) {
      i += 1;
      break;
    }

    const qMatch = NUMBERED_SECTION_RE.exec(curPlain);
    if (!qMatch) break;

    const qNum = Number(qMatch[1]);
    const prompt = qMatch[2]!.trim();
    i += 1;

    const options: Array<{ label: string; text: string }> = [];
    while (i < lines.length && options.length < optionLabels.length) {
      while (i < lines.length && !(lines[i] ?? '').trim()) i += 1;
      if (i >= lines.length) break;

      const optRaw = (lines[i] ?? '').trim();
      const { text: optPlain, wasBold: optBold } = stripOuterEmphasis(optRaw);

      if (
        QUIZ_SUBMIT_RE.test(optPlain) ||
        MD_HEADING_RE.test(optRaw) ||
        HR_RE.test(optRaw) ||
        NUMBERED_SECTION_RE.test(optPlain)
      ) {
        break;
      }

      if (optBold && options.length >= 2) break;
      if (optPlain.length > 110 && options.length >= 2) break;

      const labelled = MCQ_OPTION_RE.exec(optPlain);
      if (labelled) {
        options.push({ label: labelled[1]!, text: labelled[2]!.trim() });
      } else {
        options.push({ label: optionLabels[options.length]!, text: optPlain });
      }
      i += 1;
    }

    if (options.length < 2) break;
    questions.push({ number: qNum, prompt, options });
  }

  if (questions.length === 0) return null;

  let endIdx = i;
  while (endIdx < lines.length && !(lines[endIdx] ?? '').trim()) endIdx += 1;
  if (endIdx < lines.length && QUIZ_SUBMIT_RE.test(stripOuterEmphasis(lines[endIdx] ?? '').text)) {
    i = endIdx + 1;
  }

  return {
    block: {
      type: 'practice',
      title,
      questions,
    },
    nextIdx: i,
  };
}

/**
 * Parses display math blocks across all 3 platforms:
 * - Single-line or multi-line $$ ... $$ (Claude / Gemini)
 * - Single-line or multi-line \[ ... \] or \\[ ... \\] (ChatGPT)
 */
function tryParseDisplayMath(
  lines: string[],
  startIdx: number
): { block: StudyGuideBlock; nextIdx: number } | null {
  const line = (lines[startIdx] ?? '').trim();

  // Single-line $$ ... $$
  if (line.startsWith('$$') && line.endsWith('$$') && line.length > 4) {
    return {
      block: { type: 'math', latex: line.slice(2, -2).trim() },
      nextIdx: startIdx + 1,
    };
  }

  // Multi-line $$ ... $$
  if (line === '$$') {
    const body: string[] = [];
    let j = startIdx + 1;
    while (j < lines.length && (lines[j] ?? '').trim() !== '$$') {
      body.push(lines[j] ?? '');
      j += 1;
    }
    if (j < lines.length) {
      return {
        block: { type: 'math', latex: body.join('\n').trim() },
        nextIdx: j + 1,
      };
    }
  }

  // Single-line \[ ... \] or \\[ ... \\]
  const bracketSingle = /^\\{1,2}\[([\s\S]+?)\\{1,2}\]$/.exec(line);
  if (bracketSingle) {
    return {
      block: { type: 'math', latex: bracketSingle[1]!.trim() },
      nextIdx: startIdx + 1,
    };
  }

  // Multi-line \[ ... \] or \\[ ... \\]
  if (/^\\{1,2}\[$/.test(line)) {
    const body: string[] = [];
    let j = startIdx + 1;
    while (j < lines.length && !/^\\{1,2}\]$/.test((lines[j] ?? '').trim())) {
      body.push(lines[j] ?? '');
      j += 1;
    }
    if (j < lines.length) {
      return {
        block: { type: 'math', latex: body.join('\n').trim() },
        nextIdx: j + 1,
      };
    }
  }

  return null;
}

/**
 * Parses nested unordered, ordered, task-checklist, and connected timeline step lists.
 */
function parseListBlock(
  lines: string[],
  startIdx: number,
  ordered: boolean,
  baseIndent: number
): { block: StudyGuideListBlock; nextIdx: number } {
  const items: StudyGuideListItem[] = [];
  let hasTask = false;
  let hasDescription = false;
  let i = startIdx;

  while (i < lines.length) {
    const raw = lines[i] ?? '';
    const trimmed = raw.trim();

    if (!trimmed) {
      // Peek ahead to see if the list continues (tight or loose list)
      let peek = i + 1;
      while (peek < lines.length && !(lines[peek] ?? '').trim()) peek += 1;
      if (peek >= lines.length) break;
      const nextRaw = lines[peek] ?? '';
      const nextTrim = nextRaw.trim();
      const nextIndent = getIndentWidth(nextRaw);

      // Indented continuation description for the current item (ChatGPT connected steps)
      if (
        items.length > 0 &&
        nextIndent > baseIndent &&
        !BULLET_RE.test(nextTrim) &&
        !NUMBERED_SECTION_RE.test(nextTrim) &&
        !MD_HEADING_RE.test(nextTrim) &&
        !FENCE_START_RE.test(nextTrim) &&
        !HR_RE.test(nextTrim)
      ) {
        const lastItem = items[items.length - 1]!;
        lastItem.description = [...(lastItem.description ?? []), nextTrim];
        hasDescription = true;
        i = peek + 1;
        continue;
      }

      // Nested sub-list after blank line
      if (
        items.length > 0 &&
        nextIndent > baseIndent &&
        (BULLET_RE.test(nextTrim) || NUMBERED_SECTION_RE.test(nextTrim))
      ) {
        i = peek;
        continue;
      }

      // Same-level continuation of the same list kind (never merge plain bullets with task lists)
      if (nextIndent === baseIndent) {
        const nextIsOrdered = NUMBERED_SECTION_RE.test(nextTrim) && !isMcqQuestionStart(lines, peek);
        const nextBulletMatch = BULLET_RE.exec(nextTrim);
        const nextIsBullet = nextBulletMatch !== null;
        const nextIsTask = nextBulletMatch ? TASK_PREFIX_RE.test(nextBulletMatch[1]!.trim()) : false;
        if ((ordered && nextIsOrdered) || (!ordered && nextIsBullet && nextIsTask === hasTask)) {
          i = peek;
          continue;
        }
      }

      break;
    }

    const indent = getIndentWidth(raw);

    // Deeper indented child list or continuation description
    if (indent > baseIndent && items.length > 0) {
      const lastItem = items[items.length - 1]!;
      if (BULLET_RE.test(trimmed)) {
        const sub = parseListBlock(lines, i, false, indent);
        lastItem.children = [...(lastItem.children ?? []), sub.block];
        i = sub.nextIdx;
        continue;
      }
      if (NUMBERED_SECTION_RE.test(trimmed) && !isMcqQuestionStart(lines, i)) {
        const sub = parseListBlock(lines, i, true, indent);
        lastItem.children = [...(lastItem.children ?? []), sub.block];
        i = sub.nextIdx;
        continue;
      }
      if (!MD_HEADING_RE.test(trimmed) && !HR_RE.test(trimmed) && !FENCE_START_RE.test(trimmed)) {
        lastItem.description = [...(lastItem.description ?? []), trimmed];
        hasDescription = true;
        i += 1;
        continue;
      }
      break;
    }

    if (indent < baseIndent) break;

    if (ordered) {
      const m = NUMBERED_SECTION_RE.exec(trimmed);
      if (!m || isMcqQuestionStart(lines, i)) break;
      items.push({ text: m[2]!.trim() });
      i += 1;
    } else {
      const m = BULLET_RE.exec(trimmed);
      if (!m) break;
      const body = m[1]!.trim();
      const taskMatch = TASK_PREFIX_RE.exec(body);
      if (taskMatch) {
        hasTask = true;
        items.push({
          text: taskMatch[2]!.trim(),
          checked: taskMatch[1]!.toLowerCase() === 'x',
        });
      } else {
        items.push({ text: body });
      }
      i += 1;
    }
  }

  return {
    block: {
      type: 'list',
      ordered,
      taskList: hasTask || undefined,
      timeline: (ordered && hasDescription) || undefined,
      items,
    },
    nextIdx: i,
  };
}

/**
 * Parses a blockquote chunk into either a semantic Callout (GitHub [!NOTE], emoji warning/tip,
 * answer box) or a rich Blockquote supporting nested quotes and inner lists.
 */
function parseBlockquoteOrCallout(quoteLines: string[]): StudyGuideBlock {
  const nonEmpty = quoteLines.filter((l) => l.trim().length > 0);
  const first = (nonEmpty[0] ?? '').trim();

  // 1. GitHub admonition: > [!NOTE], > [!TIP], > [!IMPORTANT], > [!WARNING], > [!CAUTION]
  const ghMatch = GH_ADMONITION_RE.exec(first);
  if (ghMatch) {
    const kind = ghMatch[1]!.toUpperCase();
    const map: Record<
      string,
      {
        tone: StudyGuideCalloutTone;
        key: 'calloutNote' | 'calloutTip' | 'calloutImportant' | 'calloutWarning' | 'calloutCaution';
      }
    > = {
      NOTE: { tone: 'info', key: 'calloutNote' },
      TIP: { tone: 'success', key: 'calloutTip' },
      IMPORTANT: { tone: 'accent', key: 'calloutImportant' },
      WARNING: { tone: 'warning', key: 'calloutWarning' },
      CAUTION: { tone: 'danger', key: 'calloutCaution' },
    };
    const meta = map[kind] ?? { tone: 'info', key: 'calloutNote' };
    const body = quoteLines.slice(1).filter((l) => l.trim().length > 0);
    return {
      type: 'callout',
      title: '',
      titleKey: meta.key,
      lines: body,
      tone: meta.tone,
    };
  }

  // 2. Emoji callout (e.g. warning / tip / note emoji followed by bold label)
  for (const entry of EMOJI_CALLOUT_PREFIXES) {
    if (first.startsWith(entry.prefix)) {
      const rest = first.slice(entry.prefix.length).trim();
      const leadBold = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(rest);
      if (leadBold) {
        const title = leadBold[1]!.replace(/[:\u061B]\s*$/, '').trim();
        const firstLineRest = leadBold[2]!.trim();
        const bodyLines = [
          ...(firstLineRest ? [firstLineRest] : []),
          ...quoteLines.slice(1).filter((l) => l.trim().length > 0),
        ];
        return {
          type: 'callout',
          title,
          lines: bodyLines,
          tone: entry.tone,
        };
      }
      return {
        type: 'callout',
        title: '',
        lines: [rest, ...quoteLines.slice(1).filter((l) => l.trim().length > 0)],
        tone: entry.tone,
      };
    }
  }

  // 3. Answer blockquote (Gemini style: > **Answer:** `B` — ...)
  if (ANSWER_QUOTE_RE.test(first)) {
    return {
      type: 'callout',
      title: '',
      lines: nonEmpty,
      tone: 'success',
    };
  }

  // 4. Rich blockquote: if it contains nested `>` quotes or bullet/ordered lists, recursively parse
  const hasRichChildren = quoteLines.some((l) => {
    const t = l.trim();
    return t.startsWith('>') || BULLET_RE.test(t) || NUMBERED_SECTION_RE.test(t);
  });

  if (hasRichChildren) {
    return {
      type: 'blockquote',
      lines: [],
      children: parseStudyGuide(quoteLines.join('\n'), false),
    };
  }

  return {
    type: 'blockquote',
    lines: nonEmpty,
  };
}

/**
 * Detects ChatGPT metric/stat strips (2-4 consecutive pairs of short label + bold numeric/percentage value).
 */
function tryParseMetricsGrid(
  lines: string[],
  startIdx: number
): { block: StudyGuideBlock; nextIdx: number } | null {
  const items: StudyGuideMetricItem[] = [];
  let i = startIdx;

  while (i < lines.length && items.length < 6) {
    const labelRaw = (lines[i] ?? '').trim();
    if (!labelRaw) {
      i += 1;
      continue;
    }
    const { text: labelPlain, wasBold: labelBold } = stripOuterEmphasis(labelRaw);
    if (
      labelBold ||
      labelPlain.length > 28 ||
      MD_HEADING_RE.test(labelRaw) ||
      BULLET_RE.test(labelRaw) ||
      labelPlain.endsWith('.') ||
      labelPlain.endsWith(':')
    ) {
      break;
    }

    let j = i + 1;
    while (j < lines.length && !(lines[j] ?? '').trim()) j += 1;
    if (j >= lines.length) break;

    const valRaw = (lines[j] ?? '').trim();
    const { text: valPlain, wasBold: valBold } = stripOuterEmphasis(valRaw);
    if (!valBold || !METRIC_VALUE_RE.test(valPlain)) {
      break;
    }

    items.push({ label: labelPlain, value: valPlain });
    i = j + 1;
  }

  if (items.length < 2) return null;
  return {
    block: { type: 'metrics', items },
    nextIdx: i,
  };
}

export function cleanStudyGuideSource(raw: string, stripExternalImages = true): string {
  const normalized = decodeHtmlEntities(raw.replace(/\r\n?/g, '\n'));
  const rawLines = normalized.split('\n');
  const cleaned: string[] = [];
  let justStrippedImage = false;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (COPY_ARTIFACT_RE.test(trimmed)) {
      continue;
    }
    if (stripExternalImages) {
      if (OPENAI_IMAGE_LINE_RE.test(trimmed) || GENERIC_IMAGE_MD_RE.test(trimmed)) {
        justStrippedImage = true;
        continue;
      }
      if (justStrippedImage && LONE_DIGITS_RE.test(trimmed)) {
        justStrippedImage = false;
        continue;
      }
      if (trimmed.length > 0) {
        justStrippedImage = false;
      }
    }
    cleaned.push(line.replace(/[ \t]+$/g, ''));
  }

  return cleaned.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function parseStudyGuide(raw: string, stripExternalImages = true): StudyGuideBlock[] {
  const cleaned = cleanStudyGuideSource(raw, stripExternalImages);
  if (!cleaned) return [];

  // Extract GFM footnote definitions ([^1]: ...) while preserving fenced code blocks untouched
  const rawLines = cleaned.split('\n');
  const lines: string[] = [];
  const footnotes: StudyGuideFootnote[] = [];
  let inFence = false;

  for (const ln of rawLines) {
    const t = ln.trim();
    if (FENCE_START_RE.test(t)) {
      inFence = !inFence;
      lines.push(ln);
      continue;
    }
    if (!inFence) {
      const fnMatch = FOOTNOTE_DEF_RE.exec(t);
      if (fnMatch) {
        footnotes.push({ id: fnMatch[1]!.trim(), text: fnMatch[2]!.trim() });
        continue;
      }
    }
    lines.push(ln);
  }

  const blocks: StudyGuideBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i] ?? '';
    const line = rawLine.trim();

    if (!line) {
      i += 1;
      continue;
    }

    const { text: plainLine, wasBold } = stripOuterEmphasis(line);

    // 1. Horizontal rule
    if (HR_RE.test(line)) {
      if (blocks.length > 0 && blocks[blocks.length - 1]?.type !== 'divider') {
        blocks.push({ type: 'divider' });
      }
      i += 1;
      continue;
    }

    // 2. Fenced code block (```lang ... ```)
    const fenceMatch = FENCE_START_RE.exec(line);
    if (fenceMatch) {
      const explicitLang = fenceMatch[1] || '';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE_START_RE.test((lines[i] ?? '').trim())) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) i += 1;
      while (codeLines.length > 0 && !(codeLines[codeLines.length - 1] ?? '').trim()) {
        codeLines.pop();
      }
      const code = codeLines.join('\n');
      const language = explicitLang || inferCodeLanguage(code);
      blocks.push({ type: 'code', language, code });
      continue;
    }

    // 3. Display Math block ($$...$$, \[...\], \\[...\\])
    const mathBlock = tryParseDisplayMath(lines, i);
    if (mathBlock) {
      blocks.push(mathBlock.block);
      i = mathBlock.nextIdx;
      continue;
    }

    // 4. Collapsible HTML <details><summary>...</summary>...</details>
    if (DETAILS_OPEN_RE.test(line)) {
      let j = i + 1;
      let summary = '';
      const innerLines: string[] = [];
      while (j < lines.length && !DETAILS_CLOSE_RE.test((lines[j] ?? '').trim())) {
        const subTrim = (lines[j] ?? '').trim();
        const sumMatch = SUMMARY_RE.exec(subTrim);
        if (!summary && sumMatch) {
          summary = sumMatch[1]!.trim();
        } else {
          innerLines.push(lines[j] ?? '');
        }
        j += 1;
      }
      if (j < lines.length) j += 1;
      blocks.push({
        type: 'details',
        summary: summary || 'Details',
        children: parseStudyGuide(innerLines.join('\n'), false),
      });
      i = j;
      continue;
    }

    // 5. Standalone JSON snippet line (e.g. { "name": "Ahmed", "age": 20 })
    if (STANDALONE_JSON_RE.test(plainLine)) {
      let pretty = plainLine;
      try {
        pretty = JSON.stringify(JSON.parse(plainLine), null, 2);
      } catch {
        // Keep original text if not strict JSON
      }
      blocks.push({ type: 'code', language: 'json', code: pretty });
      i += 1;
      continue;
    }

    // 6. Markdown headings (# through ######)
    const mdHeading = MD_HEADING_RE.exec(line);
    if (mdHeading) {
      const hashes = mdHeading[1]!.length;
      const level: 1 | 2 | 3 | 4 =
        hashes <= 1 ? 1 : hashes === 2 ? 2 : hashes === 3 ? 3 : 4;
      const cleanHeading = stripOuterEmphasis(mdHeading[2]!).text;
      blocks.push({ type: 'heading', level, text: cleanHeading });
      i += 1;
      continue;
    }

    // 7. Practice MCQ block (ChatGPT interactive "N Questions", "MCQ Practice", or 1. / A. / B.)
    if (QUIZ_HEADER_RE.test(plainLine)) {
      const prevHeading =
        blocks.length > 0 && blocks[blocks.length - 1]?.type === 'heading'
          ? (blocks[blocks.length - 1] as { type: 'heading'; text: string }).text
          : plainLine;
      const parsed = tryParseInteractiveQuizBlock(lines, i, prevHeading);
      if (parsed) {
        blocks.push(parsed.block);
        i = parsed.nextIdx;
        continue;
      }
    }
    if (
      /^MCQ\s+Practice$/i.test(plainLine) &&
      (isMcqQuestionStart(lines, i + 1) || isMcqQuestionStart(lines, i + 2))
    ) {
      const startQ = isMcqQuestionStart(lines, i + 1) ? i + 1 : i + 2;
      const parsed = parseMcqBlock(lines, startQ, plainLine);
      blocks.push(parsed.block);
      i = parsed.nextIdx;
      continue;
    }
    if (isMcqQuestionStart(lines, i)) {
      const parsed = parseMcqBlock(lines, i, 'MCQ Practice');
      blocks.push(parsed.block);
      i = parsed.nextIdx;
      continue;
    }

    // 8. Standalone source file citation chips (e.g. Chapter 1(1).md, MCQ _Review 1_ Solved (1).pdf)
    const firstCitation = isFileCitationLine(line);
    if (firstCitation) {
      const files: string[] = [firstCitation];
      let j = i + 1;
      while (j < lines.length) {
        const sub = (lines[j] ?? '').trim();
        if (!sub) {
          j += 1;
          continue;
        }
        const nextCitation = isFileCitationLine(sub);
        if (!nextCitation) break;
        files.push(nextCitation);
        j += 1;
      }
      blocks.push({ type: 'citations', files });
      i = j;
      continue;
    }

    // 9. Written Q&A or Gemini MCQ-with-Answer card (e.g. **Q1. ...** or localized equivalent)
    if (wasBold && WRITTEN_QA_RE.test(plainLine)) {
      let j = i + 1;
      while (j < lines.length && !(lines[j] ?? '').trim()) j += 1;
      const items: string[] = [];
      const paragraphs: string[] = [];
      let options: Array<{ label: string; text: string }> | undefined;
      let answerNote: string | undefined;
      let ordered = false;

      if (j < lines.length) {
        const firstAnsRaw = (lines[j] ?? '').trim();
        const firstAnsPlain = stripOuterEmphasis(firstAnsRaw).text;
        const firstNum = NUMBERED_SECTION_RE.exec(firstAnsPlain);

        // Check for Gemini-style bulleted options (* A) ..., * B) ...)
        const firstBullet = BULLET_RE.exec(firstAnsRaw);
        const firstBulletOpt = firstBullet ? MCQ_OPTION_RE.exec(firstBullet[1]!.trim()) : null;

        if (firstBulletOpt) {
          const collectedOpts: Array<{ label: string; text: string }> = [];
          while (j < lines.length) {
            const curRaw = (lines[j] ?? '').trim();
            if (!curRaw) {
              j += 1;
              continue;
            }
            const bm = BULLET_RE.exec(curRaw);
            const om = bm ? MCQ_OPTION_RE.exec(bm[1]!.trim()) : null;
            if (!om) break;
            collectedOpts.push({ label: om[1]!, text: om[2]!.trim() });
            j += 1;
          }
          if (collectedOpts.length >= 2) {
            options = collectedOpts;
            // Capture optional trailing answer blockquote (> **Answer:** ...)
            while (j < lines.length && !(lines[j] ?? '').trim()) j += 1;
            if (j < lines.length && (lines[j] ?? '').trim().startsWith('>')) {
              const ansLines: string[] = [];
              while (j < lines.length && (lines[j] ?? '').trim().startsWith('>')) {
                ansLines.push((lines[j] ?? '').trim().replace(/^>\s?/, ''));
                j += 1;
              }
              answerNote = ansLines.join(' ').trim();
            }
          }
        } else if (firstNum && Number(firstNum[1]) === 1) {
          ordered = true;
          let expected = 1;
          while (j < lines.length) {
            const curRaw = (lines[j] ?? '').trim();
            if (!curRaw) {
              j += 1;
              continue;
            }
            const curPlain = stripOuterEmphasis(curRaw).text;
            const m = NUMBERED_SECTION_RE.exec(curPlain);
            if (!m || Number(m[1]) !== expected) break;
            items.push(m[2]!.trim());
            expected += 1;
            j += 1;
          }
        } else if (BULLET_RE.test(firstAnsRaw)) {
          while (j < lines.length) {
            const curRaw = (lines[j] ?? '').trim();
            if (!curRaw) {
              j += 1;
              continue;
            }
            const m = BULLET_RE.exec(curRaw);
            if (!m) break;
            items.push(m[1]!.trim());
            j += 1;
          }
        } else if (
          !MD_HEADING_RE.test(firstAnsRaw) &&
          !WRITTEN_QA_RE.test(firstAnsPlain) &&
          !HR_RE.test(firstAnsRaw)
        ) {
          paragraphs.push(firstAnsRaw);
          j += 1;
        }
      }

      if (items.length > 0 || paragraphs.length > 0 || (options && options.length >= 2)) {
        blocks.push({
          type: 'qa',
          question: plainLine,
          ordered,
          items,
          paragraphs,
          options,
          answerNote,
        });
        i = j;
        continue;
      }
    }

    // 10. Standard Markdown pipe table (backtick-aware + column alignments)
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      MD_TABLE_SEP_RE.test((lines[i + 1] ?? '').trim())
    ) {
      const headers = splitMdTableRow(line);
      const alignments = parseMdTableAlignments(lines[i + 1] ?? '');
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = (lines[i] ?? '').trim();
        if (!rowLine || !rowLine.includes('|')) break;
        rows.push(splitMdTableRow(rowLine));
        i += 1;
      }
      blocks.push({ type: 'table', headers, alignments, rows });
      continue;
    }

    // 11. Blockquote / GitHub Admonition / Emoji Callout (> ...)
    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(parseBlockquoteOrCallout(quoteLines));
      continue;
    }

    // 12. Chapter / Part title banner
    if (CHAPTER_PART_HEADING_RE.test(plainLine)) {
      const isPart = /^Part\s+\d+/i.test(plainLine);
      blocks.push({ type: 'heading', level: isPart ? 2 : 1, text: plainLine });
      i += 1;
      continue;
    }

    // 13. Callout box for titled Definition / MCQ Trap blocks
    if (
      /Definition$/i.test(plainLine) &&
      plainLine.length <= 50 &&
      i + 1 < lines.length &&
      (lines[i + 1] ?? '').trim().length > 20
    ) {
      const calloutLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && calloutLines.length < 3) {
        const subRaw = (lines[j] ?? '').trim();
        if (!subRaw) break;
        const subParsed = stripOuterEmphasis(subRaw);
        if (
          subParsed.wasBold ||
          MD_HEADING_RE.test(subRaw) ||
          NUMBERED_SECTION_RE.test(subParsed.text) ||
          subParsed.text.endsWith(':')
        ) {
          break;
        }
        calloutLines.push(subRaw);
        j += 1;
        if (subRaw.endsWith('.')) break;
      }
      if (calloutLines.length > 0) {
        blocks.push({
          type: 'callout',
          title: plainLine,
          lines: calloutLines,
          tone: 'accent',
        });
        i = j;
        continue;
      }
    }

    if (/MCQ$/i.test(plainLine) && plainLine.length <= 24) {
      const calloutLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && calloutLines.length < 6) {
        const sub = (lines[j] ?? '').trim();
        const subPlain = stripOuterEmphasis(sub).text;
        if (!sub || NUMBERED_SECTION_RE.test(subPlain) || LETTERED_SUBSECTION_RE.test(subPlain)) {
          break;
        }
        if (!sub.includes(':')) break;
        calloutLines.push(sub);
        j += 1;
      }
      if (calloutLines.length >= 2) {
        blocks.push({
          type: 'callout',
          title: plainLine,
          lines: calloutLines,
          tone: 'warning',
        });
        i = j;
        continue;
      }
    }

    // 14. Consecutive numbered list (with nested sublists / timeline descriptions) vs single numbered heading
    const numMatch = NUMBERED_SECTION_RE.exec(plainLine);
    if (numMatch && plainLine.length <= 160) {
      let peekIdx = i + 1;
      while (peekIdx < lines.length && !(lines[peekIdx] ?? '').trim()) peekIdx += 1;
      const nextRaw = lines[peekIdx] ?? '';
      const nextTrim = nextRaw.trim();
      const nextPlain = stripOuterEmphasis(nextTrim).text;
      const nextNumMatch = NUMBERED_SECTION_RE.exec(nextPlain);
      const nextIndented = getIndentWidth(nextRaw) > getIndentWidth(rawLine);

      // Treat as an ordered list if followed by another numbered item OR indented description/sublist
      const looksLikeOrderedList =
        !wasBold &&
        (nextNumMatch !== null ||
          (nextIndented && (BULLET_RE.test(nextTrim) || nextTrim.length > 0)));

      if (looksLikeOrderedList) {
        const parsedList = parseListBlock(lines, i, true, getIndentWidth(rawLine));
        blocks.push(parsedList.block);
        i = parsedList.nextIdx;
        continue;
      }

      const insideH2 =
        wasBold &&
        (BULLET_RE.test(nextTrim) ||
          blocks.some((b) => b.type === 'heading' && b.level === 2));
      blocks.push({ type: 'heading', level: insideH2 ? 3 : 2, text: plainLine });
      i += 1;
      continue;
    }

    // 15. Lettered subsection heading (e.g. "A. Structured Data")
    if (LETTERED_SUBSECTION_RE.test(plainLine) && plainLine.length <= 90) {
      blocks.push({ type: 'heading', level: 3, text: plainLine });
      i += 1;
      continue;
    }

    // 16. Markdown bullet / task / nested list
    if (BULLET_RE.test(line)) {
      const parsedList = parseListBlock(lines, i, false, getIndentWidth(rawLine));
      blocks.push(parsedList.block);
      i = parsedList.nextIdx;
      continue;
    }

    // 17. Plain-text pasted 3-col or 2-col table (ChatGPT select-and-copy)
    const threeCol = tryParsePastedThreeColTable(lines, i);
    if (threeCol) {
      blocks.push(threeCol.block);
      i = threeCol.nextIdx;
      continue;
    }

    const twoCol = tryParsePastedTwoColTable(lines, i);
    if (twoCol) {
      blocks.push(twoCol.block);
      i = twoCol.nextIdx;
      continue;
    }

    // 18. Metric/stat grid strip (e.g. CPU Usage / **32%**, RAM Usage / **64%**)
    const metricsGrid = tryParseMetricsGrid(lines, i);
    if (metricsGrid) {
      blocks.push(metricsGrid.block);
      i = metricsGrid.nextIdx;
      continue;
    }

    // 19. Short standalone pill badge (directly after a heading or another badge)
    const prevBlock = blocks[blocks.length - 1];
    const wordCount = plainLine.split(/\s+/).filter(Boolean).length;
    if (
      !wasBold &&
      plainLine.length <= 48 &&
      wordCount <= 8 &&
      !plainLine.endsWith('.') &&
      !plainLine.endsWith(':') &&
      !plainLine.endsWith('?') &&
      !plainLine.endsWith('\u061F') &&
      !plainLine.endsWith('!') &&
      !plainLine.endsWith('\u060C') &&
      !plainLine.endsWith(',') &&
      !plainLine.includes('\u060C') &&
      !plainLine.includes('=') &&
      !plainLine.includes('\u2192') &&
      !plainLine.includes('\u2194') &&
      (prevBlock?.type === 'heading' ||
        prevBlock?.type === 'badge' ||
        (prevBlock?.type === 'list' && plainLine.length <= 16) ||
        /MCQ/i.test(plainLine))
    ) {
      const looksLikeBadge =
        prevBlock?.type === 'heading' ||
        prevBlock?.type === 'badge' ||
        plainLine.length <= 16 ||
        /MCQ/i.test(plainLine);
      if (looksLikeBadge) {
        blocks.push({
          type: 'badge',
          text: plainLine,
          tone: detectBadgeTone(plainLine),
        });
        i += 1;
        continue;
      }
    }

    // 20. Standalone bold subheading line (e.g. **The Big Data Tsunami**, **Key Takeaways**)
    if (
      wasBold &&
      plainLine.length <= 80 &&
      !plainLine.endsWith('.') &&
      !plainLine.endsWith(':') &&
      !line.endsWith('\\')
    ) {
      blocks.push({ type: 'heading', level: 3, text: plainLine });
      i += 1;
      continue;
    }

    // 21. Default paragraph (merging trailing hard line breaks ending in '\')
    if (line.endsWith('\\') && i + 1 < lines.length) {
      const merged: string[] = [line.slice(0, -1).trimEnd()];
      i += 1;
      while (i < lines.length) {
        const cont = (lines[i] ?? '').trim();
        if (!cont) break;
        if (cont.endsWith('\\')) {
          merged.push(cont.slice(0, -1).trimEnd());
          i += 1;
        } else {
          merged.push(cont);
          i += 1;
          break;
        }
      }
      blocks.push({ type: 'paragraph', text: merged.join('\n') });
      continue;
    }

    blocks.push({ type: 'paragraph', text: line });
    i += 1;
  }

  if (footnotes.length > 0) {
    blocks.push({ type: 'footnotes', items: footnotes });
  }

  return blocks;
}

/**
 * Safely extracts stored StudyGuideEntry[] from chapter.meta.study_guides.
 */
export function extractStudyGuides(meta: Record<string, unknown> | undefined): StudyGuideEntry[] {
  const raw = meta?.study_guides;
  if (!Array.isArray(raw)) return [];
  const out: StudyGuideEntry[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as Record<string, unknown>).id === 'string' &&
      typeof (item as Record<string, unknown>).title === 'string' &&
      typeof (item as Record<string, unknown>).content === 'string'
    ) {
      const rec = item as Record<string, unknown>;
      out.push({
        id: rec.id as string,
        title: rec.title as string,
        content: rec.content as string,
        stripImages: rec.stripImages !== false,
        updatedAt:
          typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
      });
    }
  }
  return out;
}
