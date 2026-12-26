import { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  BidiText,
  Button,
  DialogContent,
  DialogRoot,
  IconBook,
  IconBooks,
  IconCheckCircle,
  IconFolder,
  IconInbox,
  IconPlus,
  SegmentedControl,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { catalogService, studioService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { SdtfParseResult } from '@/types';

type ImportDestinationMode = 'general' | 'new_chapter' | 'existing_chapter' | 'new_subject';
type PackageDestinationMode = 'package_new_subject' | 'package_into_subject';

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

  const declaredSubject = parsed.subjects[0] ?? null;
  const isSubjectPackage =
    parsed.chapters.length > 1 ||
    parsed.subjects.length > 1 ||
    Boolean(
      declaredSubject &&
        (declaredSubject.icon || declaredSubject.color || declaredSubject.description)
    );

  const chapterQuestionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of parsed.questions) {
      if (q.chapter_id) {
        counts.set(q.chapter_id, (counts.get(q.chapter_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [parsed.questions]);

  const totalPackageGuides = useMemo(
    () => parsed.chapters.reduce((sum, ch) => sum + (ch.guides?.length ?? 0), 0),
    [parsed.chapters]
  );

  const defaultChapterName = useMemo(
    () => parsed.chapters[0]?.name || filenameToTitle(filename) || t('studio.external.defaultChapterName'),
    [parsed.chapters, filename, t]
  );

  const defaultSubjectName = useMemo(
    () => declaredSubject?.name || filenameToTitle(filename) || t('studio.external.defaultSubjectName'),
    [declaredSubject, filename, t]
  );

  const [mode, setMode] = useState<ImportDestinationMode>(
    subjects.length > 0 ? 'new_chapter' : 'general'
  );
  const [packageMode, setPackageMode] = useState<PackageDestinationMode>('package_new_subject');
  const [selectedPackageChapters, setSelectedPackageChapters] = useState<Set<string>>(
    () => new Set(parsed.chapters.map((ch) => ch.id))
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(subjects[0]?.id ?? '');
  const [selectedChapterId, setSelectedChapterId] = useState<string>('');
  const [chapterName, setChapterName] = useState(defaultChapterName);
  const [newSubjectName, setNewSubjectName] = useState(defaultSubjectName);
  const [newSubjectCode, setNewSubjectCode] = useState(declaredSubject?.code ?? '');
  const [importing, setImporting] = useState(false);

  const subjectChapters = useMemo(
    () => (selectedSubjectId ? chaptersBySubject[selectedSubjectId] ?? [] : []),
    [chaptersBySubject, selectedSubjectId]
  );

  useEffect(() => {
    if (!open) return;
    setMode(subjects.length > 0 ? 'new_chapter' : 'general');
    setPackageMode('package_new_subject');
    setSelectedPackageChapters(new Set(parsed.chapters.map((ch) => ch.id)));
    setSelectedSubjectId(subjects[0]?.id ?? '');
    setChapterName(defaultChapterName);
    setNewSubjectName(defaultSubjectName);
    setNewSubjectCode(declaredSubject?.code ?? '');
  }, [open, subjects, parsed.chapters, defaultChapterName, defaultSubjectName, declaredSubject]);

  useEffect(() => {
    if (subjectChapters.length > 0) {
      setSelectedChapterId((prev) =>
        subjectChapters.some((ch) => ch.id === prev) ? prev : subjectChapters[0]!.id
      );
    } else {
      setSelectedChapterId('');
    }
  }, [subjectChapters]);

  const togglePackageChapter = (chapterId: string) => {
    setSelectedPackageChapters((prev) => {
      const next = new Set(prev);
      if (next.has(chapterId)) next.delete(chapterId);
      else next.add(chapterId);
      return next;
    });
  };

  const hasSelectedChapters = parsed.chapters.length === 0 || selectedPackageChapters.size > 0;

  const canSubmit = isSubjectPackage
    ? !importing &&
      parsed.valid &&
      sourceText.trim().length > 0 &&
      hasSelectedChapters &&
      (packageMode === 'package_new_subject'
        ? Boolean(newSubjectName.trim())
        : Boolean(selectedSubjectId))
    : !importing &&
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
      if (isSubjectPackage) {
        const selectedIds =
          parsed.chapters.length > 0 ? Array.from(selectedPackageChapters) : null;
        const isNewSubjectPkg = packageMode === 'package_new_subject';
        const result = await studioService.importSdtfBundle(
          sourceText,
          isNewSubjectPkg ? null : selectedSubjectId,
          null,
          null,
          isNewSubjectPkg
            ? {
                force_new_subject: true,
                selected_chapter_ids: selectedIds,
                subject_overrides: {
                  name: newSubjectName.trim(),
                  name_en: declaredSubject?.name_en ?? '',
                  code: newSubjectCode.trim(),
                  icon: declaredSubject?.icon || undefined,
                  color: declaredSubject?.color || undefined,
                  description: declaredSubject?.description ?? '',
                },
              }
            : {
                force_new_chapters: true,
                selected_chapter_ids: selectedIds,
              }
        );

        if (!result.ok) {
          pushToast({
            tone: 'danger',
            title: t('studio.view.importValidationFailed'),
            description: result.errors[0]?.message,
          });
          return;
        }

        const resolvedSubId =
          result.created_subjects[0] ?? result.resolved_subject_id ?? selectedSubjectId;
        await refreshCatalog();
        if (resolvedSubId) await loadSubjectDetail(resolvedSubId);

        onOpenChange(false);
        pushToast(
          {
            tone: 'success',
            title: t('studio.external.addedToLibraryTitle'),
            description: t('studio.external.addedPackageDesc', {
              chapters: result.created_chapters.length,
              topics: result.created_topics.length,
              questions: result.created_questions.length,
            }),
            action: resolvedSubId
              ? {
                  label: t('studio.external.openSubjectInLibraryBtn'),
                  onClick: () =>
                    navigate({
                      view: 'subject',
                      subjectId: resolvedSubId,
                    }),
                }
              : undefined,
          },
          6000
        );
        return;
      }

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
          name_en: declaredSubject?.name_en ?? '',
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
        title={
          isSubjectPackage
            ? t('studio.external.packageDialogTitle')
            : t('studio.external.addDialogTitle')
        }
        description={
          isSubjectPackage
            ? t('studio.external.packageDialogDesc')
            : t('studio.external.addDialogDesc')
        }
        size="md"
      >
        <div className="space-y-4 text-start">
          {/* Summary Pills */}
          <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-hairline bg-surface-subtle/75 px-3 py-2 text-xs">
            {isSubjectPackage ? (
              <span
                aria-hidden="true"
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] text-white"
                style={{ backgroundColor: declaredSubject?.color?.trim() || 'var(--accent)' }}
              >
                <IconBooks size={12} />
              </span>
            ) : (
              <IconCheckCircle size={15} className="shrink-0 text-success" />
            )}
            <span className="font-medium text-ink">{filename}</span>
            {isSubjectPackage ? (
              <Badge tone="accent">{t('studio.external.packageBadge')}</Badge>
            ) : null}
            {parsed.chapters.length > 0 && isSubjectPackage ? (
              <Badge tone="neutral" className="tabular-nums">
                {t('studio.external.packageChaptersCount', { count: parsed.chapters.length })}
              </Badge>
            ) : null}
            <Badge tone="accent" className="tabular-nums">
              {t('common.questionsCount', { count: parsed.stats.total_questions })}
            </Badge>
            {parsed.stats.topics > 0 ? (
              <Badge tone="neutral" className="tabular-nums">
                {t('studio.livePreview.tabTopics', { count: parsed.stats.topics })}
              </Badge>
            ) : null}
            {totalPackageGuides > 0 ? (
              <Badge tone="info" className="tabular-nums">
                {t('studio.external.packageGuidesCount', { count: totalPackageGuides })}
              </Badge>
            ) : null}
          </div>

          {isSubjectPackage ? (
            <>
              {/* Subject Package Destination Mode */}
              {subjects.length > 0 ? (
                <SegmentedControl<PackageDestinationMode>
                  ariaLabel={t('studio.external.packageDialogTitle')}
                  value={packageMode}
                  onChange={setPackageMode}
                  options={[
                    {
                      value: 'package_new_subject',
                      label: t('studio.external.packageModeNewSubject'),
                    },
                    {
                      value: 'package_into_subject',
                      label: t('studio.external.packageModeExistingSubject'),
                    },
                  ]}
                />
              ) : null}

              {packageMode === 'package_new_subject' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="ext-pkg-sub-name"
                      className="block text-xs font-semibold text-ink"
                    >
                      {t('studio.external.newSubjectNameLabel')}
                    </label>
                    <input
                      id="ext-pkg-sub-name"
                      type="text"
                      dir="auto"
                      value={newSubjectName}
                      onChange={(e) => setNewSubjectName(e.target.value)}
                      className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="ext-pkg-sub-code"
                      className="block text-xs font-semibold text-ink"
                    >
                      {t('studio.view.academicCodeLabel')}
                    </label>
                    <input
                      id="ext-pkg-sub-code"
                      type="text"
                      dir="ltr"
                      value={newSubjectCode}
                      onChange={(e) => setNewSubjectCode(e.target.value)}
                      placeholder="CS101"
                      className="h-9 w-full rounded-[10px] border border-control bg-surface-subtle px-3 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label
                    htmlFor="ext-pkg-target-subject"
                    className="flex items-center gap-1.5 text-xs font-semibold text-ink"
                  >
                    <IconBooks size={14} className="text-accent" />
                    <span>{t('studio.external.selectSubjectLabel')}</span>
                  </label>
                  <Select
                    id="ext-pkg-target-subject"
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
              )}

              {/* Selective Chapter Checklist */}
              {parsed.chapters.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      {t('studio.external.packageSelectChaptersLabel', {
                        selected: selectedPackageChapters.size,
                        total: parsed.chapters.length,
                      })}
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPackageChapters(new Set(parsed.chapters.map((ch) => ch.id)))
                        }
                        className="cursor-pointer font-medium text-accent hover:underline"
                      >
                        {t('studio.external.packageSelectAll')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedPackageChapters(new Set())}
                        className="cursor-pointer text-ink-muted hover:text-ink hover:underline"
                      >
                        {t('studio.external.packageClearAll')}
                      </button>
                    </div>
                  </div>
                  <div
                    data-testid="package-chapter-checklist"
                    className="sd-scroll-quiet max-h-44 space-y-1 overflow-y-auto rounded-[10px] border border-hairline bg-surface-subtle/50 p-2"
                  >
                    {parsed.chapters.map((ch) => {
                      const checked = selectedPackageChapters.has(ch.id);
                      const qCount = chapterQuestionCounts.get(ch.id) ?? 0;
                      const gCount = ch.guides?.length ?? 0;
                      return (
                        <label
                          key={`${ch.id}-${ch.line}`}
                          className={cn(
                            'flex cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-xs transition-colors',
                            checked
                              ? 'bg-surface-card text-ink'
                              : 'text-ink-muted hover:bg-surface-card/60'
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePackageChapter(ch.id)}
                              className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                            />
                            <IconFolder size={13} className="shrink-0 text-accent/80" />
                            <span className="truncate font-medium">
                              <BidiText>{ch.name}</BidiText>
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-ink-muted tabular-nums">
                            {gCount > 0 ? (
                              <span className="inline-flex items-center gap-0.5 text-info">
                                <IconBook size={11} />
                                {gCount}
                              </span>
                            ) : null}
                            <span>{t('studio.packageTree.questionsShort', { count: qCount })}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <p className="text-xs leading-relaxed text-ink-muted">
                {t('studio.external.packageNewCopyNote')}
              </p>
            </>
          ) : (
            <>
              {/* Single-Chapter / Simple File Destination Mode */}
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
                    <label
                      htmlFor="ext-new-sub-name"
                      className="block text-xs font-semibold text-ink"
                    >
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
                    <label
                      htmlFor="ext-new-sub-code"
                      className="block text-xs font-semibold text-ink"
                    >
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
            </>
          )}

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
              {importing
                ? t('studio.view.executing')
                : isSubjectPackage
                  ? packageMode === 'package_new_subject'
                    ? t('studio.external.packageConfirmNewSubject')
                    : t('studio.external.packageConfirmAddChapters')
                  : t('studio.external.confirmAddBtn')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </DialogRoot>
  );
}
