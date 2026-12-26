/**
 * Synchronous SDTF v1 syntax tokenizer for IDE-grade highlighting.
 * Pure engine: zero DOM or locale dependencies.
 */

import type { SdtfDiagnostic, SdtfSeverity } from '@/types';

export type SdtfTokenKind =
  | 'header-sigil'
  | 'header-title'
  | 'header-meta'
  | 'pipe'
  | 'id-tag'
  | 'directive-key'
  | 'directive-value'
  | 'ans-key'
  | 'ans-value'
  | 'prompt-prefix'
  | 'prompt-text'
  | 'option-star'
  | 'option-letter'
  | 'option-letter-correct'
  | 'option-text'
  | 'option-text-correct'
  | 'feedback-key'
  | 'feedback-text'
  | 'order-num'
  | 'order-text'
  | 'bullet-marker'
  | 'bullet-heading'
  | 'bullet-text'
  | 'separator'
  | 'fence'
  | 'plain';

export interface SdtfToken {
  kind: SdtfTokenKind;
  text: string;
  start: number; // 0-based char index on line
  end: number; // 0-based exclusive char index on line
  diagnostic?: SdtfSeverity;
}

export interface TokenizedSdtfLine {
  lineNumber: number;
  raw: string;
  tokens: SdtfToken[];
  severity: SdtfSeverity | null;
}

