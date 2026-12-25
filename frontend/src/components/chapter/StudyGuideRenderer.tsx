import { useMemo } from 'react';
import { Badge, IconCheck } from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import {
  parseStudyGuide,
  type StudyGuideBadgeTone,
  type StudyGuideBlock,
  type StudyGuideListBlock,
  type StudyGuideTableAlign,
} from '@/engine/studyGuide';
import { cn } from '@/engine/theme';
import {
  CalloutCard,
  CodeCard,
  DetailsCard,
  detectProseDir,
  DisplayMathCard,
  EmbeddedPracticeCard,
  IsolatedText,
  MetricsGridCard,
  RichInlineText,
  WrittenQaCard,
} from './studyGuide';

export type StudyGuideFontScale = 'sm' | 'md' | 'lg';

export interface StudyGuideRendererProps {
  content: string;
  stripImages?: boolean;
  fontScale?: StudyGuideFontScale;
  onOpenStudio?: () => void;
}

const FONT_SCALE_CLASS: Record<StudyGuideFontScale, string> = {
  sm: 'text-[14.5px]',
  md: 'text-[15.5px]',
  lg: 'text-[17px]',
};

type RenderNode =
  | Exclude<StudyGuideBlock, { type: 'badge' }>
  | { type: 'badgeGroup'; badges: Array<{ text: string; tone: StudyGuideBadgeTone }> };

function groupRenderNodes(blocks: StudyGuideBlock[]): RenderNode[] {
  const nodes: RenderNode[] = [];
  for (const block of blocks) {
    if (block.type === 'badge') {
      const prev = nodes[nodes.length - 1];
      if (prev && prev.type === 'badgeGroup') {
        prev.badges.push({ text: block.text, tone: block.tone });
      } else {
        nodes.push({
          type: 'badgeGroup',
          badges: [{ text: block.text, tone: block.tone }],
        });
      }
    } else {
      nodes.push(block);
    }
  }
  return nodes;
}

function alignClass(align: StudyGuideTableAlign | undefined): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  if (align === 'left') return 'text-left';
  return 'text-start';
}

