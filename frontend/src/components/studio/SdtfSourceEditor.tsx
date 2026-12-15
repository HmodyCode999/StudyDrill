import { useCallback, useEffect, useMemo, useState } from 'react';
import { AiBridgeBar } from '@/components/studio/AiBridgeBar';
import { SdtfSplitStudio } from '@/components/studio/SdtfSplitStudio';
import {
  Badge,
  Button,
  DialogContent,
  DialogRoot,
  IconCheckCircle,
  IconDownload,
  IconRefresh,
  IconSave,
  IconSliders,
  IconSparkle,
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

  const [previewResult, setPreviewResult] = useState<SdtfSyncResult | null>(null);
  const [resetQuestionIds, setResetQuestionIds] = useState<Set<string>>(new Set());
  const [showAiBar, setShowAiBar] = useState(false);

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
  const liveParsed = useMemo(() => parseImport(sourceText), [sourceText]);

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

  const handlePreviewSync = async () => {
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

    setSyncing(true);
    try {
      const preview = await studioService.previewSdtfSync(
        sourceText,
        chapter.id,
        selectedTopicId || null,
        deleteMissing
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
        deleteMissing,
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
      {/* Scope & Serialization Controls */}
      {fillHeight ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[12px] border border-hairline bg-surface-card px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              id="sdtf-source-scope"
              size="sm"
              value={selectedTopicId}
              onChange={setSelectedTopicId}
              className="h-8 min-w-[210px] bg-surface-subtle"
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

            <Button
              variant={showAiBar ? 'secondary' : 'ghost'}
              size="sm"
              leadingIcon={<IconSparkle size={14} className="text-accent" />}
              onClick={() => setShowAiBar((prev) => !prev)}
              className="h-8"
            >
              {t('studio.sourceEditor.aiAuditBtn')}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isDirty ? (
              <Badge tone="warning" className="font-mono text-xs">
                {t('studio.sourceEditor.dirtyBadge')}
              </Badge>
            ) : (
              <Badge tone="success" className="font-mono text-xs">
                {t('studio.sourceEditor.syncedBadge')}
              </Badge>
            )}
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
              variant="ghost"
              size="sm"
              leadingIcon={<IconRefresh size={14} />}
              disabled={loading}
              onClick={() => void loadSerializedSource()}
              className="h-8"
            >
              {t('common.reload')}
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
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-hairline bg-surface-card p-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="sdtf-source-scope" className="text-xs font-semibold text-ink">
              {t('studio.sourceEditor.scopeLabel')}
            </label>
            <Select
              id="sdtf-source-scope"
              size="sm"
              value={selectedTopicId}
              onChange={setSelectedTopicId}
              className="h-9 min-w-[200px] bg-surface-subtle"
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

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={includeIds}
                onChange={(e) => setIncludeIds(e.target.checked)}
                className="accent-accent"
              />
              <span className="font-mono">[@id]</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={includePrimers}
                onChange={(e) => setIncludePrimers(e.target.checked)}
                className="accent-accent"
              />
              <span>{t('studio.sourceEditor.primersCheck')}</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={includeGlossary}
                onChange={(e) => setIncludeGlossary(e.target.checked)}
                className="accent-accent"
              />
              <span>{t('studio.sourceEditor.glossaryCheck')}</span>
            </label>

            <label
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-warning"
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

          <div className="flex flex-wrap items-center gap-2">
            {isDirty ? (
              <Badge tone="warning" className="font-mono text-xs">
                {t('studio.sourceEditor.dirtyBadge')}
              </Badge>
            ) : (
              <Badge tone="success" className="font-mono text-xs">
                {t('studio.sourceEditor.syncedBadge')}
              </Badge>
            )}

            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconUndo size={14} />}
              disabled={!isDirty || loading}
              onClick={() => setSourceText(originalText)}
            >
              {t('common.undo')}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconRefresh size={14} />}
              disabled={loading}
              onClick={() => void loadSerializedSource()}
            >
              {t('common.reload')}
            </Button>

            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<IconDownload size={14} />}
              disabled={!sourceText.trim()}
              onClick={() => void handleExportToFile()}
            >
              {t('studio.sourceEditor.saveAsFile')}
            </Button>
          </div>
        </div>
      )}

      {/* Audit & Upgrade AI Helper (on-demand in IDE fillHeight mode, inline otherwise) */}
      {!fillHeight || showAiBar ? (
        <AiBridgeBar
          compact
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
      ) : null}

      {/* Bidirectional Split-Pane Editor & Live Preview */}
      {loading ? (
        <div className="rounded-[14px] border border-hairline bg-surface-card py-16 text-center text-xs text-ink-muted">
          {t('studio.sourceEditor.loadingSource')}
        </div>
      ) : (
        <SdtfSplitStudio
          fillHeight={fillHeight}
          externalErrorsSlot={externalErrorsSlot}
          onSyntaxErrorsChange={onSyntaxErrorsChange}
          value={sourceText}
          onChange={setSourceText}
          editorLabel={t('studio.sourceEditor.editorTitle', {
            title: selectedTopic ? selectedTopic.title : chapter.name,
          })}
          footerActions={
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
