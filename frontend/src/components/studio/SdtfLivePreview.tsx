import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Badge,
  BidiText,
  IconBooks,
  IconCheckCircle,
  IconErrorCircle,
  IconEye,
  IconEyeSlash,
  IconSparkle,
  SegmentedControl,
  detectDir,
} from '@/components/primitives';
import { useI18n, type TranslationKey } from '@/engine/i18n';
import { OPTION_LETTERS } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import type {
  FlashPayload,
  McqPayload,
  MultiPayload,
  OrderPayload,
  QuestionType,
  SdtfParsedQuestion,
  SdtfParseResult,
  ShortPayload,
  TfPayload,
} from '@/types';

const PREVIEW_TYPE_LABEL_KEYS: Record<QuestionType, TranslationKey> = {
  mcq: 'qtype.mcq',
  multi: 'qtype.multi',
  tf: 'qtype.tf',
  short: 'qtype.shortForm',
  order: 'qtype.order',
  flash: 'qtype.flashForm',
};

export interface SdtfLivePreviewProps {
  parsed: SdtfParseResult;
  onJumpToLine?: (line: number, endLine?: number) => void;
  fillHeight?: boolean;
  activeLine?: number | null;
  feedRef?: RefObject<HTMLDivElement | null>;
  onFeedScroll?: () => void;
  headerExtra?: React.ReactNode;
}

