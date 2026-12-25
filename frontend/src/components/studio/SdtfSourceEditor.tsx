import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiBridgeBar } from '@/components/studio/AiBridgeBar';
import { SdtfSplitStudio } from '@/components/studio/SdtfSplitStudio';
import {
  Badge,
  Button,
  DialogContent,
  DialogRoot,
  IconCheckCircle,
  IconDownload,
  IconSave,
  IconSliders,
  IconUndo,
  IconWarning,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, formatSdtfDiagnostic, useI18n } from '@/engine/i18n';
import { parseImport } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import { studioService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { ChapterDetail, SdtfDiagnostic, SdtfSyncResult } from '@/types';

const ID_TAG_LINE_RE = /^\s*\[@id\s*:\s*([^\]]+?)\s*\]\s*$/gim;

function extractIdTags(text: string): Set<string> {
  const ids = new Set<string>();
  ID_TAG_LINE_RE.lastIndex = 0;
  let match = ID_TAG_LINE_RE.exec(text);
  while (match !== null) {
    const id = (match[1] ?? '').trim();
    if (id) ids.add(id);
    match = ID_TAG_LINE_RE.exec(text);
  }
  return ids;
}

export interface SdtfSourceEditorProps {
  chapter: ChapterDetail;
  initialTopicId?: string | null;
  fillHeight?: boolean;
  externalErrorsSlot?: boolean;
  onSyntaxErrorsChange?: (
    errors: SdtfDiagnostic[],
    jumpToLine: (line: number) => void
  ) => void;
}

