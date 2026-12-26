import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  DialogContent,
  DialogRoot,
  IconCheckCircle,
  IconSave,
  IconWarning,
  Select,
} from '@/components/primitives';
import { AiBridgeBar, QuickQuestionForm, SdtfSplitStudio } from '@/components/studio';
import { formatErrorWithI18n, formatSdtfDiagnostic, useI18n } from '@/engine/i18n';
import { matchesShortcutKey } from '@/engine/platform';
import { parseImport } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import { catalogService, studioService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type {
  ChapterWithStats,
  PromptMode,
  SdtfSyncResult,
  SubjectWithStats,
  TopicWithDetails,
} from '@/types';
import {
  StudioContextPanel,
  type StudioScope,
  type StudioTab,
} from './StudioContextPanel';
import { StudioLibraryTree } from './StudioLibraryTree';

export function ContentStudioView() {
  const { t } = useI18n();
  const route = useUIStore((s) => s.route);
  const navigate = useUIStore((s) => s.navigate);
  const setUnsavedGuard = useUIStore((s) => s.setUnsavedGuard);
  const pushToast = useUIStore((s) => s.pushToast);

  const subjects = useCatalogStore((s) => s.subjects);
  const allChapters = useCatalogStore((s) => s.chapters);
  const chaptersBySubject = useCatalogStore((s) => s.chaptersBySubject);
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const loadSubjectDetail = useCatalogStore((s) => s.loadSubjectDetail);
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(route.subjectId ?? '');
  const [selectedChapterId, setSelectedChapterId] = useState<string>(route.chapterId ?? '');
  const [selectedTopicId, setSelectedTopicId] = useState<string>(route.topicId ?? '');
  const [chapterTopics, setChapterTopics] = useState<TopicWithDetails[]>([]);
  const [existingHashMap, setExistingHashMap] = useState<Map<string, Set<string>>>(new Map());

  const [treeOpen, setTreeOpen] = useState(false);
  const [quickQuestionOpen, setQuickQuestionOpen] = useState(false);
  const [quickChapterId, setQuickChapterId] = useState<string>('');
  const [quickTopics, setQuickTopics] = useState<TopicWithDetails[]>([]);

  const scope: StudioScope = selectedChapterId
    ? 'chapter'
    : selectedSubjectId
      ? 'subject'
      : 'library';

  const [activeTab, setActiveTab] = useState<StudioTab>('sdtf');
  const [sourceText, setSourceText] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Sync when navigating to studio from different contexts
  useEffect(() => {
    setSelectedSubjectId(route.subjectId ?? '');
    setSelectedChapterId(route.chapterId ?? '');
    setSelectedTopicId(route.topicId ?? '');
    setActiveTab('sdtf');
  }, [route.subjectId, route.chapterId, route.topicId]);

  // Load topics & existing question hashes whenever chapter changes
  useEffect(() => {
    if (!selectedChapterId) {
      setChapterTopics([]);
      setExistingHashMap(new Map());
      return;
    }
    let cancelled = false;
    Promise.all([
      catalogService.listTopics(selectedChapterId, 'active', true),
      catalogService.listQuestions({
        chapter_id: selectedChapterId,
        status: 'active',
        include_progress: false,
      }),
    ])
      .then(([topics, qs]) => {
        if (cancelled) return;
        setChapterTopics(topics);
        const map = new Map<string, Set<string>>();
        for (const q of qs) {
          const set = map.get(q.content_hash) ?? new Set<string>();
          set.add(q.id);
          map.set(q.content_hash, set);
        }
        setExistingHashMap(map);
      })
      .catch(() => {
        if (!cancelled) {
          setChapterTopics([]);
          setExistingHashMap(new Map());
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedChapterId]);

  // Load topics for Quick Question dialog when its chapter changes
  useEffect(() => {
    if (!quickQuestionOpen) return;
    const effectiveChId = selectedChapterId || quickChapterId || allChapters[0]?.id || '';
    if (effectiveChId && effectiveChId !== quickChapterId) {
      setQuickChapterId(effectiveChId);
    }
    if (!effectiveChId) {
      setQuickTopics([]);
      return;
    }
    if (effectiveChId === selectedChapterId && chapterTopics.length > 0) {
      setQuickTopics(chapterTopics);
      return;
    }
    let cancelled = false;
    void catalogService
      .listTopics(effectiveChId, 'active', false)
      .then((topics) => {
        if (!cancelled) setQuickTopics(topics);
      })
      .catch(() => {
        if (!cancelled) setQuickTopics([]);
      });
    return () => {
      cancelled = true;
    };
  }, [quickQuestionOpen, selectedChapterId, quickChapterId, allChapters, chapterTopics]);

  const [syncPreview, setSyncPreview] = useState<SdtfSyncResult | null>(null);
  const [resetIds, setResetIds] = useState<Set<string>>(new Set());

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) ?? null,
    [subjects, selectedSubjectId]
  );

  const subjectChapters = useMemo(
    () => (selectedSubjectId ? chaptersBySubject[selectedSubjectId] ?? [] : []),
    [chaptersBySubject, selectedSubjectId]
  );

  const activeChapter = useMemo(
    () => subjectChapters.find((c) => c.id === selectedChapterId) ?? null,
    [subjectChapters, selectedChapterId]
  );

  const activeTopic = useMemo(
    () => chapterTopics.find((topic) => topic.id === selectedTopicId) ?? null,
    [chapterTopics, selectedTopicId]
  );

  const liveParsed = useMemo(
    () => parseImport(sourceText, { existingHashes: existingHashMap }),
    [sourceText, existingHashMap]
  );

  const promptMode: PromptMode =
    scope === 'library'
      ? 'new_subject'
      : scope === 'subject'
        ? 'new_chapter'
        : 'add_content';

  const contextLabel =
    scope === 'library'
      ? t('studio.view.ctxLibrary')
      : scope === 'subject'
        ? t('studio.view.ctxSubject', {
            name: activeSubject?.name ?? selectedSubjectId,
          })
        : activeTopic
          ? t('studio.view.ctxChapterTopic', {
              chapter: activeChapter?.name ?? selectedChapterId,
              topic: activeTopic.title,
            })
          : t('studio.view.ctxChapter', {
              chapter: activeChapter?.name ?? selectedChapterId,
            });

  const handleLoadExistingForReplace = async () => {
    if (!selectedChapterId) return;
    try {
      const exported = selectedTopicId
        ? await studioService.exportSdtf('topic', selectedTopicId, true, true, true, true)
        : await studioService.exportSdtf('chapter', selectedChapterId, true, true, true, true);
      setSourceText(exported.text);
      pushToast({
        tone: 'info',
        title: t('studio.view.loadedExistingTitle'),
        description: t('studio.view.loadedExistingDesc', { lines: exported.line_count }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.view.loadExistingError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  const handleMoveChapter = async (
    chapter: ChapterWithStats,
    targetSubject: SubjectWithStats
  ) => {
    try {
      const res = await catalogService.moveChapter(chapter.id, targetSubject.id, true);
      if (res.moved) {
        await refreshCatalog();
        if (selectedChapterId === chapter.id) {
          setSelectedSubjectId(targetSubject.id);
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

  const handleImportSdtf = async (skipAutoNavigate = false): Promise<boolean> => {
    if (!sourceText.trim()) {
      pushToast({ tone: 'warning', title: t('studio.view.emptyInputWarning') });
      return false;
    }
    if (liveParsed.errors.length > 0) {
      pushToast({ tone: 'danger', title: t('studio.view.fixLiveErrors') });
      return false;
    }

    if (scope === 'chapter' && activeTab === 'replace' && selectedChapterId) {
      setSaving(true);
      try {
        const preview = await studioService.previewSdtfSync(
          sourceText,
          selectedChapterId,
          selectedTopicId || null,
          true
        );
        if (!preview.ok) {
          pushToast({
            tone: 'danger',
            title: t('studio.view.syncPrepError'),
            description: preview.errors[0]
              ? formatSdtfDiagnostic(preview.errors[0], t)
              : t('studio.view.syntaxErrorFallback'),
          });
          return false;
        }
        setSyncPreview(preview);
        setResetIds(new Set());
      } catch (err) {
        pushToast({
          tone: 'danger',
          title: t('studio.view.syncCheckError'),
          description: formatErrorWithI18n(err, t),
        });
      } finally {
        setSaving(false);
      }
      return false;
    }

    setSaving(true);
    try {
      const isNewSubjectPackage =
        scope === 'library' && liveParsed.subjects.length > 0;
      const result = await studioService.importSdtfBundle(
        sourceText,
        selectedSubjectId || null,
        selectedChapterId || null,
        selectedTopicId || null,
        isNewSubjectPackage ? { force_new_subject: true } : undefined
      );

      if (!result.ok) {
        const firstErr = result.errors[0];
        pushToast({
          tone: 'danger',
          title: t('studio.view.importValidationFailed'),
          description: firstErr
            ? `${t('common.lineNumber', { line: firstErr.line })}: ${formatSdtfDiagnostic(firstErr, t)}`
            : undefined,
        });
        return false;
      }

      const destChapterId =
        result.created_chapters[0] ?? result.resolved_chapter_id ?? (selectedChapterId || null);
      const destSubjectId =
        result.created_subjects[0] ?? result.resolved_subject_id ?? (selectedSubjectId || null);
      const createdCompleteMultiChapterSubject =
        Boolean(result.created_subjects[0]) && result.created_chapters.length > 1;

      await refreshCatalog();
      if (destSubjectId) await loadSubjectDetail(destSubjectId);
      if (destChapterId && !createdCompleteMultiChapterSubject) {
        await loadChapterDetail(destChapterId);
      }

      pushToast({
        tone: 'success',
        title: t('studio.view.importSuccessTitle'),
        description: t('studio.view.importSuccessDesc', {
          subjects: result.created_subjects.length,
          chapters: result.created_chapters.length,
          topics: result.created_topics.length,
          questions: result.created_questions.length,
        }),
      });

      setUnsavedGuard(null);
      setSourceText('');
      if (!skipAutoNavigate) {
        if (createdCompleteMultiChapterSubject && destSubjectId) {
          navigate({ view: 'subject', subjectId: destSubjectId });
        } else if (destChapterId) {
          navigate({
            view: 'chapter',
            subjectId: destSubjectId,
            chapterId: destChapterId,
          });
        } else if (destSubjectId) {
          navigate({ view: 'subject', subjectId: destSubjectId });
        }
      }
      return true;
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.view.saveError'),
        description: formatErrorWithI18n(err, t),
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleImportRef = useRef(handleImportSdtf);
  handleImportRef.current = handleImportSdtf;

  const hasUnsavedContent = sourceText.trim().length > 0;

  // Register global unsaved-changes guard for Quick Editor (manual save only)
  useEffect(() => {
    if (!hasUnsavedContent) {
      setUnsavedGuard(null);
      return;
    }
    setUnsavedGuard({
      id: 'studio:quick-editor',
      title: t('studio.external.unsavedTitle'),
      description: t('studio.external.unsavedDescQuick'),
      canSave: liveParsed.errors.length === 0 && activeTab !== 'replace',
      onSave: () => handleImportRef.current(true),
      onDiscard: () => setSourceText(''),
    });
    return () => {
      setUnsavedGuard(null);
    };
  }, [activeTab, hasUnsavedContent, liveParsed.errors.length, setUnsavedGuard, t]);

  // Ctrl+S manual save shortcut in Quick Editor (Arabic & English keyboard layouts)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        matchesShortcutKey(event, 'KeyS', 's')
      ) {
        if (!hasUnsavedContent) return;
        event.preventDefault();
        void handleImportRef.current(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasUnsavedContent]);

  const handleConfirmReplaceSync = async () => {
    if (!selectedChapterId || !syncPreview) return;
    setSaving(true);
    try {
      const applied = await studioService.applySdtfSync(
        sourceText,
        selectedChapterId,
        selectedTopicId || null,
        true,
        false,
        Array.from(resetIds)
      );
      if (!applied.ok) {
        pushToast({
          tone: 'danger',
          title: t('studio.view.applySyncError'),
          description: applied.errors[0]
            ? formatSdtfDiagnostic(applied.errors[0], t)
            : undefined,
        });
        return;
      }

      await refreshCatalog();
      await loadChapterDetail(selectedChapterId);
      setSyncPreview(null);
      pushToast({
        tone: 'success',
        title: t('studio.view.replaceSyncSuccessTitle'),
        description: t('studio.view.replaceSyncSuccessDesc', {
          created: applied.created_ids.length,
          updated: applied.updated_ids.length,
          preserved:
            applied.updated_ids.length +
            applied.unchanged_ids.length -
            applied.progress_reset_ids.length,
        }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.view.applySyncFailed'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setSaving(false);
    }
  };

  const resolvedQuickChapter = useMemo(() => {
    const cid = selectedChapterId || quickChapterId || allChapters[0]?.id || '';
    return allChapters.find((c) => c.id === cid) ?? null;
  }, [allChapters, quickChapterId, selectedChapterId]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2 overflow-hidden px-3.5 py-2 sm:px-5">
      <StudioContextPanel
        scope={scope}
        contextLabel={contextLabel}
        subjects={subjects}
        subjectChapters={subjectChapters}
        chapterTopics={chapterTopics}
        selectedSubjectId={selectedSubjectId}
        selectedChapterId={selectedChapterId}
        selectedTopicId={selectedTopicId}
        onSelectSubject={(nextSub) => {
          setSelectedSubjectId(nextSub);
          setSelectedChapterId('');
          setSelectedTopicId('');
          setActiveTab('sdtf');
        }}
        onSelectChapter={(nextCh) => {
          setSelectedChapterId(nextCh);
          setSelectedTopicId('');
          setActiveTab('sdtf');
        }}
        onSelectTopic={setSelectedTopicId}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onLoadExistingForReplace={() => void handleLoadExistingForReplace()}
        treeOpen={treeOpen}
        onToggleTree={() => setTreeOpen((prev) => !prev)}
        onOpenQuickQuestion={() => setQuickQuestionOpen(true)}
        aiControls={
          <AiBridgeBar
            compact
            mode={promptMode}
            subjectId={selectedSubjectId || null}
            chapterId={selectedChapterId || null}
            topicId={selectedTopicId || null}
            contextLabel={contextLabel}
          />
        }
      />

      {/* Main Studio Area: Optional Drag-and-Drop Library Tree + Full-Height Editor */}
      <div className="flex min-h-0 flex-1 gap-2.5 overflow-hidden">
        {treeOpen ? (
          <StudioLibraryTree
            subjects={subjects}
            chaptersBySubject={chaptersBySubject}
            selectedSubjectId={selectedSubjectId}
            selectedChapterId={selectedChapterId}
            onSelectRoot={() => {
              setSelectedSubjectId('');
              setSelectedChapterId('');
              setSelectedTopicId('');
              setActiveTab('sdtf');
            }}
            onSelectSubject={(subId) => {
              setSelectedSubjectId(subId);
              setSelectedChapterId('');
              setSelectedTopicId('');
              setActiveTab('sdtf');
            }}
            onSelectChapter={(subId, chId) => {
              setSelectedSubjectId(subId);
              setSelectedChapterId(chId);
              setSelectedTopicId('');
              setActiveTab('sdtf');
            }}
            onMoveChapter={handleMoveChapter}
          />
        ) : null}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <SdtfSplitStudio
            fillHeight
            value={sourceText}
            onChange={setSourceText}
            existingHashes={existingHashMap}
            editorLabel={
              activeTab === 'replace'
                ? t('studio.view.editorLabelReplace')
                : t('studio.view.editorLabelSplit')
            }
            placeholder={
              scope === 'library'
                ? t('studio.view.placeholderLibrary')
                : scope === 'subject'
                  ? t('studio.view.placeholderSubject')
                  : t('studio.view.placeholderChapter')
            }
            footerActions={
              <>
                <div className="text-xs text-ink-secondary">
                  {liveParsed.errors.length > 0 ? (
                    <span className="text-danger">
                      {t('studio.view.blockingErrors', { count: liveParsed.errors.length })}
                    </span>
                  ) : liveParsed.stats.total_questions > 0 ||
                    liveParsed.subjects.length > 0 ||
                    liveParsed.chapters.length > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-success">
                      <IconCheckCircle size={13} />
                      {t('studio.view.readyToSave', {
                        questions: liveParsed.stats.total_questions,
                        topics: liveParsed.stats.topics,
                      })}
                    </span>
                  ) : (
                    <span className="text-ink-muted">{t('studio.view.pasteHint')}</span>
                  )}
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  leadingIcon={<IconSave size={14} />}
                  disabled={saving || !sourceText.trim() || liveParsed.errors.length > 0}
                  onClick={() => void handleImportSdtf()}
                  className="h-7 px-3 text-xs"
                >
                  {saving
                    ? t('studio.view.executing')
                    : activeTab === 'replace'
                      ? t('studio.view.saveReplaceBtn')
                      : t('studio.view.saveToDbBtn')}
                </Button>
              </>
            }
          />
        </div>
      </div>

      {/* Quick Single Question Modal (triggered from Top Bar '+' icon) */}
      <DialogRoot open={quickQuestionOpen} onOpenChange={setQuickQuestionOpen}>
        <DialogContent
          title={t('studio.quickQuestion.title')}
          description={t('studio.quickQuestion.subtitle')}
          size="xl"
        >
          {resolvedQuickChapter ? (
            <div className="space-y-3">
              {!selectedChapterId && allChapters.length > 1 ? (
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink-secondary">
                    {t('studio.view.quickQuestionPickChapter')}
                  </label>
                  <Select
                    ariaLabel={t('studio.view.quickQuestionPickChapter')}
                    size="sm"
                    value={resolvedQuickChapter.id}
                    onChange={setQuickChapterId}
                    className="w-full"
                    options={allChapters.map((ch) => {
                      const parentSub = subjects.find((s) => s.id === ch.subject_id);
                      return {
                        value: ch.id,
                        label: parentSub ? `${parentSub.name} — ${ch.name}` : ch.name,
                      };
                    })}
                  />
                </div>
              ) : null}

              <QuickQuestionForm
                subjectId={resolvedQuickChapter.subject_id}
                chapterId={resolvedQuickChapter.id}
                topics={quickTopics}
                defaultTopicId={selectedChapterId ? selectedTopicId || null : null}
                embedded
                onCreated={() => {
                  setQuickQuestionOpen(false);
                }}
              />
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-ink-muted">
              {t('studio.view.quickQuestionNoChapters')}
            </p>
          )}
        </DialogContent>
      </DialogRoot>

      {/* Replace Smart Sync Confirmation Dialog */}
      <DialogRoot
        open={syncPreview !== null}
        onOpenChange={(next) => {
          if (!next) setSyncPreview(null);
        }}
      >
        <DialogContent
          title={t('studio.view.replaceDialogTitle')}
          description={t('studio.view.replaceDialogDesc')}
          size="lg"
        >
          {syncPreview ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <SyncStatTile
                  label={t('studio.sourceEditor.tileCreated')}
                  value={syncPreview.created_ids.length}
                  tone="success"
                />
                <SyncStatTile
                  label={t('studio.sourceEditor.tileUpdated')}
                  value={syncPreview.updated_ids.length}
                  tone="accent"
                />
                <SyncStatTile
                  label={t('studio.view.syncTileUnchanged')}
                  value={syncPreview.unchanged_ids.length}
                  tone="neutral"
                />
                <SyncStatTile
                  label={t('studio.sourceEditor.tileTrashed')}
                  value={syncPreview.trashed_ids.length}
                  tone="warning"
                />
              </div>

              {syncPreview.answer_key_changed_details.length > 0 ? (
                <div className="space-y-2 rounded-[14px] border border-warning/35 bg-warning/10 p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-warning">
                    <IconWarning size={16} />
                    <span>
                      {t('studio.view.replaceAnswerChanged', {
                        count: syncPreview.answer_key_changed_details.length,
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {t('studio.view.replaceAnswerChangedDesc')}
                  </p>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {syncPreview.answer_key_changed_details.map((item) => (
                      <label
                        key={item.id}
                        className="flex cursor-pointer items-start gap-2 rounded-[10px] bg-surface-card p-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={resetIds.has(item.id)}
                          onChange={() => {
                            setResetIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(item.id)) next.delete(item.id);
                              else next.add(item.id);
                              return next;
                            });
                          }}
                          className="mt-0.5 h-4 w-4 accent-warning"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-ink">
                            {item.prompt}
                          </span>
                          <span className="font-mono text-xs text-ink-muted">{item.id}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-[10px] border border-success/25 bg-success/10 p-3 text-xs text-success">
                  <IconCheckCircle size={16} />
                  <span>{t('studio.view.replaceNoAnswerChanged')}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
                <Button variant="ghost" onClick={() => setSyncPreview(null)} disabled={saving}>
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="primary"
                  leadingIcon={<IconSave size={15} />}
                  disabled={saving}
                  onClick={() => void handleConfirmReplaceSync()}
                >
                  {saving ? t('studio.view.syncing') : t('studio.sourceEditor.confirmSyncBtn')}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </DialogRoot>
    </div>
  );
}

function SyncStatTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'success' | 'accent' | 'neutral' | 'warning';
}) {
  return (
    <div className="rounded-[10px] border border-hairline bg-surface-subtle/70 p-2.5 text-start">
      <div
        className={cn(
          'font-mono text-lg font-bold',
          tone === 'success' && 'text-success',
          tone === 'accent' && 'text-accent',
          tone === 'warning' && 'text-warning',
          tone === 'neutral' && 'text-ink'
        )}
      >
        {value}
      </div>
      <div className="text-xs text-ink-muted">{label}</div>
    </div>
  );
}
