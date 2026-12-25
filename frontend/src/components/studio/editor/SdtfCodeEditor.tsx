import {
  useMemo,
  useRef,
  type ClipboardEvent,
  type DragEvent,
  type RefObject,
  type UIEvent,
} from 'react';
import { tokenizeSdtfDocument, type SdtfTokenKind } from '@/engine/sdtf';
import { cn } from '@/engine/theme';
import type { SdtfDiagnostic } from '@/types';

export interface SdtfCodeEditorProps {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  diagnostics: readonly SdtfDiagnostic[];
  activeLine: number | null;
  ghostExample?: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  backdropRef?: RefObject<HTMLDivElement | null>;
  onCursorChange: () => void;
  onScroll?: (event: UIEvent<HTMLTextAreaElement>) => void;
  onPaste?: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave?: () => void;
  onDrop?: (event: DragEvent<HTMLDivElement>) => void;
  draggingFile?: boolean;
  dropHint?: string;
  fillHeight?: boolean;
  readOnly?: boolean;
  ariaLabel?: string;
}

const TOKEN_CLASS: Record<SdtfTokenKind, string> = {
  'header-sigil': 'sd-sdtf-tok-header-sigil',
  'header-title': 'sd-sdtf-tok-header-title',
  'header-meta': 'sd-sdtf-tok-header-meta',
  pipe: 'sd-sdtf-tok-pipe',
  'id-tag': 'sd-sdtf-tok-id-tag',
  'directive-key': 'sd-sdtf-tok-directive-key',
  'directive-value': 'sd-sdtf-tok-directive-value',
  'ans-key': 'sd-sdtf-tok-ans-key',
  'ans-value': 'sd-sdtf-tok-ans-value',
  'prompt-prefix': 'sd-sdtf-tok-prompt-prefix',
  'prompt-text': 'sd-sdtf-tok-prompt-text',
  'option-star': 'sd-sdtf-tok-option-star',
  'option-letter': 'sd-sdtf-tok-option-letter',
  'option-letter-correct': 'sd-sdtf-tok-option-letter-correct',
  'option-text': 'sd-sdtf-tok-option-text',
  'option-text-correct': 'sd-sdtf-tok-option-text-correct',
  'feedback-key': 'sd-sdtf-tok-feedback-key',
  'feedback-text': 'sd-sdtf-tok-feedback-text',
  'order-num': 'sd-sdtf-tok-order-num',
  'order-text': 'sd-sdtf-tok-order-text',
  'bullet-marker': 'sd-sdtf-tok-bullet-marker',
  'bullet-heading': 'sd-sdtf-tok-bullet-heading',
  'bullet-text': 'sd-sdtf-tok-bullet-text',
  separator: 'sd-sdtf-tok-separator',
  fence: 'sd-sdtf-tok-fence',
  plain: 'sd-sdtf-tok-plain',
};

export function SdtfCodeEditor({
  id = 'sdtf-split-textarea',
  value,
  onChange,
  diagnostics,
  activeLine,
  ghostExample = '',
  textareaRef,
  backdropRef: externalBackdropRef,
  onCursorChange,
  onScroll,
  onPaste,
  onDragOver,
  onDragLeave,
  onDrop,
  draggingFile = false,
  dropHint,
  fillHeight = false,
  readOnly = false,
  ariaLabel,
}: SdtfCodeEditorProps) {
  const internalBackdropRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = externalBackdropRef ?? internalBackdropRef;
  const isEmpty = value.length === 0;

  const tokenizedLines = useMemo(
    () => (isEmpty ? [] : tokenizeSdtfDocument(value, diagnostics)),
    [isEmpty, value, diagnostics]
  );

  const ghostLines = useMemo(
    () => (isEmpty && ghostExample ? tokenizeSdtfDocument(ghostExample, []) : []),
    [isEmpty, ghostExample]
  );

  const handleScroll = (event: UIEvent<HTMLTextAreaElement>) => {
    const el = event.currentTarget;
    if (backdropRef.current) {
      backdropRef.current.scrollTop = el.scrollTop;
      backdropRef.current.scrollLeft = el.scrollLeft;
    }
    onScroll?.(event);
  };

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={cn(
        'relative flex min-h-0 flex-1 overflow-hidden rounded-[10px] border bg-surface-subtle transition-colors focus-within:border-accent',
        draggingFile ? 'border-accent ring-2 ring-accent/30' : 'border-control',
        fillHeight ? 'min-h-[180px]' : 'min-h-[260px] max-h-[440px]'
      )}
    >
      {/* Syntax-highlighted backdrop (or Ghost Example when empty) */}
      <div
        ref={backdropRef}
        aria-hidden="true"
        data-testid="sdtf-highlight-layer"
        className="sd-sdtf-surface pointer-events-none absolute inset-0 overflow-hidden p-3.5 select-none"
      >
        {isEmpty && ghostLines.length > 0 ? (
          <div data-testid="sdtf-ghost-placeholder" className="opacity-40">
            {ghostLines.map((line) => (
              <div key={line.lineNumber} dir="auto" className="min-h-[24px]">
                {line.tokens.length === 0 ? (
                  '\u200B'
                ) : (
                  line.tokens.map((tok, i) => (
                    <span key={i} className={TOKEN_CLASS[tok.kind]}>
                      {tok.text}
                    </span>
                  ))
                )}
              </div>
            ))}
          </div>
        ) : (
          tokenizedLines.map((line) => {
            const isActive = activeLine === line.lineNumber;
            return (
              <div
                key={line.lineNumber}
                dir="auto"
                data-line-number={line.lineNumber}
                data-line-severity={line.severity ?? undefined}
                className={cn(
                  'min-h-[24px] rounded-[3px]',
                  line.severity === 'error'
                    ? 'sd-sdtf-line-error'
                    : line.severity === 'warning'
                      ? 'sd-sdtf-line-warning'
                      : isActive
                        ? 'sd-sdtf-line-active'
                        : undefined
                )}
              >
                {line.tokens.length === 0 ? (
                  '\u200B'
                ) : (
                  line.tokens.map((tok, i) => (
                    <span
                      key={i}
                      className={cn(
                        TOKEN_CLASS[tok.kind],
                        tok.diagnostic === 'error' && 'sd-sdtf-diag-error',
                        tok.diagnostic === 'warning' && 'sd-sdtf-diag-warning'
                      )}
                    >
                      {tok.text}
                    </span>
                  ))
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Transparent interactive textarea aligned pixel-for-pixel over backdrop */}
      <textarea
        id={id}
        ref={textareaRef}
        dir="auto"
        aria-label={ariaLabel}
        value={value}
        readOnly={readOnly}
        onChange={(e) => {
          onChange(e.target.value);
          onCursorChange();
        }}
        onClick={onCursorChange}
        onKeyUp={onCursorChange}
        onSelect={onCursorChange}
        onScroll={handleScroll}
        onPaste={onPaste}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        className="sd-sdtf-surface sd-sdtf-textarea sd-scroll-quiet relative z-10 h-full w-full flex-1 resize-none overflow-y-auto border-0 p-3.5 focus:outline-none"
      />

      {draggingFile && dropHint ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[10px] bg-accent/12 text-xs font-semibold text-accent backdrop-blur-[1px]">
          {dropHint}
        </div>
      ) : null}
    </div>
  );
}
