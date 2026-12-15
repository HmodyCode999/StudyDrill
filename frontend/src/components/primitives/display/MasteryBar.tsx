import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import type { MasterySummary } from '@/types';

export interface MasteryBarProps {
  mastery: MasterySummary;
  showLegend?: boolean;
  className?: string;
  barClassName?: string;
}

export function MasteryBar({ mastery, showLegend = false, className, barClassName }: MasteryBarProps) {
  const { t } = useI18n();
  const total = Math.max(0, mastery.total);
  const share = (n: number) => (total > 0 ? `${(Math.max(0, n) / total) * 100}%` : '0%');

  const legend = [
    { key: 'mastered', label: t('mastery.mastered'), count: mastery.mastered, swatch: 'bg-accent' },
    { key: 'learning', label: t('mastery.learningShort'), count: mastery.learning, swatch: 'bg-warning' },
    { key: 'weak', label: t('mastery.weak'), count: mastery.weak, swatch: 'sd-hatch bg-danger' },
    { key: 'new', label: t('mastery.new'), count: mastery.new, swatch: 'bg-track ring-1 ring-inset ring-control/60' },
  ] as const;

  return (
    <div className={cn('space-y-3', className)}>
      <div
        role="img"
        aria-label={t('mastery.barAria', {
          mastered: mastery.mastered,
          learning: mastery.learning,
          weak: mastery.weak,
          new: mastery.new,
        })}
        className={cn('flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-track', barClassName)}
      >
        {mastery.mastered > 0 ? (
          <span className="h-full bg-accent" style={{ width: share(mastery.mastered) }} />
        ) : null}
        {mastery.learning > 0 ? (
          <span className="h-full bg-warning" style={{ width: share(mastery.learning) }} />
        ) : null}
        {mastery.weak > 0 ? (
          <span className="sd-hatch h-full bg-danger" style={{ width: share(mastery.weak) }} />
        ) : null}
      </div>

      {showLegend ? (
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-secondary">
          {legend.map((item) => (
            <li key={item.key} className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={cn('h-2.5 w-2.5 rounded-[3px]', item.swatch)} />
              <span>{item.label}</span>
              <span className="font-semibold tabular-nums text-ink">{item.count}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
