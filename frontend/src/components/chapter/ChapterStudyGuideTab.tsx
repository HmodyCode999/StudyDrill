import { useEffect, useMemo, useState } from 'react';
import {
  ActionPillButton,
  BidiText,
  Button,
  DialogContent,
  DialogRoot,
  DoubleBezelPlate,
  EmptyState,
  IconBook,
  IconEdit,
  IconPlus,
  IconTrash,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { extractStudyGuides, type StudyGuideEntry } from '@/engine/studyGuide';
import { cn } from '@/engine/theme';
import { catalogService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { ChapterDetail } from '@/types';
import { StudyGuideRenderer, type StudyGuideFontScale } from './StudyGuideRenderer';

const FONT_SCALE_STORAGE_KEY = 'studydrill.sg.fontScale';

function loadInitialFontScale(): StudyGuideFontScale {
  try {
    const saved = window.localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
  } catch {
    // Ignore storage restrictions
  }
  return 'md';
}

export interface ChapterStudyGuideTabProps {
  chapter: ChapterDetail;
  onOpenStudio?: () => void;
}

export function ChapterStudyGuideTab({
  chapter,
  onOpenStudio,
}: ChapterStudyGuideTabProps) {
  const { t } = useI18n();
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);
  const pushToast = useUIStore((s) => s.pushToast);

  const guides = useMemo<StudyGuideEntry[]>(
    () => extractStudyGuides(chapter.meta),
    [chapter.meta]
  );

  const [activeId, setActiveId] = useState<string>(guides[0]?.id ?? '');
  const [fontScale, setFontScale] = useState<StudyGuideFontScale>(loadInitialFontScale);
  const [editorOpen, setEditorOpen] = useState(false);

  const handleFontScale = (next: StudyGuideFontScale) => {
    setFontScale(next);
    try {
      window.localStorage.setItem(FONT_SCALE_STORAGE_KEY, next);
    } catch {
      // Ignore storage restrictions
    }
  };
  const [editingEntry, setEditingEntry] = useState<StudyGuideEntry | null>(null);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftStripImages, setDraftStripImages] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (guides.length === 0) {
      setActiveId('');
      return;
    }
    if (!guides.some((g) => g.id === activeId)) {
      setActiveId(guides[0]!.id);
    }
  }, [guides, activeId]);

  const activeGuide = guides.find((g) => g.id === activeId) ?? guides[0] ?? null;

  const openAddDialog = () => {
    setEditingEntry(null);
    setDraftTitle(`Part ${guides.length + 1}`);
    setDraftContent('');
    setDraftStripImages(true);
    setEditorOpen(true);
  };

  const openEditDialog = (entry: StudyGuideEntry) => {
    setEditingEntry(entry);
    setDraftTitle(entry.title);
    setDraftContent(entry.content);
    setDraftStripImages(entry.stripImages);
    setEditorOpen(true);
  };

  const persistGuides = async (nextGuides: StudyGuideEntry[], selectId?: string) => {
    setSaving(true);
    try {
      const nextMeta: Record<string, unknown> = {
        ...(chapter.meta ?? {}),
        study_guides: nextGuides,
      };
      await catalogService.updateChapter(chapter.id, { meta: nextMeta });
      await loadChapterDetail(chapter.id);
      if (selectId) setActiveId(selectId);
      return true;
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.studyGuide.saveError'),
        description: formatErrorWithI18n(err, t),
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    const cleanTitle = draftTitle.trim();
    const cleanContent = draftContent.trim();
    if (!cleanTitle || !cleanContent) return;

    const now = new Date().toISOString();
    let nextGuides: StudyGuideEntry[];
    let nextSelectId: string;

    if (editingEntry) {
      nextSelectId = editingEntry.id;
      nextGuides = guides.map((g) =>
        g.id === editingEntry.id
          ? {
              ...g,
              title: cleanTitle,
              content: cleanContent,
              stripImages: draftStripImages,
              updatedAt: now,
            }
          : g
      );
    } else {
      nextSelectId = `sg-${Date.now()}`;
      nextGuides = [
        ...guides,
        {
          id: nextSelectId,
          title: cleanTitle,
          content: cleanContent,
          stripImages: draftStripImages,
          updatedAt: now,
        },
      ];
    }

    const ok = await persistGuides(nextGuides, nextSelectId);
    if (ok) {
      setEditorOpen(false);
      pushToast({
        tone: 'success',
        title: t('chapter.studyGuide.savedToast', { title: cleanTitle }),
      });
    }
  };

  const handleDelete = async (entry: StudyGuideEntry) => {
    const nextGuides = guides.filter((g) => g.id !== entry.id);
    const ok = await persistGuides(nextGuides, nextGuides[0]?.id ?? '');
    if (ok) {
      pushToast({
        tone: 'info',
        title: t('chapter.studyGuide.deletedToast', { title: entry.title }),
      });
    }
  };

  return (
    <div className="space-y-5">
      {guides.length === 0 ? (
        <EmptyState
          icon={<IconBook size={26} />}
          title={t('chapter.studyGuide.emptyTitle')}
          description={t('chapter.studyGuide.emptyDesc')}
          action={
            <ActionPillButton icon={<IconPlus size={15} />} onClick={openAddDialog}>
              {t('chapter.studyGuide.emptyAction')}
            </ActionPillButton>
          }
        />
      ) : (
        <>
          {/* Parts Strip + Add Button */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {guides.map((g) => {
                const selected = activeGuide?.id === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setActiveId(g.id)}
                    className={cn(
                      'inline-flex h-9 cursor-pointer items-center gap-2 rounded-[10px] border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                      selected
                        ? 'border-accent bg-accent/14 font-semibold text-ink'
                        : 'border-hairline bg-surface-card text-ink-secondary hover:border-control hover:text-ink'
                    )}
                  >
                    <BidiText>{g.title}</BidiText>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeGuide ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={<IconEdit size={14} />}
                    onClick={() => openEditDialog(activeGuide)}
                  >
                    {t('chapter.studyGuide.editPartBtn')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={<IconTrash size={14} />}
                    disabled={saving}
                    onClick={() => void handleDelete(activeGuide)}
                  >
                    {t('chapter.studyGuide.deletePartBtn')}
                  </Button>
                </>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<IconPlus size={14} />}
                onClick={openAddDialog}
              >
                {t('chapter.studyGuide.addPartBtn')}
              </Button>
            </div>
          </div>

          {/* Focused Reading Surface */}
          {activeGuide ? (
            <DoubleBezelPlate padding="none" className="p-5 sm:p-8">
              <div className="mx-auto max-w-[820px] space-y-6">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3.5 text-start">
                  <h2 className="text-xl font-bold tracking-tight text-ink">
                    <BidiText>{activeGuide.title}</BidiText>
                  </h2>
                  <div
                    role="group"
                    aria-label="Font size"
                    className="inline-flex items-center rounded-[9px] border border-hairline bg-surface-subtle p-0.5"
                  >
                    {(
                      [
                        { id: 'sm', label: 'A-' },
                        { id: 'md', label: 'A' },
                        { id: 'lg', label: 'A+' },
                      ] as const
                    ).map((opt) => {
                      const active = fontScale === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleFontScale(opt.id)}
                          className={cn(
                            'h-7 min-w-8 cursor-pointer rounded-[7px] px-2 font-mono text-xs font-semibold transition-colors',
                            active
                              ? 'bg-surface-card text-ink shadow-xs'
                              : 'text-ink-muted hover:text-ink'
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </header>

                <StudyGuideRenderer
                  content={activeGuide.content}
                  stripImages={activeGuide.stripImages}
                  fontScale={fontScale}
                  onOpenStudio={onOpenStudio}
                />
              </div>
            </DoubleBezelPlate>
          ) : null}
        </>
      )}

      {/* Paste / Edit Study Guide Part Dialog */}
      <DialogRoot open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent
          title={
            editingEntry
              ? t('chapter.studyGuide.dialogEditTitle')
              : t('chapter.studyGuide.dialogAddTitle')
          }
          description={t('chapter.studyGuide.subtitle')}
          size="xl"
        >
          <div className="space-y-4 text-start">
            <div className="space-y-1.5">
              <label
                htmlFor="sg-part-title"
                className="block text-xs font-semibold text-ink-secondary"
              >
                {t('chapter.studyGuide.partTitleLabel')}
              </label>
              <input
                id="sg-part-title"
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder={t('chapter.studyGuide.partTitlePlaceholder')}
                className="h-10 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="sg-part-content"
                className="block text-xs font-semibold text-ink-secondary"
              >
                {t('chapter.studyGuide.partContentLabel')}
              </label>
              <textarea
                id="sg-part-content"
                rows={13}
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                placeholder={t('chapter.studyGuide.partContentPlaceholder')}
                className="sd-scroll-quiet w-full rounded-[10px] border border-control bg-surface-subtle p-3 text-sm leading-relaxed text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={draftStripImages}
                onChange={(e) => setDraftStripImages(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
              <span>{t('chapter.studyGuide.stripImagesLabel')}</span>
            </label>

            <div className="flex justify-end gap-2 border-t border-hairline pt-3">
              <Button
                variant="ghost"
                size="md"
                onClick={() => setEditorOpen(false)}
                disabled={saving}
              >
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={saving || !draftTitle.trim() || !draftContent.trim()}
                onClick={() => void handleSave()}
              >
                {saving ? t('common.saving') : t('chapter.studyGuide.savePartBtn')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </DialogRoot>
    </div>
  );
}
