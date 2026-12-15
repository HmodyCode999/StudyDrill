import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  DialogContent,
  DialogRoot,
  IconCalendar,
  IconClose,
  IconPalette,
  SubjectGlyph,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n, type TranslationKey } from '@/engine/i18n';
import {
  ACADEMIC_HUE_PRESETS,
  cn,
  computeExamCountdown,
  hexToHue,
  hslToHex,
} from '@/engine/theme';
import { catalogService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { Subject } from '@/types';

const ICON_OPTIONS: ReadonlyArray<{ key: string; labelKey: TranslationKey }> = [
  { key: 'book', labelKey: 'icons.book' },
  { key: 'books', labelKey: 'icons.books' },
  { key: 'graduation', labelKey: 'icons.graduation' },
  { key: 'shield', labelKey: 'icons.shield' },
  { key: 'lock', labelKey: 'icons.lock' },
  { key: 'database', labelKey: 'icons.database' },
  { key: 'server', labelKey: 'icons.server' },
  { key: 'network', labelKey: 'icons.network' },
  { key: 'cloud', labelKey: 'icons.cloud' },
  { key: 'cpu', labelKey: 'icons.cpu' },
  { key: 'code', labelKey: 'icons.code' },
  { key: 'terminal', labelKey: 'icons.terminal' },
  { key: 'brain', labelKey: 'icons.brain' },
  { key: 'layers', labelKey: 'icons.layers' },
  { key: 'stack', labelKey: 'icons.stack' },
  { key: 'globe', labelKey: 'icons.globe' },
  { key: 'math', labelKey: 'icons.math' },
  { key: 'atom', labelKey: 'icons.atom' },
  { key: 'flask', labelKey: 'icons.flask' },
  { key: 'dna', labelKey: 'icons.dna' },
  { key: 'medical', labelKey: 'icons.medical' },
  { key: 'chart', labelKey: 'icons.chart' },
  { key: 'scales', labelKey: 'icons.scales' },
  { key: 'translate', labelKey: 'icons.translate' },
];

export interface SubjectEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subject: Subject | null;
  onSaved?: (saved: Subject) => void;
}