const FENCE_RE = /^\s*```[A-Za-z0-9_-]*\s*$/;
const SEPARATOR_RE = /^\s*-{3,}\s*$/;
const HEADER_RE = /^(\s*#{1,3}\s*(?:Subject|Chapter|Topic)\s*:)(\s*)(.*)$/i;
const ID_TAG_RE = /^(\s*)(\[@id\s*:[^\]]*\])(\s*)$/i;
const PRIMER_DIRECTIVE_RE = /^(\s*)(Summary|Point|Compare|Term|Icon|Color|Desc)(\s*:)(\s*)(.*)$/i;
const GUIDE_START_RE = /^(\s*)(<<<Guide\s*:)(\s*)(.*)$/i;
const GUIDE_END_RE = /^(\s*)(>>>)(\s*)$/;
const QUESTION_META_RE = /^(\s*)(Explain|Hint|Ref|Tags|Source)(\s*:)(\s*)(.*)$/i;
const ANS_DIRECTIVE_RE = /^(\s*)(Ans|Answer)(\s*:)(\s*)(.*)$/i;
const Q_PREFIX_RE = /^(\s*)(Q\s*:)(\s*)(.*)$/;
const OPTION_RE = /^(\s*)(\*)?([A-H]:)(\s*)(.*)$/;
const FEEDBACK_RE = /^(\s*)([a-h]:)(\s*)(.*)$/;
const ORDER_RE = /^(\s*)(\d+:)(\s?)(.*)$/;
const BULLET_RE = /^(\s*)(-\s+)(.*)$/;
const UNESCAPED_PIPE_SPLIT_RE = /((?<!\\)\|)/;

function pushToken(tokens: SdtfToken[], kind: SdtfTokenKind, text: string, start: number): number {
  if (!text) return start;
  const end = start + text.length;
  tokens.push({ kind, text, start, end });
  return end;
}

function tokenizePipeSeparated(
  tokens: SdtfToken[],
  value: string,
  offset: number,
  firstKind: SdtfTokenKind,
  restKind: SdtfTokenKind
): void {
  const parts = value.split(UNESCAPED_PIPE_SPLIT_RE);
  let cursor = offset;
  let fieldIndex = 0;
  for (const part of parts) {
    if (!part) continue;
    if (part === '|') {
      cursor = pushToken(tokens, 'pipe', part, cursor);
      fieldIndex += 1;
    } else {
      cursor = pushToken(tokens, fieldIndex === 0 ? firstKind : restKind, part, cursor);
    }
  }
}

function applyDiagnosticsToTokens(
  tokens: SdtfToken[],
  lineDiagnostics: readonly SdtfDiagnostic[],
  lineLength: number
): SdtfToken[] {
  if (lineDiagnostics.length === 0 || tokens.length === 0) return tokens;

  const ranges = lineDiagnostics.map((d) => {
    const start = d.column !== undefined ? Math.max(0, d.column - 1) : 0;
    const end =
      d.endColumn !== undefined ? Math.min(lineLength, Math.max(start + 1, d.endColumn - 1)) : lineLength;
    return { start, end, severity: d.severity };
  });

  const out: SdtfToken[] = [];
  for (const tok of tokens) {
    const cutPoints = new Set<number>([tok.start, tok.end]);
    for (const r of ranges) {
      if (r.end > tok.start && r.start < tok.end) {
        cutPoints.add(Math.max(tok.start, r.start));
        cutPoints.add(Math.min(tok.end, r.end));
      }
    }
    const sorted = Array.from(cutPoints).sort((a, b) => a - b);
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const segStart = sorted[i]!;
      const segEnd = sorted[i + 1]!;
      if (segEnd <= segStart) continue;
      let segSeverity: SdtfSeverity | undefined;
      for (const r of ranges) {
        if (r.start <= segStart && r.end >= segEnd) {
          if (r.severity === 'error') {
            segSeverity = 'error';
            break;
          }
          segSeverity = 'warning';
        }
      }
      out.push({
        kind: tok.kind,
        text: tok.text.slice(segStart - tok.start, segEnd - tok.start),
        start: segStart,
        end: segEnd,
        diagnostic: segSeverity,
      });
    }
  }
  return out;
}

export function tokenizeSdtfDocument(
  rawText: string,
  diagnostics: readonly SdtfDiagnostic[] = []
): TokenizedSdtfLine[] {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');

  const diagByLine = new Map<number, SdtfDiagnostic[]>();
  for (const diag of diagnostics) {
    const bucket = diagByLine.get(diag.line) ?? [];
    bucket.push(diag);
    diagByLine.set(diag.line, bucket);
  }

  let inQuestionBlock = false;
  let hasPrompt = false;
  let hasBodyOrMeta = false;
  let inExplainContinuation = false;
  let inGuideBlock = false;

  return lines.map((raw, idx) => {
    const lineNumber = idx + 1;
    const lineDiags = diagByLine.get(lineNumber) ?? [];
    const severity: SdtfSeverity | null = lineDiags.some((d) => d.severity === 'error')
      ? 'error'
      : lineDiags.length > 0
        ? 'warning'
        : null;

    const stripped = raw.trim();
    const tokens: SdtfToken[] = [];

    if (inGuideBlock) {
      const mGuideEnd = GUIDE_END_RE.exec(raw);
      if (mGuideEnd) {
        inGuideBlock = false;
        let cursor = 0;
        cursor = pushToken(tokens, 'plain', mGuideEnd[1]!, cursor);
        cursor = pushToken(tokens, 'fence', mGuideEnd[2]!, cursor);
        pushToken(tokens, 'plain', mGuideEnd[3]!, cursor);
      } else {
        pushToken(tokens, 'directive-value', raw, 0);
      }
      return {
        lineNumber,
        raw,
        tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
        severity,
      };
    }

    const mGuideStart = GUIDE_START_RE.exec(raw);
    if (mGuideStart) {
      inQuestionBlock = false;
      hasPrompt = false;
      hasBodyOrMeta = false;
      inExplainContinuation = false;
      inGuideBlock = true;
      let cursor = 0;
      cursor = pushToken(tokens, 'plain', mGuideStart[1]!, cursor);
      cursor = pushToken(tokens, 'fence', mGuideStart[2]!, cursor);
      cursor = pushToken(tokens, 'plain', mGuideStart[3]!, cursor);
      pushToken(tokens, 'header-title', mGuideStart[4]!, cursor);
      return {
        lineNumber,
        raw,
        tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
        severity,
      };
    }

    if (!stripped) {
      inQuestionBlock = false;
      hasPrompt = false;
      hasBodyOrMeta = false;
      inExplainContinuation = false;
      return { lineNumber, raw, tokens, severity };
    }

    if (FENCE_RE.test(raw)) {
      pushToken(tokens, 'fence', raw, 0);
      return {
        lineNumber,
        raw,
        tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
        severity,
      };
    }

    if (SEPARATOR_RE.test(raw)) {
      inQuestionBlock = false;
      hasPrompt = false;
      hasBodyOrMeta = false;
      inExplainContinuation = false;
      pushToken(tokens, 'separator', raw, 0);
      return {
        lineNumber,
        raw,
        tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
        severity,
      };
    }

    const mHeader = HEADER_RE.exec(raw);
    if (mHeader) {
      inQuestionBlock = false;
      hasPrompt = false;
      hasBodyOrMeta = false;
      inExplainContinuation = false;
      let cursor = 0;
      cursor = pushToken(tokens, 'header-sigil', mHeader[1]!, cursor);
      cursor = pushToken(tokens, 'plain', mHeader[2]!, cursor);
      tokenizePipeSeparated(tokens, mHeader[3]!, cursor, 'header-title', 'header-meta');
      return {
        lineNumber,
        raw,
        tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
        severity,
      };
    }

    const mId = ID_TAG_RE.exec(raw);
    if (mId) {
      inQuestionBlock = true;
      hasPrompt = false;
      hasBodyOrMeta = false;
      inExplainContinuation = false;
      let cursor = 0;
      cursor = pushToken(tokens, 'plain', mId[1]!, cursor);
      cursor = pushToken(tokens, 'id-tag', mId[2]!, cursor);
      pushToken(tokens, 'plain', mId[3]!, cursor);
      return {
        lineNumber,
        raw,
        tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
        severity,
      };
    }

    const inFreshQuestion = inQuestionBlock && !hasBodyOrMeta;
    if (!inFreshQuestion) {
      const mPrimer = PRIMER_DIRECTIVE_RE.exec(raw);
      if (mPrimer) {
        inQuestionBlock = false;
        hasPrompt = false;
        hasBodyOrMeta = false;
        inExplainContinuation = false;
        let cursor = 0;
        cursor = pushToken(tokens, 'plain', mPrimer[1]!, cursor);
        cursor = pushToken(tokens, 'directive-key', `${mPrimer[2]!}${mPrimer[3]!}`, cursor);
        cursor = pushToken(tokens, 'plain', mPrimer[4]!, cursor);
        tokenizePipeSeparated(tokens, mPrimer[5]!, cursor, 'directive-value', 'header-meta');
        return {
          lineNumber,
          raw,
          tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
          severity,
        };
      }
    }

    inQuestionBlock = true;

    if (!hasPrompt && !hasBodyOrMeta) {
      const mQ = Q_PREFIX_RE.exec(raw);
      if (mQ) {
        hasPrompt = true;
        let cursor = 0;
        cursor = pushToken(tokens, 'plain', mQ[1]!, cursor);
        cursor = pushToken(tokens, 'prompt-prefix', mQ[2]!, cursor);
        cursor = pushToken(tokens, 'plain', mQ[3]!, cursor);
        pushToken(tokens, 'prompt-text', mQ[4]!, cursor);
        return {
          lineNumber,
          raw,
          tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
          severity,
        };
      }
    }

    const mOpt = OPTION_RE.exec(raw);
    if (mOpt) {
      hasBodyOrMeta = true;
      inExplainContinuation = false;
      const starred = Boolean(mOpt[2]);
      let cursor = 0;
      cursor = pushToken(tokens, 'plain', mOpt[1]!, cursor);
      if (starred) {
        cursor = pushToken(tokens, 'option-star', mOpt[2]!, cursor);
      }
      cursor = pushToken(
        tokens,
        starred ? 'option-letter-correct' : 'option-letter',
        mOpt[3]!,
        cursor
      );
      cursor = pushToken(tokens, 'plain', mOpt[4]!, cursor);
      pushToken(tokens, starred ? 'option-text-correct' : 'option-text', mOpt[5]!, cursor);
      return {
        lineNumber,
        raw,
        tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
        severity,
      };
    }

    const mFb = FEEDBACK_RE.exec(raw);
    if (mFb && hasPrompt) {
      hasBodyOrMeta = true;
      inExplainContinuation = false;
      let cursor = 0;
      cursor = pushToken(tokens, 'plain', mFb[1]!, cursor);
      cursor = pushToken(tokens, 'feedback-key', mFb[2]!, cursor);
      cursor = pushToken(tokens, 'plain', mFb[3]!, cursor);
      pushToken(tokens, 'feedback-text', mFb[4]!, cursor);
      return {
        lineNumber,
        raw,
        tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
        severity,
      };
    }

    const mOrd = ORDER_RE.exec(raw);
    if (mOrd) {
      hasBodyOrMeta = true;
      inExplainContinuation = false;
      let cursor = 0;
      cursor = pushToken(tokens, 'plain', mOrd[1]!, cursor);
      cursor = pushToken(tokens, 'order-num', mOrd[2]!, cursor);
      cursor = pushToken(tokens, 'plain', mOrd[3]!, cursor);
      pushToken(tokens, 'order-text', mOrd[4]!, cursor);
      return {
        lineNumber,
        raw,
        tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
        severity,
      };
    }

    const mBul = BULLET_RE.exec(raw);
    if (mBul) {
      hasBodyOrMeta = true;
      inExplainContinuation = false;
      let cursor = 0;
      cursor = pushToken(tokens, 'plain', mBul[1]!, cursor);
      cursor = pushToken(tokens, 'bullet-marker', mBul[2]!, cursor);
      const rest = mBul[3]!;
      const colonIdx = rest.indexOf(':');
      if (colonIdx > 0 && colonIdx <= 48) {
        cursor = pushToken(tokens, 'bullet-heading', rest.slice(0, colonIdx + 1), cursor);
        pushToken(tokens, 'bullet-text', rest.slice(colonIdx + 1), cursor);
      } else {
        pushToken(tokens, 'bullet-text', rest, cursor);
      }
      return {
        lineNumber,
        raw,
        tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
        severity,
      };
    }

    if (hasPrompt) {
      const mAns = ANS_DIRECTIVE_RE.exec(raw);
      if (mAns) {
        hasBodyOrMeta = true;
        inExplainContinuation = false;
        let cursor = 0;
        cursor = pushToken(tokens, 'plain', mAns[1]!, cursor);
        cursor = pushToken(tokens, 'ans-key', `${mAns[2]!}${mAns[3]!}`, cursor);
        cursor = pushToken(tokens, 'plain', mAns[4]!, cursor);
        tokenizePipeSeparated(tokens, mAns[5]!, cursor, 'ans-value', 'ans-value');
        return {
          lineNumber,
          raw,
          tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
          severity,
        };
      }

      const mMeta = QUESTION_META_RE.exec(raw);
      if (mMeta) {
        hasBodyOrMeta = true;
        inExplainContinuation = mMeta[2]!.toLowerCase() === 'explain';
        let cursor = 0;
        cursor = pushToken(tokens, 'plain', mMeta[1]!, cursor);
        cursor = pushToken(tokens, 'directive-key', `${mMeta[2]!}${mMeta[3]!}`, cursor);
        cursor = pushToken(tokens, 'plain', mMeta[4]!, cursor);
        pushToken(tokens, 'directive-value', mMeta[5]!, cursor);
        return {
          lineNumber,
          raw,
          tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
          severity,
        };
      }
    }

    if (!hasBodyOrMeta) {
      hasPrompt = true;
      pushToken(tokens, 'prompt-text', raw, 0);
    } else if (inExplainContinuation) {
      pushToken(tokens, 'directive-value', raw, 0);
    } else {
      pushToken(tokens, 'plain', raw, 0);
    }

    return {
      lineNumber,
      raw,
      tokens: applyDiagnosticsToTokens(tokens, lineDiags, raw.length),
      severity,
    };
  });
}
