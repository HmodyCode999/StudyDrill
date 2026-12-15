import { useEffect, useMemo, useState } from 'react';
import {
  Button,
  DialogContent,
  DialogRoot,
  IconCheckCircle,
  IconSave,
  IconWarning,
} from '@/components/primitives';
import { AiBridgeBar, QuickQuestionForm, SdtfSplitStudio } from '@/components/studio';
import { formatErrorWithI18n, formatSdtfDiagnostic, useI18n } from '@/engine/i18n';
import { parseImport } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import { catalogService, studioService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { PromptMode, SdtfSyncResult, TopicWithDetails } from '@/types';
import {
  StudioContextPanel,
  type StudioScope,
  type StudioTab,
} from './StudioContextPanel';
import { ManualChapterForm, ManualSubjectForm } from './StudioManualForms';

export function ContentStudioView() {
  const { t } = useI18n();
  const route = useUIStore((s) => s.route);
  const navigate = useUIStore((s) => s.navigate);
  const pushToast = useUIStore((s) => s.pushToast);

  const subjects = useCatalogStore((s) => s.subjects);
  const chaptersBySubject = useCatalogStore((s) => s.chaptersBySubject);
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const loadSubjectDetail = useCatalogStore((s) => s.loadSubjectDetail);
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(route.subjectId ?? '');
  const [selectedChapterId, setSelectedChapterId] = useState<string>(route.chapterId ?? '');
  const [selectedTopicId, setSelectedTopicId] = useState<string>(route.topicId ?? '');
  const [chapterTopics, setChapterTopics] = useState<TopicWithDetails[]>([]);
  const [existingHashMap, setExistingHashMap] = useState<Map<string, Set<string>>>(new Map());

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

  const insertTemplate = () => {
    if (scope === 'library') setSourceText(t('studio.templates.newSubject'));
    else if (scope === 'subject') setSourceText(t('studio.templates.newChapter'));
    else setSourceText(t('studio.templates.addContent'));
  };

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

  const handleImportSdtf = async () => {
    if (!sourceText.trim()) {
      pushToast({ tone: 'warning', title: t('studio.view.emptyInputWarning') });
      return;
    }
    if (liveParsed.errors.length > 0) {
      pushToast({ tone: 'danger', title: t('studio.view.fixLiveErrors') });
      return;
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
          return;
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
      return;
    }

    setSaving(true);
    try {
      const result = await studioService.importSdtfBundle(
        sourceText,
        selectedSubjectId || null,
        selectedChapterId || null,
        selectedTopicId || null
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
        return;
      }

      await refreshCatalog();
      if (selectedSubjectId) await loadSubjectDetail(selectedSubjectId);
      if (selectedChapterId) await loadChapterDetail(selectedChapterId);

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

      setSourceText('');
      if (result.created_chapters[0]) {
        const targetSub = result.created_subjects[0] ?? selectedSubjectId;
        navigate({
          view: 'chapter',
          subjectId: targetSub || null,
          chapterId: result.created_chapters[0],
        });
      } else if (result.created_subjects[0]) {
        navigate({ view: 'subject', subjectId: result.created_subjects[0] });
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.view.saveError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setSaving(false);
    }
  };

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

  const handleCreateSubjectManual = async (payload: {
    name: string;
    name_en: string;
    code: string;
    description: string;
    color: string;
    exam_date: string | null;
  }): Promise<boolean> => {
    setSaving(true);
    try {
      const created = await catalogService.createSubject(payload);
      await refreshCatalog();
      pushToast({
        tone: 'success',
        title: t('studio.view.subjectCreatedTitle', { name: created.name }),
        description: t('studio.view.subjectCreatedDesc'),
      });
      navigate({ view: 'subject', subjectId: created.id });
      return true;
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.view.subjectCreateError'),
        description: formatErrorWithI18n(err, t),
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleCreateChapterManual = async (payload: {
    name: string;
    name_en: string;
    num: number;
    description: string;
  }): Promise<boolean> => {
    if (!selectedSubjectId) return false;
    setSaving(true);
    try {
      const created = await catalogService.createChapter({
        subject_id: selectedSubjectId,
        ...payload,
      });
      await refreshCatalog();
      await loadSubjectDetail(selectedSubjectId);
      pushToast({
        tone: 'success',
        title: t('studio.view.chapterCreatedTitle', { name: created.name }),
      });
      navigate({
        view: 'chapter',
        subjectId: selectedSubjectId,
        chapterId: created.id,
      });
      return true;
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.view.chapterCreateError'),
        description: formatErrorWithI18n(err, t),
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const isSplitMode = activeTab === 'sdtf' || activeTab === 'replace';

  return (
    <div
      className={cn(
        'w-full',
        isSplitMode
          ? 'flex h-full min-h-0 flex-col gap-2.5 overflow-hidden px-3.5 py-2.5 sm:px-5'
          : 'mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-6 lg:px-8'
      )}
    >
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
        onInsertTemplate={insertTemplate}
      />

      {/* Smart AI.md Bridge Bar — shown when in SDTF authoring/sync mode */}
      {isSplitMode ? (
        <AiBridgeBar
          compact
          mode={promptMode}
          subjectId={selectedSubjectId || null}
          chapterId={selectedChapterId || null}
          topicId={selectedTopicId || null}
          contextLabel={contextLabel}
        />
      ) : null}

      {/* Main Adaptive Workspace Body */}
      {isSplitMode ? (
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
                    <IconCheckCircle size={14} />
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
                size="md"
                leadingIcon={<IconSave size={15} />}
                disabled={saving || !sourceText.trim() || liveParsed.errors.length > 0}
                onClick={() => void handleImportSdtf()}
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
      ) : null}

      {scope === 'library' && activeTab === 'manual' ? (
        <ManualSubjectForm saving={saving} onSubmit={handleCreateSubjectManual} />
      ) : null}

      {scope === 'subject' && activeTab === 'manual' ? (
        <ManualChapterForm
          subjectName={activeSubject?.name ?? ''}
          defaultNum={subjectChapters.length + 1}
          saving={saving}
          onSubmit={handleCreateChapterManual}
        />
      ) : null}

      {scope === 'chapter' &&
      activeTab === 'quick_question' &&
      selectedSubjectId &&
      selectedChapterId ? (
        <QuickQuestionForm
          subjectId={selectedSubjectId}
          chapterId={selectedChapterId}
          topics={chapterTopics}
          defaultTopicId={selectedTopicId || null}
        />
      ) : null}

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
