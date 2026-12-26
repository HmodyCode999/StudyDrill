import { useMemo, useState } from 'react';
import {
  Badge,
  BidiText,
  IconBook,
  IconBooks,
  IconCaretDown,
  IconCaretLeft,
  IconFolder,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import type { SdtfParseResult } from '@/types';

export interface PackageOutlineTreeProps {
  parsed: SdtfParseResult;
  selectedChapterId: string | null;
  selectedTopicSlug: string | null;
  onSelectAll: () => void;
  onSelectChapter: (chapterId: string, line: number) => void;
  onSelectTopic: (chapterId: string | null, topicSlug: string, line: number) => void;
}

/**
 * Interactive hierarchical outline tree shown automatically when opening or pasting
 * a structured multi-chapter or full-subject `.sdtf` package.
 */
export function PackageOutlineTree({
  parsed,
  selectedChapterId,
  selectedTopicSlug,
  onSelectAll,
  onSelectChapter,
  onSelectTopic,
}: PackageOutlineTreeProps) {
  const { t } = useI18n();
  const [collapsedChapters, setCollapsedChapters] = useState<Set<string>>(() => new Set());

  const subject = parsed.subjects[0] ?? null;
  const accentColor = subject?.color?.trim() || 'var(--accent)';

  const chapterStats = useMemo(() => {
    const qCount = new Map<string, number>();
    const topicQCount = new Map<string, number>();
    for (const q of parsed.questions) {
      if (q.chapter_id) {
        qCount.set(q.chapter_id, (qCount.get(q.chapter_id) ?? 0) + 1);
      }
      if (q.topic_slug) {
        const key = `${q.chapter_id ?? ''}::${q.topic_slug}`;
        topicQCount.set(key, (topicQCount.get(key) ?? 0) + 1);
      }
    }
    const topicsByChapter = new Map<string, typeof parsed.topics>();
    for (const topic of parsed.topics) {
      const cid = topic.chapter_id ?? '__unassigned__';
      const bucket = topicsByChapter.get(cid) ?? [];
      bucket.push(topic);
      topicsByChapter.set(cid, bucket);
    }
    return { qCount, topicQCount, topicsByChapter };
  }, [parsed.questions, parsed.topics]);

  const totalGuides = useMemo(
    () => parsed.chapters.reduce((sum, ch) => sum + (ch.guides?.length ?? 0), 0),
    [parsed.chapters]
  );

  const toggleCollapse = (chapterId: string) => {
    setCollapsedChapters((prev) => {
      const next = new Set(prev);
      if (next.has(chapterId)) next.delete(chapterId);
      else next.add(chapterId);
      return next;
    });
  };

  return (
    <aside
      data-testid="sdtf-package-tree"
      aria-label={t('studio.packageTree.title')}
      className="flex max-h-60 w-full shrink-0 flex-col overflow-hidden rounded-[12px] border border-hairline bg-surface-subtle/60 lg:max-h-none lg:w-64"
    >
      {/* Subject Header Card */}
      <div className="shrink-0 border-b border-hairline bg-surface-card/75 px-3 py-2.5 text-start">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] text-white"
            style={{ backgroundColor: accentColor }}
          >
            <IconBooks size={13} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-ink">
              <BidiText>{subject?.name || t('studio.packageTree.title')}</BidiText>
            </p>
            {subject?.code ? (
              <p dir="ltr" className="truncate font-mono text-[10px] text-ink-muted">
                {subject.code}
              </p>
            ) : null}
          </div>
        </div>
        {subject?.description ? (
          <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-ink-secondary">
            <BidiText>{subject.description}</BidiText>
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-1">
          <Badge tone="neutral" className="tabular-nums text-[10px]">
            {t('studio.packageTree.chaptersCount', { count: parsed.chapters.length })}
          </Badge>
          <Badge tone="accent" className="tabular-nums text-[10px]">
            {t('studio.packageTree.questionsShort', { count: parsed.questions.length })}
          </Badge>
          {totalGuides > 0 ? (
            <Badge tone="info" className="tabular-nums text-[10px]">
              {t('studio.packageTree.guidesCount', { count: totalGuides })}
            </Badge>
          ) : null}
        </div>
      </div>

      {/* Tree Navigation List */}
      <nav className="sd-scroll-quiet min-h-0 flex-1 space-y-1 overflow-y-auto p-2 text-start">
        <button
          type="button"
          data-testid="package-tree-all"
          onClick={onSelectAll}
          className={cn(
            'flex w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 text-xs font-medium transition-colors',
            selectedChapterId === null
              ? 'bg-accent/14 text-accent'
              : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
          )}
        >
          <span className="truncate">
            {t('studio.packageTree.allChapters', { count: parsed.chapters.length })}
          </span>
          <span className="shrink-0 font-mono text-[10px] opacity-80 tabular-nums">
            {parsed.questions.length}
          </span>
        </button>

        {parsed.chapters.map((ch) => {
          const chTopics = chapterStats.topicsByChapter.get(ch.id) ?? [];
          const chQuestions = chapterStats.qCount.get(ch.id) ?? 0;
          const chGuides = ch.guides?.length ?? 0;
          const isSelected = selectedChapterId === ch.id && selectedTopicSlug === null;
          const isCollapsed = collapsedChapters.has(ch.id);

          return (
            <div key={`${ch.id}-${ch.line}`} className="space-y-0.5">
              <div
                className={cn(
                  'group flex items-center gap-1 rounded-[8px] px-1 py-1 transition-colors',
                  isSelected
                    ? 'bg-accent/14 text-accent'
                    : 'text-ink hover:bg-surface-card'
                )}
              >
                {chTopics.length > 0 ? (
                  <button
                    type="button"
                    aria-label={ch.name}
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleCollapse(ch.id)}
                    className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-ink-muted hover:bg-surface-subtle hover:text-ink"
                  >
                    {isCollapsed ? (
                      <IconCaretLeft size={12} className="ltr:rotate-180" />
                    ) : (
                      <IconCaretDown size={12} />
                    )}
                  </button>
                ) : (
                  <span className="w-5 shrink-0" />
                )}

                <button
                  type="button"
                  data-testid={`package-tree-chapter-${ch.id}`}
                  onClick={() => onSelectChapter(ch.id, ch.line)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 py-0.5 text-start text-xs font-medium"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <IconFolder size={13} className="shrink-0 opacity-75" />
                    <span className="truncate">
                      <BidiText>{ch.name}</BidiText>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {chGuides > 0 ? (
                      <IconBook
                        size={11}
                        className="text-info opacity-85"
                        aria-hidden="true"
                      />
                    ) : null}
                    <span className="font-mono text-[10px] opacity-75 tabular-nums">
                      {chQuestions}
                    </span>
                  </span>
                </button>
              </div>

              {!isCollapsed && chTopics.length > 0 ? (
                <div className="ms-5 space-y-0.5 border-s border-hairline ps-2">
                  {chTopics.map((topic) => {
                    const tKey = `${ch.id}::${topic.slug}`;
                    const tCount = chapterStats.topicQCount.get(tKey) ?? 0;
                    const isTopicSelected =
                      selectedChapterId === ch.id && selectedTopicSlug === topic.slug;
                    return (
                      <button
                        key={`${topic.slug}-${topic.line}`}
                        type="button"
                        data-testid={`package-tree-topic-${ch.id}-${topic.slug}`}
                        onClick={() => onSelectTopic(ch.id, topic.slug, topic.line)}
                        className={cn(
                          'flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-[7px] px-2 py-1 text-start text-[11px] transition-colors',
                          isTopicSelected
                            ? 'bg-accent/14 font-semibold text-accent'
                            : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
                        )}
                      >
                        <span className="truncate">
                          <BidiText>{topic.title}</BidiText>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] opacity-70 tabular-nums">
                          {tCount}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
