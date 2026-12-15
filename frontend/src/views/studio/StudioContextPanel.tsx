import {
  Badge,
  BidiText,
  Button,
  IconBooks,
  IconFileCode,
  IconFolder,
  IconPlus,
  IconSparkle,
  Select,
  Tabs,
  type TabItem,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import type { ChapterWithStats, SubjectWithStats, TopicWithDetails } from '@/types';

export type StudioScope = 'library' | 'subject' | 'chapter';
export type StudioTab = 'sdtf' | 'manual' | 'replace' | 'quick_question';

export interface StudioContextPanelProps {
  scope: StudioScope;
  contextLabel: string;
  subjects: SubjectWithStats[];
  subjectChapters: ChapterWithStats[];
  chapterTopics: TopicWithDetails[];
  selectedSubjectId: string;
  selectedChapterId: string;
  selectedTopicId: string;
  onSelectSubject: (id: string) => void;
  onSelectChapter: (id: string) => void;
  onSelectTopic: (id: string) => void;
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  onLoadExistingForReplace: () => void;
  onInsertTemplate: () => void;
}

export function StudioContextPanel({
  scope,
  contextLabel,
  subjects,
  subjectChapters,
  chapterTopics,
  selectedSubjectId,
  selectedChapterId,
  selectedTopicId,
  onSelectSubject,
  onSelectChapter,
  onSelectTopic,
  activeTab,
  onTabChange,
  onLoadExistingForReplace,
  onInsertTemplate,
}: StudioContextPanelProps) {
  const { t } = useI18n();

  const tabItems: readonly TabItem<StudioTab>[] =
    scope === 'library'
      ? [
          { id: 'sdtf', label: t('studio.view.tabImportSubject'), icon: <IconFileCode size={15} /> },
          { id: 'manual', label: t('studio.view.tabManualSubject'), icon: <IconBooks size={15} /> },
        ]
      : scope === 'subject'
        ? [
            { id: 'sdtf', label: t('studio.view.tabImportChapter'), icon: <IconFileCode size={15} /> },
            { id: 'manual', label: t('studio.view.tabManualChapter'), icon: <IconFolder size={15} /> },
          ]
        : [
            { id: 'sdtf', label: t('studio.view.tabAppendChapter'), icon: <IconPlus size={15} /> },
            { id: 'replace', label: t('studio.view.tabReplaceChapter'), icon: <IconFileCode size={15} /> },
            {
              id: 'quick_question',
              label: t('studio.view.tabQuickQuestion'),
              icon: <IconSparkle size={15} />,
            },
          ];

  return (
    <div className="shrink-0 space-y-2.5">
      {/* Compact Context Header + Scope Selectors */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5 text-start">
          <h1 className="text-xl font-bold text-ink">{t('studio.view.title')}</h1>
          <Badge tone="neutral" className="text-xs">
            {scope === 'library'
              ? t('studio.view.badgeLibrary')
              : scope === 'subject'
                ? t('studio.view.badgeSubject')
                : t('studio.view.badgeChapter')}
          </Badge>
          <span className="hidden truncate text-xs text-ink-muted xl:inline">
            <BidiText>{contextLabel}</BidiText>
          </span>
        </div>

        {/* Dynamic Context Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          <Select
            ariaLabel={t('studio.view.selectSubjectAria')}
            size="sm"
            value={selectedSubjectId}
            onChange={onSelectSubject}
            className="min-w-[165px]"
            options={[
              { value: '', label: t('studio.view.selectSubjectDefault') },
              ...subjects.map((sub) => ({
                value: sub.id,
                label: sub.name,
                badge: sub.code || undefined,
              })),
            ]}
          />

          {selectedSubjectId ? (
            <Select
              ariaLabel={t('studio.view.selectChapterAria')}
              size="sm"
              value={selectedChapterId}
              onChange={onSelectChapter}
              className="min-w-[165px]"
              options={[
                { value: '', label: t('studio.view.selectChapterDefault') },
                ...subjectChapters.map((ch) => ({
                  value: ch.id,
                  label: ch.name,
                })),
              ]}
            />
          ) : null}

          {selectedChapterId && chapterTopics.length > 0 ? (
            <Select
              ariaLabel={t('studio.view.selectTopicAria')}
              size="sm"
              value={selectedTopicId}
              onChange={onSelectTopic}
              className="min-w-[155px]"
              options={[
                { value: '', label: t('studio.view.selectTopicDefault') },
                ...chapterTopics.map((topic) => ({
                  value: topic.id,
                  label: topic.title,
                })),
              ]}
            />
          ) : null}
        </div>
      </div>

      {/* Context-Adapted Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs
          items={tabItems}
          value={activeTab}
          onChange={onTabChange}
          ariaLabel={t('studio.view.title')}
          className="flex-1"
        />

        {activeTab === 'sdtf' || activeTab === 'replace' ? (
          <div className="flex items-center gap-1.5">
            {activeTab === 'replace' && selectedChapterId ? (
              <Button variant="secondary" size="sm" onClick={onLoadExistingForReplace}>
                {t('studio.view.loadExistingForReplace')}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<IconSparkle size={14} />}
              onClick={onInsertTemplate}
            >
              {t('studio.view.insertTemplate')}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
