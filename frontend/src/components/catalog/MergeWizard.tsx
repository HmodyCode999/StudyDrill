import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  Button,
  DialogContent,
  DialogRoot,
  IconCheckCircle,
  IconMerge,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { catalogService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { ChapterWithStats, TopicWithDetails } from '@/types';

export interface MergeWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'chapters' | 'topics';
  subjectId?: string;
  chapterId?: string;
  chapters?: ChapterWithStats[];
  topics?: TopicWithDetails[];
  onCompleted?: () => void;
}

export function MergeWizard({
  open,
  onOpenChange,
  mode,
  subjectId,
  chapterId,
  chapters = [],
  topics = [],
  onCompleted,
}: MergeWizardProps) {
  const { t } = useI18n();
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const loadSubjectDetail = useCatalogStore((s) => s.loadSubjectDetail);
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);
  const pushToast = useUIStore((s) => s.pushToast);

  const items = useMemo(() => {
    if (mode === 'chapters') {
      return chapters.map((ch) => ({
        id: ch.id,
        title: ch.name,
        meta: `${ch.id} · ${t('common.topicsCount', { count: ch.topic_count })}`,
        questionCount: ch.mastery.total,
      }));
    }
    return topics.map((topic) => ({
      id: topic.id,
      title: topic.title,
      meta: topic.slug,
      questionCount: topic.mastery.total,
    }));
  }, [mode, chapters, topics, t]);

  const [targetId, setTargetId] = useState<string>('');
  const [sourceIds, setSourceIds] = useState<Set<string>>(new Set());
  const [archiveSources, setArchiveSources] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setError(null);
      setTargetId(items[0]?.id ?? '');
      setSourceIds(new Set());
      setArchiveSources(true);
    }
    wasOpenRef.current = open;
  }, [open, items]);

  const availableSources = useMemo(
    () => items.filter((item) => item.id !== targetId),
    [items, targetId]
  );

  const selectedQuestionCount = useMemo(() => {
    let total = 0;
    for (const item of availableSources) {
      if (sourceIds.has(item.id)) total += item.questionCount;
    }
    return total;
  }, [availableSources, sourceIds]);

  const toggleSource = (id: string) => {
    setSourceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!targetId) {
      setError(t('catalog.mergeWizard.errTargetRequired'));
      return;
    }
    const sources = Array.from(sourceIds).filter((id) => id !== targetId);
    if (sources.length === 0) {
      setError(
        mode === 'chapters'
          ? t('catalog.mergeWizard.errSourceChapter')
          : t('catalog.mergeWizard.errSourceTopic')
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'chapters') {
        const res = await catalogService.mergeChapters(sources, targetId, archiveSources);
        await refreshCatalog();
        if (subjectId) await loadSubjectDetail(subjectId);
        pushToast({
          tone: 'success',
          title: t('catalog.mergeWizard.mergedChaptersToast', {
            count: sources.length,
            name: res.target_chapter.name,
          }),
          description: t('catalog.mergeWizard.mergedChaptersDesc', {
            count: res.moved_questions_count,
          }),
        });
      } else {
        const res = await catalogService.mergeTopics(sources, targetId, archiveSources);
        await refreshCatalog();
        if (chapterId) await loadChapterDetail(chapterId);
        pushToast({
          tone: 'success',
          title: t('catalog.mergeWizard.mergedTopicsToast', {
            count: sources.length,
            title: res.target_topic.title,
          }),
          description: t('catalog.mergeWizard.mergedTopicsDesc', {
            count: res.moved_questions_count,
          }),
        });
      }

      onCompleted?.();
      onOpenChange(false);
    } catch (err) {
      setError(formatErrorWithI18n(err, t, 'catalog.mergeWizard.errFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={
          mode === 'chapters'
            ? t('catalog.mergeWizard.titleChapters')
            : t('catalog.mergeWizard.titleTopics')
        }
        description={
          mode === 'chapters'
            ? t('catalog.mergeWizard.descChapters')
            : t('catalog.mergeWizard.descTopics')
        }
        size="lg"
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

          {items.length < 2 ? (
            <div className="rounded-[10px] border border-warning/30 bg-warning/10 p-4 text-xs text-warning">
              {t('catalog.mergeWizard.needTwoWarning')}
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <label htmlFor="merge-target" className="block text-xs font-semibold text-ink">
                  {mode === 'chapters'
                    ? t('catalog.mergeWizard.targetChapterLabel')
                    : t('catalog.mergeWizard.targetTopicLabel')}
                </label>
                <Select
                  id="merge-target"
                  size="lg"
                  value={targetId}
                  onChange={(nextTarget) => {
                    setTargetId(nextTarget);
                    setSourceIds((prev) => {
                      const next = new Set(prev);
                      next.delete(nextTarget);
                      return next;
                    });
                  }}
                  className="w-full"
                  options={items.map((item) => ({
                    value: item.id,
                    label: item.title,
                    badge: t('common.questionsCount', { count: item.questionCount }),
                  }))}
                />
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold text-ink">
                  {t('catalog.mergeWizard.sourcesHeading')}
                </span>
                <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-[14px] border border-hairline bg-surface-subtle/60 p-2.5">
                  {availableSources.map((item) => {
                    const checked = sourceIds.has(item.id);
                    return (
                      <label
                        key={item.id}
                        className={cn(
                          'flex cursor-pointer items-center justify-between gap-3 rounded-[10px] border px-3 py-2.5 transition-colors',
                          checked
                            ? 'border-accent/50 bg-accent/10'
                            : 'border-hairline bg-surface-card hover:border-hairline'
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSource(item.id)}
                            className="h-4 w-4 accent-accent"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-semibold text-ink">
                              {item.title}
                            </span>
                            <span className="font-mono text-xs text-ink-muted">
                              {item.meta}
                            </span>
                          </span>
                        </span>
                        <Badge tone={checked ? 'accent' : 'neutral'} className="font-mono">
                          {t('common.questionsCount', { count: item.questionCount })}
                        </Badge>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 rounded-[14px] border border-hairline bg-surface-subtle/60 p-3">
                <span className="block text-xs font-semibold text-ink">
                  {t('catalog.mergeWizard.dispositionHeading')}
                </span>
                <div className="flex flex-wrap gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                    <input
                      type="radio"
                      name="merge-source-disposition"
                      checked={archiveSources}
                      onChange={() => setArchiveSources(true)}
                      className="accent-accent"
                    />
                    <span>{t('catalog.mergeWizard.archiveSources')}</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                    <input
                      type="radio"
                      name="merge-source-disposition"
                      checked={!archiveSources}
                      onChange={() => setArchiveSources(false)}
                      className="accent-accent"
                    />
                    <span>{t('catalog.mergeWizard.trashSources')}</span>
                  </label>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-[10px] border border-success/25 bg-success/8 px-3.5 py-2.5 text-xs text-ink-secondary">
                <IconCheckCircle size={15} className="mt-0.5 shrink-0 text-success" />
                <span>
                  {t('catalog.mergeWizard.safetyPrefix')}{' '}
                  <strong className="text-ink">
                    {t('common.questionsAccusative', { count: selectedQuestionCount })}
                  </strong>{' '}
                  {t('catalog.mergeWizard.safetySuffix')}
                </span>
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              leadingIcon={<IconMerge size={15} />}
              disabled={submitting || items.length < 2 || sourceIds.size === 0}
            >
              {submitting ? t('catalog.mergeWizard.submitting') : t('catalog.mergeWizard.submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </DialogRoot>
  );
}
