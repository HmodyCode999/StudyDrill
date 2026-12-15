import { Fragment, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  IconCheck,
  IconCopy,
  IconRefresh,
  IconSparkle,
  splitBidi,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import {
  parseStudyGuide,
  type PracticeQuestionBlock,
  type StudyGuideBlock,
} from '@/engine/studyGuide';
import { cn } from '@/engine/theme';

export interface StudyGuideRendererProps {
  content: string;
  stripImages?: boolean;
  onOpenStudio?: () => void;
}

const ARABIC_CHAR_GLOBAL_RE = /[\u0600-\u06FF]/g;
const LATIN_CHAR_GLOBAL_RE = /[A-Za-z]/g;
const INLINE_TOKEN_RE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*)/g;

/**
 * Prose-aware direction detector for mixed study guides:
 * - Any line containing Arabic script defaults to RTL (so "Big Data ..." followed by Arabic
 *   reads cleanly right-to-left instead of flipping backwards).
 * - Pure-English lines (0 Arabic letters) return LTR.
 */
function detectProseDir(text: string): 'rtl' | 'ltr' {
  const arabicMatches = text.match(ARABIC_CHAR_GLOBAL_RE);
  if (arabicMatches && arabicMatches.length > 0) return 'rtl';
  const latinMatches = text.match(LATIN_CHAR_GLOBAL_RE);
  if (latinMatches && latinMatches.length > 0) return 'ltr';
  return 'rtl';
}

