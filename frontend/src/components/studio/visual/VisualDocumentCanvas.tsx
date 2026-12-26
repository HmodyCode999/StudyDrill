import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Badge,
  BidiText,
  Button,
  IconBook,
  IconBooks,
  IconCode,
  IconEdit,
  IconErrorCircle,
  IconEye,
  IconEyeSlash,
  IconPlus,
  IconSparkle,
  SegmentedControl,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import {
  appendQuestionToSdtf,
  deleteQuestionInSdtf,
  replaceQuestionInSdtf,
  updateGlossaryTermInSdtf,
  updateTopicHeaderInSdtf,
  updateTopicSummaryInSdtf,
} from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import type { QuestionType, SdtfParsedQuestion, SdtfParseResult } from '@/types';
import { PackageOutlineTree } from './PackageOutlineTree';
import { VisualQuestionCard } from './VisualQuestionCard';

export interface VisualDocumentCanvasProps {
  sourceText: string;
  onChangeSource?: (next: string) => void;
  parsed: SdtfParseResult;
  onJumpToLine?: (line: number, endLine?: number) => void;
  onOpenCodeIde?: (line?: number) => void;
  fillHeight?: boolean;
  activeLine?: number | null;
  feedRef?: RefObject<HTMLDivElement | null>;
  onFeedScroll?: () => void;
  headerExtra?: React.ReactNode;
  defaultEditable?: boolean;
  revealAllFeedback?: boolean;
  onToggleRevealAllFeedback?: () => void;
  hideHeaderToggles?: boolean;
}

