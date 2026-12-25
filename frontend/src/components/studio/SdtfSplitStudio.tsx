import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from 'react';
import {
  Button,
  DoubleBezelPlate,
  IconCheckCircle,
  IconCode,
  IconCopy,
  IconEdit,
  IconErrorCircle,
  IconEye,
  IconEyeSlash,
  IconSyncScroll,
  IconTerminal,
  IconUpload,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { parseSdtf, type ExistingHashInput } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import { studioService } from '@/services';
import { useUIStore } from '@/stores';
import type { SdtfDiagnostic, SdtfParseResult } from '@/types';
import { SdtfCodeEditor, SdtfDiagnosticsPanel } from './editor';
import { VisualDocumentCanvas } from './visual';

export type StudioViewMode = 'visual' | 'split' | 'code';

export interface SdtfSplitStudioProps {
  value: string;
  onChange: (next: string) => void;
  existingHashes?: ExistingHashInput;
  editorLabel?: string;
  placeholder?: string;
  ghostExample?: string;
  extraToolbar?: ReactNode;
  footerActions?: ReactNode;
  onParsedChange?: (result: SdtfParseResult) => void;
  fillHeight?: boolean;
  externalErrorsSlot?: boolean;
  defaultViewMode?: StudioViewMode;
  autoSwitchToVisualOnPaste?: boolean;
  readOnly?: boolean;
  onSyntaxErrorsChange?: (
    errors: SdtfDiagnostic[],
    jumpToLine: (line: number) => void
  ) => void;
}

function getCursorPosition(text: string, selectionStart: number): { line: number; col: number } {
  let line = 1;
  let lastNewline = -1;
  const limit = Math.min(selectionStart, text.length);
  for (let i = 0; i < limit; i += 1) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      lastNewline = i;
    }
  }
  return { line, col: limit - lastNewline };
}

