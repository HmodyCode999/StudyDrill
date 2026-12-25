import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { ChapterEditorDialog, SubjectEditorDialog } from '@/components/catalog';
import {
  ChapterGlossaryTab,
  ChapterStudyGuideTab,
  QuestionBankExplorer,
} from '@/components/chapter';
import {
  Badge,
  BidiText,
  Button,
  DoubleBezelPlate,
  EmptyState,
  IconArrowRight,
  IconBook,
  IconCaretDown,
  IconCheck,
  IconCheckCircle,
  IconCopy,
  IconDragHandle,
  IconEdit,
  IconErrorCircle,
  IconFileCode,
  IconFlag,
  IconFolder,
  IconPlus,
  IconSearch,
  PopoverClose,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  SubjectGlyph,
  Tabs,
} from '@/components/primitives';
import { SdtfSourceEditor } from '@/components/studio';
import { formatErrorWithI18n, formatSdtfDiagnostic, useI18n } from '@/engine/i18n';
import { extractStudyGuides } from '@/engine/studyGuide';
import { cn } from '@/engine/theme';
import { catalogService, studioService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type {
  ChapterDetail,
  ChapterWithStats,
  Question,
  SdtfDiagnostic,
  Subject,
  TopicWithDetails,
} from '@/types';

type ExplorerEditorTab = 'sdtf_source' | 'bank' | 'study_guide' | 'glossary';

export interface OrganizeExplorerPaneProps {
  initialSubjectId?: string;
  initialChapterId?: string;
  initialTopicId?: string | null;
}

export function OrganizeExplorerPane({
  initialSubjectId = '',
  initialChapterId = '',
  initialTopicId = null,
}: OrganizeExplorerPaneProps) {
  const { t } = useI18n();
  const navigate = useUIStore((s) => s.navigate);
  const pushToast = useUIStore((s) => s.pushToast);

  const subjects = useCatalogStore((s) => s.subjects);
  const chaptersBySubject = useCatalogStore((s) => s.chaptersBySubject);
  const activeChapterDetail = useCatalogStore((s) => s.activeChapterDetail);
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);

  const [draggingChapter, setDraggingChapter] = useState<ChapterWithStats | null>(null);
  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const [treeQuery, setTreeQuery] = useState('');
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>(() =>
    initialSubjectId ? { [initialSubjectId]: true } : {}
  );
  const [expandedChapters, setExpandedChapters] = useState<Record<string, boolean>>(() =>
    initialChapterId ? { [initialChapterId]: true } : {}
  );
  const [topicsByChapter, setTopicsByChapter] = useState<Record<string, TopicWithDetails[]>>({});

  const ensureChapterTopicsLoaded = useCallback((chId: string) => {
    setTopicsByChapter((prev) => {
      if (prev[chId]) return prev;
      void catalogService
        .listTopics(chId, 'active', true)
        .then((list) => {
          setTopicsByChapter((curr) => ({
            ...curr,
            [chId]: Array.isArray(list) ? list : [],
          }));
        })
        .catch(() => {
          // Best-effort topic expansion
        });
      return prev;
    });
  }, []);

  const firstSub = initialSubjectId || subjects[0]?.id || '';
  const firstCh =
    initialChapterId || (firstSub ? chaptersBySubject[firstSub]?.[0]?.id ?? '' : '');

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(firstSub);
  const [selectedChapterId, setSelectedChapterId] = useState<string>(firstCh);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(initialTopicId);
  const [editorTab, setEditorTab] = useState<ExplorerEditorTab>('sdtf_source');
  const [loadingChapter, setLoadingChapter] = useState(false);
  const [flaggedQuestions, setFlaggedQuestions] = useState<Question[]>([]);

  const loadFlaggedAlerts = useCallback(() => {
    void catalogService
      .listQuestions({ status: 'active', include_progress: false })
      .then((list) => {
        setFlaggedQuestions(list.filter((q) => q.is_flagged));
      })
      .catch(() => {
        setFlaggedQuestions([]);
      });
  }, []);

  useEffect(() => {
    loadFlaggedAlerts();
  }, [loadFlaggedAlerts, subjects]);

  const [syntaxErrors, setSyntaxErrors] = useState<SdtfDiagnostic[]>([]);
  const jumpToLineRef = useRef<(line: number) => void>(() => undefined);

  const handleSyntaxErrorsChange = useCallback(
    (errors: SdtfDiagnostic[], jumpFn: (line: number) => void) => {
      setSyntaxErrors(errors);
      jumpToLineRef.current = jumpFn;
    },
    []
  );

  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [editingChapter, setEditingChapter] = useState<ChapterDetail | null>(null);

  // Clear docked syntax errors when leaving the SDTF source editor tab or switching chapters
  const [treeErrorsOpen, setTreeErrorsOpen] = useState(false);
  const [copiedTreeErrors, setCopiedTreeErrors] = useState(false);

  useEffect(() => {
    if (editorTab !== 'sdtf_source' || !selectedChapterId) {
      setSyntaxErrors([]);
      setTreeErrorsOpen(false);
    }
  }, [editorTab, selectedChapterId]);

  const handleCopyTreeErrors = async () => {
    if (syntaxErrors.length === 0) return;
    const formatted = syntaxErrors
      .map((err) => {
        const pos =
          err.column !== undefined
            ? `Ln ${err.line}, Col ${err.column}`
            : `Ln ${err.line}`;
        const token = err.offendingText ? ` | Token: "${err.offendingText}"` : '';
        return `[${err.code}] (${pos}): ${formatSdtfDiagnostic(err, t)}${token}`;
      })
      .join('\n');
    try {
      await studioService.copyToClipboard(formatted);
      setCopiedTreeErrors(true);
      window.setTimeout(() => setCopiedTreeErrors(false), 1800);
    } catch {
      // Non-blocking clipboard fallback
    }
  };

  // Load chapter detail whenever a chapter is selected
  useEffect(() => {
    if (!selectedChapterId) return;
    let cancelled = false;
    setLoadingChapter(true);
    void loadChapterDetail(selectedChapterId).finally(() => {
      if (!cancelled) setLoadingChapter(false);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedChapterId, loadChapterDetail]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) ?? null,
    [subjects, selectedSubjectId]
  );

  const loadedChapter =
    selectedChapterId && activeChapterDetail?.id === selectedChapterId
      ? activeChapterDetail
      : null;

  const normalizedQuery = treeQuery.trim().toLowerCase();

  const filteredTree = useMemo(() => {
    return subjects
      .map((sub) => {
        const chapters = chaptersBySubject[sub.id] ?? [];
        if (!normalizedQuery) {
          return { subject: sub, chapters };
        }
        const subMatches =
          sub.name.toLowerCase().includes(normalizedQuery) ||
          sub.name_en.toLowerCase().includes(normalizedQuery) ||
          sub.code.toLowerCase().includes(normalizedQuery);
        if (subMatches) {
          return { subject: sub, chapters };
        }
        const matchingChapters = chapters.filter(
          (ch) =>
            ch.name.toLowerCase().includes(normalizedQuery) ||
            ch.name_en.toLowerCase().includes(normalizedQuery)
        );
        if (matchingChapters.length > 0) {
          return { subject: sub, chapters: matchingChapters };
        }
        return null;
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [subjects, chaptersBySubject, normalizedQuery]);

  // Keep topicsByChapter synced whenever activeChapterDetail refreshes
  useEffect(() => {
    if (loadedChapter) {
      setTopicsByChapter((prev) => ({
        ...prev,
        [loadedChapter.id]: loadedChapter.topics,
      }));
    }
  }, [loadedChapter]);

  const handleSelectSubjectNode = (subId: string) => {
    setSelectedSubjectId(subId);
    setSelectedChapterId('');
    setSelectedTopicId(null);
  };

  const handleSelectChapterNode = (subId: string, chId: string, tab?: ExplorerEditorTab) => {
    setSelectedSubjectId(subId);
    setSelectedChapterId(chId);
    setSelectedTopicId(null);
    setExpandedChapters((prev) => ({ ...prev, [chId]: true }));
    if (tab) setEditorTab(tab);
  };

  const handleSelectTopicNode = (subId: string, chId: string, topicId: string) => {
    setSelectedSubjectId(subId);
    setSelectedChapterId(chId);
    setSelectedTopicId(topicId);
    setEditorTab('sdtf_source');
  };

  const handleTreeDragStart = (event: DragStartEvent) => {
    const ch = event.active.data.current?.chapter as ChapterWithStats | undefined;
    setDraggingChapter(ch ?? null);
  };

  const handleTreeDragEnd = async (event: DragEndEvent) => {
    setDraggingChapter(null);
    const { active, over } = event;
    if (!over) return;
    const chapter = active.data.current?.chapter as ChapterWithStats | undefined;
    const sourceSubjectId = active.data.current?.sourceSubjectId as string | undefined;
    const targetSubject = over.data.current?.subject as Subject | undefined;
    if (!chapter || !targetSubject || sourceSubjectId === targetSubject.id) return;
    try {
      const res = await catalogService.moveChapter(chapter.id, targetSubject.id, true);
      if (res.moved) {
        setExpandedSubjects((prev) => ({ ...prev, [targetSubject.id]: true }));
        await refreshCatalog();
        if (selectedChapterId === chapter.id) {
          setSelectedSubjectId(targetSubject.id);
          await loadChapterDetail(chapter.id);
        }
        pushToast({
          tone: 'success',
          title: t('studio.view.chapterMovedTitle'),
          description: t('studio.view.chapterMovedDesc', {
            chapter: chapter.name,
            subject: targetSubject.name,
          }),
        });
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.view.chapterMoveError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  const studyGuideCount = loadedChapter ? extractStudyGuides(loadedChapter.meta).length : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
      {/* Start Docked Column: Full-Height File Tree (side-by-side on >= 768px half-screen & desktop) */}
      <aside className="flex max-h-60 shrink-0 flex-col border-b border-hairline bg-surface-subtle/35 md:max-h-none md:w-[228px] md:border-e md:border-b-0 lg:w-[258px]">
        <div className="shrink-0 space-y-2 border-b border-hairline px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t('organize.explorer.treeTitle')}
            </h2>
            <div className="flex items-center gap-1.5">
              <PopoverRoot>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label={t('organize.flaggedAlertsAria')}
                    title={t('organize.flaggedAlertsAria')}
                    className={cn(
                      'relative inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2 text-[11px] font-semibold transition-colors',
                      flaggedQuestions.length > 0
                        ? 'border-danger/45 bg-danger/12 text-danger hover:bg-danger/18'
                        : 'border-hairline bg-surface-card text-ink-muted hover:text-ink'
                    )}
                  >
                    <IconFlag size={12} filled={flaggedQuestions.length > 0} />
                    {flaggedQuestions.length > 0 ? (
                      <span className="tabular-nums">{flaggedQuestions.length}</span>
                    ) : null}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-80 space-y-2 p-3 text-start">
                  <div className="flex items-center justify-between border-b border-hairline pb-2 text-xs font-bold text-ink">
                    <span>
                      {t('organize.flaggedAlertsTitle', { count: flaggedQuestions.length })}
                    </span>
                  </div>
                  {flaggedQuestions.length === 0 ? (
                    <p className="py-3 text-center text-xs text-ink-muted">
                      {t('organize.flaggedAlertsEmpty')}
                    </p>
                  ) : (
                    <div className="max-h-64 space-y-1.5 overflow-y-auto pe-1">
                      {flaggedQuestions.map((q) => {
                        const sub = subjects.find((s) => s.id === q.subject_id);
                        const ch = (chaptersBySubject[q.subject_id] ?? []).find(
                          (c) => c.id === q.chapter_id
                        );
                        return (
                          <PopoverClose key={q.id} asChild>
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedSubjects((prev) => ({
                                  ...prev,
                                  [q.subject_id]: true,
                                }));
                                handleSelectChapterNode(q.subject_id, q.chapter_id, 'bank');
                              }}
                              className="flex w-full cursor-pointer flex-col gap-0.5 rounded-[9px] border border-danger/25 bg-surface-subtle/80 p-2 text-start transition-colors hover:border-danger/60 hover:bg-danger/8"
                            >
                              <span className="line-clamp-2 text-xs font-medium text-ink">
                                <BidiText>{q.prompt}</BidiText>
                              </span>
                              <span className="truncate text-[10px] text-ink-muted">
                                {[sub?.name, ch?.name].filter(Boolean).join(' · ')}
                              </span>
                            </button>
                          </PopoverClose>
                        );
                      })}
                    </div>
                  )}
                </PopoverContent>
              </PopoverRoot>

              <Badge tone="neutral" className="tabular-nums">
                {subjects.length}
              </Badge>
            </div>
          </div>

          <div className="relative">
            <IconSearch
              size={14}
              className="pointer-events-none absolute top-1/2 start-2.5 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="text"
              value={treeQuery}
              onChange={(e) => setTreeQuery(e.target.value)}
              placeholder={t('organize.explorer.searchPlaceholder')}
              aria-label={t('organize.explorer.searchAria')}
              className="h-8 w-full rounded-[8px] border border-control bg-surface-card ps-8 pe-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="sd-scroll-quiet min-h-0 flex-1 space-y-1 overflow-y-auto p-2.5">
          <DndContext
            sensors={dndSensors}
            onDragStart={handleTreeDragStart}
            onDragEnd={(event) => void handleTreeDragEnd(event)}
          >
            {filteredTree.length === 0 ? (
              <p className="py-6 text-center text-xs text-ink-muted">
                {t('organize.explorer.noMatches')}
              </p>
            ) : (
              filteredTree.map(({ subject, chapters }) => {
                const subOpen = Boolean(expandedSubjects[subject.id]) || Boolean(normalizedQuery);
                const isSubSelected = selectedSubjectId === subject.id && !selectedChapterId;

                return (
                  <ExplorerDroppableSubject key={subject.id} subject={subject}>
                    <div
                      className={cn(
                        'flex items-center gap-1 rounded-[9px] pe-1 transition-colors',
                        isSubSelected
                          ? 'bg-accent/14 text-ink'
                          : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSubjects((prev) => ({
                            ...prev,
                            [subject.id]: !subOpen,
                          }))
                        }
                        aria-expanded={subOpen}
                        className="flex h-8 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[7px] text-ink-muted hover:text-ink"
                      >
                        <IconCaretDown
                          size={12}
                          className={cn(
                            'transition-transform duration-150',
                            !subOpen && 'rotate-90 rtl:-rotate-90'
                          )}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectSubjectNode(subject.id)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1.5 text-start text-xs font-semibold"
                      >
                        <span
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px]"
                          style={{
                            backgroundColor: `${subject.color}1F`,
                            color: subject.color,
                          }}
                        >
                          <SubjectGlyph icon={subject.icon} subjectId={subject.id} size={12} />
                        </span>
                        <BidiText as="span" className="min-w-0 flex-1 truncate text-ink">
                          {subject.name}
                        </BidiText>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted">
                          {chapters.length}
                        </span>
                      </button>
                    </div>

                    {subOpen ? (
                      <ul className="ms-3.5 space-y-0.5 border-s border-hairline ps-2">
                        {chapters.map((ch) => {
                          const isChSelected = selectedChapterId === ch.id;
                          const chExpanded = Boolean(expandedChapters[ch.id]);
                          const chTopics =
                            loadedChapter?.id === ch.id
                              ? loadedChapter.topics
                              : topicsByChapter[ch.id] ?? [];

                          return (
                            <ExplorerDraggableChapter
                              key={ch.id}
                              chapter={ch}
                              subjectId={subject.id}
                              isSelected={isChSelected && !selectedTopicId}
                              expanded={chExpanded}
                              onToggleExpand={() => {
                                const nextOpen = !chExpanded;
                                setExpandedChapters((prev) => ({
                                  ...prev,
                                  [ch.id]: nextOpen,
                                }));
                                if (nextOpen) {
                                  ensureChapterTopicsLoaded(ch.id);
                                }
                              }}
                              onSelect={() => {
                                handleSelectChapterNode(subject.id, ch.id);
                                ensureChapterTopicsLoaded(ch.id);
                              }}
                            >
                              {chExpanded ? (
                                <ul className="ms-3 space-y-0.5 border-s border-hairline/80 ps-2 pt-0.5">
                                  <li>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleSelectChapterNode(subject.id, ch.id, 'study_guide');
                                      }}
                                      className={cn(
                                        'flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-[7px] px-2 py-1 text-start text-[11px] transition-colors',
                                        isChSelected && editorTab === 'study_guide'
                                          ? 'bg-accent/12 font-semibold text-accent'
                                          : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
                                      )}
                                    >
                                      <span className="flex items-center gap-1.5 truncate">
                                        <IconBook size={12} />
                                        <span>{t('organize.explorer.tabStudyGuide')}</span>
                                      </span>
                                      {isChSelected ? (
                                        <span className="font-mono tabular-nums">
                                          {studyGuideCount}
                                        </span>
                                      ) : null}
                                    </button>
                                  </li>
                                  {chTopics.map((tp) => {
                                    const isTpSelected =
                                      isChSelected &&
                                      selectedTopicId === tp.id &&
                                      editorTab === 'sdtf_source';
                                    return (
                                      <li key={tp.id}>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleSelectTopicNode(subject.id, ch.id, tp.id)
                                          }
                                          className={cn(
                                            'flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-[7px] px-2 py-1 text-start text-[11px] transition-colors',
                                            isTpSelected
                                              ? 'bg-accent/12 font-semibold text-accent'
                                              : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                                          )}
                                        >
                                          <span className="flex min-w-0 flex-1 items-center gap-1.5">
                                            <IconFileCode size={11} className="shrink-0 opacity-75" />
                                            <BidiText as="span" className="truncate">
                                              {tp.title}
                                            </BidiText>
                                          </span>
                                          <span className="shrink-0 font-mono tabular-nums text-ink-muted">
                                            {tp.mastery?.total ?? 0}
                                          </span>
                                        </button>
                                      </li>
                                    );
                                  })}
                                </ul>
                              ) : null}
                            </ExplorerDraggableChapter>
                          );
                        })}
                      </ul>
                    ) : null}
                  </ExplorerDroppableSubject>
                );
              })
            )}

            <DragOverlay>
              {draggingChapter ? (
                <div className="flex items-center gap-1.5 rounded-[8px] border border-accent bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-ink shadow-lg">
                  <IconFolder size={13} className="text-accent" />
                  <span className="max-w-[180px] truncate">{draggingChapter.name}</span>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>

        {/* Docked Collapsible Syntax Errors Bar (bottom of File Tree, collapsed by default) */}
        {selectedChapterId && editorTab === 'sdtf_source' ? (
          <div
            data-testid="tree-syntax-errors"
            className={cn(
              'shrink-0 border-t border-hairline px-2.5 py-1.5',
              syntaxErrors.length > 0 ? 'bg-danger/6' : 'bg-surface-card/55'
            )}
          >
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                aria-expanded={treeErrorsOpen}
                onClick={() => setTreeErrorsOpen((prev) => !prev)}
                className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-[7px] px-1 py-0.5 text-start transition-colors hover:bg-surface-subtle/70"
              >
                <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-ink">
                  {syntaxErrors.length > 0 ? (
                    <IconErrorCircle size={13} className="shrink-0 text-danger" />
                  ) : (
                    <IconCheckCircle size={13} className="shrink-0 text-success" />
                  )}
                  <span className="truncate">{t('organize.explorer.syntaxErrorsTitle')}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <Badge
                    tone={syntaxErrors.length > 0 ? 'danger' : 'success'}
                    className="tabular-nums text-[11px]"
                  >
                    {syntaxErrors.length}
                  </Badge>
                  <IconCaretDown
                    size={12}
                    className={cn(
                      'text-ink-muted transition-transform',
                      treeErrorsOpen ? 'rotate-180' : ''
                    )}
                  />
                </span>
              </button>

              {syntaxErrors.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleCopyTreeErrors()}
                  title={t('studio.splitEditor.copyErrorsBtn')}
                  aria-label={t('studio.splitEditor.copyErrorsBtn')}
                  className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-[7px] border border-hairline bg-surface-card px-1.5 text-[10px] font-medium text-ink-secondary transition-colors hover:border-accent/40 hover:text-ink"
                >
                  {copiedTreeErrors ? (
                    <IconCheck size={11} className="text-success" />
                  ) : (
                    <IconCopy size={11} />
                  )}
                  <span>
                    {copiedTreeErrors
                      ? t('studio.splitEditor.copiedErrorsBtn')
                      : t('studio.splitEditor.copyErrorsBtn')}
                  </span>
                </button>
              ) : null}
            </div>

            {treeErrorsOpen ? (
              syntaxErrors.length > 0 ? (
                <div className="sd-scroll-quiet mt-2 max-h-44 space-y-1.5 overflow-y-auto pe-0.5">
                  {syntaxErrors.map((err, idx) => (
                    <button
                      key={`tree-err-${err.code}-${err.line}-${idx}`}
                      type="button"
                      onClick={() => jumpToLineRef.current(err.line)}
                      className="flex w-full cursor-pointer items-start gap-2 rounded-[8px] border border-danger/30 bg-surface-card/90 p-2 text-start text-xs transition-colors hover:border-danger/60 hover:bg-danger/10"
                    >
                      <IconErrorCircle size={13} className="mt-0.5 shrink-0 text-danger" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-1.5 font-mono text-[11px] text-danger">
                          <span className="truncate">{err.code}</span>
                          <span className="shrink-0">
                            {t('common.lineNumber', { line: err.line })}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-ink-secondary">
                          {formatSdtfDiagnostic(err, t)}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-1.5 px-1 text-[11px] text-ink-muted">
                  {t('organize.explorer.noSyntaxErrors')}
                </p>
              )
            ) : null}
          </div>
        ) : null}
      </aside>

      {/* Main Edge-to-Edge IDE Editor Workspace */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {selectedChapterId ? (
          loadingChapter || !loadedChapter ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-ink-muted">
              {t('organize.explorer.loadingChapter')}
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Single Compact Chapter Header + Inline Sub-Tabs */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface-card/75 px-3.5 py-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2 text-start">
                  <h2 className="truncate text-sm font-bold text-ink">
                    <BidiText>{loadedChapter.name}</BidiText>
                  </h2>
                  <Badge tone="neutral" className="tabular-nums">
                    {t('common.questionsCount', { count: loadedChapter.mastery.total })}
                  </Badge>
                  {selectedTopicId ? (
                    <Badge tone="accent" className="max-w-[200px] truncate">
                      {loadedChapter.topics.find((tp) => tp.id === selectedTopicId)?.title}
                    </Badge>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={<IconEdit size={13} />}
                    onClick={() => setEditingChapter(loadedChapter)}
                    className="h-7 px-2 text-xs"
                  >
                    {t('organize.explorer.editChapterBtn')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    trailingIcon={<IconArrowRight size={13} className="rtl:-scale-x-100" />}
                    onClick={() =>
                      navigate({
                        view: 'chapter',
                        subjectId: loadedChapter.subject_id,
                        chapterId: loadedChapter.id,
                      })
                    }
                    className="h-7 px-2.5 text-xs"
                  >
                    {t('organize.explorer.openStudyView')}
                  </Button>
                </div>
              </div>

              {/* Slim Sub-Tabs Bar */}
              <div className="shrink-0 bg-canvas px-3.5 pt-1">
                <Tabs
                  ariaLabel={loadedChapter.name}
                  value={editorTab}
                  onChange={setEditorTab}
                  items={[
                    { id: 'sdtf_source', label: t('organize.explorer.tabSource') },
                    {
                      id: 'bank',
                      label: `${t('organize.explorer.tabBank')} (${loadedChapter.mastery.total})`,
                    },
                    {
                      id: 'study_guide',
                      label: `${t('organize.explorer.tabStudyGuide')} (${studyGuideCount})`,
                    },
                    {
                      id: 'glossary',
                      label: `${t('organize.explorer.tabGlossary')} (${loadedChapter.glossary_count})`,
                    },
                  ]}
                />
              </div>

              {/* Editor Body — Locked Full-Height for SDTF Source, Inner-Scrolling for Bank/Guide/Glossary */}
              {editorTab === 'sdtf_source' ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-3">
                  <SdtfSourceEditor
                    key={`${loadedChapter.id}:${selectedTopicId ?? 'all'}`}
                    chapter={loadedChapter}
                    initialTopicId={selectedTopicId}
                    fillHeight
                    externalErrorsSlot
                    onSyntaxErrorsChange={handleSyntaxErrorsChange}
                  />
                </div>
              ) : (
                <div className="sd-scroll-quiet min-h-0 flex-1 overflow-y-auto p-4">
                  {editorTab === 'bank' ? (
                    <QuestionBankExplorer
                      chapter={loadedChapter}
                      onMutated={() => void loadChapterDetail(loadedChapter.id)}
                    />
                  ) : null}

                  {editorTab === 'study_guide' ? (
                    <ChapterStudyGuideTab
                      chapter={loadedChapter}
                      onOpenStudio={() =>
                        navigate({
                          view: 'studio',
                          subjectId: loadedChapter.subject_id,
                          chapterId: loadedChapter.id,
                        })
                      }
                    />
                  ) : null}

                  {editorTab === 'glossary' ? (
                    <ChapterGlossaryTab chapter={loadedChapter} />
                  ) : null}
                </div>
              )}
            </div>
          )
        ) : activeSubject ? (
          <div className="sd-scroll-quiet min-h-0 flex-1 overflow-y-auto p-5">
            <DoubleBezelPlate padding="lg">
            <div className="space-y-5 text-start">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]"
                    style={{
                      backgroundColor: `${activeSubject.color}1E`,
                      color: activeSubject.color,
                    }}
                  >
                    <SubjectGlyph
                      icon={activeSubject.icon}
                      subjectId={activeSubject.id}
                      size={22}
                    />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-ink">
                      <BidiText>{activeSubject.name}</BidiText>
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {activeSubject.code ? `${activeSubject.code} · ` : ''}
                      {t('common.chaptersCount', { count: activeSubject.chapter_count })} ·{' '}
                      {t('common.questionsCount', { count: activeSubject.question_count })}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<IconEdit size={14} />}
                    onClick={() => setEditingSubject(activeSubject)}
                  >
                    {t('organize.explorer.editSubjectBtn')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<IconPlus size={14} />}
                    onClick={() =>
                      navigate({ view: 'studio', subjectId: activeSubject.id })
                    }
                  >
                    {t('organize.explorer.addChapterBtn')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    trailingIcon={<IconArrowRight size={14} className="rtl:-scale-x-100" />}
                    onClick={() =>
                      navigate({ view: 'subject', subjectId: activeSubject.id })
                    }
                  >
                    {t('organize.explorer.openStudyView')}
                  </Button>
                </div>
              </div>

              <div className="space-y-2 border-t border-hairline pt-4">
                <h3 className="text-xs font-semibold text-ink-muted">
                  {t('organize.explorer.subjectChaptersList', {
                    count: (chaptersBySubject[activeSubject.id] ?? []).length,
                  })}
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(chaptersBySubject[activeSubject.id] ?? []).map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => handleSelectChapterNode(activeSubject.id, ch.id)}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-hairline bg-surface-subtle/60 px-3.5 py-2.5 text-start text-sm transition-colors hover:border-accent/50 hover:bg-surface-subtle"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <IconFolder size={15} className="shrink-0 text-accent" />
                        <BidiText as="span" className="truncate font-medium text-ink">
                          {ch.name}
                        </BidiText>
                      </span>
                      <Badge tone="neutral" className="shrink-0 tabular-nums">
                        {t('common.questionsCount', { count: ch.mastery?.total ?? 0 })}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </DoubleBezelPlate>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState
              icon={<IconFolder size={24} />}
              title={t('organize.explorer.selectPromptTitle')}
              description={t('organize.explorer.selectPromptDesc')}
            />
          </div>
        )}
      </div>

      {/* Inline Metadata Editors */}
      <SubjectEditorDialog
        open={editingSubject !== null}
        onOpenChange={(open) => {
          if (!open) setEditingSubject(null);
        }}
        subject={editingSubject}
        onSaved={() => void refreshCatalog()}
      />

      <ChapterEditorDialog
        open={editingChapter !== null}
        onOpenChange={(open) => {
          if (!open) setEditingChapter(null);
        }}
        chapter={editingChapter}
      />
    </div>
  );
}

function ExplorerDroppableSubject({
  subject,
  children,
}: {
  subject: Subject;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `exp-sub:${subject.id}`,
    data: { subject },
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'space-y-0.5 rounded-[10px] transition-colors',
        isOver && 'bg-accent/12 ring-2 ring-accent/55'
      )}
    >
      {children}
    </div>
  );
}

function ExplorerDraggableChapter({
  chapter,
  subjectId,
  isSelected,
  expanded,
  onToggleExpand,
  onSelect,
  children,
}: {
  chapter: ChapterWithStats;
  subjectId: string;
  isSelected: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onSelect: () => void;
  children?: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `exp-ch:${chapter.id}`,
    data: { chapter, sourceSubjectId: subjectId },
  });

  return (
    <li ref={setNodeRef} className={cn('space-y-0.5', isDragging && 'opacity-40')}>
      <div
        className={cn(
          'group flex items-center gap-0.5 rounded-[8px] pe-1 transition-colors',
          isSelected
            ? 'bg-accent/14 font-semibold text-ink'
            : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
        )}
      >
        <button
          type="button"
          {...listeners}
          {...attributes}
          aria-label={chapter.name}
          className="flex h-7 w-4 shrink-0 cursor-grab items-center justify-center rounded text-ink-muted opacity-40 transition-opacity hover:text-ink active:cursor-grabbing group-hover:opacity-100"
        >
          <IconDragHandle size={11} />
        </button>
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="flex h-7 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-ink-muted hover:text-ink"
        >
          <IconCaretDown
            size={11}
            className={cn('transition-transform duration-150', !expanded && 'rotate-90 rtl:-rotate-90')}
          />
        </button>
        <button
          type="button"
          onClick={onSelect}
          className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 py-1.5 text-start text-xs"
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <IconFolder size={13} className={isSelected ? 'text-accent' : 'text-ink-muted'} />
            <BidiText as="span" className="min-w-0 flex-1 truncate">
              {chapter.name}
            </BidiText>
          </span>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted">
            {chapter.mastery?.total ?? 0}
          </span>
        </button>
      </div>
      {children}
    </li>
  );
}