export function VisualDocumentCanvas({
  sourceText,
  onChangeSource,
  parsed,
  onJumpToLine,
  onOpenCodeIde,
  fillHeight = false,
  activeLine = null,
  feedRef,
  onFeedScroll,
  headerExtra,
  defaultEditable = false,
  revealAllFeedback: controlledReveal,
  onToggleRevealAllFeedback,
  hideHeaderToggles = false,
}: VisualDocumentCanvasProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'all' | 'questions' | 'topics' | 'glossary'>('all');
  const [internalReveal, setInternalReveal] = useState(false);
  const [directEditMode, setDirectEditMode] = useState(defaultEditable && Boolean(onChangeSource));
  const [singleEditCardKey, setSingleEditCardKey] = useState<string | null>(null);
  const [editedCardKeys, setEditedCardKeys] = useState<Set<string>>(() => new Set());
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  const [selectedTopicSlug, setSelectedTopicSlug] = useState<string | null>(null);
  const internalFeedRef = useRef<HTMLDivElement | null>(null);
  const resolvedFeedRef = feedRef ?? internalFeedRef;

  const isStructuredPackage = parsed.subjects.length > 0 || parsed.chapters.length > 1;

  // Reset tree selection if selected chapter disappears after text edit
  useEffect(() => {
    if (
      selectedChapterId !== null &&
      !parsed.chapters.some((ch) => ch.id === selectedChapterId)
    ) {
      setSelectedChapterId(null);
      setSelectedTopicSlug(null);
    }
  }, [parsed.chapters, selectedChapterId]);

  const sourceLines = useMemo(
    () => sourceText.replace(/\r\n/g, '\n').split('\n'),
    [sourceText]
  );

  const revealAllFeedback = controlledReveal ?? internalReveal;
  const toggleRevealAllFeedback =
    onToggleRevealAllFeedback ?? (() => setInternalReveal((prev) => !prev));

  const markEditedKey = (key: string) => {
    setEditedCardKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  useEffect(() => {
    setDirectEditMode(defaultEditable && Boolean(onChangeSource));
  }, [defaultEditable, onChangeSource]);

  useEffect(() => {
    if (!sourceText.trim()) {
      setEditedCardKeys(new Set());
    }
  }, [sourceText]);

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
      if (topic.chapter_id) {
        map.set(`${topic.chapter_id}::${topic.slug}`, topic.title);
      }
      if (!map.has(topic.slug)) {
        map.set(topic.slug, topic.title);
      }
    }
    return map;
  }, [parsed.topics]);

  const activeChapterObj = useMemo(
    () =>
      selectedChapterId
        ? parsed.chapters.find((ch) => ch.id === selectedChapterId) ?? null
        : null,
    [parsed.chapters, selectedChapterId]
  );

  const visibleTopics = useMemo(
    () =>
      parsed.topics.filter((topic) => {
        if (selectedChapterId !== null && topic.chapter_id !== selectedChapterId) return false;
        if (selectedTopicSlug !== null && topic.slug !== selectedTopicSlug) return false;
        return true;
      }),
    [parsed.topics, selectedChapterId, selectedTopicSlug]
  );

  const visibleGlossary = useMemo(
    () =>
      parsed.glossary.filter((term) => {
        if (selectedChapterId !== null && term.chapter_id !== selectedChapterId) return false;
        if (selectedTopicSlug !== null && term.topic_slug !== selectedTopicSlug) return false;
        return true;
      }),
    [parsed.glossary, selectedChapterId, selectedTopicSlug]
  );

  const visibleQuestions = useMemo(
    () =>
      parsed.questions
        .map((q, originalIndex) => ({ q, originalIndex }))
        .filter(({ q }) => {
          if (selectedChapterId !== null && q.chapter_id !== selectedChapterId) return false;
          if (selectedTopicSlug !== null && q.topic_slug !== selectedTopicSlug) return false;
          return true;
        }),
    [parsed.questions, selectedChapterId, selectedTopicSlug]
  );

  const visibleGuides = useMemo(() => {
    if (selectedTopicSlug !== null) return [];
    const sourceChapters =
      selectedChapterId !== null
        ? parsed.chapters.filter((ch) => ch.id === selectedChapterId)
        : parsed.chapters;
    return sourceChapters.flatMap((ch) =>
      (ch.guides ?? []).map((g) => ({ ...g, chapterName: ch.name }))
    );
  }, [parsed.chapters, selectedChapterId, selectedTopicSlug]);

  const canEdit = Boolean(onChangeSource);
  const isEditing = canEdit && directEditMode;

  const hasContent =
    parsed.subjects.length > 0 ||
    parsed.chapters.length > 0 ||
    parsed.topics.length > 0 ||
    parsed.questions.length > 0 ||
    parsed.glossary.length > 0;

  const handleUpdateQuestion = (
    original: SdtfParsedQuestion,
    updated: SdtfParsedQuestion,
    index: number
  ) => {
    if (!onChangeSource) return;
    markEditedKey(original.id ? `q-id:${original.id}` : `q-idx:${index}`);
    onChangeSource(replaceQuestionInSdtf(sourceText, original, updated));
  };

  const handleDeleteQuestion = (target: SdtfParsedQuestion) => {
    if (!onChangeSource) return;
    onChangeSource(deleteQuestionInSdtf(sourceText, target));
  };

  const handleAddQuickQuestion = (qtype: QuestionType) => {
    if (!onChangeSource) return;
    const templateMap: Record<
      QuestionType,
      Omit<
        SdtfParsedQuestion,
        'norm_hash' | 'answer_hash' | 'start_line' | 'end_line' | 'topic_slug' | 'chapter_id' | 'subject_id'
      >
    > = {
      mcq: {
        id: null,
        qtype: 'mcq',
        prompt: t('studio.visual.newMcqPrompt'),
        payload: {
          options: [
            t('studio.visual.newOptionDefault', { letter: 'A' }),
            t('studio.visual.newOptionDefault', { letter: 'B' }),
            t('studio.visual.newOptionDefault', { letter: 'C' }),
            t('studio.visual.newOptionDefault', { letter: 'D' }),
          ],
          answer: 1,
          option_feedback: {},
        },
        explanation: '',
        hint: '',
        ref: '',
        source: '',
        tags: [],
      },
      multi: {
        id: null,
        qtype: 'multi',
        prompt: t('studio.visual.newMultiPrompt'),
        payload: {
          options: [
            t('studio.visual.newOptionDefault', { letter: 'A' }),
            t('studio.visual.newOptionDefault', { letter: 'B' }),
            t('studio.visual.newOptionDefault', { letter: 'C' }),
          ],
          answers: [0, 1],
          option_feedback: {},
        },
        explanation: '',
        hint: '',
        ref: '',
        source: '',
        tags: [],
      },
      tf: {
        id: null,
        qtype: 'tf',
        prompt: t('studio.visual.newTfPrompt'),
        payload: { answer: true, option_feedback: {} },
        explanation: '',
        hint: '',
        ref: '',
        source: '',
        tags: [],
      },
      short: {
        id: null,
        qtype: 'short',
        prompt: t('studio.visual.newShortPrompt'),
        payload: { accepted: [t('studio.visual.newShortAnswer')] },
        explanation: '',
        hint: '',
        ref: '',
        source: '',
        tags: [],
      },
      order: {
        id: null,
        qtype: 'order',
        prompt: t('studio.visual.newOrderPrompt'),
        payload: {
          items: [
            t('studio.quickQuestion.stepPlaceholder', { num: 1 }),
            t('studio.quickQuestion.stepPlaceholder', { num: 2 }),
            t('studio.quickQuestion.stepPlaceholder', { num: 3 }),
          ],
        },
        explanation: '',
        hint: '',
        ref: '',
        source: '',
        tags: [],
      },
      flash: {
        id: null,
        qtype: 'flash',
        prompt: t('studio.visual.newFlashPrompt'),
        payload: { bullets: [t('studio.visual.newBulletDefault')] },
        explanation: '',
        hint: '',
        ref: '',
        source: '',
        tags: [],
      },
    };

    onChangeSource(appendQuestionToSdtf(sourceText, templateMap[qtype]));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
      {/* Slim Header & Filter Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-ink">
            {isEditing ? t('studio.visual.directEditTitle') : t('studio.livePreview.title')}
          </span>
          <Badge tone={parsed.valid ? 'success' : 'danger'} className="tabular-nums text-xs">
            {t('common.questionsCount', { count: parsed.stats.total_questions })}
          </Badge>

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
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {headerExtra}

          {!hideHeaderToggles && canEdit ? (
            <button
              type="button"
              aria-pressed={isEditing}
              onClick={() => setDirectEditMode((prev) => !prev)}
              className={cn(
                'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[7px] border px-2 text-xs font-medium transition-colors',
                isEditing
                  ? 'border-accent/45 bg-accent/14 text-accent'
                  : 'border-hairline bg-transparent text-ink-muted hover:border-control hover:text-ink'
              )}
            >
              <IconEdit size={13} />
              <span>
                {isEditing ? t('studio.visual.directEditOn') : t('studio.visual.directEditOff')}
              </span>
            </button>
          ) : null}

          {!hideHeaderToggles ? (
            <button
              type="button"
              aria-pressed={revealAllFeedback}
              onClick={toggleRevealAllFeedback}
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
          ) : null}
        </div>
      </div>

      {/* Syntax Error Banner (only when viewing full Visual mode without split editor) */}
      {parsed.errors.length > 0 && isEditing ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[9px] border border-danger/35 bg-danger/10 px-3 py-1.5 text-xs">
          <span className="flex items-center gap-2 font-medium text-danger">
            <IconErrorCircle size={14} className="shrink-0" />
            <span>
              {t('studio.visual.syntaxErrorBanner', { count: parsed.errors.length })}
            </span>
          </span>
          {onOpenCodeIde ? (
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<IconCode size={13} />}
              onClick={() => onOpenCodeIde(parsed.errors[0]?.line)}
              className="h-6 px-2 text-xs"
            >
              {t('studio.visual.fixInIdeBtn')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Visual Document Body (Optional Package Outline Tree + Feed) */}
      <div
        className={cn(
          'flex min-h-0 flex-1 overflow-hidden',
          isStructuredPackage ? 'flex-col gap-3 lg:flex-row' : 'flex-col'
        )}
      >
        {isStructuredPackage ? (
          <PackageOutlineTree
            parsed={parsed}
            selectedChapterId={selectedChapterId}
            selectedTopicSlug={selectedTopicSlug}
            onSelectAll={() => {
              setSelectedChapterId(null);
              setSelectedTopicSlug(null);
              if (resolvedFeedRef.current) resolvedFeedRef.current.scrollTop = 0;
            }}
            onSelectChapter={(cid) => {
              setSelectedChapterId(cid);
              setSelectedTopicSlug(null);
              if (resolvedFeedRef.current) resolvedFeedRef.current.scrollTop = 0;
            }}
            onSelectTopic={(cid, slug) => {
              setSelectedChapterId(cid);
              setSelectedTopicSlug(slug);
              if (resolvedFeedRef.current) resolvedFeedRef.current.scrollTop = 0;
            }}
          />
        ) : null}

        {/* Visual Document Feed */}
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
            <p className="text-sm font-bold text-ink">{t('studio.livePreview.emptyTitle')}</p>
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
            {/* Active Chapter Filter Banner when exploring a structured package */}
            {activeChapterObj ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-accent/30 bg-accent/8 px-3 py-2 text-start">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-accent">
                    {t('studio.packageTree.showingChapter', { name: activeChapterObj.name })}
                  </p>
                  {activeChapterObj.description ? (
                    <p className="mt-0.5 text-[11px] text-ink-secondary">
                      <BidiText>{activeChapterObj.description}</BidiText>
                    </p>
                  ) : null}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedChapterId(null);
                    setSelectedTopicSlug(null);
                  }}
                  className="h-7 shrink-0 px-2 text-xs"
                >
                  {t('studio.packageTree.showAllBtn')}
                </Button>
              </div>
            ) : null}

            {/* Declared Subject / Chapter Chips (for single-chapter files without outline tree) */}
            {!isStructuredPackage &&
            tab === 'all' &&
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

            {/* Chapter Study Guides Preview Cards */}
            {tab === 'all' && visibleGuides.length > 0 ? (
              <div className="space-y-1.5">
                {visibleGuides.map((guide, gIdx) => (
                  <details
                    key={`${guide.id}-${guide.line}-${gIdx}`}
                    className="rounded-[12px] border border-info/30 bg-info/6 px-3 py-2 text-start text-xs"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-ink">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <IconBook size={14} className="shrink-0 text-info" />
                        <span className="truncate">
                          <BidiText>{guide.title}</BidiText>
                        </span>
                      </span>
                      <Badge tone="info" className="shrink-0 text-[10px]">
                        {t('studio.packageTree.studyGuideLabel')}
                      </Badge>
                    </summary>
                    <pre className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-[8px] border border-hairline bg-surface-card p-2.5 font-sans text-xs leading-relaxed text-ink-secondary">
                      {guide.content}
                    </pre>
                  </details>
                ))}
              </div>
            ) : null}

            {/* Topics & Primers */}
            {(tab === 'all' || tab === 'topics') && visibleTopics.length > 0 ? (
              <div className="space-y-2">
                {visibleTopics.map((topic) => {
                  const isTopicActive = activeLine === topic.line;
                  const topicEditKey = `topic:${topic.slug}`;
                  const isTopicModified = editedCardKeys.has(topicEditKey);
                  return (
                    <div
                      key={`${topic.slug}-${topic.line}`}
                      data-active-line={isTopicActive ? 'true' : undefined}
                      data-start-line={topic.line}
                      data-end-line={topic.line}
                      data-modified={isTopicModified ? 'true' : undefined}
                      onClick={() => {
                        if (!isEditing) onJumpToLine?.(topic.line);
                      }}
                      className={cn(
                        'rounded-[14px] border p-3 text-start transition-all',
                        !isEditing && 'cursor-pointer',
                        isTopicModified
                          ? 'border-warning/75 bg-warning/10 ring-1 ring-warning/35'
                          : isTopicActive
                            ? 'border-accent bg-accent/8 ring-2 ring-accent/40'
                            : 'border-hairline bg-surface-subtle/75 hover:border-accent/40'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        {isEditing && onChangeSource ? (
                          <input
                            type="text"
                            dir="auto"
                            defaultValue={topic.title}
                            key={`${topic.line}-${topic.title}`}
                            onBlur={(e) => {
                              const nextTitle = e.target.value.trim();
                              if (nextTitle && nextTitle !== topic.title) {
                                markEditedKey(topicEditKey);
                                onChangeSource(
                                  updateTopicHeaderInSdtf(
                                    sourceText,
                                    topic.line,
                                    nextTitle,
                                    topic.slug
                                  )
                                );
                              }
                            }}
                            className="min-w-0 flex-1 rounded-[6px] border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-ink hover:border-hairline focus:border-accent focus:bg-surface-card focus:outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => onJumpToLine?.(topic.line)}
                            className="cursor-pointer text-start text-xs font-semibold text-ink hover:text-accent"
                          >
                            {topic.title}
                          </button>
                        )}
                        <Badge tone="neutral" className="shrink-0 font-mono text-xs">
                          {topic.slug} · {t('common.lineNumber', { line: topic.line })}
                        </Badge>
                      </div>

                      {topic.primer?.summary || isEditing ? (
                        isEditing && onChangeSource ? (
                          <input
                            type="text"
                            dir="auto"
                            defaultValue={topic.primer?.summary ?? ''}
                            key={`${topic.line}-sum-${topic.primer?.summary ?? ''}`}
                            placeholder={t('studio.visual.topicSummaryPlaceholder')}
                            onBlur={(e) => {
                              const nextSum = e.target.value.trim();
                              if (nextSum !== (topic.primer?.summary ?? '')) {
                                markEditedKey(topicEditKey);
                                onChangeSource(
                                  updateTopicSummaryInSdtf(sourceText, topic.line, nextSum)
                                );
                              }
                            }}
                            className="mt-1.5 w-full rounded-[6px] border border-transparent bg-transparent px-1.5 py-0.5 text-xs leading-relaxed text-ink-secondary hover:border-hairline focus:border-accent focus:bg-surface-card focus:outline-none"
                          />
                        ) : topic.primer?.summary ? (
                          <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                            {topic.primer.summary}
                          </p>
                        ) : null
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
            {(tab === 'all' || tab === 'glossary') && visibleGlossary.length > 0 ? (
              <div className="space-y-1.5">
                {visibleGlossary.map((term, idx) => {
                  const isTermActive = activeLine === term.line;
                  const termEditKey = `term:${term.line}-${idx}`;
                  const isTermModified = editedCardKeys.has(termEditKey);
                  return (
                    <div
                      key={`${term.term}-${term.line}-${idx}`}
                      data-active-line={isTermActive ? 'true' : undefined}
                      data-start-line={term.line}
                      data-end-line={term.line}
                      data-modified={isTermModified ? 'true' : undefined}
                      onClick={() => {
                        if (!isEditing) onJumpToLine?.(term.line);
                      }}
                      className={cn(
                        'rounded-[10px] border px-3 py-2 text-start text-xs transition-all',
                        !isEditing && 'cursor-pointer',
                        isTermModified
                          ? 'border-warning/75 bg-warning/10 ring-1 ring-warning/35'
                          : isTermActive
                            ? 'border-accent bg-accent/8 ring-2 ring-accent/40'
                            : 'border-hairline bg-surface-subtle/60 hover:border-accent/40'
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {isEditing && onChangeSource ? (
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              dir="auto"
                              defaultValue={term.term}
                              key={`${term.line}-t-${term.term}`}
                              onBlur={(e) => {
                                const val = e.target.value.trim();
                                if (val && val !== term.term) {
                                  onChangeSource(
                                    updateGlossaryTermInSdtf(sourceText, term.line, {
                                      ...term,
                                      term: val,
                                    })
                                  );
                                }
                              }}
                              className="min-w-[100px] rounded-[6px] border border-transparent bg-transparent px-1 font-semibold text-ink hover:border-hairline focus:border-accent focus:bg-surface-card focus:outline-none"
                            />
                            <input
                              type="text"
                              dir="auto"
                              defaultValue={term.ar}
                              key={`${term.line}-a-${term.ar}`}
                              placeholder={t('studio.visual.glossaryMeaningPlaceholder')}
                              onBlur={(e) => {
                                const val = e.target.value.trim();
                                if (val !== term.ar) {
                                  onChangeSource(
                                    updateGlossaryTermInSdtf(sourceText, term.line, {
                                      ...term,
                                      ar: val,
                                    })
                                  );
                                }
                              }}
                              className="min-w-[100px] rounded-[6px] border border-transparent bg-transparent px-1 text-accent hover:border-hairline focus:border-accent focus:bg-surface-card focus:outline-none"
                            />
                          </div>
                        ) : (
                          <span className="font-semibold text-ink">
                            {term.term}{' '}
                            {term.ar ? (
                              <span className="font-normal text-accent">({term.ar})</span>
                            ) : null}
                          </span>
                        )}
                        <span className="font-mono text-xs text-ink-muted">
                          {t('common.lineNumber', { line: term.line })}
                        </span>
                      </div>

                      {isEditing && onChangeSource ? (
                        <input
                          type="text"
                          dir="auto"
                          defaultValue={term.definition}
                          key={`${term.line}-d-${term.definition}`}
                          placeholder={t('studio.visual.glossaryDefPlaceholder')}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val !== term.definition) {
                              onChangeSource(
                                updateGlossaryTermInSdtf(sourceText, term.line, {
                                  ...term,
                                  definition: val,
                                })
                              );
                            }
                          }}
                          className="mt-1 w-full rounded-[6px] border border-transparent bg-transparent px-1 text-xs text-ink-secondary hover:border-hairline focus:border-accent focus:bg-surface-card focus:outline-none"
                        />
                      ) : term.definition ? (
                        <p className="mt-1 text-xs text-ink-secondary">{term.definition}</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}

            {/* Interactive / Directly Editable Question Cards */}
            {(tab === 'all' || tab === 'questions') && visibleQuestions.length > 0 ? (
              <div className="space-y-2.5">
                {visibleQuestions.slice(0, 120).map(({ q, originalIndex }) => {
                  const isQuestionActive =
                    activeLine !== null &&
                    activeLine >= q.start_line &&
                    activeLine <= q.end_line;
                  const cardKey = q.id ? `q-id:${q.id}` : `q-idx:${originalIndex}`;
                  const isSingleEdit = !isEditing && singleEditCardKey === cardKey;
                  const scopedTopicKey = q.topic_slug
                    ? q.chapter_id
                      ? `${q.chapter_id}::${q.topic_slug}`
                      : q.topic_slug
                    : null;
                  return (
                    <VisualQuestionCard
                      key={`${q.id ?? q.start_line}-${originalIndex}`}
                      question={q}
                      index={originalIndex}
                      sourceLines={sourceLines}
                      isActive={isQuestionActive}
                      isModified={editedCardKeys.has(cardKey)}
                      topicTitle={
                        scopedTopicKey
                          ? topicTitleMap.get(scopedTopicKey) ??
                            (q.topic_slug ? topicTitleMap.get(q.topic_slug) ?? q.topic_slug : null)
                          : null
                      }
                      revealAllFeedback={revealAllFeedback}
                      editable={isEditing || isSingleEdit}
                      onRequestSingleEdit={
                        !isEditing && Boolean(onChangeSource)
                          ? () => setSingleEditCardKey(cardKey)
                          : undefined
                      }
                      onExitSingleEdit={
                        isSingleEdit ? () => setSingleEditCardKey(null) : undefined
                      }
                      onUpdateQuestion={(orig, upd) =>
                        handleUpdateQuestion(orig, upd, originalIndex)
                      }
                      onDeleteQuestion={handleDeleteQuestion}
                      onJumpToLine={onJumpToLine}
                    />
                  );
                })}
                {visibleQuestions.length > 120 ? (
                  <div className="rounded-[10px] border border-hairline bg-surface-subtle/60 py-2.5 text-center text-xs text-ink-muted">
                    {t('studio.livePreview.truncatedNotice', { total: visibleQuestions.length })}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Quick Add Question Bar in Direct Edit Mode */}
            {isEditing ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-dashed border-control/70 bg-surface-subtle/40 px-3 py-2.5">
                <span className="text-xs font-medium text-ink-secondary">
                  {t('studio.visual.addQuestionPrompt')}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['mcq', 'tf', 'short', 'order', 'flash'] as QuestionType[]).map((qt) => (
                    <Button
                      key={qt}
                      variant="ghost"
                      size="sm"
                      leadingIcon={<IconPlus size={12} />}
                      onClick={() => handleAddQuickQuestion(qt)}
                      className="h-7 px-2 text-xs"
                    >
                      {t(`qtype.${qt === 'short' ? 'shortForm' : qt === 'flash' ? 'flashForm' : qt}` as Parameters<typeof t>[0])}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        )}
        </div>
      </div>
    </div>
  );
}