function StudyGuideListView({
  block,
  nested = false,
}: {
  block: StudyGuideListBlock;
  nested?: boolean;
}) {
  const allLtr = block.items.every((item) => detectProseDir(item.text) === 'ltr');
  const listDir = allLtr ? 'ltr' : undefined;

  // 1. GFM Task Checklist (- [x] / - [ ])
  if (block.taskList) {
    return (
      <ul
        dir={listDir}
        className={cn(
          nested ? 'mt-1.5 space-y-1.5 ps-4' : 'my-3 space-y-2',
          allLtr ? 'text-left' : 'text-start'
        )}
      >
        {block.items.map((item, idx) => {
          const itemDir = detectProseDir(item.text);
          const done = item.checked === true;
          return (
            <li key={idx} className="flex items-start gap-2.5 leading-[1.75]">
              <span
                role="checkbox"
                aria-checked={done}
                aria-readonly="true"
                className={cn(
                  'mt-[0.36em] flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-[5px] border',
                  done
                    ? 'border-success bg-success/16 text-success'
                    : 'border-control bg-surface-card text-transparent'
                )}
              >
                <IconCheck size={12} />
              </span>
              <div className="min-w-0 flex-1">
                <span className={cn(done && 'text-ink-muted line-through decoration-ink-muted/60')}>
                  <RichInlineText text={item.text} forceDir={itemDir} />
                </span>
                {item.children?.map((child, cIdx) => (
                  <StudyGuideListView key={cIdx} block={child} nested />
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  // 2. Connected Timeline Steps (1. **Title**\n\n   Description)
  if (block.timeline && !nested) {
    return (
      <ol dir={listDir} className="my-4 space-y-0">
        {block.items.map((item, idx) => {
          const isLast = idx === block.items.length - 1;
          const itemDir = detectProseDir(item.text);
          return (
            <li key={idx} className="relative flex items-start gap-3.5 pb-4 last:pb-0">
              {!isLast ? (
                <span
                  aria-hidden="true"
                  className="absolute start-[13px] top-7 bottom-0 w-px bg-hairline"
                />
              ) : null}
              <span className="relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-accent/40 bg-accent/12 font-mono text-xs font-bold text-accent">
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1 space-y-1 pt-0.5">
                <div className="leading-snug text-[hsl(var(--sg-prose-strong))]">
                  <RichInlineText text={item.text} forceDir={itemDir} />
                </div>
                {item.description?.map((desc, dIdx) => (
                  <p
                    key={dIdx}
                    dir={detectProseDir(desc)}
                    className="text-[0.93em] leading-relaxed text-ink-secondary"
                  >
                    <RichInlineText text={desc} forceDir={detectProseDir(desc)} />
                  </p>
                ))}
                {item.children?.map((child, cIdx) => (
                  <StudyGuideListView key={cIdx} block={child} nested />
                ))}
              </div>
            </li>
          );
        })}
      </ol>
    );
  }

  // 3. Standard Ordered / Unordered List (recursive nesting supported)
  const ListTag = block.ordered ? 'ol' : 'ul';
  return (
    <ListTag
      dir={listDir}
      className={cn(
        nested ? 'mt-1.5 space-y-1 ps-5' : 'my-3 space-y-1.5 ps-6',
        block.ordered
          ? 'list-decimal marker:font-medium marker:text-ink-muted'
          : 'list-disc marker:text-ink-muted',
        'leading-[1.8] text-[hsl(var(--sg-prose))]',
        allLtr ? 'text-left' : 'text-start'
      )}
    >
      {block.items.map((item, idx) => {
        const itemDir = detectProseDir(item.text);
        return (
          <li key={idx}>
            <RichInlineText text={item.text} forceDir={itemDir} />
            {item.description?.map((desc, dIdx) => (
              <p
                key={dIdx}
                dir={detectProseDir(desc)}
                className="mt-1 text-[0.93em] leading-relaxed text-ink-secondary"
              >
                <RichInlineText text={desc} forceDir={detectProseDir(desc)} />
              </p>
            ))}
            {item.children?.map((child, cIdx) => (
              <StudyGuideListView key={cIdx} block={child} nested />
            ))}
          </li>
        );
      })}
    </ListTag>
  );
}

function RenderBlockList({
  blocks,
  onOpenStudio,
}: {
  blocks: StudyGuideBlock[];
  onOpenStudio?: () => void;
}) {
  const { t } = useI18n();
  const nodes = useMemo<RenderNode[]>(() => groupRenderNodes(blocks), [blocks]);

  return (
    <>
      {nodes.map((block, index) => {
        switch (block.type) {
          case 'divider':
            return <hr key={index} className="my-6 border-hairline" />;

          case 'heading': {
            const hDir = detectProseDir(block.text);
            if (block.level === 1) {
              return (
                <h2
                  key={index}
                  className="mt-8 border-b border-hairline pb-3 text-[1.42em] font-bold leading-snug tracking-tight text-ink first:mt-0"
                >
                  <span dir={hDir}>
                    <RichInlineText text={block.text} forceDir={hDir} />
                  </span>
                </h2>
              );
            }
            if (block.level === 2) {
              const prevType = index > 0 ? nodes[index - 1]?.type : null;
              const needsTopRule =
                index > 0 &&
                prevType !== 'divider' &&
                prevType !== 'heading' &&
                prevType !== 'badgeGroup';
              return (
                <h3
                  key={index}
                  className={cn(
                    'text-[1.18em] font-bold leading-snug text-ink',
                    needsTopRule ? 'mt-7 border-t border-hairline/80 pt-6' : 'mt-4'
                  )}
                >
                  <span dir={hDir}>
                    <RichInlineText text={block.text} forceDir={hDir} />
                  </span>
                </h3>
              );
            }
            if (block.level === 3) {
              return (
                <h4 key={index} className="mt-5 text-[1.03em] font-bold leading-snug text-ink">
                  <span dir={hDir}>
                    <RichInlineText text={block.text} forceDir={hDir} />
                  </span>
                </h4>
              );
            }
            return (
              <h5
                key={index}
                className="mt-4 text-[0.94em] font-semibold leading-snug text-ink-secondary"
              >
                <span dir={hDir}>
                  <RichInlineText text={block.text} forceDir={hDir} />
                </span>
              </h5>
            );
          }

          case 'badgeGroup':
            return (
              <div key={index} className="flex flex-wrap items-center gap-2 pt-0.5 pb-1">
                {block.badges.map((badge, bIdx) => (
                  <Badge key={bIdx} tone={badge.tone} className="h-6.5 px-3 text-[12px]">
                    <IsolatedText text={badge.text} baseDir={detectProseDir(badge.text)} />
                  </Badge>
                ))}
              </div>
            );

          case 'citations':
            return (
              <div key={index} className="flex flex-wrap items-center gap-1.5 py-0.5">
                {block.files.map((file, fIdx) => (
                  <span
                    key={fIdx}
                    dir="ltr"
                    className="inline-flex items-center rounded-full border border-hairline bg-surface-subtle/80 px-2.5 py-0.5 font-mono text-[11.5px] text-ink-muted"
                  >
                    {file}
                  </span>
                ))}
              </div>
            );

          case 'paragraph': {
            const pDir = detectProseDir(block.text);
            return (
              <p
                key={index}
                dir={pDir}
                className="leading-[1.82] text-[hsl(var(--sg-prose))] [text-align:inherit]"
              >
                <RichInlineText text={block.text} forceDir={pDir} />
              </p>
            );
          }

          case 'blockquote': {
            if (block.children && block.children.length > 0) {
              return (
                <blockquote
                  key={index}
                  className="my-3.5 space-y-2 rounded-e-[10px] border-s-[3px] border-[hsl(var(--sg-quote-border))] bg-[hsl(var(--sg-quote-bg))] px-4 py-3 text-[0.95em] text-[hsl(var(--sg-prose))]"
                >
                  <RenderBlockList blocks={block.children} onOpenStudio={onOpenStudio} />
                </blockquote>
              );
            }
            const allLtr = block.lines.every((ln) => detectProseDir(ln) === 'ltr');
            const quoteDir = allLtr ? 'ltr' : 'rtl';
            return (
              <blockquote
                key={index}
                dir={quoteDir}
                className={cn(
                  'my-3.5 space-y-1.5 rounded-e-[10px] border-s-[3px] border-[hsl(var(--sg-quote-border))] bg-[hsl(var(--sg-quote-bg))] px-4 py-3 text-[0.95em] text-[hsl(var(--sg-prose))]',
                  allLtr ? 'text-left' : 'text-start'
                )}
              >
                {block.lines.map((ln, idx) => {
                  const lnDir = detectProseDir(ln);
                  return (
                    <p key={idx} dir={lnDir} className="leading-[1.75]">
                      <RichInlineText text={ln} forceDir={lnDir} />
                    </p>
                  );
                })}
              </blockquote>
            );
          }

          case 'callout':
            return (
              <CalloutCard
                key={index}
                title={block.title}
                titleKey={block.titleKey}
                lines={block.lines}
                tone={block.tone}
              />
            );

          case 'details':
            return (
              <DetailsCard key={index} summary={block.summary}>
                <RenderBlockList blocks={block.children} onOpenStudio={onOpenStudio} />
              </DetailsCard>
            );

          case 'metrics':
            return <MetricsGridCard key={index} items={block.items} />;

          case 'qa':
            return (
              <WrittenQaCard
                key={index}
                question={block.question}
                ordered={block.ordered}
                items={block.items}
                paragraphs={block.paragraphs}
                options={block.options}
                answerNote={block.answerNote}
              />
            );

          case 'list':
            return <StudyGuideListView key={index} block={block} />;

          case 'table':
            return (
              <div
                key={index}
                className="sd-scroll-quiet my-4 overflow-x-auto rounded-[12px] border border-hairline bg-surface-card"
              >
                <table className="w-full border-collapse text-start text-[0.91em]">
                  {block.headers.length > 0 ? (
                    <thead>
                      <tr className="border-b border-hairline bg-[hsl(var(--sg-table-head))]">
                        {block.headers.map((header, cIdx) => {
                          const headerDir = detectProseDir(header);
                          return (
                            <th
                              key={cIdx}
                              className={cn(
                                'px-4 py-3 text-[0.86em] font-semibold text-ink',
                                alignClass(block.alignments?.[cIdx])
                              )}
                            >
                              {header ? <RichInlineText text={header} forceDir={headerDir} /> : null}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                  ) : null}
                  <tbody className="divide-y divide-hairline">
                    {block.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="transition-colors hover:bg-[hsl(var(--sg-table-hover))]"
                      >
                        {row.map((cell, cIdx) => {
                          const trimmedCell = cell.trim();
                          const isBoolAnswer =
                            cIdx > 0 && /^(?:True|False|Yes|No)$/i.test(trimmedCell);
                          const cellDir = detectProseDir(cell);
                          return (
                            <td
                              key={cIdx}
                              className={cn(
                                'px-4 py-2.5 align-top leading-relaxed',
                                alignClass(block.alignments?.[cIdx]),
                                cIdx === 0
                                  ? 'font-medium text-[hsl(var(--sg-prose-strong))]'
                                  : 'text-[hsl(var(--sg-prose))]'
                              )}
                            >
                              {isBoolAnswer ? (
                                <Badge
                                  tone={/^(?:true|yes)$/i.test(trimmedCell) ? 'success' : 'danger'}
                                  className="h-5.5 px-2.5 text-[11.5px]"
                                >
                                  {trimmedCell}
                                </Badge>
                              ) : (
                                <RichInlineText text={cell} forceDir={cellDir} />
                              )}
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

          case 'math':
            return <DisplayMathCard key={index} latex={block.latex} />;

          case 'practice':
            return (
              <EmbeddedPracticeCard
                key={index}
                title={block.title}
                questions={block.questions}
                onOpenStudio={onOpenStudio}
              />
            );

          case 'footnotes':
            return (
              <footer
                key={index}
                className="mt-8 space-y-2 border-t border-hairline pt-4 text-[0.86em] text-ink-secondary"
              >
                <div className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                  {t('chapter.studyGuide.footnotesTitle')}
                </div>
                <ol className="space-y-1.5">
                  {block.items.map((fn) => (
                    <li key={fn.id} id={`sg-fn-${fn.id}`} className="flex items-baseline gap-2">
                      <span className="inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full bg-surface-subtle px-1.5 font-mono text-[10.5px] font-semibold text-ink-muted">
                        {fn.id}
                      </span>
                      <span className="min-w-0 flex-1 leading-relaxed">
                        <RichInlineText text={fn.text} forceDir={detectProseDir(fn.text)} />
                      </span>
                    </li>
                  ))}
                </ol>
              </footer>
            );
        }
      })}
    </>
  );
}

export function StudyGuideRenderer({
  content,
  stripImages = true,
  fontScale = 'md',
  onOpenStudio,
}: StudyGuideRendererProps) {
  const blocks = useMemo<StudyGuideBlock[]>(
    () => parseStudyGuide(content, stripImages),
    [content, stripImages]
  );

  return (
    <article
      className={cn(
        'space-y-3 text-start leading-[1.82] text-[hsl(var(--sg-prose))]',
        FONT_SCALE_CLASS[fontScale]
      )}
    >
      <RenderBlockList blocks={blocks} onOpenStudio={onOpenStudio} />
    </article>
  );
}
