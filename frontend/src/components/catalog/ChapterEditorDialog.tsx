import { useEffect, useState } from 'react';
import { Button, DialogContent, DialogRoot } from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { catalogService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { Chapter } from '@/types';

export interface ChapterEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chapter: Chapter | null;
  onSaved?: (chapter: Chapter) => void;
}

export function ChapterEditorDialog({
  open,
  onOpenChange,
  chapter,
  onSaved,
}: ChapterEditorDialogProps) {
  const { t } = useI18n();
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const loadSubjectDetail = useCatalogStore((s) => s.loadSubjectDetail);
  const pushToast = useUIStore((s) => s.pushToast);

  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [num, setNum] = useState<number>(1);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !chapter) return;
    setName(chapter.name);
    setNameEn(chapter.name_en);
    setNum(chapter.num);
    setDescription(chapter.description);
    setError(null);
  }, [open, chapter]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!chapter) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setError(t('catalog.chapterEditor.nameRequired'));
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await catalogService.updateChapter(chapter.id, {
        name: cleanName,
        name_en: nameEn.trim(),
        num: Number.isFinite(num) ? num : chapter.num,
        description: description.trim(),
      });
      await refreshCatalog();
      await loadSubjectDetail(chapter.subject_id);
      pushToast({
        tone: 'success',
        title: t('catalog.chapterEditor.updatedToast'),
        description: updated.name,
      });
      onSaved?.(updated);
      onOpenChange(false);
    } catch (err) {
      setError(formatErrorWithI18n(err, t, 'catalog.chapterEditor.updateFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={
          chapter
            ? t('catalog.chapterEditor.titleWithName', { name: chapter.name })
            : t('catalog.chapterEditor.titleFallback')
        }
        description={t('catalog.chapterEditor.description')}
        size="md"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="rounded-[10px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
            >
              {error}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label htmlFor="ch-edit-name" className="block text-xs font-medium text-ink">
              {t('catalog.chapterEditor.nameLabel')} <span className="text-danger">*</span>
            </label>
            <input
              id="ch-edit-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-11 w-full rounded-[10px] border border-control bg-surface-card px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="ch-edit-name-en"
                className="block text-xs font-medium text-ink-secondary"
              >
                {t('catalog.chapterEditor.nameEnLabel')}
              </label>
              <input
                id="ch-edit-name-en"
                type="text"
                dir="ltr"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                className="h-11 w-full rounded-[10px] border border-control bg-surface-card px-3.5 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ch-edit-num" className="block text-xs font-medium text-ink-secondary">
                {t('catalog.chapterEditor.numLabel')}
              </label>
              <input
                id="ch-edit-num"
                type="number"
                min={0}
                value={num}
                onChange={(e) => setNum(Number(e.target.value))}
                className="h-11 w-full rounded-[10px] border border-control bg-surface-card px-3.5 font-mono text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ch-edit-desc" className="block text-xs font-medium text-ink-secondary">
              {t('catalog.chapterEditor.descLabel')}
            </label>
            <textarea
              id="ch-edit-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-[10px] border border-control bg-surface-card p-3 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? t('common.saving') : t('common.saveChanges')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </DialogRoot>
  );
}
