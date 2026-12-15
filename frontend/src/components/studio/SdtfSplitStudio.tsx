import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import {
  Badge,
  Button,
  DoubleBezelPlate,
  IconCopy,
  IconErrorCircle,
  IconSyncScroll,
  IconUpload,
} from '@/components/primitives';
import { formatErrorWithI18n, formatSdtfDiagnostic, useI18n } from '@/engine/i18n';
import { parseSdtf, type ExistingHashInput } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import { studioService } from '@/services';
import { useUIStore } from '@/stores';
import type { SdtfDiagnostic, SdtfParseResult } from '@/types';
import { SdtfLivePreview } from './SdtfLivePreview';

export interface SdtfSplitStudioProps {
  value: string;
  onChange: (next: string) => void;
  existingHashes?: ExistingHashInput;
  editorLabel?: string;
  placeholder?: string;
  extraToolbar?: ReactNode;
  footerActions?: ReactNode;
  onParsedChange?: (result: SdtfParseResult) => void;
  fillHeight?: boolean;
  externalErrorsSlot?: boolean;
  onSyntaxErrorsChange?: (
    errors: SdtfDiagnostic[],
    jumpToLine: (line: number) => void
  ) => void;
}

function getCursorLine(text: string, selectionStart: number): number {
  let line = 1;
  const limit = Math.min(selectionStart, text.length);
  for (let i = 0; i < limit; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

export function SdtfSplitStudio({
  value,
  onChange,
  existingHashes,
  editorLabel,
  placeholder,
  extraToolbar,
  footerActions,
  fillHeight = false,
  externalErrorsSlot = false,
  onSyntaxErrorsChange,
}: SdtfSplitStudioProps) {
  const { t } = useI18n();
  const pushToast = useUIStore((s) => s.pushToast);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewFeedRef = useRef<HTMLDivElement | null>(null);
  const scrollSyncLockRef = useRef<'editor' | 'preview' | null>(null);
  const scrollSyncTimerRef = useRef<number | null>(null);

  const [draggingFile, setDraggingFile] = useState(false);
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [syncScroll, setSyncScroll] = useState(true);

  const resolvedLabel = editorLabel ?? t('studio.splitEditor.defaultLabel');
  const resolvedPlaceholder = placeholder ?? t('studio.splitEditor.defaultPlaceholder');

  const parsed = useMemo(
    () => parseSdtf(value, { existingHashes }),
    [value, existingHashes]
  );

  const lineCount = useMemo(() => (value ? value.split('\n').length : 1), [value]);
  const showInlineErrors = !externalErrorsSlot && parsed.errors.length > 0;

  const lockScrollSource = useCallback((source: 'editor' | 'preview') => {
    scrollSyncLockRef.current = source;
    if (scrollSyncTimerRef.current !== null) {
      window.clearTimeout(scrollSyncTimerRef.current);
    }
    scrollSyncTimerRef.current = window.setTimeout(() => {
      scrollSyncLockRef.current = null;
    }, 90);
  }, []);

  const handleEditorScroll = () => {
    if (!syncScroll || scrollSyncLockRef.current === 'preview') return;
    const editorEl = textareaRef.current;
    const feedEl = previewFeedRef.current;
    if (!editorEl || !feedEl) return;
    const maxEditor = editorEl.scrollHeight - editorEl.clientHeight;
    const maxFeed = feedEl.scrollHeight - feedEl.clientHeight;
    if (maxEditor <= 0 || maxFeed <= 0) return;
    lockScrollSource('editor');
    feedEl.scrollTop = (editorEl.scrollTop / maxEditor) * maxFeed;
  };

  const handlePreviewScroll = () => {
    if (!syncScroll || scrollSyncLockRef.current === 'editor') return;
    const editorEl = textareaRef.current;
    const feedEl = previewFeedRef.current;
    if (!editorEl || !feedEl) return;
    const maxEditor = editorEl.scrollHeight - editorEl.clientHeight;
    const maxFeed = feedEl.scrollHeight - feedEl.clientHeight;
    if (maxEditor <= 0 || maxFeed <= 0) return;
    lockScrollSource('preview');
    editorEl.scrollTop = (feedEl.scrollTop / maxFeed) * maxEditor;
  };

  const handleEditorCursorChange = () => {
    const el = textareaRef.current;
    if (!el) return;
    const line = getCursorLine(value, el.selectionStart ?? 0);
    setActiveLine(line);
  };

  const jumpToLine = useCallback(
    (lineNumber: number, endLine?: number) => {
      setActiveLine(lineNumber);
      const el = textareaRef.current;
      if (!el) return;
      const lines = value.split('\n');
      const clampedStart = Math.max(1, Math.min(lineNumber, lines.length));
      const clampedEnd = endLine
        ? Math.max(clampedStart, Math.min(endLine, lines.length))
        : clampedStart;

      let charStart = 0;
      for (let i = 0; i < clampedStart - 1; i += 1) {
        charStart += (lines[i]?.length ?? 0) + 1;
      }
      let charEnd = charStart;
      for (let i = clampedStart - 1; i < clampedEnd; i += 1) {
        charEnd += (lines[i]?.length ?? 0) + (i < clampedEnd - 1 ? 1 : 0);
      }

      lockScrollSource('preview');
      el.focus();
      el.setSelectionRange(charStart, charEnd);
      const ratio = lines.length > 1 ? (clampedStart - 1) / lines.length : 0;
      const targetTop = Math.max(
        0,
        ratio * Math.max(0, el.scrollHeight - el.clientHeight) - el.clientHeight * 0.18
      );
      el.scrollTop = targetTop;
    },
    [lockScrollSource, value]
  );

  useEffect(() => {
    if (!onSyntaxErrorsChange) return;
    onSyntaxErrorsChange(parsed.errors, jumpToLine);
  }, [onSyntaxErrorsChange, parsed.errors, jumpToLine]);

  const handleImportFile = async () => {
    try {
      const opened = await studioService.openTextFile(
        ['SDTF Files (*.sdtf;*.txt)', 'All files (*.*)'],
        '.sdtf,.txt'
      );
      if (opened.cancelled || opened.content === null) return;
      onChange(opened.content);
      pushToast({
        tone: 'success',
        title: t('studio.splitEditor.fileLoadedTitle', {
          filename: opened.filename ?? 'SDTF',
        }),
        description: t('studio.splitEditor.fileLoadedDesc', {
          lines: opened.content.split('\n').length,
        }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.splitEditor.fileReadError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  const handleCopyEditor = async () => {
    const ok = await studioService.copyToClipboard(value);
    if (ok) {
      pushToast({ tone: 'success', title: t('studio.splitEditor.copiedToast') });
    }
  };

  const handleDropFile = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDraggingFile(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    void file
      .text()
      .then((content) => {
        onChange(content);
        pushToast({
          tone: 'success',
          title: t('studio.splitEditor.fileLoadedTitle', { filename: file.name }),
          description: t('studio.splitEditor.fileLoadedDesc', {
            lines: content.split('\n').length,
          }),
        });
      })
      .catch((err) => {
        pushToast({
          tone: 'danger',
          title: t('studio.splitEditor.fileReadError'),
          description: formatErrorWithI18n(err, t),
        });
      });
  };

  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-3 lg:grid-cols-12',
        fillHeight && 'min-h-0 flex-1 overflow-hidden'
      )}
    >
      {/* Start (Right in RTL): Pure SDTF Editor + Contextual Diagnostics */}
      <DoubleBezelPlate
        className={cn(
          'flex flex-col lg:col-span-6',
          fillHeight && 'min-h-0 overflow-hidden'
        )}
        padding="sm"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          {/* Editor Toolbar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-hairline pb-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <label
                htmlFor="sdtf-split-textarea"
                className="truncate text-xs font-semibold text-ink"
              >
                {resolvedLabel}
              </label>
              <Badge tone="neutral" className="tabular-nums text-xs">
                {t('common.linesCount', { count: lineCount })}
              </Badge>
              {activeLine ? (
                <Badge tone="accent" className="font-mono text-xs tabular-nums">
                  L{activeLine}
                </Badge>
              ) : null}
              {value.trim() ? (
                <Badge tone={parsed.valid ? 'success' : 'danger'} className="text-xs">
                  {parsed.errors.length > 0
                    ? t('studio.splitEditor.errorsCount', { count: parsed.errors.length })
                    : t('studio.splitEditor.zeroErrors')}
                </Badge>
              ) : null}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1">
              {extraToolbar}
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<IconUpload size={13} />}
                onClick={() => void handleImportFile()}
                className="h-7 px-2 text-xs"
              >
                {t('studio.splitEditor.openFile')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<IconCopy size={13} />}
                disabled={!value.trim()}
                onClick={() => void handleCopyEditor()}
                className="h-7 px-2 text-xs"
              >
                {t('common.copy')}
              </Button>
            </div>
          </div>

          {/* Monospace Editor with drag-and-drop & cursor/scroll sync */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDraggingFile(true);
            }}
            onDragLeave={() => setDraggingFile(false)}
            onDrop={handleDropFile}
            className="relative flex min-h-0 flex-1 flex-col"
          >
            <textarea
              id="sdtf-split-textarea"
              ref={textareaRef}
              dir="auto"
              value={value}
              onChange={(e) => {
                onChange(e.target.value);
                setActiveLine(getCursorLine(e.target.value, e.target.selectionStart ?? 0));
              }}
              onClick={handleEditorCursorChange}
              onKeyUp={handleEditorCursorChange}
              onSelect={handleEditorCursorChange}
              onScroll={handleEditorScroll}
              placeholder={resolvedPlaceholder}
              rows={fillHeight ? undefined : 14}
              spellCheck={false}
              className={cn(
                'sd-scroll-quiet w-full flex-1 rounded-[10px] border bg-surface-subtle p-3.5 font-mono text-[13px] leading-6 text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none',
                draggingFile ? 'border-accent ring-2 ring-accent/30' : 'border-control',
                fillHeight
                  ? 'min-h-[160px] resize-none overflow-y-auto'
                  : 'min-h-[260px] max-h-[420px] resize-y'
              )}
            />
            {draggingFile ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[10px] bg-accent/12 text-xs font-semibold text-accent backdrop-blur-[1px]">
                {t('studio.splitEditor.dropFileHint')}
              </div>
            ) : null}
          </div>

          {/* Syntax Errors Panel (only when not docked externally in File Tree) */}
          {showInlineErrors ? (
            <div className="shrink-0 space-y-1.5 rounded-[10px] border border-danger/25 bg-danger/5 p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  {t('studio.splitEditor.reportTitle')}
                </span>
                <Badge tone="danger">
                  {t('studio.splitEditor.errorsCount', { count: parsed.errors.length })}
                </Badge>
              </div>

              <div className="sd-scroll-quiet max-h-28 space-y-1.5 overflow-y-auto pe-1">
                {parsed.errors.map((err, idx) => (
                  <button
                    key={`err-${err.code}-${err.line}-${idx}`}
                    type="button"
                    onClick={() => jumpToLine(err.line)}
                    className="flex w-full cursor-pointer items-start gap-2 rounded-[8px] border border-danger/30 bg-danger/10 p-2 text-start text-xs transition-colors hover:bg-danger/15"
                  >
                    <IconErrorCircle size={14} className="mt-0.5 shrink-0 text-danger" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2 font-mono text-xs text-danger">
                        <span>{err.code}</span>
                        <span>{t('common.lineNumber', { line: err.line })}</span>
                      </span>
                      <span className="mt-0.5 block text-ink-secondary">
                        {formatSdtfDiagnostic(err, t)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {footerActions ? (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
              {footerActions}
            </div>
          ) : null}
        </div>
      </DoubleBezelPlate>

      {/* End (Left in RTL): Synchronized Interactive Live Preview */}
      <DoubleBezelPlate
        className={cn(
          'flex flex-col lg:col-span-6',
          fillHeight && 'min-h-0 overflow-hidden'
        )}
        padding="sm"
      >
        <SdtfLivePreview
          parsed={parsed}
          onJumpToLine={jumpToLine}
          fillHeight={fillHeight}
          activeLine={activeLine}
          feedRef={previewFeedRef}
          onFeedScroll={handlePreviewScroll}
          headerExtra={
            <button
              type="button"
              aria-pressed={syncScroll}
              onClick={() => setSyncScroll((prev) => !prev)}
              className={cn(
                'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[7px] border px-2 text-xs font-medium transition-colors',
                syncScroll
                  ? 'border-accent/40 bg-accent/12 text-accent'
                  : 'border-hairline bg-transparent text-ink-muted hover:border-control hover:text-ink'
              )}
            >
              <IconSyncScroll size={14} />
              <span>{t('studio.splitEditor.syncScrollOn')}</span>
            </button>
          }
        />
      </DoubleBezelPlate>
    </div>
  );
}
