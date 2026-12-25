import { Fragment, type ReactNode } from 'react';
import { splitBidi } from '@/components/primitives';
import { InlineMath } from './StudyGuideMath';

const ARABIC_CHAR_GLOBAL_RE = /[\u0600-\u06FF]/g;
const LATIN_CHAR_GLOBAL_RE = /[A-Za-z]/g;

/**
 * Prose-aware direction detector for mixed study guides:
 * - Any line containing Arabic script defaults to RTL.
 * - Pure-English lines (0 Arabic letters) return LTR.
 */
export function detectProseDir(text: string): 'rtl' | 'ltr' {
  const arabicMatches = text.match(ARABIC_CHAR_GLOBAL_RE);
  if (arabicMatches && arabicMatches.length > 0) return 'rtl';
  const latinMatches = text.match(LATIN_CHAR_GLOBAL_RE);
  if (latinMatches && latinMatches.length > 0) return 'ltr';
  return 'rtl';
}

export function unescapeProse(text: string): string {
  return text.replace(/\\([_*[\]()~`#])/g, '$1');
}

export function IsolatedText({ text, baseDir }: { text: string; baseDir: 'rtl' | 'ltr' }) {
  const clean = unescapeProse(text);
  if (baseDir === 'ltr') {
    return <>{clean}</>;
  }
  const hasLatin = LATIN_CHAR_GLOBAL_RE.test(clean);
  if (!hasLatin) return <>{clean}</>;

  return (
    <>
      {splitBidi(clean).map((part, idx) =>
        part.latin ? (
          <bdi key={idx} dir="ltr">
            {part.value}
          </bdi>
        ) : (
          <Fragment key={idx}>{part.value}</Fragment>
        )
      )}
    </>
  );
}

/** Cleans tracking parameters & Google redirect wrappers from pasted AI links. */
function normalizeLinkHref(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/\\&/g, '&');
  if (!/^https?:\/\//i.test(cleaned)) return '';
  try {
    const parsed = new URL(cleaned);
    // Unwrap Gemini's google.com/search?q=https://... link wrapper if present
    if (
      (parsed.hostname === 'www.google.com' || parsed.hostname === 'google.com') &&
      parsed.pathname === '/search'
    ) {
      const q = parsed.searchParams.get('q');
      if (q && /^https?:\/\//i.test(q)) {
        return q;
      }
    }
    parsed.searchParams.delete('utm_source');
    return parsed.toString();
  } catch {
    return cleaned;
  }
}

/**
 * Currency-safe check for inline `$ ... $` LaTeX math:
 * - Rejects currency spans like "$50 ... $150" (contains Arabic script or spaces around $)
 * - Accepts formulas like "$E = mc^2$", "$O(n \log n)$", "$\theta = \frac{\pi}{4}$"
 */
function isValidInlineDollarMath(inner: string, charAfterClose: string): boolean {
  if (!inner || inner.length > 140) return false;
  if (/^\s|\s$/.test(inner)) return false;
  if (/^\d/.test(charAfterClose)) return false;
  // Reject Arabic prose inside dollar signs unless inside \text{...}
  if (/[\u0600-\u06FF]/.test(inner.replace(/\\text\{[^}]*\}/g, ''))) return false;
  // Reject bare currency amounts like "$50"
  if (/^\d+(?:[.,]\d+)?$/.test(inner)) return false;
  return true;
}

const INLINE_MASTER_BASE =
  /(\*\*`[^`]+`\*\*|\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|\*[^*\s][^*]*\*|\[[^\]]+\]\(https?:\/\/[^)]+\)|\\{1,2}\([^)]+\\{1,2}\)|\$[^$\n]+\$|<kbd>[^<]+<\/kbd>|<sub>[^<]+<\/sub>|<sup>[^<]+<\/sup>|\[\^[^\]]+\]|https?:\/\/[^\s)<>]+)/;

