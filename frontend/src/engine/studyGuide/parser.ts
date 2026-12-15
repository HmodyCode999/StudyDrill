/**
 * Pure TypeScript parser for Rich Study Guides (Markdown + direct ChatGPT/Gemini pastes).
 * - Zero external dependencies; zero hardcoded localized strings.
 * - Strips external image carousel artifacts (e.g. images.openai.com) when enabled.
 * - Recognizes Markdown headings, bold subheadings, ordered/unordered lists,
 *   Markdown & pasted 2-col/3-col tables, fenced code & standalone JSON snippets,
 *   definition/trap callout cards, semantic badges, blockquotes, and embedded MCQ practice.
 */

export interface StudyGuideEntry {
  id: string;
  title: string;
  content: string;
  stripImages: boolean;
  updatedAt: string;
}

export interface PracticeQuestionBlock {
  number: number;
  prompt: string;
  options: Array<{ label: string; text: string }>;
}

export type StudyGuideBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'badge'; text: string; tone: 'accent' | 'warning' | 'success' }
  | { type: 'paragraph'; text: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'callout'; title: string; lines: string[]; tone: 'accent' | 'warning' | 'neutral' }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'code'; language: string; code: string }
  | { type: 'practice'; title: string; questions: PracticeQuestionBlock[] }
  | { type: 'divider' };

const OPENAI_IMAGE_LINE_RE =
  /^!?\[[^\]]*\]\(https?:\/\/images\.openai\.com\/[^)]+\)\s*$/i;
const GENERIC_IMAGE_MD_RE = /^!\[[^\]]*\]\(https?:\/\/[^)]+\)\s*$/i;
const LONE_DIGITS_RE = /^\d{1,2}$/;
const FENCE_START_RE = /^```([a-zA-Z0-9_-]*)\s*$/;
const MD_HEADING_RE = /^(#{1,6})\s+(.+)$/;
const CHAPTER_PART_HEADING_RE =
  /^(?:Chapter|Unit|Module|Part|Lecture|Section)\s+\d+\s*[:\u2014\u2013-]\s*.+$/i;
const NUMBERED_SECTION_RE = /^(\d{1,2})\.\s+(.+)$/;
const LETTERED_SUBSECTION_RE = /^([A-Z])\.\s+(.+)$/;
const BULLET_RE = /^(?:[-*\u2022\u25AA\u25B8])\s+(.+)$/;
const MD_TABLE_SEP_RE = /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/;
const MCQ_OPTION_RE = /^([A-H])[.)]\s+(.+)$/;
const HR_RE = /^(?:-{3,}|\*{3,}|_{3,})$/;
const STANDALONE_JSON_RE = /^\{.+\}$/;
const LATIN_START_RE = /^[A-Za-z0-9"`(]/;
const HTML_TAG_WRAP_RE = /^<\/?(?:u|b|strong|em|i|mark|span)[^>]*>|<\/(?:u|b|strong|em|i|mark|span)>$/gi;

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

function splitMdTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => stripOuterEmphasis(cell).text);
}

function isShortCellLine(line: string): boolean {
  const t = stripOuterEmphasis(line).text;
  if (!t || t.length > 68) return false;
  if (MD_HEADING_RE.test(t) || BULLET_RE.test(t) || FENCE_START_RE.test(t)) return false;
  if (NUMBERED_SECTION_RE.test(t) || LETTERED_SUBSECTION_RE.test(t)) return false;
  if (t.endsWith('.') || t.endsWith('?') || t.endsWith('\u061F')) return false;
  return true;
}

/**
 * Detects plain-text pasted 3-column tables (e.g., ID / Name / Age / 1 / Ahmed / 20
 * or Term / Meaning / Example, or Structured / Semi-structured / Unstructured).
 */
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

/**
 * Detects plain-text pasted 2-column key-value tables (e.g. Term / Localized Meaning
 * or Volume / Amount / Scale or Discipline / Meaning).
 */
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

