import { useState } from 'react';
import {
  Button,
  DoubleBezelPlate,
  IconArrowRight,
  SubjectGlyph,
} from '@/components/primitives';
import { useI18n, type TranslationKey } from '@/engine/i18n';
import { ACADEMIC_HUE_PRESETS, cn, hslToHex } from '@/engine/theme';

export interface ManualSubjectFormProps {
  saving: boolean;
  onSubmit: (payload: {
    name: string;
    name_en: string;
    code: string;
    description: string;
    color: string;
    exam_date: string | null;
  }) => Promise<boolean>;
}

export function ManualSubjectForm({ saving, onSubmit }: ManualSubjectFormProps) {
  const { t } = useI18n();
  const [subName, setSubName] = useState('');
  const [subNameEn, setSubNameEn] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subDesc, setSubDesc] = useState('');
  const [subHue, setSubHue] = useState(214);
  const [subExamDate, setSubExamDate] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!subName.trim()) return;
    const ok = await onSubmit({
      name: subName.trim(),
      name_en: subNameEn.trim(),
      code: subCode.trim(),
      description: subDesc.trim(),
      color: hslToHex(subHue, 76, 56),
      exam_date: subExamDate.trim() || null,
    });
    if (ok) {
      setSubName('');
      setSubNameEn('');
      setSubCode('');
      setSubDesc('');
      setSubExamDate('');
    }
  };

  return (
    <DoubleBezelPlate padding="md">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="flex items-center gap-3 border-b border-hairline pb-3">
          <span
            className="flex h-10 w-10 items-center justify-center rounded-[10px]"
            style={{
              backgroundColor: `${hslToHex(subHue, 76, 56)}24`,
              color: hslToHex(subHue, 76, 56),
            }}
          >
            <SubjectGlyph icon="book" size={20} />
          </span>
          <h2 className="text-sm font-semibold text-ink">
            {t('studio.view.manualSubjectTitle')}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="st-sub-name" className="block text-xs font-medium text-ink">
              {t('catalog.subjectEditor.nameLabel')} <span className="text-danger">*</span>
            </label>
            <input
              id="st-sub-name"
              type="text"
              required
              value={subName}
              onChange={(e) => setSubName(e.target.value)}
              placeholder={t('studio.view.manualSubjectNamePlaceholder')}
              className="h-11 w-full rounded-[10px] border border-control bg-surface-subtle px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="st-sub-name-en"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t('catalog.subjectEditor.nameEnLabel')}
            </label>
            <input
              id="st-sub-name-en"
              type="text"
              dir="ltr"
              value={subNameEn}
              onChange={(e) => setSubNameEn(e.target.value)}
              placeholder="Software Engineering"
              className="h-11 w-full rounded-[10px] border border-control bg-surface-subtle px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="st-sub-code"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t('studio.view.academicCodeLabel')}
            </label>
            <input
              id="st-sub-code"
              type="text"
              dir="ltr"
              value={subCode}
              onChange={(e) => setSubCode(e.target.value)}
              placeholder="CS310"
              className="h-11 w-full rounded-[10px] border border-control bg-surface-subtle px-3.5 font-mono text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="st-sub-date"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t('studio.view.examDateOptional')}
            </label>
            <input
              id="st-sub-date"
              type="date"
              dir="ltr"
              value={subExamDate}
              onChange={(e) => setSubExamDate(e.target.value)}
              className="h-11 w-full rounded-[10px] border border-control bg-surface-subtle px-3.5 font-mono text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="st-sub-desc" className="block text-xs font-medium text-ink-secondary">
            {t('studio.view.subjectDescLabel')}
          </label>
          <input
            id="st-sub-desc"
            type="text"
            value={subDesc}
            onChange={(e) => setSubDesc(e.target.value)}
            placeholder={t('studio.view.subjectDescPlaceholder')}
            className="h-11 w-full rounded-[10px] border border-control bg-surface-subtle px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink">{t('studio.view.subjectHueLabel')}</span>
            <span className="font-mono text-ink-muted">
              {subHue}° · {hslToHex(subHue, 76, 56)}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ACADEMIC_HUE_PRESETS.map((p) => (
              <button
                key={p.hue}
                type="button"
                onClick={() => setSubHue(p.hue)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs',
                  Math.abs(subHue - p.hue) <= 4
                    ? 'border-accent bg-accent/14 font-semibold text-ink'
                    : 'border-hairline bg-surface-subtle text-ink-secondary'
                )}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: p.hex }}
                />
                {t(p.labelKey as TranslationKey)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end border-t border-hairline pt-3">
          <Button
            type="submit"
            variant="primary"
            trailingIcon={<IconArrowRight size={14} className="rtl:-scale-x-100" />}
            disabled={saving || !subName.trim()}
          >
            {saving ? t('studio.view.creating') : t('studio.view.createAndOpenSubject')}
          </Button>
        </div>
      </form>
    </DoubleBezelPlate>
  );
}