export function SdtfSourceEditor({
  chapter,
  initialTopicId = null,
  fillHeight = false,
  externalErrorsSlot = false,
  onSyntaxErrorsChange,
}: SdtfSourceEditorProps) {
  const { t } = useI18n();
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);
  const setUnsavedGuard = useUIStore((s) => s.setUnsavedGuard);
  const pushToast = useUIStore((s) => s.pushToast);

  const [selectedTopicId, setSelectedTopicId] = useState<string>(initialTopicId ?? '');
  const [includeIds, setIncludeIds] = useState(true);
  const [includePrimers, setIncludePrimers] = useState(true);
  const [includeGlossary, setIncludeGlossary] = useState(true);
  const [deleteMissing, setDeleteMissing] = useState(false);

  const [originalText, setOriginalText] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved' | 'needs_confirm'>(
    'idle'
  );
  const autoSaveTimerRef = useRef<number | null>(null);
  const latestSourceRef = useRef('');

  const [previewResult, setPreviewResult] = useState<SdtfSyncResult | null>(null);
  const [dialogDeleteMissing, setDialogDeleteMissing] = useState(false);
  const [resetQuestionIds, setResetQuestionIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSelectedTopicId(initialTopicId ?? '');
  }, [initialTopicId, chapter.id]);

  const loadSerializedSource = useCallback(async () => {
    setLoading(true);
    try {
      const scopeType = selectedTopicId ? 'topic' : 'chapter';
      const scopeId = selectedTopicId || chapter.id;
      const exported = await studioService.exportSdtf(
        scopeType,
        scopeId,
        includeIds,
        true,
        includePrimers,
        includeGlossary
      );
      setOriginalText(exported.text);
      setSourceText(exported.text);
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.sourceEditor.loadError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setLoading(false);
    }
  }, [
    chapter.id,
    selectedTopicId,
    includeIds,
    includePrimers,
    includeGlossary,
    pushToast,
    t,
  ]);

  useEffect(() => {
    void loadSerializedSource();
  }, [loadSerializedSource]);

  const isDirty = sourceText !== originalText;
  const originalParsed = useMemo(() => parseImport(originalText), [originalText]);
  const liveParsed = useMemo(() => parseImport(sourceText), [sourceText]);
  const originalIds = useMemo(() => extractIdTags(originalText), [originalText]);
  const originalQuestionSignatureById = useMemo(() => {
    const map = new Map<string, { answerHash: string; normHash: string; sig: string }>();
    for (const q of originalParsed.questions) {
      if (q.id) {
        map.set(q.id, {
          answerHash: q.answer_hash,
          normHash: q.norm_hash,
          sig: `${q.norm_hash}|${q.answer_hash}|${q.explanation}|${q.hint}|${q.ref}|${JSON.stringify(q.payload)}`,
        });
      }
    }
    return map;
  }, [originalParsed]);

  const omittedOriginalCount = useMemo(() => {
    if (originalIds.size === 0) return 0;
    const currentIds = extractIdTags(sourceText);
    let missing = 0;
    for (const id of originalIds) {
      if (!currentIds.has(id)) missing += 1;
    }
    return missing;
  }, [originalIds, sourceText]);

  const hasSyncManualChanges = useMemo(() => {
    if (!isDirty) return false;
    if (omittedOriginalCount > 0 || deleteMissing) return true;
    if (Math.abs(sourceText.length - originalText.length) > 1200) return true;
    let modifiedCount = 0;
    for (const q of liveParsed.questions) {
      if (!q.id) return true;
      const orig = originalQuestionSignatureById.get(q.id);
      if (!orig) return true;
      if (orig.answerHash !== q.answer_hash) return true;
      const currentSig = `${q.norm_hash}|${q.answer_hash}|${q.explanation}|${q.hint}|${q.ref}|${JSON.stringify(q.payload)}`;
      if (orig.sig !== currentSig) {
        modifiedCount += 1;
        if (modifiedCount >= 4) return true;
      }
    }
    return false;
  }, [
    deleteMissing,
    isDirty,
    liveParsed.questions,
    omittedOriginalCount,
    originalQuestionSignatureById,
    originalText.length,
    sourceText.length,
  ]);

  const needsManualConfirm =
    isDirty && (hasSyncManualChanges || autoSaveState === 'needs_confirm');

  useEffect(() => {
    latestSourceRef.current = sourceText;
  }, [sourceText]);

  // Safe debounced auto-save for internal database copies ONLY on pure in-place edits
  // (never silently appends pasted replacements or alters/deletes existing questions)
  useEffect(() => {
    if (!isDirty) {
      setAutoSaveState((prev) => (prev === 'needs_confirm' ? 'idle' : prev));
      return;
    }
    if (loading || syncing || previewResult !== null) {
      return;
    }
    if (liveParsed.errors.length > 0) {
      setAutoSaveState('idle');
      return;
    }
    if (hasSyncManualChanges) {
      // User added/removed/replaced questions or changed an answer key — require explicit Review & Save
      setAutoSaveState('needs_confirm');
      return;
    }

    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    const snapshotText = sourceText;
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      void (async () => {
        try {
          setAutoSaveState('saving');
          const preview = await studioService.previewSdtfSync(
            snapshotText,
            chapter.id,
            selectedTopicId || null,
            deleteMissing
          );
          if (latestSourceRef.current !== snapshotText) return;
          if (!preview.ok) {
            setAutoSaveState('idle');
            return;
          }
          const isPureInPlaceUpdate =
            (preview.updated_ids?.length ?? 0) > 0 &&
            (preview.created_ids?.length ?? 0) === 0 &&
            (preview.trashed_ids?.length ?? 0) === 0 &&
            (preview.answer_key_changed_ids?.length ?? 0) === 0;
          if (!isPureInPlaceUpdate) {
            // New questions, answer-key changes, or structural changes require explicit confirmation
            setAutoSaveState('needs_confirm');
            return;
          }
          const applied = await studioService.applySdtfSync(
            snapshotText,
            chapter.id,
            selectedTopicId || null,
            false,
            false,
            []
          );
          if (latestSourceRef.current !== snapshotText) return;
          if (applied.ok) {
            setOriginalText(snapshotText);
            setAutoSaveState('saved');
            void refreshCatalog();
            void loadChapterDetail(chapter.id);
          } else {
            setAutoSaveState('idle');
          }
        } catch {
          if (latestSourceRef.current === snapshotText) {
            setAutoSaveState('idle');
          }
        }
      })();
    }, 900);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [
    chapter.id,
    deleteMissing,
    hasSyncManualChanges,
    isDirty,
    liveParsed.errors.length,
    loadChapterDetail,
    loading,
    previewResult,
    refreshCatalog,
    selectedTopicId,
    sourceText,
    syncing,
  ]);

  // Warn before leaving if internal DB edits cannot auto-save yet (syntax errors or confirmation needed)
  useEffect(() => {
    if (!isDirty || autoSaveState === 'saving') {
      setUnsavedGuard(null);
      return;
    }
    if (autoSaveState === 'needs_confirm' || liveParsed.errors.length > 0) {
      setUnsavedGuard({
        id: `source:${chapter.id}`,
        title: t('studio.external.unsavedTitle'),
        description: t('studio.external.unsavedDescSource'),
        canSave: false,
        onSave: async () => false,
        onDiscard: () => setSourceText(originalText),
      });
    } else {
      setUnsavedGuard(null);
    }
    return () => {
      setUnsavedGuard(null);
    };
  }, [
    autoSaveState,
    chapter.id,
    isDirty,
    liveParsed.errors.length,
    originalText,
    setUnsavedGuard,
    t,
  ]);

  const selectedTopic = useMemo(
    () => chapter.topics.find((topic) => topic.id === selectedTopicId) ?? null,
    [chapter.topics, selectedTopicId]
  );

  const handleExportToFile = async () => {
    const filename = selectedTopic
      ? `${chapter.id}_${selectedTopic.slug}.sdtf`
      : `${chapter.id}_full.sdtf`;
    try {
      const saved = await studioService.saveTextFile(sourceText, filename, [
        'SDTF Package (*.sdtf;*.txt)',
        'All files (*.*)',
      ]);
      if (saved.saved) {
        pushToast({
          tone: 'success',
          title: t('studio.sourceEditor.savedFileTitle'),
          description: saved.path ?? filename,
        });
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.sourceEditor.saveFileError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  const handlePreviewSync = async (overrideDeleteMissing?: boolean) => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (liveParsed.errors.length > 0) {
      const firstErr = liveParsed.errors[0];
      pushToast({
        tone: 'danger',
        title: t('studio.sourceEditor.fixErrorsBeforeSync'),
        description: firstErr
          ? `${t('common.lineNumber', { line: firstErr.line })}: ${formatSdtfDiagnostic(firstErr, t)}`
          : undefined,
      });
      return;
    }

    const isFullReplacement =
      originalIds.size > 0 && omittedOriginalCount === originalIds.size;
    const effectiveDeleteMissing =
      overrideDeleteMissing !== undefined
        ? overrideDeleteMissing
        : deleteMissing || isFullReplacement;

    setDialogDeleteMissing(effectiveDeleteMissing);
    setSyncing(true);
    try {
      const preview = await studioService.previewSdtfSync(
        sourceText,
        chapter.id,
        selectedTopicId || null,
        effectiveDeleteMissing
      );
      if (!preview.ok) {
        const firstErr = preview.errors[0];
        pushToast({
          tone: 'danger',
          title: t('studio.sourceEditor.backendValidationFailed'),
          description: firstErr
            ? `${t('common.lineNumber', { line: firstErr.line })}: ${formatSdtfDiagnostic(firstErr, t)}`
            : undefined,
        });
        return;
      }
      setPreviewResult(preview);
      setResetQuestionIds(new Set());
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.sourceEditor.previewError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleApplySync = async () => {
    if (!previewResult) return;
    setSyncing(true);
    try {
      const applied = await studioService.applySdtfSync(
        sourceText,
        chapter.id,
        selectedTopicId || null,
        dialogDeleteMissing,
        false,
        Array.from(resetQuestionIds)
      );
      if (!applied.ok) {
        pushToast({
          tone: 'danger',
          title: t('studio.sourceEditor.applyError'),
          description: applied.errors[0]
            ? formatSdtfDiagnostic(applied.errors[0], t)
            : undefined,
        });
        return;
      }

      setPreviewResult(null);
      setAutoSaveState('idle');
      setUnsavedGuard(null);
      await refreshCatalog();
      await loadChapterDetail(chapter.id);
      await loadSerializedSource();

      pushToast({
        tone: 'success',
        title: t('studio.sourceEditor.syncSuccessTitle'),
        description: t('studio.sourceEditor.syncSuccessDesc', {
          updated: applied.updated_ids.length,
          created: applied.created_ids.length,
          reset: applied.progress_reset_ids.length,
        }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.sourceEditor.syncFailed'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      className={cn(
        fillHeight ? 'flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden' : 'space-y-4'
      )}
    >
      {/* Unified Single-Row Scope, AI Audit Dropdown & Export Controls */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[12px] border border-hairline bg-surface-card px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            id="sdtf-source-scope"
            size="sm"
            value={selectedTopicId}
            onChange={setSelectedTopicId}
            className="h-8 min-w-[200px] bg-surface-subtle"
            options={[
              {
                value: '',
                label: t('studio.sourceEditor.entireChapter', { count: chapter.mastery.total }),
              },
              ...chapter.topics.map((topic) => ({
                value: topic.id,
                label: t('studio.sourceEditor.topicScope', {
                  title: topic.title,
                  count: topic.mastery.total,
                }),
              })),
            ]}
          />

          <PopoverRoot>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<IconSliders size={14} />}
                className="h-8"
              >
                {t('studio.sourceEditor.optionsBtn')}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 space-y-2.5 p-3.5 text-start">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={includeIds}
                  onChange={(e) => setIncludeIds(e.target.checked)}
                  className="accent-accent"
                />
                <span className="font-mono">[@id]</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={includePrimers}
                  onChange={(e) => setIncludePrimers(e.target.checked)}
                  className="accent-accent"
                />
                <span>{t('studio.sourceEditor.primersCheck')}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={includeGlossary}
                  onChange={(e) => setIncludeGlossary(e.target.checked)}
                  className="accent-accent"
                />
                <span>{t('studio.sourceEditor.glossaryCheck')}</span>
              </label>
              <div className="border-t border-hairline pt-2">
                <label
                  className="flex cursor-pointer items-center gap-2 text-xs text-warning"
                  title={t('studio.sourceEditor.deleteMissingTitle')}
                >
                  <input
                    type="checkbox"
                    checked={deleteMissing}
                    onChange={(e) => setDeleteMissing(e.target.checked)}
                    className="accent-warning"
                  />
                  <span>{t('studio.sourceEditor.deleteMissingLabel')}</span>
                </label>
              </div>
            </PopoverContent>
          </PopoverRoot>

          <AiBridgeBar
            compact
            dropdownLabel={t('studio.sourceEditor.aiAuditBtn')}
            mode="audit_upgrade"
            subjectId={chapter.subject_id}
            chapterId={chapter.id}
            topicId={selectedTopicId || null}
            contextLabel={
              selectedTopic
                ? t('studio.sourceEditor.auditTopicContext', { title: selectedTopic.title })
                : t('studio.sourceEditor.auditChapterContext', { name: chapter.name })
            }
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {autoSaveState === 'saving' ? (
            <Badge tone="neutral" className="font-mono text-xs">
              {t('studio.sourceEditor.autoSavingBadge')}
            </Badge>
          ) : isDirty ? (
            <Badge tone="warning" className="font-mono text-xs">
              {t('studio.sourceEditor.dirtyBadge')}
            </Badge>
          ) : autoSaveState === 'saved' ? (
            <Badge tone="success" className="font-mono text-xs">
              {t('studio.sourceEditor.autoSavedBadge')}
            </Badge>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<IconUndo size={14} />}
            disabled={!isDirty || loading}
            onClick={() => setSourceText(originalText)}
            className="h-8"
          >
            {t('common.undo')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<IconDownload size={14} />}
            disabled={!sourceText.trim()}
            onClick={() => void handleExportToFile()}
            className="h-8"
          >
            {t('studio.sourceEditor.saveAsFile')}
          </Button>
        </div>
      </div>

      {/* Bidirectional Split-Pane Editor & Live Preview */}
      {loading ? (
        <div className="rounded-[14px] border border-hairline bg-surface-card py-16 text-center text-xs text-ink-muted">
          {t('studio.sourceEditor.loadingSource')}
        </div>
      ) : (
        <SdtfSplitStudio
          fillHeight={fillHeight}
          defaultViewMode="visual"
          autoSwitchToVisualOnPaste
          externalErrorsSlot={externalErrorsSlot}
          onSyntaxErrorsChange={onSyntaxErrorsChange}
          value={sourceText}
          onChange={setSourceText}
          editorLabel={t('studio.sourceEditor.editorTitle', {
            title: selectedTopic ? selectedTopic.title : chapter.name,
          })}
          footerActions={
            needsManualConfirm ? (
              <>
                <span className="text-xs text-ink-secondary">
                  {t('studio.sourceEditor.footerHintBefore')}{' '}
                  <code className="font-mono text-accent">a:/b:/c:/d:</code>{' '}
                  {t('studio.sourceEditor.footerHintMiddle')}{' '}
                  <code className="font-mono">[@id]</code>.
                </span>

                <Button
                  variant="primary"
                  size="sm"
                  leadingIcon={<IconSave size={15} />}
                  disabled={syncing || !isDirty || liveParsed.errors.length > 0}
                  onClick={() => void handlePreviewSync()}
                >
                  {syncing
                    ? t('studio.sourceEditor.checking')
                    : t('studio.sourceEditor.previewAndSave')}
                </Button>
              </>
            ) : undefined
          }
        />
      )}

      {/* Smart Sync Confirmation & Answer-Key Change Alert Dialog */}
      <DialogRoot
        open={previewResult !== null}
        onOpenChange={(next) => {
          if (!next) setPreviewResult(null);
        }}
      >
        <DialogContent
          title={t('studio.sourceEditor.confirmTitle')}
          description={t('studio.sourceEditor.confirmDesc')}
          size="lg"
        >
          {previewResult ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <MiniDiffTile
                  label={t('studio.sourceEditor.tileUpdated')}
                  value={previewResult.updated_ids.length}
                  tone="accent"
                />
                <MiniDiffTile
                  label={t('studio.sourceEditor.tileCreated')}
                  value={previewResult.created_ids.length}
                  tone="success"
                />
                <MiniDiffTile
                  label={t('studio.sourceEditor.tileUnchanged')}
                  value={previewResult.unchanged_ids.length}
                  tone="neutral"
                />
                <MiniDiffTile
                  label={t('studio.sourceEditor.tileTrashed')}
                  value={previewResult.trashed_ids.length}
                  tone="warning"
                />
              </div>

              <div className="flex flex-wrap gap-2 text-xs text-ink-muted">
                <Badge tone="neutral">
                  {t('studio.sourceEditor.topicsUpserted', {
                    count: previewResult.topics_upserted,
                  })}
                </Badge>
                <Badge tone="neutral">
                  {t('studio.sourceEditor.primersUpserted', {
                    count: previewResult.primers_upserted,
                  })}
                </Badge>
                <Badge tone="neutral">
                  {t('studio.sourceEditor.glossaryUpserted', {
                    count: previewResult.glossary_upserted,
                  })}
                </Badge>
              </div>

              {omittedOriginalCount > 0 ? (
                <div className="space-y-2 rounded-[12px] border border-warning/35 bg-warning/8 p-3 text-start">
                  <p className="text-xs font-semibold text-warning">
                    {t('studio.sourceEditor.replaceOmittedTitle', {
                      count: omittedOriginalCount,
                    })}
                  </p>
                  <label className="flex cursor-pointer items-start gap-2 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={dialogDeleteMissing}
                      disabled={syncing}
                      onChange={(e) => void handlePreviewSync(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-warning"
                    />
                    <span>{t('studio.sourceEditor.replaceOmittedToggle')}</span>
                  </label>
                  <p className="text-[11px] text-ink-muted">
                    {t('studio.sourceEditor.appendOmittedHint')}
                  </p>
                </div>
              ) : null}

              {previewResult.answer_key_changed_details.length > 0 ? (
                <div className="space-y-2.5 rounded-[14px] border border-warning/40 bg-warning/10 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-warning">
                      <IconWarning size={16} />
                      <span>
                        {t('studio.sourceEditor.answerKeyChangedTitle', {
                          count: previewResult.answer_key_changed_details.length,
                        })}
                      </span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        if (
                          resetQuestionIds.size ===
                          previewResult.answer_key_changed_details.length
                        ) {
                          setResetQuestionIds(new Set());
                        } else {
                          setResetQuestionIds(
                            new Set(previewResult.answer_key_changed_details.map((d) => d.id))
                          );
                        }
                      }}
                    >
                      {resetQuestionIds.size ===
                      previewResult.answer_key_changed_details.length
                        ? t('studio.sourceEditor.deselectAll')
                        : t('studio.sourceEditor.selectAllForReset')}
                    </Button>
                  </div>

                  <p className="text-xs text-ink-secondary">
                    {t('studio.sourceEditor.answerKeyChangedDesc')}
                  </p>

                  <div className="max-h-44 space-y-1.5 overflow-y-auto">
                    {previewResult.answer_key_changed_details.map((item) => {
                      const checked = resetQuestionIds.has(item.id);
                      return (
                        <label
                          key={item.id}
                          className={cn(
                            'flex cursor-pointer items-start gap-2.5 rounded-[10px] border p-2.5 text-xs transition-colors',
                            checked
                              ? 'border-warning/60 bg-surface-card'
                              : 'border-hairline bg-surface-card/70'
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setResetQuestionIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(item.id)) next.delete(item.id);
                                else next.add(item.id);
                                return next;
                              });
                            }}
                            className="mt-0.5 h-4 w-4 accent-warning"
                          />
                          <span className="min-w-0 flex-1 text-start">
                            <span className="block font-medium text-ink">{item.prompt}</span>
                            <span className="font-mono text-xs text-ink-muted">
                              @id:{item.id}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-[10px] border border-success/25 bg-success/10 p-3 text-xs text-success">
                  <IconCheckCircle size={16} />
                  <span>{t('studio.sourceEditor.noAnswerKeyChanged')}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
                <Button
                  variant="ghost"
                  onClick={() => setPreviewResult(null)}
                  disabled={syncing}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="primary"
                  leadingIcon={<IconSave size={15} />}
                  disabled={syncing}
                  onClick={() => void handleApplySync()}
                >
                  {syncing ? t('common.saving') : t('studio.sourceEditor.confirmSyncBtn')}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </DialogRoot>
    </div>
  );
}

function MiniDiffTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'accent' | 'success' | 'neutral' | 'warning';
}) {
  return (
    <div className="rounded-[10px] border border-hairline bg-surface-subtle/75 p-2.5 text-start">
      <div
        className={cn(
          'font-mono text-lg font-bold',
          tone === 'accent' && 'text-accent',
          tone === 'success' && 'text-success',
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
