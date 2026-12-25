import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  BidiText,
  Button,
  EmptyState,
  IconCheckCircle,
  IconDownload,
  IconErrorCircle,
  IconFileCode,
  IconFolder,
  IconPlus,
  IconRefresh,
  IconSave,
  IconWarning,
  StatusDot,
} from '@/components/primitives';
import { SdtfSplitStudio } from '@/components/studio';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { matchesShortcutKey } from '@/engine/platform';
import { parseSdtf } from '@/engine/sdtf';
import { studioService } from '@/services';
import { useUIStore } from '@/stores';
import { AddToLibraryDialog } from './AddToLibraryDialog';

type ExternalSaveState = 'saved' | 'saving' | 'dirty' | 'readonly' | 'conflict' | 'error';

function isConflictError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'CONFLICT'
  );
}

export function ExternalFileView() {
  const { t } = useI18n();
  const activeFile = useUIStore((s) => s.activeExternalFile);
  const openExternalFile = useUIStore((s) => s.openExternalFile);
  const updateActiveExternalFile = useUIStore((s) => s.updateActiveExternalFile);
  const setUnsavedGuard = useUIStore((s) => s.setUnsavedGuard);
  const pushToast = useUIStore((s) => s.pushToast);

  const [content, setContent] = useState<string>(activeFile?.content ?? '');
  const [savedContent, setSavedContent] = useState<string>(activeFile?.content ?? '');
  const [saveState, setSaveState] = useState<ExternalSaveState>(
    activeFile?.readonly ? 'readonly' : 'saved'
  );
  const [lastSavedAt, setLastSavedAt] = useState<string>('');
  const [addDialogOpen, setAddDialogOpen] = useState(false);

  const currentPathRef = useRef<string | null>(activeFile?.path ?? null);
  const lastSavedContentRef = useRef<string>(activeFile?.content ?? '');
  const latestContentRef = useRef<string>(activeFile?.content ?? '');
  const expectedMtimeRef = useRef<number | null>(activeFile?.mtime_ms ?? null);
  const readonlyRef = useRef<boolean>(Boolean(activeFile?.readonly));

  const persistFile = useCallback(
    async (
      filePath: string,
      textToSave: string,
      options?: { silent?: boolean; force?: boolean }
    ): Promise<boolean> => {
      const silent = options?.silent ?? false;
      const force = options?.force ?? false;
      if (readonlyRef.current) return false;
      if (!force && textToSave === lastSavedContentRef.current) {
        setSaveState('saved');
        return true;
      }
      setSaveState('saving');
      try {
        const res = await studioService.writeExternalSdtf(
          filePath,
          textToSave,
          expectedMtimeRef.current,
          force
        );
        if (currentPathRef.current === filePath) {
          lastSavedContentRef.current = textToSave;
          expectedMtimeRef.current = res.mtime_ms;
          setSavedContent(textToSave);
          setSaveState('saved');
          setUnsavedGuard(null);
          const now = new Date();
          setLastSavedAt(
            now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          );
          updateActiveExternalFile({ content: textToSave, mtime_ms: res.mtime_ms });
        }
        if (!silent) {
          pushToast({
            tone: 'success',
            title: t('studio.external.savedToast'),
          });
        }
        return true;
      } catch (err) {
        if (currentPathRef.current === filePath) {
          setSaveState(isConflictError(err) ? 'conflict' : 'error');
        }
        if (!silent) {
          pushToast({
            tone: isConflictError(err) ? 'warning' : 'danger',
            title: isConflictError(err)
              ? t('studio.external.conflictBannerTitle')
              : t('studio.external.saveErrorToast'),
            description: formatErrorWithI18n(err, t),
          });
        }
        return false;
      }
    },
    [pushToast, setUnsavedGuard, t, updateActiveExternalFile]
  );

  // Sync when switching to a newly double-clicked or opened external file
  useEffect(() => {
    currentPathRef.current = activeFile?.path ?? null;
    readonlyRef.current = Boolean(activeFile?.readonly);
    expectedMtimeRef.current = activeFile?.mtime_ms ?? null;
    const nextContent = activeFile?.content ?? '';
    lastSavedContentRef.current = nextContent;
    latestContentRef.current = nextContent;
    setContent(nextContent);
    setSavedContent(nextContent);
    setSaveState(activeFile?.readonly ? 'readonly' : 'saved');
    setLastSavedAt('');
  }, [activeFile?.path, activeFile?.readonly]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track dirty state (manual save only — never silently overwrite external files on disk)
  useEffect(() => {
    latestContentRef.current = content;
    if (!activeFile || activeFile.readonly) return;
    if (content === lastSavedContentRef.current) {
      if (saveState === 'dirty') {
        setSaveState('saved');
      }
    } else if (saveState !== 'saving' && saveState !== 'conflict') {
      setSaveState('dirty');
    }
  }, [activeFile, content, saveState]);

  const isDirty = Boolean(activeFile && !activeFile.readonly && content !== savedContent);

  // Register global unsaved-changes guard (intercepts tab switches, file switches & window close)
  useEffect(() => {
    if (!activeFile || !isDirty) {
      setUnsavedGuard(null);
      return;
    }
    setUnsavedGuard({
      id: `external:${activeFile.path}`,
      title: t('studio.external.unsavedTitle'),
      description: t('studio.external.unsavedDescExternal', { name: activeFile.filename }),
      canSave: !activeFile.readonly,
      onSave: () => persistFile(activeFile.path, latestContentRef.current, { silent: false }),
      onDiscard: () => {
        lastSavedContentRef.current = latestContentRef.current;
        setSavedContent(latestContentRef.current);
        setSaveState('saved');
      },
    });
    return () => {
      setUnsavedGuard(null);
    };
  }, [activeFile, isDirty, persistFile, setUnsavedGuard, t]);

  // Ctrl+S manual save shortcut (Arabic & English keyboard layouts)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        matchesShortcutKey(event, 'KeyS', 's')
      ) {
        if (!currentPathRef.current || readonlyRef.current) return;
        event.preventDefault();
        void persistFile(currentPathRef.current, latestContentRef.current, { silent: false });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [persistFile]);

  const parsed = useMemo(() => parseSdtf(content), [content]);
  const initialMode = useMemo(() => {
    if (!activeFile) return 'visual' as const;
    const initialParsed = parseSdtf(activeFile.content);
    return initialParsed.errors.length > 0 ? ('split' as const) : ('visual' as const);
  }, [activeFile?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenAnotherFile = async () => {
    try {
      const res = await studioService.openExternalSdtf(null);
      if (!res.cancelled && res.file) {
        openExternalFile(res.file);
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.splitEditor.fileReadError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  const handleReloadFromDisk = async () => {
    if (!activeFile) return;
    try {
      const res = await studioService.openExternalSdtf(activeFile.path);
      if (res.file) {
        lastSavedContentRef.current = res.file.content;
        latestContentRef.current = res.file.content;
        expectedMtimeRef.current = res.file.mtime_ms;
        setContent(res.file.content);
        setSavedContent(res.file.content);
        updateActiveExternalFile(res.file);
        setSaveState(res.file.readonly ? 'readonly' : 'saved');
        setUnsavedGuard(null);
        pushToast({ tone: 'info', title: t('studio.external.reloadedToast') });
      }
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.splitEditor.fileReadError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  const handleSaveAs = async () => {
    if (!activeFile) return;
    try {
      const res = await studioService.saveExternalSdtfAs(content, activeFile.filename);
      if (!res.cancelled && res.file) {
        setUnsavedGuard(null);
        openExternalFile(res.file);
        pushToast({
          tone: 'success',
          title: t('studio.sourceEditor.savedFileTitle'),
          description: res.file.path,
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

  if (!activeFile) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <EmptyState
          icon={<IconFileCode size={28} />}
          title={t('studio.external.emptyTitle')}
          description={t('studio.external.emptyDesc')}
          action={
            <Button
              variant="primary"
              leadingIcon={<IconFolder size={16} />}
              onClick={() => void handleOpenAnotherFile()}
            >
              {t('studio.external.openFileBtn')}
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2.5 overflow-hidden px-3.5 py-2.5 sm:px-5">
      {/* External Document Header Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[14px] border border-hairline bg-surface-card px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src="/brand/sdtf-file.png"
            alt=""
            aria-hidden="true"
            className="h-9 w-9 shrink-0 object-contain"
          />
          <div className="min-w-0 text-start">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-bold text-ink">
                <BidiText>{activeFile.filename}</BidiText>
              </h1>
              <AutoSaveBadge state={saveState} lastSavedAt={lastSavedAt} />
            </div>
            <p
              dir="ltr"
              className="truncate font-mono text-[11px] text-ink-muted"
              title={activeFile.path}
            >
              {activeFile.directory}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<IconFolder size={14} />}
            onClick={() => void handleOpenAnotherFile()}
            className="h-8"
          >
            {t('studio.external.openAnotherBtn')}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<IconRefresh size={14} />}
            onClick={() => void handleReloadFromDisk()}
            className="h-8"
          >
            {t('common.reload')}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<IconDownload size={14} />}
            onClick={() => void handleSaveAs()}
            className="h-8"
          >
            {t('studio.external.saveAsBtn')}
          </Button>

          {!activeFile.readonly ? (
            <Button
              variant={isDirty ? 'primary' : 'secondary'}
              size="sm"
              leadingIcon={<IconSave size={14} />}
              disabled={saveState === 'saving' || !isDirty}
              onClick={() => void persistFile(activeFile.path, content, { silent: false })}
              className="h-8"
            >
              {t('studio.external.saveNowBtn')}
            </Button>
          ) : null}

          <Button
            variant={isDirty ? 'secondary' : 'primary'}
            size="sm"
            leadingIcon={<IconPlus size={14} />}
            disabled={!parsed.valid || !content.trim()}
            onClick={() => setAddDialogOpen(true)}
            className="h-8"
          >
            {t('studio.external.addToLibraryBtn')}
          </Button>
        </div>
      </header>

      {saveState === 'conflict' ? (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-[12px] border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-start"
        >
          <div className="flex min-w-0 items-start gap-2">
            <IconWarning size={16} className="mt-0.5 shrink-0 text-warning" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-ink">
                {t('studio.external.conflictBannerTitle')}
              </p>
              <p className="text-[11px] text-ink-secondary">
                {t('studio.external.conflictBannerDesc')}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<IconRefresh size={13} />}
              onClick={() => void handleReloadFromDisk()}
            >
              {t('studio.external.conflictReloadBtn')}
            </Button>
            <Button
              variant="danger"
              size="sm"
              leadingIcon={<IconSave size={13} />}
              onClick={() =>
                void persistFile(activeFile.path, content, { silent: false, force: true })
              }
            >
              {t('studio.external.conflictOverwriteBtn')}
            </Button>
          </div>
        </div>
      ) : null}

      {/* Visual-First Interactive Editor (with instant toggle to Split or SDTF IDE) */}
      <SdtfSplitStudio
        key={activeFile.path}
        fillHeight
        value={content}
        onChange={setContent}
        defaultViewMode={initialMode}
        autoSwitchToVisualOnPaste
        readOnly={activeFile.readonly}
        editorLabel={activeFile.filename}
        footerActions={
          <>
            <div className="text-xs text-ink-secondary">
              {parsed.errors.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-danger">
                  <IconErrorCircle size={14} />
                  {t('studio.view.blockingErrors', { count: parsed.errors.length })}
                </span>
              ) : activeFile.readonly ? (
                <span className="inline-flex items-center gap-1.5 text-ink-secondary">
                  <IconFileCode size={14} />
                  {t('studio.external.readOnlyFooterHint')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-success">
                  <IconCheckCircle size={14} />
                  {t('studio.external.autoSaveFooterHint')}
                </span>
              )}
            </div>

            <Button
              variant="primary"
              size="sm"
              leadingIcon={<IconPlus size={14} />}
              disabled={!parsed.valid || !content.trim()}
              onClick={() => setAddDialogOpen(true)}
            >
              {t('studio.external.addToLibraryBtn')}
            </Button>
          </>
        }
      />

      <AddToLibraryDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        sourceText={content}
        filename={activeFile.filename}
        parsed={parsed}
      />
    </div>
  );
}

function AutoSaveBadge({
  state,
  lastSavedAt,
}: {
  state: ExternalSaveState;
  lastSavedAt: string;
}) {
  const { t } = useI18n();

  if (state === 'readonly') {
    return <Badge tone="warning">{t('studio.external.statusReadOnly')}</Badge>;
  }
  if (state === 'conflict') {
    return <Badge tone="warning">{t('studio.external.statusConflict')}</Badge>;
  }
  if (state === 'error') {
    return <Badge tone="danger">{t('studio.external.statusSaveError')}</Badge>;
  }
  if (state === 'saving') {
    return (
      <Badge tone="warning" className="inline-flex items-center gap-1.5">
        <StatusDot tone="warning" pulse />
        <span>{t('studio.external.statusSaving')}</span>
      </Badge>
    );
  }
  if (state === 'dirty') {
    return (
      <Badge tone="warning" className="inline-flex items-center gap-1.5">
        <StatusDot tone="warning" />
        <span>{t('studio.external.statusUnsaved')}</span>
      </Badge>
    );
  }
  return (
    <Badge tone="success" className="inline-flex items-center gap-1.5">
      <StatusDot tone="success" />
      <span>
        {lastSavedAt
          ? t('studio.external.statusAutoSavedAt', { time: lastSavedAt })
          : t('studio.external.statusAutoSaved')}
      </span>
    </Badge>
  );
}
