import { useState, type ReactNode } from 'react';
import {
  BidiText,
  Button,
  IconCaretDown,
  IconFileCode,
  IconFolder,
  IconLayers,
  IconPlus,
  IconSidebar,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  SubjectGlyph,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import type { ChapterWithStats, SubjectWithStats, TopicWithDetails } from '@/types';

export type StudioScope = 'library' | 'subject' | 'chapter';
export type StudioTab = 'sdtf' | 'replace';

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
  treeOpen: boolean;
  onToggleTree: () => void;
  onOpenQuickQuestion: () => void;
  aiControls?: ReactNode;
}

export function StudioContextPanel({
  scope,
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
  treeOpen,
  onToggleTree,
  onOpenQuickQuestion,
  aiControls,
}: StudioContextPanelProps) {
  const { t } = useI18n();
  const [pickerOpen, setPickerOpen] = useState(false);

  const activeSubject = subjects.find((s) => s.id === selectedSubjectId) ?? null;
  const activeChapter = subjectChapters.find((c) => c.id === selectedChapterId) ?? null;
  const activeTopic = chapterTopics.find((tp) => tp.id === selectedTopicId) ?? null;

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2">
      {/* Start: Tree Toggle + Title + Modern Scope Destination Pill */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-start">
        <Button
          variant={treeOpen ? 'secondary' : 'ghost'}
          size="icon"
          aria-label={t('studio.view.toggleTreeAria')}
          aria-pressed={treeOpen}
          title={t('studio.view.toggleTreeAria')}
          onClick={onToggleTree}
          className="h-8 w-8 shrink-0"
        >
          <IconSidebar size={15} />
        </Button>

        <h1 className="text-base font-bold text-ink">
          {scope === 'subject' ? t('studio.view.titleAddChapter') : t('studio.view.title')}
        </h1>

        {/* Sleek Interactive Destination Scope Pill */}
        <PopoverRoot open={pickerOpen} onOpenChange={setPickerOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={t('studio.view.selectSubjectAria')}
              className="inline-flex h-8 max-w-[340px] cursor-pointer items-center gap-1.5 rounded-full border border-control bg-surface-card px-2.5 text-xs font-medium text-ink transition-colors hover:border-accent/50 hover:bg-surface-subtle"
            >
              {activeSubject ? (
                <span
                  className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: `${activeSubject.color}22`,
                    color: activeSubject.color,
                  }}
                >
                  <SubjectGlyph icon={activeSubject.icon} subjectId={activeSubject.id} size={11} />
                </span>
              ) : (
                <IconLayers size={13} className="shrink-0 text-accent" />
              )}

              <span className="truncate">
                {activeSubject ? (
                  <BidiText>{activeSubject.name}</BidiText>
                ) : (
                  t('studio.view.selectSubjectDefault')
                )}
              </span>

              {activeChapter ? (
                <>
                  <span className="text-ink-muted">/</span>
                  <span className="max-w-[120px] truncate text-ink-secondary">
                    <BidiText>{activeChapter.name}</BidiText>
                  </span>
                </>
              ) : null}

              {activeTopic ? (
                <>
                  <span className="text-ink-muted">/</span>
                  <span className="max-w-[90px] truncate text-accent">
                    <BidiText>{activeTopic.title}</BidiText>
                  </span>
                </>
              ) : null}

              <IconCaretDown size={11} className="shrink-0 text-ink-muted" />
            </button>
          </PopoverTrigger>

          <PopoverContent align="start" className="w-80 space-y-3 p-3 text-start">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">
                {t('studio.view.scopePickerTitle')}
              </span>
              <span className="text-[11px] text-ink-muted">
                {scope === 'library'
                  ? t('studio.view.badgeLibrary')
                  : scope === 'subject'
                    ? t('studio.view.badgeSubject')
                    : t('studio.view.badgeChapter')}
              </span>
            </div>

            {/* Subject Pills */}
            <div className="max-h-44 space-y-1 overflow-y-auto pe-1">
              <button
                type="button"
                onClick={() => {
                  onSelectSubject('');
                  setPickerOpen(false);
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-start text-xs transition-colors',
                  !selectedSubjectId
                    ? 'bg-accent/14 font-semibold text-accent'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                )}
              >
                <IconLayers size={13} className="shrink-0" />
                <span className="truncate">{t('studio.view.selectSubjectDefault')}</span>
              </button>

              {subjects.map((sub) => {
                const isSel = selectedSubjectId === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onSelectSubject(sub.id)}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-start text-xs transition-colors',
                      isSel
                        ? 'bg-accent/14 font-semibold text-ink'
                        : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px]"
                        style={{
                          backgroundColor: `${sub.color}1F`,
                          color: sub.color,
                        }}
                      >
                        <SubjectGlyph icon={sub.icon} subjectId={sub.id} size={11} />
                      </span>
                      <BidiText as="span" className="truncate">
                        {sub.name}
                      </BidiText>
                    </span>
                    {sub.code ? (
                      <span className="shrink-0 font-mono text-[10px] text-ink-muted">
                        {sub.code}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Chapter Choices when a Subject is selected */}
            {selectedSubjectId ? (
              <div className="space-y-1 border-t border-hairline pt-2.5">
                <div className="text-[11px] font-medium text-ink-muted">
                  {t('studio.view.selectChapterAria')}
                </div>
                <div className="max-h-36 space-y-1 overflow-y-auto pe-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectChapter('');
                      setPickerOpen(false);
                    }}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-start text-xs transition-colors',
                      !selectedChapterId
                        ? 'bg-accent/14 font-semibold text-accent'
                        : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                    )}
                  >
                    <IconPlus size={12} className="shrink-0" />
                    <span className="truncate">{t('studio.view.selectChapterDefault')}</span>
                  </button>

                  {subjectChapters.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        onSelectChapter(ch.id);
                        setPickerOpen(false);
                      }}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-start text-xs transition-colors',
                        selectedChapterId === ch.id
                          ? 'bg-accent/14 font-semibold text-ink'
                          : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                      )}
                    >
                      <IconFolder size={12} className="shrink-0 text-accent" />
                      <BidiText as="span" className="truncate">
                        {ch.name}
                      </BidiText>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Topic Choices when a Chapter is selected */}
            {selectedChapterId && chapterTopics.length > 0 ? (
              <div className="space-y-1 border-t border-hairline pt-2.5">
                <div className="text-[11px] font-medium text-ink-muted">
                  {t('studio.view.selectTopicAria')}
                </div>
                <div className="max-h-28 space-y-1 overflow-y-auto pe-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTopic('');
                      setPickerOpen(false);
                    }}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-1 text-start text-xs transition-colors',
                      !selectedTopicId
                        ? 'bg-accent/14 font-semibold text-accent'
                        : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                    )}
                  >
                    <span className="truncate">{t('studio.view.selectTopicDefault')}</span>
                  </button>
                  {chapterTopics.map((tp) => (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => {
                        onSelectTopic(tp.id);
                        setPickerOpen(false);
                      }}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 py-1 text-start text-xs transition-colors',
                        selectedTopicId === tp.id
                          ? 'bg-accent/14 font-semibold text-ink'
                          : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                      )}
                    >
                      <BidiText as="span" className="truncate">
                        {tp.title}
                      </BidiText>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </PopoverContent>
        </PopoverRoot>

        <span className="sr-only">
          {scope === 'library'
            ? t('studio.view.badgeLibrary')
            : scope === 'subject'
              ? t('studio.view.badgeSubject')
              : t('studio.view.badgeChapter')}
        </span>
      </div>

      {/* End: Compact Action Controls (AI Quick Copy + Customize, Replace toggle, Quick Single Question +) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {selectedChapterId ? (
          <>
            <Button
              variant={activeTab === 'replace' ? 'secondary' : 'ghost'}
              size="sm"
              leadingIcon={<IconFileCode size={13} />}
              onClick={() => onTabChange(activeTab === 'replace' ? 'sdtf' : 'replace')}
              className="h-8 px-2.5 text-xs"
            >
              {t('studio.view.replaceModeBtn')}
            </Button>

            {activeTab === 'replace' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={onLoadExistingForReplace}
                className="h-8 px-2.5 text-xs"
              >
                {t('studio.view.loadExistingForReplace')}
              </Button>
            ) : null}
          </>
        ) : null}

        <Button
          variant="secondary"
          size="icon"
          aria-label={t('studio.view.quickQuestionBtnTooltip')}
          title={t('studio.view.quickQuestionBtnTooltip')}
          onClick={onOpenQuickQuestion}
          className="h-8 w-8 shrink-0 text-accent"
        >
          <IconPlus size={15} />
        </Button>

        {aiControls}
      </div>
    </header>
  );
}