export function SdtfSplitStudio({
  value,
  onChange,
  existingHashes,
  editorLabel,
  ghostExample,
  extraToolbar,
  footerActions,
  onParsedChange,
  fillHeight = false,
  externalErrorsSlot = false,
  defaultViewMode = 'split',
  autoSwitchToVisualOnPaste = true,
  readOnly = false,
  onSyntaxErrorsChange,
}: SdtfSplitStudioProps) {
  const { t } = useI18n();
  const pushToast = useUIStore((s) => s.pushToast);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const previewFeedRef = useRef<HTMLDivElement | null>(null);
  const scrollSyncLockRef = useRef<'editor' | 'preview' | null>(null);
  const scrollSyncTimerRef = useRef<number | null>(null);
  const pendingJumpRef = useRef<{
    line: number;
    endLine?: number;
    col?: number;
    endCol?: number;
  } | null>(null);

  const [viewMode, setViewMode] = useState<StudioViewMode>(defaultViewMode);
  const [draggingFile, setDraggingFile] = useState(false);
  const [activeLine, setActiveLine] = useState<number>(1);
  const [activeCol, setActiveCol] = useState<number>(1);
  const [syncScroll, setSyncScroll] = useState(true);
  const [revealAllFeedback, setRevealAllFeedback] = useState(false);
  const [problemsOpen, setProblemsOpen] = useState(false);

  const resolvedLabel = editorLabel ?? t('studio.splitEditor.defaultLabel');
  const resolvedGhostExample = ghostExample ?? t('studio.splitEditor.ghostExample');

  const parsed = useMemo(
    () => parseSdtf(value, { existingHashes }),
    [value, existingHashes]
  );

  useEffect(() => {
    onParsedChange?.(parsed);
  }, [onParsedChange, parsed]);

  useEffect(() => {
    setViewMode(defaultViewMode);
  }, [defaultViewMode]);

  // Automatically show slim terminal Problems drawer when errors appear; collapse when 0 errors
  useEffect(() => {
    if (externalErrorsSlot || parsed.errors.length === 0) {
      setProblemsOpen(false);
    }
  }, [parsed.errors.length, externalErrorsSlot]);

  const lineCount = useMemo(() => (value ? value.split('\n').length : 1), [value]);

  const lockScrollSource = useCallback((source: 'editor' | 'preview', durationMs = 120) => {
    scrollSyncLockRef.current = source;
    if (scrollSyncTimerRef.current !== null) {
      window.clearTimeout(scrollSyncTimerRef.current);
    }
    scrollSyncTimerRef.current = window.setTimeout(() => {
      scrollSyncLockRef.current = null;
    }, durationMs);
  }, []);

  const getEditorLineOffsetTop = useCallback(
    (lineNumber: number): number | null => {
      const backdrop = backdropRef.current;
      if (!backdrop) return null;
      const lineEl = backdrop.querySelector<HTMLElement>(`[data-line-number="${lineNumber}"]`);
      if (!lineEl) return null;
      return lineEl.offsetTop;
    },
    []
  );

  const getTopVisibleEditorLine = useCallback((): number => {
    const editorEl = textareaRef.current;
    const backdrop = backdropRef.current;
    if (!editorEl || !backdrop) return 1;
    const scrollTop = editorEl.scrollTop;
    const lineEls = backdrop.querySelectorAll<HTMLElement>('[data-line-number]');
    let bestLine = 1;
    for (let i = 0; i < lineEls.length; i += 1) {
      const el = lineEls[i]!;
      const num = Number(el.dataset.lineNumber);
      if (el.offsetTop <= scrollTop + 18) {
        bestLine = num;
      } else {
        break;
      }
    }
    return bestLine;
  }, []);

  // Line-anchored Editor -> Preview scroll sync (accurate even with wrapped lines & syntax errors)
  const handleEditorScroll = () => {
    if (!syncScroll || viewMode !== 'split' || scrollSyncLockRef.current === 'preview') return;
    const editorEl = textareaRef.current;
    const feedEl = previewFeedRef.current;
    if (!editorEl || !feedEl) return;

    const topLine = getTopVisibleEditorLine();
    const cards = Array.from(feedEl.querySelectorAll<HTMLElement>('[data-start-line]'));
    if (cards.length === 0) return;

    let targetCard: HTMLElement | null = null;
    for (const card of cards) {
      const sLine = Number(card.dataset.startLine);
      const eLine = Number(card.dataset.endLine || sLine);
      if (topLine >= sLine && topLine <= eLine) {
        targetCard = card;
        break;
      }
      if (sLine <= topLine) {
        targetCard = card;
      } else {
        if (!targetCard) targetCard = card;
        break;
      }
    }
    if (!targetCard) return;

    lockScrollSource('editor');
    const desiredTop = Math.max(0, targetCard.offsetTop - feedEl.offsetTop - 8);
    feedEl.scrollTop = desiredTop;
  };

  // Line-anchored Preview -> Editor scroll sync
  const handlePreviewScroll = () => {
    if (!syncScroll || viewMode !== 'split' || scrollSyncLockRef.current === 'editor') return;
    const editorEl = textareaRef.current;
    const feedEl = previewFeedRef.current;
    if (!editorEl || !feedEl) return;

    const cards = Array.from(feedEl.querySelectorAll<HTMLElement>('[data-start-line]'));
    if (cards.length === 0) return;

    const threshold = feedEl.scrollTop + feedEl.offsetTop + 16;
    let visibleCard = cards[0]!;
    for (const card of cards) {
      if (card.offsetTop + card.offsetHeight >= threshold) {
        visibleCard = card;
        break;
      }
    }
    const targetLine = Number(visibleCard.dataset.startLine);
    if (!Number.isFinite(targetLine) || targetLine < 1) return;

    const lineTop = getEditorLineOffsetTop(targetLine);
    lockScrollSource('preview');
    if (lineTop !== null) {
      const targetScroll = Math.max(0, lineTop - 12);
      editorEl.scrollTop = targetScroll;
      if (backdropRef.current) backdropRef.current.scrollTop = targetScroll;
    }
  };

  const handleEditorCursorChange = () => {
    const el = textareaRef.current;
    if (!el) return;
    const pos = getCursorPosition(el.value, el.selectionStart ?? 0);
    setActiveLine(pos.line);
    setActiveCol(pos.col);
  };

  const applySelectionToEditor = useCallback(
    (lineNumber: number, endLine?: number, col?: number, endCol?: number) => {
      const el = textareaRef.current;
      if (!el) return false;
      const lines = value.split('\n');
      const clampedStart = Math.max(1, Math.min(lineNumber, lines.length));
      const clampedEnd = endLine
        ? Math.max(clampedStart, Math.min(endLine, lines.length))
        : clampedStart;

      let lineStartOffset = 0;
      for (let i = 0; i < clampedStart - 1; i += 1) {
        lineStartOffset += (lines[i]?.length ?? 0) + 1;
      }

      let charStart = lineStartOffset;
      let charEnd = lineStartOffset;

      if (col !== undefined && endCol !== undefined && clampedEnd === clampedStart) {
        const lineLen = lines[clampedStart - 1]?.length ?? 0;
        charStart = lineStartOffset + Math.max(0, Math.min(col - 1, lineLen));
        charEnd =
          lineStartOffset +
          Math.max(charStart - lineStartOffset, Math.min(endCol - 1, lineLen));
      } else {
        for (let i = clampedStart - 1; i < clampedEnd; i += 1) {
          charEnd += (lines[i]?.length ?? 0) + (i < clampedEnd - 1 ? 1 : 0);
        }
      }

      lockScrollSource('preview', 200);
      el.focus();
      el.setSelectionRange(charStart, charEnd);
      setActiveLine(clampedStart);
      setActiveCol(col ?? 1);

      const exactLineTop = getEditorLineOffsetTop(clampedStart);
      let targetTop: number;
      if (exactLineTop !== null && (exactLineTop > 0 || clampedStart === 1)) {
        targetTop = Math.max(0, exactLineTop - el.clientHeight * 0.25);
      } else {
        // Fallback when DOM metrics are unavailable (e.g. headless jsdom tests)
        const approxLineHeight = 24;
        targetTop = Math.max(0, (clampedStart - 1) * approxLineHeight - el.clientHeight * 0.25);
      }
      el.scrollTop = targetTop;
      if (backdropRef.current) {
        backdropRef.current.scrollTop = targetTop;
      }
      return true;
    },
    [getEditorLineOffsetTop, lockScrollSource, value]
  );

  const jumpToLine = useCallback(
    (lineNumber: number, endLine?: number) => {
      setActiveLine(lineNumber);
      setActiveCol(1);
      if (viewMode === 'visual') {
        pendingJumpRef.current = { line: lineNumber, endLine };
        setViewMode('split');
        return;
      }
      applySelectionToEditor(lineNumber, endLine);
    },
    [viewMode, applySelectionToEditor]
  );

  const jumpToDiagnostic = useCallback(
    (diag: SdtfDiagnostic) => {
      setActiveLine(diag.line);
      setActiveCol(diag.column ?? 1);
      if (viewMode === 'visual') {
        pendingJumpRef.current = {
          line: diag.line,
          col: diag.column,
          endCol: diag.endColumn,
        };
        setViewMode('split');
        return;
      }
      applySelectionToEditor(diag.line, undefined, diag.column, diag.endColumn);
    },
    [viewMode, applySelectionToEditor]
  );

  useEffect(() => {
    if (viewMode !== 'visual' && pendingJumpRef.current) {
      const target = pendingJumpRef.current;
      pendingJumpRef.current = null;
      window.setTimeout(() => {
        applySelectionToEditor(target.line, target.endLine, target.col, target.endCol);
      }, 24);
    }
  }, [viewMode, applySelectionToEditor]);

  useEffect(() => {
    if (!onSyntaxErrorsChange) return;
    onSyntaxErrorsChange(parsed.errors, jumpToLine);
  }, [onSyntaxErrorsChange, parsed.errors, jumpToLine]);

  const maybePromoteToVisual = useCallback(
    (nextContent: string) => {
      if (!autoSwitchToVisualOnPaste) return;
      const check = parseSdtf(nextContent, { existingHashes });
      const hasRenderable =
        check.questions.length > 0 || check.topics.length > 0 || check.glossary.length > 0;
      if (check.valid && hasRenderable) {
        setViewMode('visual');
      } else if (check.errors.length > 0 && viewMode === 'visual') {
        setViewMode('split');
      }
    },
    [autoSwitchToVisualOnPaste, existingHashes, viewMode]
  );

  const handleEditorPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!autoSwitchToVisualOnPaste || readOnly) return;
    const pastedText = event.clipboardData?.getData('text') ?? '';
    if (!pastedText.trim()) return;
    const el = event.currentTarget;
    const before = value.slice(0, el.selectionStart ?? 0);
    const after = value.slice(el.selectionEnd ?? value.length);
    const combined = `${before}${pastedText}${after}`;
    const replacingWhole = before.trim().length === 0 && after.trim().length === 0;
    if (replacingWhole && pastedText.includes('\n')) {
      window.setTimeout(() => {
        maybePromoteToVisual(combined);
      }, 0);
    }
  };

  const handleImportFile = async () => {
    try {
      const opened = await studioService.openTextFile(
        ['StudyDrill Text Format (*.sdtf;*.txt;*.md)', 'All files (*.*)'],
        '.sdtf,.txt,.md'
      );
      if (opened.cancelled || opened.content === null) return;
      onChange(opened.content);
      maybePromoteToVisual(opened.content);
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
        maybePromoteToVisual(content);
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

  const isVisual = viewMode === 'visual';
  const isCodeOnly = viewMode === 'code';

  // Single 1-click toggle: Split <-> Visual Direct Edit
  const toggleSplitVisual = () => {
    setViewMode((prev) => (prev === 'visual' ? 'split' : 'visual'));
  };

  const showTerminalDrawer = !externalErrorsSlot && problemsOpen && parsed.errors.length > 0;

  // Consolidated IDE-style Bottom Editor Status Bar (Cursor, Lines, Problems Terminal toggle, Show Answers, Sync Scroll, Single Split/Visual Toggle, Save)
  const editorStatusBar = (
    <div
      data-testid="sdtf-editor-statusbar"
      className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[10px] border border-hairline bg-surface-subtle/90 px-2.5 py-1.5 text-xs"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Clickable Problems Terminal Toggle */}
        {!externalErrorsSlot ? (
          <button
            type="button"
            aria-pressed={showTerminalDrawer}
            onClick={() => {
              if (parsed.errors.length > 0) {
                setProblemsOpen((prev) => !prev);
              }
            }}
            className={cn(
              'inline-flex h-6 items-center gap-1.5 rounded-[6px] border px-2 font-mono text-[11px] font-medium transition-colors',
              parsed.errors.length > 0
                ? 'cursor-pointer border-danger/40 bg-danger/12 text-danger hover:bg-danger/18'
                : 'border-transparent bg-transparent text-success'
            )}
          >
            {parsed.errors.length > 0 ? (
              <>
                <IconTerminal size={12} />
                <IconErrorCircle size={12} />
                <span>{t('studio.splitEditor.errorsCount', { count: parsed.errors.length })}</span>
              </>
            ) : (
              <>
                <IconCheckCircle size={12} />
                <span>{t('studio.splitEditor.zeroErrors')}</span>
              </>
            )}
          </button>
        ) : null}

        {/* Cursor Ln, Col & Line Count */}
        {!isVisual ? (
          <span
            dir="ltr"
            data-testid="sdtf-cursor-pos"
            className="inline-flex items-center gap-1.5 rounded-[6px] bg-surface-card/70 px-2 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary"
          >
            <span>{t('studio.splitEditor.cursorPos', { line: activeLine, col: activeCol })}</span>
            <span className="opacity-45">·</span>
            <span>{t('common.linesCount', { count: lineCount })}</span>
          </span>
        ) : null}

        {/* Show / Hide Answers & Feedback Toggle */}
        <button
          type="button"
          aria-pressed={revealAllFeedback}
          onClick={() => setRevealAllFeedback((prev) => !prev)}
          className={cn(
            'inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[6px] border px-2 text-[11px] font-medium transition-colors',
            revealAllFeedback
              ? 'border-accent/40 bg-accent/12 text-accent'
              : 'border-hairline bg-surface-card/60 text-ink-secondary hover:border-control hover:text-ink'
          )}
        >
          {revealAllFeedback ? <IconEyeSlash size={13} /> : <IconEye size={13} />}
          <span>
            {revealAllFeedback
              ? t('studio.livePreview.hideFeedback')
              : t('studio.livePreview.showAllFeedback')}
          </span>
        </button>

        {/* Sync Scroll Toggle (Split mode only) */}
        {viewMode === 'split' ? (
          <button
            type="button"
            aria-pressed={syncScroll}
            onClick={() => setSyncScroll((prev) => !prev)}
            className={cn(
              'inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[6px] border px-2 text-[11px] font-medium transition-colors',
              syncScroll
                ? 'border-accent/40 bg-accent/12 text-accent'
                : 'border-hairline bg-surface-card/60 text-ink-secondary hover:border-control hover:text-ink'
            )}
          >
            <IconSyncScroll size={13} />
            <span>{t('studio.splitEditor.syncScrollOn')}</span>
          </button>
        ) : null}

        {/* Single 1-Click Split <-> Direct Edit Toggle Button */}
        <button
          type="button"
          data-testid="sdtf-toggle-split-visual"
          onClick={toggleSplitVisual}
          className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[6px] border border-control bg-surface-card px-2.5 text-[11px] font-semibold text-ink transition-colors hover:border-accent/50 hover:text-accent"
        >
          {isVisual ? <IconCode size={13} /> : <IconEdit size={13} />}
          <span>
            {isVisual
              ? t('studio.splitEditor.toggleToSplit')
              : t('studio.splitEditor.toggleToVisual')}
          </span>
        </button>
      </div>

      {/* Primary Action Slot (e.g. Save Content / Sync / Add to Library) */}
      {footerActions ? (
        <div className="flex flex-wrap items-center gap-2">{footerActions}</div>
      ) : null}
    </div>
  );

  const fileActionButtons = (
    <div className="flex shrink-0 flex-wrap items-center gap-1">
      {extraToolbar}
      {!readOnly ? (
        <Button
          variant="ghost"
          size="sm"
          leadingIcon={<IconUpload size={13} />}
          onClick={() => void handleImportFile()}
          className="h-7 px-2 text-xs"
        >
          {t('studio.splitEditor.openFile')}
        </Button>
      ) : null}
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
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingFile(true);
      }}
      onDragLeave={() => setDraggingFile(false)}
      onDrop={handleDropFile}
      className={cn(
        'relative flex flex-col gap-2',
        fillHeight && 'min-h-0 flex-1 overflow-hidden'
      )}
    >
      {/* Main Workspace Area: Full Visual Direct Edit OR Split (Code + Preview) */}
      {isVisual ? (
        <DoubleBezelPlate
          className={cn('flex flex-col', fillHeight && 'min-h-0 flex-1 overflow-hidden')}
          padding="sm"
        >
          <VisualDocumentCanvas
            sourceText={value}
            onChangeSource={readOnly ? undefined : onChange}
            parsed={parsed}
            defaultEditable={!readOnly}
            revealAllFeedback={revealAllFeedback}
            onToggleRevealAllFeedback={() => setRevealAllFeedback((prev) => !prev)}
            hideHeaderToggles
            onJumpToLine={jumpToLine}
            onOpenCodeIde={(line) => {
              if (line) {
                pendingJumpRef.current = { line };
                setActiveLine(line);
              }
              setViewMode('split');
            }}
            fillHeight={fillHeight}
            activeLine={activeLine}
            feedRef={previewFeedRef}
            headerExtra={fileActionButtons}
          />
        </DoubleBezelPlate>
      ) : (
        <div
          className={cn(
            'grid grid-cols-1 gap-2.5 lg:grid-cols-12',
            fillHeight && 'min-h-0 flex-1 overflow-hidden'
          )}
        >
          {/* Start (Right in RTL): Syntax-Highlighted SDTF Code Editor */}
          <DoubleBezelPlate
            className={cn(
              'flex flex-col',
              isCodeOnly ? 'lg:col-span-12' : 'lg:col-span-6',
              fillHeight && 'min-h-0 overflow-hidden'
            )}
            padding="sm"
          >
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              {/* Ultra-Slim Editor Header */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline pb-1.5">
                <label
                  htmlFor="sdtf-split-textarea"
                  className="truncate text-xs font-semibold text-ink"
                >
                  {resolvedLabel}
                </label>
                {fileActionButtons}
              </div>

              {/* Syntax-Highlighted SDTF Code Editor */}
              <SdtfCodeEditor
                id="sdtf-split-textarea"
                value={value}
                onChange={onChange}
                diagnostics={[...parsed.errors, ...parsed.warnings]}
                activeLine={activeLine}
                ghostExample={resolvedGhostExample}
                textareaRef={textareaRef}
                backdropRef={backdropRef}
                onCursorChange={handleEditorCursorChange}
                onScroll={handleEditorScroll}
                onPaste={handleEditorPaste}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingFile(true);
                }}
                onDragLeave={() => setDraggingFile(false)}
                onDrop={handleDropFile}
                draggingFile={draggingFile}
                dropHint={t('studio.splitEditor.dropFileHint')}
                fillHeight={fillHeight}
                readOnly={readOnly}
              />
            </div>
          </DoubleBezelPlate>

          {/* End (Left in RTL): Synchronized Visual Preview / Direct Editor */}
          {!isCodeOnly ? (
            <DoubleBezelPlate
              className={cn(
                'flex flex-col lg:col-span-6',
                fillHeight && 'min-h-0 overflow-hidden'
              )}
              padding="sm"
            >
              <VisualDocumentCanvas
                sourceText={value}
                onChangeSource={readOnly ? undefined : onChange}
                parsed={parsed}
                defaultEditable={false}
                revealAllFeedback={revealAllFeedback}
                onToggleRevealAllFeedback={() => setRevealAllFeedback((prev) => !prev)}
                hideHeaderToggles
                onJumpToLine={jumpToLine}
                onOpenCodeIde={(line) => {
                  if (line) jumpToLine(line);
                }}
                fillHeight={fillHeight}
                activeLine={activeLine}
                feedRef={previewFeedRef}
                onFeedScroll={handlePreviewScroll}
              />
            </DoubleBezelPlate>
          ) : null}
        </div>
      )}

      {/* Slim VS Code-style Terminal Problems Drawer (only visible when errors exist and drawer is open) */}
      {showTerminalDrawer ? (
        <SdtfDiagnosticsPanel
          errors={parsed.errors}
          warnings={parsed.warnings}
          showWarnings={false}
          onJumpToDiagnostic={jumpToDiagnostic}
          onClose={() => setProblemsOpen(false)}
          compact
        />
      ) : null}

      {/* Consolidated Bottom Editor Status Bar */}
      {editorStatusBar}

      {draggingFile ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[14px] border-2 border-accent bg-accent/12 text-sm font-semibold text-accent backdrop-blur-[1px]">
          {t('studio.splitEditor.dropFileHint')}
        </div>
      ) : null}
    </div>
  );
}
