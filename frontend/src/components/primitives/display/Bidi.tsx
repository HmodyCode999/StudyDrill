import { Fragment, useMemo, type ElementType } from 'react';
import { useI18n } from '@/engine/i18n';

// Strong RTL letters only (Hebrew + Arabic letters, excluding Arabic punctuation like \u060C, \u061B, \u061F)
const STRONG_RTL_RE =
  /[\u0590-\u05FF\u0621-\u064A\u066E-\u06D3\u06D5\u06EE-\u06EF\u06FA-\u06FC\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
// RTL letters + combining diacritics for word interiors
const RTL_WORD_CHAR_CLASS =
  '\\u0590-\\u05FF\\u0621-\\u064A\\u064B-\\u065F\\u066E-\\u06D3\\u06D5\\u06EE-\\u06EF\\u06FA-\\u06FC\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF';
// Strong LTR Latin letters
const STRONG_LTR_RE = /[A-Za-z\u00C0-\u024F]/;
// Contiguous Latin run inside RTL prose: "Big Data", "OLTP/OLAP", "Real-time", "test".
const LATIN_RUN_RE = /([A-Za-z][A-Za-z0-9]*(?:[ ._/&+#'-]+[A-Za-z0-9][A-Za-z0-9]*)*)/g;
// Contiguous RTL/Arabic run inside LTR prose: starts and ends with RTL letters so leading/trailing punctuation stays outside <bdi>.
const RTL_RUN_RE = new RegExp(
  `([${RTL_WORD_CHAR_CLASS}]+(?:[\\s\\u060C\\u061B\\u061F.,!:/\\-]+[${RTL_WORD_CHAR_CLASS}]+)*)`,
  'g'
);
const PAREN_GLOSS_RE = /\([^()]*\)/g;
const LATIN_WORD_RE = /[A-Za-z\u00C0-\u024F][A-Za-z0-9\u00C0-\u024F._/&+#'-]*/g;

export function splitBidi(text: string): Array<{ value: string; latin: boolean }> {
  // Capture group split: odd indices are Latin runs
  return text
    .split(LATIN_RUN_RE)
    .map((value, index) => ({ value, latin: index % 2 === 1 }))
    .filter((part) => part.value !== '');
}

export function splitLtrBidi(text: string): Array<{ value: string; rtl: boolean }> {
  // Capture group split: odd indices are RTL runs
  return text
    .split(RTL_RUN_RE)
    .map((value, index) => ({ value, rtl: index % 2 === 1 }))
    .filter((part) => part.value !== '');
}

/**
 * Detect block direction for mixed Arabic/English content islands:
 * - Pure RTL or starts with RTL -> 'rtl'.
 * - Pure LTR -> 'ltr'.
 * - Mixed text starting with a short technical Latin term (<= 3 words, no ':' or '=' header)
 *   followed by Arabic prose outside parentheses (e.g. "Cybersecurity <arabic>...") -> 'rtl'.
 * - Formula/label headers ("Biba = Integrity: <arabic>") or English sentences with Arabic
 *   parenthetical glosses ("True (<arabic>)") -> 'ltr'.
 */
export function detectDir(text: string, fallback: 'rtl' | 'ltr' = 'rtl'): 'rtl' | 'ltr' {
  let firstStrong: 'rtl' | 'ltr' | null = null;
  for (const ch of text) {
    if (STRONG_RTL_RE.test(ch)) {
      firstStrong = 'rtl';
      break;
    }
    if (STRONG_LTR_RE.test(ch)) {
      firstStrong = 'ltr';
      break;
    }
  }
  if (!firstStrong) return fallback;
  if (firstStrong === 'rtl') return 'rtl';

  // Ignore parenthetical translations/glosses like "True (...)" or "InfoSec (...)"
  const withoutParens = text.replace(PAREN_GLOSS_RE, ' ');
  const firstRtlMatch = STRONG_RTL_RE.exec(withoutParens);
  if (!firstRtlMatch) return 'ltr';

  const leadingPrefix = withoutParens.slice(0, firstRtlMatch.index);
  if (leadingPrefix.includes(':') || leadingPrefix.includes('=')) {
    return 'ltr';
  }
  const leadingLatinWords = leadingPrefix.match(LATIN_WORD_RE) ?? [];
  if (leadingLatinWords.length > 0 && leadingLatinWords.length <= 3) {
    return 'rtl';
  }
  return 'ltr';
}

export interface BidiTextProps {
  children: string;
  as?: ElementType;
  className?: string;
  /** Optional explicit base direction override when the parent content island dictates direction. */
  dir?: 'rtl' | 'ltr';
}

/**
 * Preserves logical reading order for mixed Arabic/English text based on detected prose
 * direction (or an explicit `dir`), isolating embedded opposite-direction runs in <bdi>.
 */
export function BidiText({ children, as: Tag = 'span', className, dir }: BidiTextProps) {
  const { isRTL } = useI18n();
  const fallbackDir = isRTL ? 'rtl' : 'ltr';

  const analyzed = useMemo(() => {
    const baseDir = dir ?? detectDir(children, fallbackDir);
    const hasRtl = STRONG_RTL_RE.test(children);
    const hasLtr = STRONG_LTR_RE.test(children);
    if (!hasRtl || !hasLtr) {
      return { baseDir, segments: null as null | Array<{ value: string; isolateDir: 'ltr' | 'rtl' | null }> };
    }
    if (baseDir === 'rtl') {
      return {
        baseDir,
        segments: splitBidi(children).map((part) => ({
          value: part.value,
          isolateDir: part.latin ? ('ltr' as const) : null,
        })),
      };
    }
    return {
      baseDir,
      segments: splitLtrBidi(children).map((part) => ({
        value: part.value,
        isolateDir: part.rtl ? ('rtl' as const) : null,
      })),
    };
  }, [children, dir, fallbackDir]);

  if (!analyzed.segments) {
    return (
      <Tag dir={analyzed.baseDir} className={className}>
        {children}
      </Tag>
    );
  }

  return (
    <Tag dir={analyzed.baseDir} className={className}>
      {analyzed.segments.map((part, index) =>
        part.isolateDir ? (
          <bdi key={index} dir={part.isolateDir}>
            {part.value}
          </bdi>
        ) : (
          <Fragment key={index}>{part.value}</Fragment>
        )
      )}
    </Tag>
  );
}
