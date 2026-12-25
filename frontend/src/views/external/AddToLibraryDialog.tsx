import { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  DialogContent,
  DialogRoot,
  IconBooks,
  IconCheckCircle,
  IconFolder,
  IconInbox,
  IconPlus,
  SegmentedControl,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { catalogService, studioService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { SdtfParseResult } from '@/types';

type ImportDestinationMode = 'general' | 'new_chapter' | 'existing_chapter' | 'new_subject';

const SUBJECT_OR_CHAPTER_HEADER_RE = /^\s*(?:#\s*Subject|##\s*Chapter)\s*:/i;

function stripSubjectAndChapterHeaders(rawText: string): string {
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => !SUBJECT_OR_CHAPTER_HEADER_RE.test(line))
    .join('\n')
    .trim();
}

function filenameToTitle(filename: string): string {
  return filename.replace(/\.(sdtf|txt)$/i, '').replace(/[_-]+/g, ' ').trim();
}

export interface AddToLibraryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceText: string;
  filename: string;
  parsed: SdtfParseResult;
}

export function AddToLibraryDialog({
  open,
  onOpenChange,
  sourceText,
  filename,
  parsed,
}: AddToLibraryDialogProps) {
  const { t } = useI18n();
  const subjects = useCatalogStore((s) => s.subjects);
  const chaptersBySubject = useCatalogStore((s) => s.chaptersBySubject);
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const loadSubjectDetail = useCatalogStore((s) => s.loadSubjectDetail);
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);
  const navigate = useUIStore((s) => s.navigate);
  const pushToast = useUIStore((s) => s.pushToast);

  const defaultChapterName = useMemo(
    () => parsed.chapters[0]?.name || filenameToTitle(filename) || t('studio.external.defaultChapterName'),
    [parsed.chapters, filename, t]
  );

  const defaultSubjectName = useMemo(
    () => parsed.subjects[0]?.name || filenameToTitle(filename) || t('studio.external.defaultSubjectName'),
    [parsed.subjects, filename, t]
  );

  const [mode, setMode] = useState<ImportDestinationMode>(
    subjects.length > 0 ? 'new_chapter' : 'general'
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(subjects[0]?.id ?? '');
  const [selectedChapterId, setSelectedChapterId] = useState<string>('');
  const [chapterName, setChapterName] = useState(defaultChapterName);
  const [newSubjectName, setNewSubjectName] = useState(defaultSubjectName);
  const [newSubjectCode, setNewSubjectCode] = useState(parsed.subjects[0]?.code ?? '');
  const [importing, setImporting] = useState(false);

  const subjectChapters = useMemo(
    () => (selectedSubjectId ? chaptersBySubject[selectedSubjectId] ?? [] : []),
    [chaptersBySubject, selectedSubjectId]
  );

  useEffect(() => {
    if (!open) return;
    setMode(subjects.length > 0 ? 'new_chapter' : 'general');
    setSelectedSubjectId(subjects[0]?.id ?? '');
    setChapterName(defaultChapterName);
    setNewSubjectName(defaultSubjectName);
    setNewSubjectCode(parsed.subjects[0]?.code ?? '');
  }, [open, subjects, defaultChapterName, defaultSubjectName, parsed.subjects]);

  useEffect(() => {
    if (subjectChapters.length > 0) {
      setSelectedChapterId((prev) =>
        subjectChapters.some((ch) => ch.id === prev) ? prev : subjectChapters[0]!.id
      );
    } else {
      setSelectedChapterId('');
    }
  }, [subjectChapters]);

  const canSubmit =
    !importing &&
    parsed.valid &&
    sourceText.trim().length > 0 &&
    (mode === 'general'
      ? Boolean(chapterName.trim())
      : mode === 'new_chapter'
        ? Boolean(selectedSubjectId && chapterName.trim())
        : mode === 'existing_chapter'
          ? Boolean(selectedSubjectId && selectedChapterId)
          : Boolean(newSubjectName.trim() && chapterName.trim()));

  const handleImportCopy = async () => {
    if (!canSubmit) return;
    setImporting(true);
    try {
      const strippedCopy = stripSubjectAndChapterHeaders(sourceText);
      let targetSubjectId: string | null = selectedSubjectId;
      let targetChapterId: string | null = selectedChapterId;
      let payloadToImport = strippedCopy;

      if (mode === 'general') {
        targetSubjectId = null;
        targetChapterId = null;
        payloadToImport = `## Chapter: ${chapterName.trim()}\n\n${strippedCopy}`;
      } else if (mode === 'new_subject') {
        const createdSub = await catalogService.createSubject({
          name: newSubjectName.trim(),
          name_en: parsed.subjects[0]?.name_en ?? '',
          code: newSubjectCode.trim(),
        });
        targetSubjectId = createdSub.id;
        const createdCh = await catalogService.createChapter({
          subject_id: createdSub.id,
          name: chapterName.trim(),
          name_en: parsed.chapters[0]?.name_en ?? '',
          num: 1,
        });
        targetChapterId = createdCh.id;
      } else if (mode === 'new_chapter') {
        const createdCh = await catalogService.createChapter({
          subject_id: selectedSubjectId,
          name: chapterName.trim(),
          name_en: parsed.chapters[0]?.name_en ?? '',
          num: subjectChapters.length + 1,
        });
        targetChapterId = createdCh.id;
      }

      const result = await studioService.importSdtfBundle(
        payloadToImport,
        targetSubjectId,
        targetChapterId,
        null
      );

      if (!result.ok) {
        pushToast({
          tone: 'danger',
          title: t('studio.view.importValidationFailed'),
          description: result.errors[0]?.message,
        });
        return;
      }

      const resolvedSubId = targetSubjectId ?? result.created_subjects[0] ?? 'general';
      const resolvedChId = targetChapterId ?? result.created_chapters[0] ?? null;

      await refreshCatalog();
      if (resolvedSubId) await loadSubjectDetail(resolvedSubId);
      if (resolvedChId) await loadChapterDetail(resolvedChId);

      onOpenChange(false);
      pushToast(
        {
          tone: 'success',
          title: t('studio.external.addedToLibraryTitle'),
          description: t('studio.external.addedToLibraryDesc', {
            questions: result.created_questions.length,
            topics: result.created_topics.length,
          }),
          action: resolvedChId
            ? {
                label: t('studio.external.openInLibraryBtn'),
                onClick: () =>
                  navigate({
                    view: 'chapter',
                    subjectId: resolvedSubId,
                    chapterId: resolvedChId,
                  }),
              }
            : undefined,
        },
        6000
      );
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('studio.view.saveError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('studio.external.addDialogTitle')}
        description={t('studio.external.addDialogDesc')}
        size="md"
      >
        <div className="space-y-4 text-start">
          {/* Summary Pills */}
          <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-hairline bg-surface-subtle/75 px-3 py-2 text-xs">
            <IconCheckCircle size={15} className="shrink-0 text-success" />
            <span className="font-medium text-ink">{filename}</span>
            <Badge tone="accent" className="tabular-nums">
              {t('common.questionsCount', { count: parsed.stats.total_questions })}
            </Badge>
            {parsed.stats.topics > 0 ? (
              <Badge tone="neutral" className="tabular-nums">
                {t('studio.livePreview.tabTopics', { count: parsed.stats.topics })}
              </Badge>
            ) : null}
          </div>

          {/* Destination Mode */}
          <SegmentedControl<ImportDestinationMode>
            ariaLabel={t('studio.external.addDialogTitle')}
            value={mode}
            onChange={setMode}
            options={[
              {
                value: 'general' as const,
                label: t('studio.external.destGeneral'),
              },
              ...(subjects.length > 0
                ? [
                    {
                      value: 'new_chapter' as const,
                      label: t('studio.external.destNewChapter'),
                    },
                    {
                      value: 'existing_chapter' as const,
                      label: t('studio.external.destExistingChapter'),
                    },
                  ]
                : []),
              {
                value: 'new_subject' as const,
                label: t('studio.external.destNewSubject'),
              },
            ]}
          />

          {mode === 'general' ? (
            <div className="flex items-start gap-2.5 rounded-[10px] border border-dashed border-control bg-surface-subtle/60 px-3 py-2.5 text-xs text-ink-secondary">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] bg-[#64748b]/18 text-[#64748b]">
                <IconInbox size={14} />
              </span>
              <p className="leading-relaxed">{t('studio.external.destGeneralNote')}</p>
            </div>
          ) : mode !== 'new_subject' ? (
            <div className="space-y-1.5">
              <label
                htmlFor="ext-target-subject"
                className="flex items-center gap-1.5 text-xs font-semibold text-ink"
              >
                <IconBooks size={14} className="text-accent" />
                <span>{t('studio.external.selectSubjectLabel')}</span>
              </label>
              <Select
                id="ext-target-subject"
                value={selectedSubjectId}
                onChange={setSelectedSubjectId}
                className="w-full"
                options={subjects.map((sub) => ({
                  value: sub.id,
                  label: sub.name,
                  badge: sub.code || undefined,
                }))}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="ext-new-sub-name" className="block text-xs font-semibold text-ink">
                  {t('studio.external.newSubjectNameLabel')}
                </label>
                <input
                  id="ext-new-sub-name"
                  type="text"
                  dir="auto"
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="ext-new-sub-code" className="block text-xs font-semibold text-ink">
                  {t('studio.view.academicCodeLabel')}
                </label>
                <input
                  id="ext-new-sub-code"
                  type="text"
                  dir="ltr"
                  value={newSubjectCode}
                  onChange={(e) => setNewSubjectCode(e.target.value)}
                  placeholder="CS101"
                  className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>
          )}

          {mode === 'existing_chapter' ? (
            <div className="space-y-1.5">
              <label
                htmlFor="ext-target-chapter"
                className="flex items-center gap-1.5 text-xs font-semibold text-ink"
              >
                <IconFolder size={14} className="text-accent" />
                <span>{t('studio.external.selectChapterLabel')}</span>
              </label>
              {subjectChapters.length > 0 ? (
                <Select
                  id="ext-target-chapter"
                  value={selectedChapterId}
                  onChange={setSelectedChapterId}
                  className="w-full"
                  options={subjectChapters.map((ch) => ({
                    value: ch.id,
                    label: ch.name,
                    badge: String(ch.mastery?.total ?? 0),
                  }))}
                />
              ) : (
                <p className="rounded-[10px] border border-hairline bg-surface-subtle px-3 py-2 text-xs text-ink-muted">
                  {t('studio.external.noChaptersInSubject')}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="ext-chapter-name" className="block text-xs font-semibold text-ink">
                {t('studio.external.chapterTitleLabel')}
              </label>
              <input
                id="ext-chapter-name"
                type="text"
                dir="auto"
                value={chapterName}
                onChange={(e) => setChapterName(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
          )}

          <p className="text-xs leading-relaxed text-ink-muted">
            {t('studio.external.copyNote')}
          </p>

          <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={importing}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              leadingIcon={<IconPlus size={14} />}
              disabled={!canSubmit}
              onClick={() => void handleImportCopy()}
            >
              {importing ? t('studio.view.executing') : t('studio.external.confirmAddBtn')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </DialogRoot>
  );
}