export interface ManualChapterFormProps {
  subjectName: string;
  defaultNum: number;
  saving: boolean;
  onSubmit: (payload: {
    name: string;
    name_en: string;
    num: number;
    description: string;
  }) => Promise<boolean>;
}

export function ManualChapterForm({
  subjectName,
  defaultNum,
  saving,
  onSubmit,
}: ManualChapterFormProps) {
  const { t } = useI18n();
  const [chName, setChName] = useState('');
  const [chNameEn, setChNameEn] = useState('');
  const [chNum, setChNum] = useState<number>(defaultNum);
  const [chDesc, setChDesc] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!chName.trim()) return;
    const ok = await onSubmit({
      name: chName.trim(),
      name_en: chNameEn.trim(),
      num: Number.isFinite(chNum) ? chNum : defaultNum,
      description: chDesc.trim(),
    });
    if (ok) {
      setChName('');
      setChNameEn('');
      setChDesc('');
    }
  };

  return (
    <DoubleBezelPlate padding="md">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <h2 className="text-sm font-semibold text-ink">
          {t('studio.view.manualChapterTitle', { name: subjectName })}
        </h2>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="st-ch-name" className="block text-xs font-medium text-ink">
              {t('catalog.chapterEditor.nameLabel')} <span className="text-danger">*</span>
            </label>
            <input
              id="st-ch-name"
              type="text"
              required
              value={chName}
              onChange={(e) => setChName(e.target.value)}
              placeholder={t('studio.view.manualChapterNamePlaceholder')}
              className="h-11 w-full rounded-[10px] border border-control bg-surface-subtle px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="st-ch-num" className="block text-xs font-medium text-ink-secondary">
              {t('catalog.chapterEditor.numLabel')}
            </label>
            <input
              id="st-ch-num"
              type="number"
              min={1}
              value={chNum}
              onChange={(e) => setChNum(Number(e.target.value))}
              className="h-11 w-full rounded-[10px] border border-control bg-surface-subtle px-3.5 font-mono text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="st-ch-name-en"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t('catalog.chapterEditor.nameEnLabel')}
            </label>
            <input
              id="st-ch-name-en"
              type="text"
              dir="ltr"
              value={chNameEn}
              onChange={(e) => setChNameEn(e.target.value)}
              placeholder="Chapter 2: Symmetric Cryptography"
              className="h-11 w-full rounded-[10px] border border-control bg-surface-subtle px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="st-ch-desc" className="block text-xs font-medium text-ink-secondary">
              {t('catalog.subjectEditor.descLabel')}
            </label>
            <input
              id="st-ch-desc"
              type="text"
              value={chDesc}
              onChange={(e) => setChDesc(e.target.value)}
              placeholder={t('studio.view.shortDescPlaceholder')}
              className="h-11 w-full rounded-[10px] border border-control bg-surface-subtle px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-hairline pt-3">
          <Button
            type="submit"
            variant="primary"
            trailingIcon={<IconArrowRight size={14} className="rtl:-scale-x-100" />}
            disabled={saving || !chName.trim()}
          >
            {saving ? t('studio.view.creating') : t('studio.view.createAndOpenChapter')}
          </Button>
        </div>
      </form>
    </DoubleBezelPlate>
  );
}