export function SdtfLivePreview({
  parsed,
  onJumpToLine,
  fillHeight = false,
  activeLine = null,
  feedRef,
  onFeedScroll,
  headerExtra,
}: SdtfLivePreviewProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'all' | 'questions' | 'topics' | 'glossary'>('all');
  const [revealAllFeedback, setRevealAllFeedback] = useState(false);
  const internalFeedRef = useRef<HTMLDivElement | null>(null);
  const resolvedFeedRef = feedRef ?? internalFeedRef;

  // Auto-scroll highlighted card into view when cursor moves in editor
  useEffect(() => {
    if (!activeLine || !resolvedFeedRef.current) return;
    const activeEl = resolvedFeedRef.current.querySelector<HTMLElement>('[data-active-line="true"]');
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeLine, resolvedFeedRef]);

  const topicTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const topic of parsed.topics) {
      map.set(topic.slug, topic.title);
    }
    return map;
  }, [parsed.topics]);

  const hasContent =
    parsed.subjects.length > 0 ||
    parsed.chapters.length > 0 ||
    parsed.topics.length > 0 ||
    parsed.questions.length > 0 ||
    parsed.glossary.length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
      {/* Header & Tabs */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2">
        <div className="flex items-center gap-2">
          <IconEye size={16} className="text-accent" />
          <span className="text-xs font-semibold text-ink">
            {t('studio.livePreview.title')}
          </span>
          <Badge tone={parsed.valid ? 'success' : 'danger'} className="tabular-nums text-xs">
            {t('common.questionsCount', { count: parsed.stats.total_questions })}
          </Badge>
        </div>

        <div className="flex items-center gap-1.5">
          {headerExtra}
          <button
            type="button"
            aria-pressed={revealAllFeedback}
            onClick={() => setRevealAllFeedback((prev) => !prev)}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[7px] border px-2 text-xs font-medium transition-colors',
              revealAllFeedback
                ? 'border-accent/40 bg-accent/12 text-accent'
                : 'border-hairline bg-transparent text-ink-muted hover:border-control hover:text-ink'
            )}
          >
            {revealAllFeedback ? <IconEyeSlash size={14} /> : <IconEye size={14} />}
            <span>
              {revealAllFeedback
                ? t('studio.livePreview.hideFeedback')
                : t('studio.livePreview.showAllFeedback')}
            </span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          ariaLabel={t('studio.livePreview.title')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'all', label: t('studio.livePreview.tabAll') },
            {
              value: 'questions',
              label: t('studio.livePreview.tabQuestions', { count: parsed.questions.length }),
            },
            {
              value: 'topics',
              label: t('studio.livePreview.tabTopics', { count: parsed.topics.length }),
            },
            {
              value: 'glossary',
              label: t('studio.livePreview.tabGlossary', { count: parsed.glossary.length }),
            },
          ]}
        />

        {/* Question type mini pills */}
        <div className="flex flex-wrap gap-1">
          {Object.entries(parsed.stats.by_type)
            .filter(([, count]) => count > 0)
            .map(([qt, count]) => (
              <Badge key={qt} tone="neutral" className="tabular-nums">
                <bdi dir="ltr">{qt.toUpperCase()}</bdi>: {count}
              </Badge>
            ))}
        </div>
      </div>

      {/* Preview Feed */}
      <div
        ref={resolvedFeedRef}
        onScroll={onFeedScroll}
        className={cn(
          'sd-scroll-quiet min-h-0 flex-1 space-y-2.5 overflow-y-auto overflow-x-hidden pe-1',
          !fillHeight && 'max-h-[540px]'
        )}
      >
        {!hasContent ? (
          <div className="flex flex-col items-center justify-center rounded-[14px] border border-hairline bg-surface-subtle/75 px-5 py-10 text-center">
            <span className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-[12px] bg-accent/12 text-accent">
              <IconSparkle size={20} />
            </span>
            <p className="text-sm font-bold text-ink">
              {t('studio.livePreview.emptyTitle')}
            </p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
              {t('studio.livePreview.emptyDesc')}
            </p>
            <ol className="mt-4 w-full max-w-sm space-y-1.5 rounded-[10px] border border-hairline bg-surface-card p-3 text-start text-xs text-ink-secondary">
              <li>{t('studio.livePreview.emptyStep1')}</li>
              <li>{t('studio.livePreview.emptyStep2')}</li>
              <li>{t('studio.livePreview.emptyStep3')}</li>
            </ol>
          </div>
        ) : (
          <>
            {/* Declared Subject / Chapter Headers */}
            {tab === 'all' &&
            (parsed.subjects.length > 0 || parsed.chapters.length > 0) ? (
              <div className="flex flex-wrap gap-1.5">
                {parsed.subjects.map((sub) => (
                  <button
                    key={`${sub.id}-${sub.line}`}
                    type="button"
                    onClick={() => onJumpToLine?.(sub.line)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-accent/35 bg-accent/10 px-3 py-1 text-xs font-medium text-accent hover:bg-accent/20"
                  >
                    <IconBooks size={12} />
                    <span>{t('studio.livePreview.subjectChip', { name: sub.name })}</span>
                    {sub.code ? <span className="font-mono">({sub.code})</span> : null}
                  </button>
                ))}
                {parsed.chapters.map((ch) => (
                  <button
                    key={`${ch.id}-${ch.line}`}
                    type="button"
                    onClick={() => onJumpToLine?.(ch.line)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hairline bg-surface-subtle px-3 py-1 text-xs font-medium text-ink hover:border-accent/40"
                  >
                    <span>{t('studio.livePreview.chapterChip', { name: ch.name })}</span>
                    <span className="font-mono text-xs text-ink-muted">{ch.id}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {/* Topics & Primers */}
            {(tab === 'all' || tab === 'topics') && parsed.topics.length > 0 ? (
              <div className="space-y-2">
                {parsed.topics.map((topic) => {
                  const isTopicActive = activeLine === topic.line;
                  return (
                  <div
                    key={`${topic.slug}-${topic.line}`}
                    data-active-line={isTopicActive ? 'true' : undefined}
                    onClick={() => onJumpToLine?.(topic.line)}
                    className={cn(
                      'cursor-pointer rounded-[14px] border p-3 text-start transition-all',
                      isTopicActive
                        ? 'border-accent bg-accent/8 ring-2 ring-accent/40'
                        : 'border-hairline bg-surface-subtle/75 hover:border-accent/40'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onJumpToLine?.(topic.line)}
                        className="cursor-pointer text-start text-xs font-semibold text-ink hover:text-accent"
                      >
                        {topic.title}
                      </button>
                      <Badge tone="neutral" className="font-mono text-xs">
                        {topic.slug} · {t('common.lineNumber', { line: topic.line })}
                      </Badge>
                    </div>

                    {topic.primer?.summary ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                        {topic.primer.summary}
                      </p>
                    ) : null}

                    {topic.primer && topic.primer.points.length > 0 ? (
                      <ul className="mt-2 space-y-1 border-t border-hairline pt-2 text-xs text-ink-secondary">
                        {topic.primer.points.map((pt, idx) => (
                          <li key={`${pt.term}-${idx}`} className="flex flex-wrap gap-1">
                            <span className="font-semibold text-ink">{pt.term}</span>
                            {pt.ar ? <span className="text-accent">({pt.ar})</span> : null}
                            {pt.def ? <span>— {pt.def}</span> : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    {topic.primer && topic.primer.compare.length > 0 ? (
                      <div className="mt-2 space-y-1 border-t border-hairline pt-2">
                        {topic.primer.compare.map((cp, idx) => (
                          <div
                            key={`${cp.a}-${cp.b}-${idx}`}
                            className="rounded-[8px] bg-surface-card/80 px-2.5 py-1.5 text-xs"
                          >
                            <span className="font-mono font-semibold text-accent">
                              {cp.a} vs {cp.b}:
                            </span>{' '}
                            <span className="text-ink-secondary">{cp.diff}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  );
                })}
              </div>
            ) : null}

            {/* Glossary Terms */}
            {(tab === 'all' || tab === 'glossary') && parsed.glossary.length > 0 ? (
              <div className="space-y-1.5">
                {parsed.glossary.map((term, idx) => {
                  const isTermActive = activeLine === term.line;
                  return (
                  <div
                    key={`${term.term}-${idx}`}
                    data-active-line={isTermActive ? 'true' : undefined}
                    onClick={() => onJumpToLine?.(term.line)}
                    className={cn(
                      'cursor-pointer rounded-[10px] border px-3 py-2 text-start text-xs transition-all',
                      isTermActive
                        ? 'border-accent bg-accent/8 ring-2 ring-accent/40'
                        : 'border-hairline bg-surface-subtle/60 hover:border-accent/40'
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {term.term}{' '}
                        {term.ar ? (
                          <span className="font-normal text-accent">({term.ar})</span>
                        ) : null}
                      </span>
                      <span className="font-mono text-xs text-ink-muted">
                        {t('common.lineNumber', { line: term.line })}
                      </span>
                    </div>
                    {term.definition ? (
                      <p className="mt-1 text-xs text-ink-secondary">{term.definition}</p>
                    ) : null}
                  </div>
                  );
                })}
              </div>
            ) : null}

            {/* Interactive Question Cards */}
            {(tab === 'all' || tab === 'questions') && parsed.questions.length > 0 ? (
              <div className="space-y-2.5">
                {parsed.questions.slice(0, 80).map((q, index) => {
                  const isQuestionActive =
                    activeLine !== null &&
                    activeLine >= q.start_line &&
                    activeLine <= q.end_line;
                  return (
                  <InteractiveQuestionCard
                    key={`${q.id ?? q.norm_hash}-${q.start_line}-${index}`}
                    question={q}
                    index={index}
                    isActive={isQuestionActive}
                    topicTitle={q.topic_slug ? topicTitleMap.get(q.topic_slug) ?? q.topic_slug : null}
                    revealAllFeedback={revealAllFeedback}
                    onJumpToLine={onJumpToLine}
                  />
                  );
                })}
                {parsed.questions.length > 80 ? (
                  <div className="rounded-[10px] border border-hairline bg-surface-subtle/60 py-2.5 text-center text-xs text-ink-muted">
                    {t('studio.livePreview.truncatedNotice', { total: parsed.questions.length })}
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

interface InteractiveQuestionCardProps {
  question: SdtfParsedQuestion;
  index: number;
  isActive?: boolean;
  topicTitle: string | null;
  revealAllFeedback: boolean;
  onJumpToLine?: (line: number, endLine?: number) => void;
}

function InteractiveQuestionCard({
  question,
  index,
  isActive = false,
  topicTitle,
  revealAllFeedback,
  onJumpToLine,
}: InteractiveQuestionCardProps) {
  const { t, isRTL } = useI18n();
  const uiDir = isRTL ? 'rtl' : 'ltr';
  const promptDir = detectDir(question.prompt, uiDir);
  const [clickedOption, setClickedOption] = useState<number | null>(null);

  const renderBody = () => {
    if (question.qtype === 'mcq' || question.qtype === 'multi') {
      const payload = question.payload as McqPayload | MultiPayload;
      const options = payload.options ?? [];
      const feedback = payload.option_feedback ?? {};
      const correctSet = new Set<number>(
        question.qtype === 'mcq'
          ? [(payload as McqPayload).answer]
          : (payload as MultiPayload).answers ?? []
      );

      return (
        <div dir={promptDir} className="mt-2.5 space-y-1.5 text-start">
          {options.map((optText, optIdx) => {
            const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);
            const isCorrect = correctSet.has(optIdx);
            const fbText = feedback[letter] ?? feedback[letter.toLowerCase()] ?? '';
            const isSelected = clickedOption === optIdx;
            const showFeedback = Boolean(fbText) && (revealAllFeedback || isSelected);

            return (
              <div key={optIdx} className="space-y-1">
                <button
                  type="button"
                  onClick={() => setClickedOption(isSelected ? null : optIdx)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border px-2.5 py-2 text-start text-xs transition-colors',
                    isCorrect && (revealAllFeedback || isSelected)
                      ? 'border-success/45 bg-success/10 text-ink'
                      : isSelected && !isCorrect
                        ? 'border-danger/45 bg-danger/10 text-ink'
                        : 'border-hairline bg-surface-card hover:border-accent/40 text-ink-secondary'
                  )}
                >
                  <span className="flex min-w-0 flex-1 items-start gap-2 text-start">
                    <span
                      dir="ltr"
                      className={cn(
                        'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] font-mono text-xs font-bold',
                        isCorrect && (revealAllFeedback || isSelected)
                          ? 'bg-success/20 text-success'
                          : isSelected && !isCorrect
                            ? 'bg-danger/20 text-danger'
                            : 'bg-surface-subtle text-ink-muted'
                      )}
                    >
                      {letter}
                    </span>
                    <span className="min-w-0 flex-1 text-start">
                      <BidiText>{optText}</BidiText>
                    </span>
                  </span>
                  {isCorrect && (revealAllFeedback || isSelected) ? (
                    <IconCheckCircle size={14} className="shrink-0 text-success" />
                  ) : isSelected && !isCorrect ? (
                    <IconErrorCircle size={14} className="shrink-0 text-danger" />
                  ) : null}
                </button>

                {showFeedback ? (
                  <div
                    className={cn(
                      'ms-6 flex items-start gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-start text-xs leading-relaxed',
                      isCorrect
                        ? 'border-success/25 bg-success/8 text-ink-secondary'
                        : 'border-danger/25 bg-danger/8 text-ink-secondary'
                    )}
                  >
                    <span dir="ltr" className="shrink-0 font-mono font-semibold text-ink">
                      {letter.toLowerCase()}:
                    </span>
                    <span className="min-w-0 flex-1 text-start">
                      <BidiText>{fbText}</BidiText>
                    </span>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      );
    }

    if (question.qtype === 'tf') {
      const payload = question.payload as TfPayload;
      const feedback = payload.option_feedback ?? {};
      const choices = [
        { idx: 0, letter: 'A', label: t('common.trueLabel'), isCorrect: payload.answer === true },
        { idx: 1, letter: 'B', label: t('common.falseLabel'), isCorrect: payload.answer === false },
      ];

      return (
        <div dir={promptDir} className="mt-2.5 space-y-1.5 text-start">
          {choices.map((ch) => {
            const fbText = feedback[ch.letter] ?? feedback[ch.letter.toLowerCase()] ?? '';
            const isSelected = clickedOption === ch.idx;
            const showFeedback = Boolean(fbText) && (revealAllFeedback || isSelected);
            return (
              <div key={ch.letter} className="space-y-1">
                <button
                  type="button"
                  onClick={() => setClickedOption(isSelected ? null : ch.idx)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border px-2.5 py-2 text-start text-xs transition-colors',
                    ch.isCorrect && (revealAllFeedback || isSelected)
                      ? 'border-success/45 bg-success/10 text-ink'
                      : isSelected && !ch.isCorrect
                        ? 'border-danger/45 bg-danger/10 text-ink'
                        : 'border-hairline bg-surface-card hover:border-accent/40 text-ink-secondary'
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span
                      dir="ltr"
                      className="inline-flex h-5 w-5 items-center justify-center rounded-[6px] bg-surface-subtle font-mono text-xs font-bold text-ink-muted"
                    >
                      {ch.letter}
                    </span>
                    <bdi dir={uiDir}>{ch.label}</bdi>
                  </span>
                  {ch.isCorrect && (revealAllFeedback || isSelected) ? (
                    <IconCheckCircle size={14} className="text-success" />
                  ) : null}
                </button>
                {showFeedback ? (
                  <div
                    className={cn(
                      'ms-6 flex items-start gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-start text-xs leading-relaxed',
                      ch.isCorrect
                        ? 'border-success/25 bg-success/8 text-ink-secondary'
                        : 'border-danger/25 bg-danger/8 text-ink-secondary'
                    )}
                  >
                    <span dir="ltr" className="shrink-0 font-mono font-semibold text-ink">
                      {ch.letter.toLowerCase()}:
                    </span>
                    <span className="min-w-0 flex-1 text-start">
                      <BidiText>{fbText}</BidiText>
                    </span>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      );
    }

    if (question.qtype === 'short') {
      const payload = question.payload as ShortPayload;
      return (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-ink-muted">
            {t('studio.livePreview.acceptedAnswers')}
          </span>
          {(payload.accepted ?? []).map((ans, idx) => (
            <Badge key={idx} tone="success" className="font-mono text-xs">
              <BidiText>{ans}</BidiText>
            </Badge>
          ))}
        </div>
      );
    }

    if (question.qtype === 'order') {
      const payload = question.payload as OrderPayload;
      return (
        <ol dir={promptDir} className="mt-2.5 space-y-1 text-start text-xs">
          {(payload.items ?? []).map((item, idx) => (
            <li
              key={idx}
              className="flex items-center gap-2 rounded-[8px] border border-hairline bg-surface-card px-2.5 py-1.5 text-ink-secondary"
            >
              <span
                dir="ltr"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] bg-accent/14 font-mono text-xs font-bold text-accent"
              >
                {idx + 1}
              </span>
              <span className="min-w-0 flex-1 text-start">
                <BidiText>{item}</BidiText>
              </span>
            </li>
          ))}
        </ol>
      );
    }

    const flashPayload = question.payload as FlashPayload;
    return (
      <ul dir={promptDir} className="mt-2.5 space-y-1 text-start text-xs text-ink-secondary">
        {(flashPayload.bullets ?? []).map((bullet, idx) => (
          <li
            key={idx}
            className="rounded-[8px] border border-hairline bg-surface-card px-2.5 py-1.5 text-start"
          >
            • <BidiText>{bullet}</BidiText>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <article
      data-active-line={isActive ? 'true' : undefined}
      onClick={() => onJumpToLine?.(question.start_line, question.end_line)}
      className={cn(
        'cursor-pointer rounded-[14px] border p-3.5 text-start transition-all',
        isActive
          ? 'border-accent bg-accent/8 ring-2 ring-accent/40'
          : 'border-hairline bg-surface-subtle/75 hover:border-accent/40'
      )}
    >
      <div dir={promptDir} className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="accent" className="font-mono text-xs">
            <bdi dir="ltr">#{index + 1}</bdi> ·{' '}
            <bdi dir={uiDir}>{t(PREVIEW_TYPE_LABEL_KEYS[question.qtype] ?? 'qtype.mcq')}</bdi>
          </Badge>
          {question.id ? (
            <Badge tone="neutral" className="font-mono text-xs">
              <bdi dir="ltr">@id:{question.id}</bdi>
            </Badge>
          ) : null}
          {topicTitle ? (
            <Badge tone="neutral" className="text-xs">
              <BidiText>{topicTitle}</BidiText>
            </Badge>
          ) : null}
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onJumpToLine?.(question.start_line, question.end_line);
          }}
          className="cursor-pointer font-mono text-xs text-ink-muted hover:text-accent"
        >
          <bdi dir={uiDir}>{t('common.lineNumber', { line: question.start_line })}</bdi>
        </button>
      </div>

      <div dir={promptDir} className="mt-2.5 text-start">
        <BidiText
          as="p"
          dir={promptDir}
          className="block text-start text-sm font-semibold leading-relaxed text-ink"
        >
          {question.prompt}
        </BidiText>
      </div>

      {renderBody()}

      {question.hint ? (() => {
        const hintDir = detectDir(question.hint, uiDir);
        return (
          <div
            dir={hintDir}
            className="mt-2 rounded-[8px] bg-warning/10 px-2.5 py-1.5 text-start text-xs text-warning"
          >
            <strong>
              <bdi dir={uiDir}>{t('common.hint')}</bdi>
            </strong>{' '}
            <BidiText>{question.hint}</BidiText>
          </div>
        );
      })() : null}

      {question.explanation &&
      (revealAllFeedback ||
        clickedOption !== null ||
        (question.qtype !== 'mcq' && question.qtype !== 'multi' && question.qtype !== 'tf'))
        ? (() => {
            const explainDir = detectDir(question.explanation, uiDir);
            return (
              <div
                dir={explainDir}
                className="mt-2 rounded-[8px] bg-surface-card/90 px-2.5 py-1.5 text-start text-xs leading-relaxed text-ink-secondary"
              >
                <strong className="text-ink">
                  <bdi dir={uiDir}>{t('common.explain')}</bdi>
                </strong>{' '}
                <BidiText>{question.explanation}</BidiText>
              </div>
            );
          })()
        : null}

      {question.ref || question.tags.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-hairline pt-2">
          {question.ref ? (
            <span className="font-mono text-xs text-ink-muted">
              <bdi dir="ltr">Ref: {question.ref}</bdi>
            </span>
          ) : null}
          {question.tags.map((tag) => (
            <Badge key={tag} tone="neutral" className="font-mono text-xs">
              <bdi dir="ltr">#{tag}</bdi>
            </Badge>
          ))}
        </div>
      ) : null}
    </article>
  );
}
