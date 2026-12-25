import { useMemo, useState, type ReactNode } from 'react';
import {
  Badge,
  Button,
  IconCaretDown,
  IconCheck,
  IconCopy,
  IconRefresh,
  IconSparkle,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import type {
  PracticeQuestionBlock,
  StudyGuideCalloutTone,
  StudyGuideMetricItem,
} from '@/engine/studyGuide';
import { cn } from '@/engine/theme';
import { detectProseDir, IsolatedText, RichInlineText } from './RichInlineText';

const CALLOUT_STYLES: Record<
  StudyGuideCalloutTone,
  { container: string; title: string }
> = {
  accent: {
    container: 'border-accent/30 bg-accent/8',
    title: 'text-accent',
  },
  info: {
    container: 'border-info/30 bg-info/8',
    title: 'text-info',
  },
  success: {
    container: 'border-success/30 bg-success/8',
    title: 'text-success',
  },
  warning: {
    container: 'border-warning/35 bg-warning/8',
    title: 'text-warning',
  },
  danger: {
    container: 'border-danger/35 bg-danger/8',
    title: 'text-danger',
  },
  neutral: {
    container: 'border-hairline bg-[hsl(var(--sg-card-bg))]',
    title: 'text-ink',
  },
};

export function CalloutCard({
  title,
  titleKey,
  lines,
  tone,
}: {
  title: string;
  titleKey?: 'calloutNote' | 'calloutTip' | 'calloutImportant' | 'calloutWarning' | 'calloutCaution';
  lines: string[];
  tone: StudyGuideCalloutTone;
}) {
  const { t } = useI18n();
  const style = CALLOUT_STYLES[tone];
  const resolvedTitle = title || (titleKey ? t(`chapter.studyGuide.${titleKey}`) : '');

  return (
    <div
      className={cn(
        'my-4 space-y-1.5 rounded-[12px] border px-4 py-3.5 text-[0.95em]',
        style.container
      )}
    >
      {resolvedTitle ? (
        <div className={cn('text-[0.84em] font-bold tracking-wide', style.title)}>
          <IsolatedText text={resolvedTitle} baseDir={detectProseDir(resolvedTitle)} />
        </div>
      ) : null}
      {lines.map((ln, idx) => {
        const lnDir = detectProseDir(ln);
        return (
          <p
            key={idx}
            dir={lnDir}
            className={cn(
              'leading-[1.75] text-[hsl(var(--sg-prose))]',
              lnDir === 'ltr' ? 'text-left' : 'text-start'
            )}
          >
            <RichInlineText text={ln} forceDir={lnDir} alignLtrLeft />
          </p>
        );
      })}
    </div>
  );
}

export function DetailsCard({
  summary,
  children,
}: {
  summary: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const sumDir = detectProseDir(summary);

  return (
    <div className="my-3.5 overflow-hidden rounded-[12px] border border-hairline bg-[hsl(var(--sg-card-bg))]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-center justify-between gap-2 bg-[hsl(var(--sg-table-head))] px-4 py-2.5 text-start text-[0.94em] font-semibold text-ink transition-colors hover:bg-[hsl(var(--sg-table-hover))]"
      >
        <span dir={sumDir} className="min-w-0 flex-1">
          <RichInlineText text={summary} forceDir={sumDir} />
        </span>
        <IconCaretDown
          size={15}
          className={cn(
            'shrink-0 text-ink-muted transition-transform duration-150',
            open && 'rotate-180'
          )}
        />
      </button>
      {open ? <div className="space-y-2.5 px-4 py-3">{children}</div> : null}
    </div>
  );
}

export function MetricsGridCard({ items }: { items: StudyGuideMetricItem[] }) {
  return (
    <div className="my-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {items.map((item, idx) => (
        <div
          key={idx}
          className="rounded-[12px] border border-hairline bg-[hsl(var(--sg-card-bg))] px-4 py-3"
        >
          <div className="text-xs font-medium text-ink-muted">
            <IsolatedText text={item.label} baseDir={detectProseDir(item.label)} />
          </div>
          <div
            dir="ltr"
            className="mt-1 font-mono text-xl font-bold tracking-tight text-ink tabular-nums"
          >
            {item.value}
          </div>
          {item.hint ? (
            <div className="mt-0.5 text-xs text-ink-secondary">
              <IsolatedText text={item.hint} baseDir={detectProseDir(item.hint)} />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function WrittenQaCard({
  question,
  ordered,
  items,
  paragraphs,
  options,
  answerNote,
}: {
  question: string;
  ordered: boolean;
  items: string[];
  paragraphs: string[];
  options?: Array<{ label: string; text: string }>;
  answerNote?: string;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [pickedOption, setPickedOption] = useState<string | null>(null);
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const qDir = detectProseDir(question);

  const plainAnswer = useMemo(() => {
    const lines: string[] = [];
    if (items.length > 0) {
      items.forEach((item, idx) => {
        lines.push(ordered ? `${idx + 1}. ${item}` : `- ${item}`);
      });
    }
    paragraphs.forEach((p) => lines.push(p));
    if (answerNote) lines.push(answerNote);
    return lines.join('\n');
  }, [items, ordered, paragraphs, answerNote]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainAnswer);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="my-3.5 overflow-hidden rounded-[12px] border border-hairline bg-[hsl(var(--sg-card-bg))]">
      <div className="flex items-start justify-between gap-3 border-b border-hairline/75 bg-[hsl(var(--sg-table-head))] px-4 py-2.5">
        <p
          dir={qDir}
          className={cn(
            'min-w-0 flex-1 text-[0.95em] font-semibold leading-relaxed text-[hsl(var(--sg-prose-strong))]',
            qDir === 'ltr' ? 'text-left' : 'text-start'
          )}
        >
          <RichInlineText text={question} forceDir={qDir} />
        </p>
        {plainAnswer ? (
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            {copied ? <IconCheck size={13} className="text-success" /> : <IconCopy size={13} />}
            <span>
              {copied ? t('chapter.studyGuide.copiedCode') : t('chapter.studyGuide.copyCode')}
            </span>
          </button>
        ) : null}
      </div>

      <div className="space-y-2.5 px-4 py-3 text-[hsl(var(--sg-prose))]">
        {/* Interactive MCQ options (Gemini Q&A pattern) */}
        {options && options.length > 0 ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {options.map((opt) => {
              const isSelected = pickedOption === opt.label;
              const optDir = detectProseDir(opt.text);
              return (
                <button
                  key={opt.label}
                  type="button"
                  dir={optDir}
                  aria-pressed={isSelected}
                  onClick={() => setPickedOption(opt.label)}
                  className={cn(
                    'flex cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 py-2 text-[0.9em] leading-relaxed transition-colors',
                    optDir === 'ltr' ? 'text-left' : 'text-start',
                    isSelected
                      ? 'border-accent bg-accent/12 text-ink'
                      : 'border-hairline bg-surface-card text-[hsl(var(--sg-prose))] hover:border-control hover:bg-[hsl(var(--sg-table-hover))]'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-semibold',
                      isSelected
                        ? 'border-accent bg-accent text-accent-fg'
                        : 'border-control text-ink-muted'
                    )}
                  >
                    {opt.label}
                  </span>
                  <span className="min-w-0 flex-1">
                    <RichInlineText text={opt.text} forceDir={optDir} />
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        {answerNote ? (
          <div className="space-y-2 pt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setAnswerRevealed((prev) => !prev)}
            >
              {answerRevealed
                ? t('chapter.studyGuide.hideAnswer')
                : t('chapter.studyGuide.showAnswer')}
            </Button>
            {answerRevealed ? (
              <div className="rounded-[10px] border border-success/30 bg-success/8 px-3.5 py-2.5 text-[0.92em] leading-relaxed text-[hsl(var(--sg-prose))]">
                <RichInlineText text={answerNote} forceDir={detectProseDir(answerNote)} />
              </div>
            ) : null}
          </div>
        ) : null}

        {items.length > 0 ? (
          ordered ? (
            <ol
              dir={detectProseDir(items[0] ?? '')}
              className={cn(
                'list-decimal space-y-1 ps-5 text-[0.95em] leading-[1.75] marker:font-medium marker:text-ink-muted',
                detectProseDir(items[0] ?? '') === 'ltr' ? 'text-left' : 'text-start'
              )}
            >
              {items.map((item, idx) => (
                <li key={idx}>
                  <RichInlineText text={item} forceDir={detectProseDir(item)} />
                </li>
              ))}
            </ol>
          ) : (
            <ul
              dir={detectProseDir(items[0] ?? '')}
              className={cn(
                'list-disc space-y-1 ps-5 text-[0.95em] leading-[1.75] marker:text-ink-muted',
                detectProseDir(items[0] ?? '') === 'ltr' ? 'text-left' : 'text-start'
              )}
            >
              {items.map((item, idx) => (
                <li key={idx}>
                  <RichInlineText text={item} forceDir={detectProseDir(item)} />
                </li>
              ))}
            </ul>
          )
        ) : null}

        {paragraphs.map((p, idx) => {
          const pDir = detectProseDir(p);
          return (
            <p
              key={idx}
              dir={pDir}
              className={cn(
                'text-[0.95em] leading-[1.75]',
                pDir === 'ltr' ? 'text-left' : 'text-start'
              )}
            >
              <RichInlineText text={p} forceDir={pDir} />
            </p>
          );
        })}
      </div>
    </div>
  );
}

export function EmbeddedPracticeCard({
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
    <div className="my-5 space-y-4 rounded-[14px] border border-hairline bg-[hsl(var(--sg-card-bg))] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-[0.95em] font-bold text-ink">
            <RichInlineText text={title || t('chapter.studyGuide.practiceTitle')} />
          </h4>
          <Badge tone="info" className="tabular-nums">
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
            <div key={q.number} className="space-y-2.5 py-4 first:pt-0 last:pb-0">
              <p
                dir={qDir}
                className={cn(
                  'text-[0.95em] font-semibold leading-relaxed text-[hsl(var(--sg-prose-strong))]',
                  qDir === 'ltr' ? 'text-left' : 'text-start'
                )}
              >
                <span className="me-1.5 font-mono text-[0.85em] text-accent">{q.number}.</span>
                <RichInlineText text={q.prompt} forceDir={qDir} />
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                        'flex cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 py-2.5 text-[0.88em] leading-relaxed transition-colors',
                        optDir === 'ltr' ? 'text-left' : 'text-start',
                        isSelected
                          ? 'border-accent bg-accent/12 text-ink'
                          : 'border-hairline bg-surface-card text-[hsl(var(--sg-prose))] hover:border-control hover:bg-[hsl(var(--sg-table-hover))]'
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-semibold',
                          isSelected
                            ? 'border-accent bg-accent text-accent-fg'
                            : 'border-control text-ink-muted'
                        )}
                      >
                        {opt.label}
                      </span>
                      <span className="min-w-0 flex-1">
                        <RichInlineText text={opt.text} forceDir={optDir} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-hairline bg-surface-card px-3.5 py-2.5 text-xs text-ink-secondary">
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
