import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Badge,
  BidiText,
  Button,
  DialogContent,
  DialogRoot,
  DoubleBezelPlate,
  EmptyState,
  IconBook,
  IconEdit,
  IconPlus,
  IconSave,
  IconSearch,
  IconTrash,
  SegmentedControl,
  Select,
} from '@/components/primitives';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { catalogService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';
import type { ChapterDetail, GlossaryTerm } from '@/types';

export interface ChapterGlossaryTabProps {
  chapter: ChapterDetail;
}

export function ChapterGlossaryTab({ chapter }: ChapterGlossaryTabProps) {
  const { t } = useI18n();
  const loadChapterDetail = useCatalogStore((s) => s.loadChapterDetail);
  const pushToast = useUIStore((s) => s.pushToast);

  const [terms, setTerms] = useState<GlossaryTerm[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'explicit' | 'custom' | 'primer'>(
    'all'
  );

  // Add/Edit Dialog State
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [termName, setTermName] = useState('');
  const [termAr, setTermAr] = useState('');
  const [termDef, setTermDef] = useState('');
  const [termExample, setTermExample] = useState('');
  const [termTopicId, setTermTopicId] = useState('');
  const [saving, setSaving] = useState(false);

  const loadTerms = useCallback(async () => {
    setLoading(true);
    try {
      const list = await catalogService.listGlossary(chapter.id, null, null, null, true);
      setTerms(list);
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.glossary.loadError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setLoading(false);
    }
  }, [chapter.id, pushToast, t]);

  useEffect(() => {
    void loadTerms();
  }, [loadTerms]);

  const topicMap = useMemo(
    () => new Map(chapter.topics.map((topic) => [topic.id, topic.title])),
    [chapter.topics]
  );

  const filteredTerms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return terms.filter((item) => {
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        item.term.toLowerCase().includes(q) ||
        item.ar.toLowerCase().includes(q) ||
        item.definition.toLowerCase().includes(q) ||
        item.example.toLowerCase().includes(q)
      );
    });
  }, [terms, searchQuery, sourceFilter]);

  const openAddDialog = () => {
    setEditingId(null);
    setTermName('');
    setTermAr('');
    setTermDef('');
    setTermExample('');
    setTermTopicId('');
    setDialogOpen(true);
  };

  const openEditDialog = (item: GlossaryTerm) => {
    setEditingId(item.source === 'primer' ? null : item.id);
    setTermName(item.term);
    setTermAr(item.ar);
    setTermDef(item.definition);
    setTermExample(item.example);
    setTermTopicId(item.topic_id ?? '');
    setDialogOpen(true);
  };

  const handleSaveTerm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!termName.trim()) return;
    setSaving(true);
    try {
      await catalogService.upsertGlossaryTerm({
        id: editingId ?? undefined,
        subject_id: chapter.subject_id,
        chapter_id: chapter.id,
        topic_id: termTopicId || null,
        term: termName.trim(),
        ar: termAr.trim(),
        definition: termDef.trim(),
        example: termExample.trim(),
        source: 'custom',
      });
      setDialogOpen(false);
      await loadTerms();
      await loadChapterDetail(chapter.id);
      pushToast({
        tone: 'success',
        title: t('chapter.glossary.savedToast', { term: termName.trim() }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.glossary.saveError'),
        description: formatErrorWithI18n(err, t),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTerm = async (item: GlossaryTerm) => {
    if (item.source === 'primer') return;
    try {
      await catalogService.deleteGlossaryTerm(item.id);
      await loadTerms();
      await loadChapterDetail(chapter.id);
      pushToast({
        tone: 'info',
        title: t('chapter.glossary.deletedToast', { term: item.term }),
      });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('chapter.glossary.deleteError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px]">
            <IconSearch
              size={15}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('chapter.glossary.searchPlaceholder')}
              aria-label={t('chapter.glossary.searchAria')}
              className="h-10 w-full rounded-[10px] border border-control bg-surface-card ps-9 pe-3 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <SegmentedControl
            ariaLabel={t('chapter.glossary.searchAria')}
            value={sourceFilter}
            onChange={setSourceFilter}
            options={[
              { value: 'all', label: t('chapter.glossary.filterAll', { count: terms.length }) },
              { value: 'explicit', label: t('chapter.glossary.filterExplicit') },
              { value: 'primer', label: t('chapter.glossary.filterPrimer') },
              { value: 'custom', label: t('chapter.glossary.filterCustom') },
            ]}
          />
        </div>

        <Button
          variant="primary"
          size="sm"
          leadingIcon={<IconPlus size={14} />}
          onClick={openAddDialog}
        >
          {t('chapter.glossary.newTermBtn')}
        </Button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-ink-muted">
          {t('chapter.glossary.loading')}
        </div>
      ) : filteredTerms.length === 0 ? (
        <EmptyState
          icon={<IconBook size={24} />}
          title={t('chapter.glossary.emptyTitle')}
          description={t('chapter.glossary.emptyDesc')}
          action={
            <Button variant="primary" size="sm" onClick={openAddDialog}>
              {t('chapter.glossary.emptyAction')}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredTerms.map((item) => (
            <DoubleBezelPlate key={item.id} padding="sm">
              <div className="flex h-full flex-col justify-between gap-2.5 text-start">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <bdi dir="ltr" className="text-base font-bold text-ink">
                          {item.term}
                        </bdi>
                        {item.ar ? <Badge tone="accent">{item.ar}</Badge> : null}
                      </div>
                      {item.topic_id && topicMap.get(item.topic_id) ? (
                        <div className="mt-1 text-xs text-ink-muted">
                          <BidiText>{topicMap.get(item.topic_id)!}</BidiText>
                        </div>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={t('chapter.glossary.editTermAria', { term: item.term })}
                        onClick={() => openEditDialog(item)}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-subtle hover:text-ink"
                      >
                        <IconEdit size={15} />
                      </button>
                      {item.source !== 'primer' ? (
                        <button
                          type="button"
                          aria-label={t('chapter.glossary.deleteTermAria', { term: item.term })}
                          onClick={() => void handleDeleteTerm(item)}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-ink-muted hover:bg-danger/10 hover:text-danger"
                        >
                          <IconTrash size={15} />
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {item.definition ? (
                    <BidiText as="p" className="mt-2 block text-sm leading-relaxed text-ink-secondary">
                      {item.definition}
                    </BidiText>
                  ) : null}

                  {item.example ? (
                    <p className="mt-2 rounded-[8px] bg-surface-subtle px-3 py-2 text-xs leading-relaxed text-ink-secondary">
                      <strong className="me-1 text-ink">{t('common.example')}</strong>
                      <BidiText>{item.example}</BidiText>
                    </p>
                  ) : null}
                </div>
              </div>
            </DoubleBezelPlate>
          ))}
        </div>
      )}

      <DialogRoot open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          title={
            editingId
              ? t('chapter.glossary.editDialogTitle')
              : t('chapter.glossary.addDialogTitle')
          }
          size="md"
        >
          <form onSubmit={(e) => void handleSaveTerm(e)} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="gl-term" className="block text-xs font-medium text-ink">
                  {t('chapter.glossary.termLabel')}
                </label>
                <input
                  id="gl-term"
                  type="text"
                  dir="ltr"
                  required
                  value={termName}
                  onChange={(e) => setTermName(e.target.value)}
                  placeholder="Zero Trust"
                  className="h-10 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="gl-ar" className="block text-xs font-medium text-ink-secondary">
                  {t('chapter.glossary.arLabel')}
                </label>
                <input
                  id="gl-ar"
                  type="text"
                  value={termAr}
                  onChange={(e) => setTermAr(e.target.value)}
                  placeholder={t('chapter.glossary.arPlaceholder')}
                  className="h-10 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {chapter.topics.length > 0 ? (
              <div className="space-y-1">
                <label htmlFor="gl-topic" className="block text-xs font-medium text-ink-secondary">
                  {t('chapter.glossary.topicLabel')}
                </label>
                <Select
                  id="gl-topic"
                  value={termTopicId}
                  onChange={setTermTopicId}
                  className="w-full bg-surface-subtle"
                  options={[
                    { value: '', label: t('common.generalInChapter') },
                    ...chapter.topics.map((topic) => ({
                      value: topic.id,
                      label: topic.title,
                    })),
                  ]}
                />
              </div>
            ) : null}

            <div className="space-y-1">
              <label htmlFor="gl-def" className="block text-xs font-medium text-ink">
                {t('chapter.glossary.defLabel')}
              </label>
              <textarea
                id="gl-def"
                dir="auto"
                rows={2}
                value={termDef}
                onChange={(e) => setTermDef(e.target.value)}
                className="w-full rounded-[10px] border border-control bg-surface-subtle p-2.5 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="gl-ex" className="block text-xs font-medium text-ink-secondary">
                {t('chapter.glossary.exampleLabel')}
              </label>
              <input
                id="gl-ex"
                type="text"
                dir="auto"
                value={termExample}
                onChange={(e) => setTermExample(e.target.value)}
                className="h-10 w-full rounded-[10px] border border-control bg-surface-subtle px-3 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
              <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                variant="primary"
                leadingIcon={<IconSave size={14} />}
                disabled={saving}
              >
                {saving ? t('common.saving') : t('chapter.glossary.saveTermBtn')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </DialogRoot>
    </div>
  );
}
