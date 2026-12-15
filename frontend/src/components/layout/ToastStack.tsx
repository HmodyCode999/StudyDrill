import {
  IconCheckCircle,
  IconClose,
  IconErrorCircle,
  IconInfo,
  IconWarning,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { useUIStore, type ToastMessage } from '@/stores';

const TONE_ICONS: Record<ToastMessage['tone'], React.ReactNode> = {
  info: <IconInfo size={16} className="text-accent" />,
  success: <IconCheckCircle size={16} className="text-success" />,
  warning: <IconWarning size={16} className="text-warning" />,
  danger: <IconErrorCircle size={16} className="text-danger" />,
};

export function ToastStack() {
  const { t } = useI18n();
  const toasts = useUIStore((s) => s.toasts);
  const dismissToast = useUIStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 end-4 z-[var(--z-toast)] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            'sd-anim-popover sd-surface-float pointer-events-auto flex items-start gap-2.5 rounded-[14px] px-3.5 py-3 text-start'
          )}
        >
          <span className="mt-0.5 shrink-0">{TONE_ICONS[toast.tone]}</span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-ink">{toast.title}</p>
            {toast.description ? (
              <p className="mt-0.5 text-xs text-ink-secondary">{toast.description}</p>
            ) : null}
            {toast.action ? (
              <button
                type="button"
                onClick={() => {
                  const act = toast.action;
                  dismissToast(toast.id);
                  if (act) void act.onClick();
                }}
                className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-full bg-accent/15 px-3 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent/25 focus-visible:outline-2 focus-visible:outline-accent"
              >
                {toast.action.label}
              </button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label={t('common.closeToast')}
            className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-card hover:text-ink"
          >
            <IconClose size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