export function cleanStudyGuideSource(raw: string, stripExternalImages = true): string {
  const normalized = raw.replace(/\r\n?/g, '\n');
  if (!stripExternalImages) return normalized.trim();

  const rawLines = normalized.split('\n');
  const cleaned: string[] = [];
  let justStrippedImage = false;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (OPENAI_IMAGE_LINE_RE.test(trimmed) || GENERIC_IMAGE_MD_RE.test(trimmed)) {
      justStrippedImage = true;
      continue;
    }
    // Strip ChatGPT's orphan image-carousel badge count (e.g. "7", "6", "5") right after images
    if (justStrippedImage && LONE_DIGITS_RE.test(trimmed)) {
      justStrippedImage = false;
      continue;
    }
    if (trimmed.length > 0) {
      justStrippedImage = false;
    }
    cleaned.push(line);
  }

  return cleaned.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function parseStudyGuide(raw: string, stripExternalImages = true): StudyGuideBlock[] {
  const cleaned = cleanStudyGuideSource(raw, stripExternalImages);
  if (!cleaned) return [];

  const lines = cleaned.split('\n');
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
      const language = fenceMatch[1] || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE_START_RE.test((lines[i] ?? '').trim())) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // 3. Standalone JSON snippet line (e.g. { "name": "Ahmed", "age": 20 })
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

    // 4. Markdown headings (#, ##, ###) — strip redundant **bold** inside headings
    const mdHeading = MD_HEADING_RE.exec(line);
    if (mdHeading) {
      const hashes = mdHeading[1]!.length;
      const level: 1 | 2 | 3 = hashes <= 1 ? 1 : hashes === 2 ? 2 : 3;
      const cleanHeading = stripOuterEmphasis(mdHeading[2]!).text;
      blocks.push({ type: 'heading', level, text: cleanHeading });
      i += 1;
      continue;
    }

    // 5. Practice MCQ block (either preceded by "MCQ Practice" or direct 1. / A. / B.)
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

    // 6. Standard Markdown pipe table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      MD_TABLE_SEP_RE.test((lines[i + 1] ?? '').trim())
    ) {
      const headers = splitMdTableRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = (lines[i] ?? '').trim();
        if (!rowLine || !rowLine.includes('|')) break;
        rows.push(splitMdTableRow(rowLine));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // 7. Blockquote (> ...)
    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // 8. Chapter / Part title banner
    if (CHAPTER_PART_HEADING_RE.test(plainLine)) {
      const isPart = /^Part\s+\d+/i.test(plainLine);
      blocks.push({ type: 'heading', level: isPart ? 2 : 1, text: plainLine });
      i += 1;
      continue;
    }

    // 9. Callout box for titled Definition / MCQ Trap blocks (works with or without **bold**)
    if (
      /Definition$/i.test(plainLine) &&
      plainLine.length <= 50 &&
      i + 1 < lines.length &&
      (lines[i + 1] ?? '').trim().length > 20
    ) {
      const calloutLines: string[] = [];
      let j = i + 1;
      // Collect definition sentence(s) until blank line or next heading/bold label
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
        // Usually 1 prose definition paragraph is enough unless continuation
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

    // 10. Consecutive numbered list (1. ... / 2. ... / 3. ...) vs single numbered section heading
    const numMatch = NUMBERED_SECTION_RE.exec(plainLine);
    if (numMatch && plainLine.length <= 120) {
      // Peek ahead (skipping optional blank lines) for consecutive numbered items
      let peekIdx = i + 1;
      while (peekIdx < lines.length && !(lines[peekIdx] ?? '').trim()) peekIdx += 1;
      const nextPlain = stripOuterEmphasis(lines[peekIdx] ?? '').text;
      const nextNumMatch = NUMBERED_SECTION_RE.exec(nextPlain);

      if (!wasBold && nextNumMatch && Number(nextNumMatch[1]) === Number(numMatch[1]) + 1) {
        // Parse entire consecutive numbered list as ONE ordered list!
        const items: string[] = [];
        let expected = Number(numMatch[1]);
        while (i < lines.length) {
          const curRaw = (lines[i] ?? '').trim();
          if (!curRaw) {
            i += 1;
            continue;
          }
          const curPlain = stripOuterEmphasis(curRaw).text;
          const m = NUMBERED_SECTION_RE.exec(curPlain);
          if (!m || Number(m[1]) !== expected || isMcqQuestionStart(lines, i)) break;
          items.push(m[2]!.trim());
          expected += 1;
          i += 1;
        }
        blocks.push({ type: 'list', ordered: true, items });
        continue;
      }

      // Single numbered section heading (e.g. "1. What is Big Data?" or "**1. What is Big Data?**")
      blocks.push({ type: 'heading', level: 2, text: plainLine });
      i += 1;
      continue;
    }

    // 11. Lettered subsection heading (e.g. "A. Structured Data", "B. Social — ...")
    if (LETTERED_SUBSECTION_RE.test(plainLine) && plainLine.length <= 90) {
      blocks.push({ type: 'heading', level: 3, text: plainLine });
      i += 1;
      continue;
    }

    // 12. Markdown bullet list
    if (BULLET_RE.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = BULLET_RE.exec((lines[i] ?? '').trim());
        if (!m) break;
        items.push(m[1]!.trim());
        i += 1;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // 13. Plain-text pasted 3-col or 2-col table (ChatGPT select-and-copy)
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

    // 14. Short standalone pill badge (after a heading OR very short standalone tag like <= 20 chars)
    const prevBlock = blocks[blocks.length - 1];
    if (
      !wasBold &&
      plainLine.length <= 28 &&
      !plainLine.endsWith('.') &&
      !plainLine.endsWith(':') &&
      !plainLine.endsWith('?') &&
      !plainLine.endsWith('\u061F') &&
      !plainLine.includes('=') &&
      (prevBlock?.type === 'heading' ||
        prevBlock?.type === 'list' ||
        /MCQ/i.test(plainLine))
    ) {
      const looksLikeBadge =
        prevBlock?.type === 'heading' ||
        plainLine.length <= 16 ||
        /MCQ/i.test(plainLine);
      if (looksLikeBadge) {
        blocks.push({
          type: 'badge',
          text: plainLine,
          tone: /MCQ/i.test(plainLine) ? 'warning' : 'accent',
        });
        i += 1;
        continue;
      }
    }

    // 15. Standalone bold subheading line (e.g. **The Big Data Tsunami**, **Key Takeaways**)
    if (
      wasBold &&
      plainLine.length <= 80 &&
      !plainLine.endsWith('.') &&
      !plainLine.endsWith(':')
    ) {
      blocks.push({ type: 'heading', level: 3, text: plainLine });
      i += 1;
      continue;
    }

    // 16. Default: clean paragraph
    blocks.push({ type: 'paragraph', text: line });
    i += 1;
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
