import { useState } from 'react';
import {
  IconCheck,
  IconClose,
  IconCopy,
  IconErrorCircle,
  IconLightbulb,
  IconTerminal,
  IconWarning,
} from '@/components/primitives';
import {
  formatSdtfDiagnostic,
  formatSdtfDiagnosticHint,
  useI18n,
  type TranslationKey,
} from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { studioService } from '@/services';
import type { SdtfDiagnostic, SdtfDiagnosticCategory } from '@/types';

const CATEGORY_LABEL_KEY: Record<SdtfDiagnosticCategory, TranslationKey> = {
  syntax: 'sdtf.category.syntax',
  structure: 'sdtf.category.structure',
  answer: 'sdtf.category.answer',
  directive: 'sdtf.category.directive',
  style: 'sdtf.category.style',
};

export interface SdtfDiagnosticsPanelProps {
  errors: readonly SdtfDiagnostic[];
  warnings?: readonly SdtfDiagnostic[];
  showWarnings?: boolean;
  onJumpToDiagnostic: (diag: SdtfDiagnostic) => void;
  onClose?: () => void;
  compact?: boolean;
}

export function SdtfDiagnosticsPanel({
  errors,
  warnings = [],
  showWarnings = false,
  onJumpToDiagnostic,
  onClose,
  compact = false,
}: SdtfDiagnosticsPanelProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const visibleItems = showWarnings ? [...errors, ...warnings] : [...errors];

  if (visibleItems.length === 0) return null;

  const handleCopyAll = async () => {
    const formatted = visibleItems
      .map((diag) => {
        const pos =
          diag.column !== undefined
            ? `Ln ${diag.line}, Col ${diag.column}`
            : `Ln ${diag.line}`;
        const token = diag.offendingText ? ` | Token: "${diag.offendingText}"` : '';
        return `[${diag.code}] (${pos}): ${formatSdtfDiagnostic(diag, t)}${token}`;
      })
      .join('\n');
    try {
      await studioService.copyToClipboard(formatted);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Non-blocking clipboard fallback
    }
  };

  return (
    <div
      data-testid="sdtf-diagnostics-panel"
      className="shrink-0 overflow-hidden rounded-[9px] border border-hairline bg-surface-card/95 shadow-xs"
    >
      {/* Slim Terminal Header */}
      <div className="flex h-7 items-center justify-between gap-2 border-b border-hairline bg-surface-subtle/90 px-2.5 text-[11px]">
        <div className="flex items-center gap-2 font-medium text-ink">
          <IconTerminal size={13} className="text-accent" />
          <span>{t('studio.splitEditor.terminalProblemsTitle')}</span>
          {errors.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-danger/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-danger tabular-nums">
              <IconErrorCircle size={11} />
              <span>{errors.length}</span>
            </span>
          ) : null}
          {showWarnings && warnings.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-warning tabular-nums">
              <IconWarning size={11} />
              <span>{warnings.length}</span>
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleCopyAll()}
            className="inline-flex h-5 cursor-pointer items-center gap-1 rounded px-1.5 text-[10px] font-medium text-ink-secondary transition-colors hover:bg-surface-card hover:text-ink"
          >
            {copied ? (
              <IconCheck size={11} className="text-success" />
            ) : (
              <IconCopy size={11} />
            )}
            <span>
              {copied
                ? t('studio.splitEditor.copiedErrorsBtn')
                : t('studio.splitEditor.copyErrorsBtn')}
            </span>
          </button>

          {onClose ? (
            <button
              type="button"
              aria-label={t('common.close')}
              onClick={onClose}
              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-ink-muted transition-colors hover:bg-surface-card hover:text-ink"
            >
              <IconClose size={12} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Dense Terminal Problem Rows */}
      <div
        className={cn(
          'sd-scroll-quiet divide-y divide-hairline/70 overflow-y-auto',
          compact ? 'max-h-24' : 'max-h-32'
        )}
      >
        {visibleItems.map((diag, idx) => {
          const isError = diag.severity === 'error';
          const catKey = diag.category ? CATEGORY_LABEL_KEY[diag.category] : null;
          const hint = formatSdtfDiagnosticHint(diag, t);

          return (
            <button
              key={`${diag.severity}-${diag.code}-${diag.line}-${diag.column ?? 0}-${idx}`}
              type="button"
              onClick={() => onJumpToDiagnostic(diag)}
              className="flex w-full cursor-pointer items-start gap-2 px-2.5 py-1.5 text-start text-[11px] transition-colors hover:bg-surface-subtle/80"
            >
              {isError ? (
                <IconErrorCircle size={13} className="mt-0.5 shrink-0 text-danger" />
              ) : (
                <IconWarning size={13} className="mt-0.5 shrink-0 text-warning" />
              )}

              <span className="min-w-0 flex-1 space-y-0.5">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span
                    dir="ltr"
                    className="shrink-0 rounded bg-surface-subtle px-1 py-0.25 font-mono text-[10px] font-semibold text-ink-secondary tabular-nums"
                  >
                    {diag.column !== undefined
                      ? `Ln ${diag.line}, Col ${diag.column}`
                      : `Ln ${diag.line}`}
                  </span>

                  {catKey ? (
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.25 text-[10px] font-semibold',
                        isError
                          ? 'bg-danger/14 text-danger'
                          : 'bg-warning/14 text-warning'
                      )}
                    >
                      {t(catKey)}
                    </span>
                  ) : null}

                  <span
                    dir="ltr"
                    className={cn(
                      'font-mono text-[10px] font-semibold',
                      isError ? 'text-danger' : 'text-warning'
                    )}
                  >
                    {diag.code}
                  </span>

                  {diag.offendingText ? (
                    <code
                      dir="ltr"
                      className="max-w-[160px] truncate rounded border border-hairline bg-surface-subtle px-1 font-mono text-[10px] text-ink"
                    >
                      {diag.offendingText}
                    </code>
                  ) : null}

                  <span className="text-ink">{formatSdtfDiagnostic(diag, t)}</span>
                </span>

                {hint ? (
                  <span className="flex items-center gap-1 text-[10px] text-ink-muted">
                    <IconLightbulb size={11} className="shrink-0 text-accent" />
                    <span className="truncate">{hint}</span>
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