function IsolatedText({ text, baseDir }: { text: string; baseDir: 'rtl' | 'ltr' }) {
  if (baseDir === 'ltr') {
    return <>{text}</>;
  }
  const hasLatin = LATIN_CHAR_GLOBAL_RE.test(text);
  if (!hasLatin) return <>{text}</>;

  return (
    <>
      {splitBidi(text).map((part, idx) =>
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

function RichInlineText({
  text,
  forceDir,
  alignLtrLeft = false,
}: {
  text: string;
  forceDir?: 'rtl' | 'ltr';
  alignLtrLeft?: boolean;
}) {
  const dir = forceDir ?? detectProseDir(text);
  const parts = text.split(INLINE_TOKEN_RE);

  return (
    <span
      dir={dir}
      className={dir === 'ltr' && alignLtrLeft ? 'inline-block w-full text-left' : undefined}
    >
      {parts.map((part, idx) => {
        if (!part) return null;
        if (
          ((part.startsWith('**') && part.endsWith('**')) ||
            (part.startsWith('__') && part.endsWith('__'))) &&
          part.length > 4
        ) {
          return (
            <strong key={idx} className="font-semibold text-ink">
              <IsolatedText text={part.slice(2, -2)} baseDir={dir} />
            </strong>
          );
        }
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return (
            <em key={idx} className="font-medium text-ink not-italic">
              <IsolatedText text={part.slice(1, -1)} baseDir={dir} />
            </em>
          );
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return (
            <code
              key={idx}
              dir="ltr"
              className="mx-0.5 rounded-[5px] border border-hairline bg-surface-subtle px-1.5 py-0.5 font-mono text-[0.86em] text-accent"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <IsolatedText key={idx} text={part} baseDir={dir} />;
      })}
    </span>
  );
}

function CodeCard({ language, code }: { language: string; code: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div
      dir="ltr"
      className="my-3 overflow-hidden rounded-[12px] border border-hairline bg-surface-subtle/85 text-left"
    >
      <div className="flex items-center justify-between border-b border-hairline bg-surface-card/75 px-3.5 py-1.5">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
          {language}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
        >
          {copied ? <IconCheck size={13} className="text-success" /> : <IconCopy size={13} />}
          <span>
            {copied ? t('chapter.studyGuide.copiedCode') : t('chapter.studyGuide.copyCode')}
          </span>
        </button>
      </div>
      <pre className="sd-scroll-quiet overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-ink">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function EmbeddedPracticeCard({
  title,
  questions,
  onOpenStudio,
}: {
  title: string;
  questions: PracticeQuestionBlock[];
  onOpenStudio?: () => void;
}) {
  const { t } = useI18n();
  const [selectedMap, setSelectedMap] = useState<Record<number, string>>({});
  const answeredCount = Object.keys(selectedMap).length;

  return (
    <div className="my-4 space-y-4 rounded-[14px] border border-hairline bg-surface-subtle/50 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-bold text-ink">
            <RichInlineText text={title || t('chapter.studyGuide.practiceTitle')} forceDir="rtl" />
          </h4>
          <Badge tone="accent" className="tabular-nums">
            {answeredCount}/{questions.length}
          </Badge>
        </div>
        {answeredCount > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<IconRefresh size={13} />}
            onClick={() => setSelectedMap({})}
          >
            {t('chapter.studyGuide.resetPractice')}
          </Button>
        ) : null}
      </div>

      <div className="divide-y divide-hairline">
        {questions.map((q) => {
          const picked = selectedMap[q.number];
          const qDir = detectProseDir(q.prompt);
          return (
            <div key={q.number} className="space-y-2.5 py-3.5 first:pt-0 last:pb-0">
              <p
                dir={qDir}
                className={cn(
                  'text-sm font-semibold leading-relaxed text-ink',
                  qDir === 'ltr' ? 'text-left' : 'text-start'
                )}
              >
                <span className="me-1.5 font-mono text-xs text-accent">{q.number}.</span>
                <IsolatedText text={q.prompt} baseDir={qDir} />
              </p>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {q.options.map((opt) => {
                  const isSelected = picked === opt.label;
                  const optDir = detectProseDir(opt.text);
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      dir={optDir}
                      aria-pressed={isSelected}
                      onClick={() =>
                        setSelectedMap((prev) => ({ ...prev, [q.number]: opt.label }))
                      }
                      className={cn(
                        'flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3 py-2 text-xs leading-relaxed transition-colors',
                        optDir === 'ltr' ? 'text-left' : 'text-start',
                        isSelected
                          ? 'border-accent bg-accent/12 text-ink'
                          : 'border-hairline bg-surface-card text-ink-secondary hover:border-control hover:text-ink'
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-semibold',
                          isSelected
                            ? 'border-accent bg-accent text-accent-fg'
                            : 'border-control text-ink-muted'
                        )}
                      >
                        {opt.label}
                      </span>
                      <span className="min-w-0 flex-1">
                        <IsolatedText text={opt.text} baseDir={optDir} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-hairline bg-surface-card/75 px-3.5 py-2.5 text-xs text-ink-secondary">
        <span className="flex-1 leading-relaxed">
          {t('chapter.studyGuide.practiceNoKeyHint')}
        </span>
        {onOpenStudio ? (
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<IconSparkle size={14} />}
            onClick={onOpenStudio}
          >
            {t('chapter.studyGuide.openStudioForQuiz')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function StudyGuideRenderer({
  content,
  stripImages = true,
  onOpenStudio,
}: StudyGuideRendererProps) {
  const blocks = useMemo<StudyGuideBlock[]>(
    () => parseStudyGuide(content, stripImages),
    [content, stripImages]
  );

  return (
    <article className="space-y-2.5 text-start leading-relaxed text-ink">
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'divider':
            return <hr key={index} className="my-5 border-hairline" />;

          case 'heading': {
            const hDir = detectProseDir(block.text);
            if (block.level === 1) {
              return (
                <h2
                  key={index}
                  className="border-b border-hairline pt-2 pb-2.5 text-xl font-bold tracking-tight text-ink first:pt-0"
                >
                  <span dir={hDir}>
                    <IsolatedText text={block.text} baseDir={hDir} />
                  </span>
                </h2>
              );
            }
            if (block.level === 2) {
              const prevType = index > 0 ? blocks[index - 1]?.type : null;
              const needsTopRule =
                index > 0 && prevType !== 'divider' && prevType !== 'heading';
              return (
                <h3
                  key={index}
                  className={cn(
                    'text-lg font-bold text-ink',
                    needsTopRule ? 'mt-5 border-t border-hairline/70 pt-5' : 'pt-2'
                  )}
                >
                  <span dir={hDir}>
                    <IsolatedText text={block.text} baseDir={hDir} />
                  </span>
                </h3>
              );
            }
            return (
              <h4 key={index} className="pt-3 text-[15px] font-bold text-accent">
                <span dir={hDir}>
                  <IsolatedText text={block.text} baseDir={hDir} />
                </span>
              </h4>
            );
          }

          case 'badge':
            return (
              <div key={index} className="pt-1 pb-0.5">
                <Badge tone={block.tone}>
                  <IsolatedText text={block.text} baseDir={detectProseDir(block.text)} />
                </Badge>
              </div>
            );

          case 'paragraph': {
            const pDir = detectProseDir(block.text);
            return (
              <p
                key={index}
                dir={pDir}
                className="text-[15px] leading-7 text-ink-secondary [text-align:inherit]"
              >
                <RichInlineText text={block.text} forceDir={pDir} />
              </p>
            );
          }

          case 'blockquote':
            return (
              <blockquote
                key={index}
                className="my-3 space-y-1.5 rounded-[12px] border-s-4 border-accent bg-accent/8 px-4 py-3 text-sm text-ink"
              >
                {block.lines.map((ln, idx) => (
                  <p key={idx} className="leading-relaxed">
                    <RichInlineText text={ln} />
                  </p>
                ))}
              </blockquote>
            );

          case 'callout':
            return (
              <div
                key={index}
                className={cn(
                  'my-3 space-y-1.5 rounded-[12px] border px-4 py-3.5 text-sm',
                  block.tone === 'warning'
                    ? 'border-warning/35 bg-warning/8'
                    : block.tone === 'accent'
                      ? 'border-accent/30 bg-accent/8'
                      : 'border-hairline bg-surface-subtle/60'
                )}
              >
                <div
                  className={cn(
                    'text-xs font-bold tracking-wide',
                    block.tone === 'warning'
                      ? 'text-warning'
                      : block.tone === 'accent'
                        ? 'text-accent'
                        : 'text-ink'
                  )}
                >
                  <IsolatedText text={block.title} baseDir={detectProseDir(block.title)} />
                </div>
                {block.lines.map((ln, idx) => {
                  const lnDir = detectProseDir(ln);
                  return (
                    <p
                      key={idx}
                      dir={lnDir}
                      className={cn(
                        'leading-relaxed text-ink',
                        lnDir === 'ltr' ? 'text-left' : 'text-start'
                      )}
                    >
                      <RichInlineText text={ln} forceDir={lnDir} alignLtrLeft />
                    </p>
                  );
                })}
              </div>
            );

          case 'list':
            return block.ordered ? (
              <ol
                key={index}
                className="my-2 list-decimal space-y-1.5 ps-6 text-[15px] leading-7 text-ink-secondary marker:font-semibold marker:text-accent"
              >
                {block.items.map((item, idx) => {
                  const itemDir = detectProseDir(item);
                  return (
                    <li key={idx}>
                      <span dir={itemDir}>
                        <IsolatedText text={item} baseDir={itemDir} />
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <ul
                key={index}
                className="my-2 list-disc space-y-1.5 ps-6 text-[15px] leading-7 text-ink-secondary marker:text-accent"
              >
                {block.items.map((item, idx) => (
                  <li key={idx}>
                    <RichInlineText text={item} forceDir={detectProseDir(item)} />
                  </li>
                ))}
              </ul>
            );

          case 'table':
            return (
              <div
                key={index}
                className="sd-scroll-quiet my-3 overflow-x-auto rounded-[12px] border border-hairline bg-surface-card"
              >
                <table className="w-full border-collapse text-start text-sm">
                  {block.headers.length > 0 ? (
                    <thead>
                      <tr className="border-b border-hairline bg-surface-subtle/85">
                        {block.headers.map((header, cIdx) => (
                          <th
                            key={cIdx}
                            className="px-4 py-2.5 text-start text-xs font-bold text-ink"
                          >
                            <IsolatedText
                              text={header}
                              baseDir={detectProseDir(header)}
                            />
                          </th>
                        ))}
                      </tr>
                    </thead>
                  ) : null}
                  <tbody className="divide-y divide-hairline">
                    {block.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="odd:bg-surface-card even:bg-surface-subtle/30 transition-colors hover:bg-surface-subtle/60"
                      >
                        {row.map((cell, cIdx) => {
                          const cellDir = detectProseDir(cell);
                          return (
                            <td
                              key={cIdx}
                              className={cn(
                                'px-4 py-2.5 text-start align-top leading-relaxed',
                                cIdx === 0
                                  ? 'font-semibold text-ink'
                                  : 'text-ink-secondary'
                              )}
                            >
                              <span dir={cellDir}>
                                <IsolatedText text={cell} baseDir={cellDir} />
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'code':
            return <CodeCard key={index} language={block.language} code={block.code} />;

          case 'practice':
            return (
              <EmbeddedPracticeCard
                key={index}
                title={block.title}
                questions={block.questions}
                onOpenStudio={onOpenStudio}
              />
            );
        }
      })}
    </article>
  );
}