function renderInlineSegment(text: string, dir: 'rtl' | 'ltr', keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let lastIndex = 0;
  // Fresh RegExp instance per call so recursive bold/nested calls never clobber lastIndex
  const re = new RegExp(INLINE_MASTER_BASE.source, 'g');

  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const token = match[0];
    const start = match.index;

    if (start > lastIndex) {
      out.push(
        <IsolatedText
          key={`${keyPrefix}-t-${lastIndex}`}
          text={text.slice(lastIndex, start)}
          baseDir={dir}
        />
      );
    }

    const k = `${keyPrefix}-m-${start}`;

    // 1. Bold inline code: **`code`**
    if (token.startsWith('**`') && token.endsWith('`**') && token.length > 6) {
      out.push(
        <code
          key={k}
          dir="ltr"
          className="mx-0.5 inline-block rounded-[5px] border border-[hsl(var(--sg-code-border))] bg-[hsl(var(--sg-code-bg))] px-1.5 py-[1px] font-mono text-[0.87em] font-bold leading-snug text-[hsl(var(--sg-code-ink))]"
        >
          {token.slice(3, -3)}
        </code>
      );
    }
    // 2. Bold + Italic: ***text***
    else if (token.startsWith('***') && token.endsWith('***') && token.length > 6) {
      out.push(
        <strong key={k} className="font-semibold italic text-[hsl(var(--sg-prose-strong))]">
          <IsolatedText text={token.slice(3, -3)} baseDir={dir} />
        </strong>
      );
    }
    // 3. Bold: **text** or __text__
    else if (
      ((token.startsWith('**') && token.endsWith('**')) ||
        (token.startsWith('__') && token.endsWith('__'))) &&
      token.length > 4
    ) {
      out.push(
        <strong key={k} className="font-semibold text-[hsl(var(--sg-prose-strong))]">
          {renderInlineSegment(token.slice(2, -2), dir, `${k}-b`)}
        </strong>
      );
    }
    // 4. Strikethrough: ~~text~~
    else if (token.startsWith('~~') && token.endsWith('~~') && token.length > 4) {
      out.push(
        <del key={k} className="text-ink-muted line-through decoration-ink-muted/70">
          <IsolatedText text={token.slice(2, -2)} baseDir={dir} />
        </del>
      );
    }
    // 5. Inline code: `code`
    else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      out.push(
        <code
          key={k}
          dir="ltr"
          className="mx-0.5 inline-block rounded-[5px] border border-[hsl(var(--sg-code-border))] bg-[hsl(var(--sg-code-bg))] px-1.5 py-[1px] font-mono text-[0.87em] font-medium leading-snug text-[hsl(var(--sg-code-ink))]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    // 6. Italic: *text*
    else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      out.push(
        <em key={k} className="italic text-[hsl(var(--sg-prose-strong))]">
          <IsolatedText text={token.slice(1, -1)} baseDir={dir} />
        </em>
      );
    }
    // 7. Markdown link: [label](https://...)
    else if (token.startsWith('[') && token.includes('](') && token.endsWith(')')) {
      const splitAt = token.indexOf('](');
      const label = token.slice(1, splitAt);
      const href = normalizeLinkHref(token.slice(splitAt + 2, -1));
      if (href) {
        out.push(
          <a
            key={k}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-accent underline decoration-accent/45 underline-offset-3 transition-colors hover:decoration-accent"
          >
            <IsolatedText text={label} baseDir={detectProseDir(label)} />
          </a>
        );
      } else {
        out.push(<IsolatedText key={k} text={label} baseDir={dir} />);
      }
    }
    // 8. ChatGPT inline math: \(...\) or \\(...\\)
    else if (/^\\{1,2}\(/.test(token) && /\\{1,2}\)$/.test(token)) {
      const inner = token.replace(/^\\{1,2}\(/, '').replace(/\\{1,2}\)$/, '').trim();
      out.push(<InlineMath key={k} latex={inner} />);
    }
    // 9. Dollar inline math: $...$ (currency-safe!)
    else if (token.startsWith('$') && token.endsWith('$') && token.length > 2) {
      const inner = token.slice(1, -1);
      const charAfter = text[start + token.length] ?? '';
      if (isValidInlineDollarMath(inner, charAfter)) {
        out.push(<InlineMath key={k} latex={inner} />);
      } else {
        // Keep raw text (e.g. "$50 ... $150") — advance only past the first '$' so subsequent tokens still parse!
        out.push(<Fragment key={k}>$</Fragment>);
        re.lastIndex = start + 1;
        lastIndex = start + 1;
        continue;
      }
    }
    // 10. <kbd>Key</kbd>
    else if (token.startsWith('<kbd>') && token.endsWith('</kbd>')) {
      out.push(
        <kbd
          key={k}
          dir="ltr"
          className="mx-0.5 inline-flex items-center rounded-[6px] border border-control/60 bg-surface-subtle px-1.5 py-0.5 font-mono text-[0.78em] font-semibold leading-none text-ink shadow-[0_1px_0_hsl(var(--hairline))]"
        >
          {token.slice(5, -6)}
        </kbd>
      );
    }
    // 11. <sub>...</sub>
    else if (token.startsWith('<sub>') && token.endsWith('</sub>')) {
      out.push(
        <sub key={k} className="text-[0.74em]">
          {token.slice(5, -6)}
        </sub>
      );
    }
    // 12. <sup>...</sup>
    else if (token.startsWith('<sup>') && token.endsWith('</sup>')) {
      out.push(
        <sup key={k} className="text-[0.74em]">
          {token.slice(5, -6)}
        </sup>
      );
    }
    // 13. Footnote reference [^1]
    else if (token.startsWith('[^') && token.endsWith(']')) {
      const fnId = token.slice(2, -1);
      out.push(
        <sup key={k} className="mx-0.5">
          <a
            href={`#sg-fn-${fnId}`}
            className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent/15 px-1 font-mono text-[10px] font-bold text-accent no-underline transition-colors hover:bg-accent/25"
          >
            {fnId}
          </a>
        </sup>
      );
    }
    // 14. Bare URL: https://...
    else if (/^https?:\/\//i.test(token)) {
      const trimmedUrl = token.replace(/[.,;:!?]+$/, '');
      const trailingPunct = token.slice(trimmedUrl.length);
      const href = normalizeLinkHref(trimmedUrl);
      out.push(
        <Fragment key={k}>
          <a
            href={href || trimmedUrl}
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="inline-block break-all font-mono text-[0.88em] text-accent underline decoration-accent/45 underline-offset-3 transition-colors hover:decoration-accent"
          >
            {trimmedUrl}
          </a>
          {trailingPunct}
        </Fragment>
      );
    } else {
      out.push(<IsolatedText key={k} text={token} baseDir={dir} />);
    }

    lastIndex = start + token.length;
  }

  if (lastIndex < text.length) {
    out.push(
      <IsolatedText
        key={`${keyPrefix}-end`}
        text={text.slice(lastIndex)}
        baseDir={dir}
      />
    );
  }

  return out;
}

export function RichInlineText({
  text,
  forceDir,
  alignLtrLeft = false,
}: {
  text: string;
  forceDir?: 'rtl' | 'ltr';
  alignLtrLeft?: boolean;
}) {
  const dir = forceDir ?? detectProseDir(text);
  const subLines = text.split('\n');

  return (
    <span
      dir={dir}
      className={dir === 'ltr' && alignLtrLeft ? 'inline-block w-full text-left' : undefined}
    >
      {subLines.map((ln, idx) => (
        <Fragment key={idx}>
          {idx > 0 ? <br /> : null}
          {renderInlineSegment(ln, dir, `l${idx}`)}
        </Fragment>
      ))}
    </span>
  );
}