export function SubjectEditorDialog({
  open,
  onOpenChange,
  subject,
  onSaved,
}: SubjectEditorDialogProps) {
  const { t } = useI18n();
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const pushToast = useUIStore((s) => s.pushToast);

  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('book');
  const [hue, setHue] = useState(214);
  const [examDate, setExamDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (subject) {
      setName(subject.name);
      setNameEn(subject.name_en);
      setCode(subject.code);
      setDescription(subject.description);
      setIcon(subject.icon || 'book');
      setHue(hexToHue(subject.color, 214));
      setExamDate(subject.exam_date ? subject.exam_date.slice(0, 10) : '');
    } else {
      setName('');
      setNameEn('');
      setCode('');
      setDescription('');
      setIcon('book');
      setHue(214);
      setExamDate('');
    }
  }, [open, subject]);

  const calibratedColor = hslToHex(hue, 76, 56);
  const countdown = computeExamCountdown(examDate || null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError(t('catalog.subjectEditor.nameRequired'));
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: trimmed,
        name_en: nameEn.trim(),
        code: code.trim(),
        description: description.trim(),
        icon,
        color: calibratedColor,
        exam_date: examDate.trim() || null,
      };
      const saved = subject
        ? await catalogService.updateSubject(subject.id, payload)
        : await catalogService.createSubject(payload);

      await refreshCatalog();
      pushToast({
        tone: 'success',
        title: subject
          ? t('catalog.subjectEditor.updatedToast')
          : t('catalog.subjectEditor.createdToast'),
        description: saved.name,
      });
      onSaved?.(saved);
      onOpenChange(false);
    } catch (err) {
      setFormError(formatErrorWithI18n(err, t, 'catalog.subjectEditor.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={
          subject
            ? t('catalog.subjectEditor.editTitle', { name: subject.name })
            : t('catalog.subjectEditor.createTitle')
        }
        description={t('catalog.subjectEditor.description')}
        size="lg"
        bodyClassName="p-4 sm:p-5"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" form="subject-editor-form" variant="primary" disabled={saving}>
              {saving
                ? t('common.saving')
                : subject
                  ? t('common.saveChanges')
                  : t('catalog.subjectEditor.createSubmit')}
            </Button>
          </>
        }
      >
        <form id="subject-editor-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {formError ? (
            <div
              role="alert"
              className="rounded-[10px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
            >
              {formError}
            </div>
          ) : null}

          {/* Live Brand Plate Preview */}
          <div className="flex items-center gap-3 rounded-[12px] border border-hairline bg-surface-subtle/70 px-3.5 py-2.5">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] transition-colors"
              style={{
                backgroundColor: `${calibratedColor}24`,
                color: calibratedColor,
                boxShadow: `inset 0 0 0 1px ${calibratedColor}45`,
              }}
            >
              <SubjectGlyph icon={icon} size={20} />
            </span>
            <div className="min-w-0 flex-1 text-start">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-semibold text-ink">
                  {name.trim() || t('catalog.subjectEditor.previewPlaceholderName')}
                </span>
                {code.trim() ? (
                  <Badge tone="neutral" className="font-mono">
                    {code.trim()}
                  </Badge>
                ) : null}
                {countdown ? (
                  <Badge tone={countdown.tone} className="font-mono">
                    {t(countdown.messageKey as TranslationKey, countdown.params)}
                  </Badge>
                ) : null}
              </div>
              {nameEn.trim() ? (
                <p dir="ltr" className="mt-0.5 truncate text-start font-mono text-xs text-ink-muted">
                  {nameEn.trim()}
                </p>
              ) : null}
            </div>
          </div>

          {/* Core Metadata */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="sub-name" className="block text-xs font-medium text-ink">
                {t('catalog.subjectEditor.nameLabel')} <span className="text-danger">*</span>
              </label>
              <input
                id="sub-name"
                type="text"
                dir="auto"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('catalog.subjectEditor.namePlaceholder')}
                className="h-11 w-full rounded-[10px] border border-control bg-surface-card px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sub-name-en" className="block text-xs font-medium text-ink-secondary">
                {t('catalog.subjectEditor.nameEnLabel')}{' '}
                <span className="text-xs text-ink-muted">{t('common.optionalParens')}</span>
              </label>
              <input
                id="sub-name-en"
                type="text"
                dir="ltr"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="Information Security"
                className="h-11 w-full rounded-[10px] border border-control bg-surface-card px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sub-code" className="block text-xs font-medium text-ink-secondary">
                {t('catalog.subjectEditor.codeLabel')}{' '}
                <span className="text-xs text-ink-muted">{t('common.optionalParens')}</span>
              </label>
              <input
                id="sub-code"
                type="text"
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="IT304"
                className="h-11 w-full rounded-[10px] border border-control bg-surface-card px-3.5 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sub-exam-date"
                className="flex items-center justify-between text-xs font-medium text-ink-secondary"
              >
                <span className="inline-flex items-center gap-1.5">
                  <IconCalendar size={14} className="text-ink-muted" />
                  {t('catalog.subjectEditor.examDateLabel')}
                </span>
                {examDate ? (
                  <button
                    type="button"
                    onClick={() => setExamDate('')}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs text-ink-muted hover:text-danger"
                  >
                    <IconClose size={11} />
                    {t('common.clear')}
                  </button>
                ) : (
                  <span className="text-xs text-ink-muted">{t('common.optional')}</span>
                )}
              </label>
              <input
                id="sub-exam-date"
                type="date"
                dir="ltr"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="h-11 w-full rounded-[10px] border border-control bg-surface-card px-3.5 font-mono text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sub-desc" className="block text-xs font-medium text-ink-secondary">
              {t('catalog.subjectEditor.descLabel')}{' '}
              <span className="text-xs text-ink-muted">{t('common.optionalParens')}</span>
            </label>
            <input
              id="sub-desc"
              type="text"
              dir="auto"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('catalog.subjectEditor.descPlaceholder')}
              className="h-11 w-full rounded-[10px] border border-control bg-surface-card px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </div>

          {/* Algorithmic Hue Picker */}
          <div className="space-y-2.5 rounded-[14px] border border-hairline bg-surface-subtle/60 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="sub-hue-slider"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink"
              >
                <IconPalette size={15} className="text-accent" />
                {t('catalog.subjectEditor.hueLabel')}
              </label>
              <span className="font-mono text-xs text-ink-secondary">
                {hue}° · {calibratedColor}
              </span>
            </div>

            <input
              id="sub-hue-slider"
              type="range"
              min={0}
              max={359}
              value={hue}
              onChange={(e) => setHue(Number(e.target.value))}
              aria-label={t('catalog.subjectEditor.hueSliderAria')}
              className="h-2.5 w-full cursor-pointer appearance-none rounded-full"
              style={{
                background:
                  'linear-gradient(to left, hsl(0 76% 56%), hsl(60 76% 56%), hsl(120 76% 56%), hsl(180 76% 56%), hsl(240 76% 56%), hsl(300 76% 56%), hsl(360 76% 56%))',
              }}
            />

            <div className="flex flex-wrap gap-1.5 pt-1">
              {ACADEMIC_HUE_PRESETS.map((preset) => {
                const isSelected = Math.abs(hue - preset.hue) <= 4;
                return (
                  <button
                    key={preset.hue}
                    type="button"
                    onClick={() => setHue(preset.hue)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                      isSelected
                        ? 'border-accent bg-accent/14 font-semibold text-ink'
                        : 'border-hairline bg-surface-card/80 text-ink-secondary hover:text-ink'
                    )}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: preset.hex }}
                    />
                    {t(preset.labelKey as TranslationKey)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Icon Selector */}
          <div className="space-y-2 rounded-[12px] border border-hairline bg-surface-subtle/60 p-3">
            <span className="block text-xs font-semibold text-ink">
              {t('catalog.subjectEditor.iconLabel')}
            </span>
            <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
              {ICON_OPTIONS.map((opt) => {
                const active = icon === opt.key;
                const label = t(opt.labelKey);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setIcon(opt.key)}
                    aria-pressed={active}
                    aria-label={label}
                    className={cn(
                      'flex h-9 cursor-pointer items-center justify-center rounded-[9px] border transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                      active
                        ? 'border-accent bg-accent/14 text-accent'
                        : 'border-hairline bg-surface-card text-ink-secondary hover:border-control/60 hover:text-ink'
                    )}
                  >
                    <SubjectGlyph icon={opt.key} size={17} />
                  </button>
                );
              })}
            </div>
          </div>
        </form>
      </DialogContent>
    </DialogRoot>
  );
}
