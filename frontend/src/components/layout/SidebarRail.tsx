import { useMemo } from 'react';
import {
  Badge,
  BidiText,
  BrandMark,
  Button,
  IconArchive,
  IconBooks,
  IconCaretDown,
  IconExam,
  IconGear,
  IconPin,
  IconQuestion,
  IconSidebar,
  IconSplit,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  StatusDot,
  SubjectGlyph,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { useCatalogStore, useUIStore } from '@/stores';
import type { ChapterWithStats, SubjectWithStats } from '@/types';

interface SidebarRailProps {
  collapsed: boolean;
  onToggleCollapse?: () => void;
  inDrawer?: boolean;
}

function masteryPercent(mastered: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((mastered / total) * 100);
}

function countLifecycle(
  archived: ReturnType<typeof useCatalogStore.getState>['archivedItems'],
  trashed: ReturnType<typeof useCatalogStore.getState>['trashedItems']
): number {
  const sum = (group: typeof archived) =>
    group
      ? group.subjects.length +
        group.chapters.length +
        group.topics.length +
        group.questions.length +
        group.glossary_terms.length
      : 0;
  return sum(archived) + sum(trashed);
}

export function SidebarRail({
  collapsed,
  onToggleCollapse,
  inDrawer = false,
}: SidebarRailProps) {
  const { t } = useI18n();
  const route = useUIStore((s) => s.route);
  const navigate = useUIStore((s) => s.navigate);
  const expandedSubjectIds = useUIStore((s) => s.expandedSubjectIds);
  const toggleSubjectExpanded = useUIStore((s) => s.toggleSubjectExpanded);
  const pinnedSubjectIds = useUIStore((s) => s.pinnedSubjectIds);
  const togglePinSubject = useUIStore((s) => s.togglePinSubject);
  const pinnedChapterIds = useUIStore((s) => s.pinnedChapterIds);
  const togglePinChapter = useUIStore((s) => s.togglePinChapter);

  const subjects = useCatalogStore((s) => s.subjects);
  const chaptersBySubject = useCatalogStore((s) => s.chaptersBySubject);
  const health = useCatalogStore((s) => s.health);
  const syncStatus = useCatalogStore((s) => s.syncStatus);
  const archivedItems = useCatalogStore((s) => s.archivedItems);
  const trashedItems = useCatalogStore((s) => s.trashedItems);

  const pinnedSubjectSet = useMemo(() => new Set(pinnedSubjectIds), [pinnedSubjectIds]);
  const pinnedSet = useMemo(() => new Set(pinnedChapterIds), [pinnedChapterIds]);
  const pinnedSubjects = useMemo(
    () => subjects.filter((s) => pinnedSubjectSet.has(s.id)),
    [subjects, pinnedSubjectSet]
  );

  const lifecycleTotal = useMemo(
    () => countLifecycle(archivedItems, trashedItems),
    [archivedItems, trashedItems]
  );

  const appVersion = health?.app_version ?? '3.0.0';
  const dbDotTone =
    syncStatus === 'error'
      ? 'danger'
      : syncStatus === 'pending'
        ? 'warning'
        : 'success';

  const dbStatusLabel =
    syncStatus === 'error'
      ? t('layout.sidebar.dbStatusError')
      : syncStatus === 'pending'
        ? t('layout.sidebar.dbStatusPending')
        : t('layout.sidebar.dbStatusSaved');

  return (
    <div className="flex h-full flex-col bg-surface-subtle text-ink">
      {/* Brand Header */}
      <div
        className={cn(
          'flex h-14 shrink-0 items-center border-b border-hairline px-3',
          collapsed ? 'justify-center' : 'justify-between gap-2'
        )}
      >
        {collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={t('layout.sidebar.expandSidebar')}
            title={t('layout.sidebar.expandSidebar')}
            className="group/brand relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-surface-card focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span className="flex items-center justify-center transition-all duration-150 group-hover/brand:scale-90 group-hover/brand:opacity-0 group-focus-visible/brand:scale-90 group-focus-visible/brand:opacity-0">
              <BrandMark size={30} />
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex scale-90 items-center justify-center text-ink opacity-0 transition-all duration-150 group-hover/brand:scale-100 group-hover/brand:opacity-100 group-focus-visible/brand:scale-100 group-focus-visible/brand:opacity-100"
            >
              <IconSidebar size={20} />
            </span>
          </button>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-2.5 px-1 text-start">
              <BrandMark size={28} />
              <span className="truncate text-base font-bold text-ink">StudyDrill</span>
            </div>

            {!inDrawer && onToggleCollapse ? (
              <Button
                variant="ghost"
                size="icon"
                onClick={onToggleCollapse}
                aria-label={t('layout.sidebar.collapseSidebar')}
                title={t('layout.sidebar.collapseSidebar')}
                className="h-8 w-8 text-ink-muted hover:text-ink"
              >
                <IconSidebar size={17} />
              </Button>
            ) : null}
          </>
        )}
      </div>

      {/* Navigation Tree */}
      <nav
        aria-label={t('layout.sidebar.navAria')}
        className="sd-scroll-quiet min-h-0 flex-1 space-y-1 overflow-y-auto px-2.5 py-3"
      >
        <button
          type="button"
          onClick={() => navigate({ view: 'library' })}
          aria-current={route.view === 'library' ? 'page' : undefined}
          title={t('layout.sidebar.libraryHome')}
          className={cn(
            'flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-start text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent',
            collapsed && 'justify-center px-0',
            route.view === 'library'
              ? 'bg-accent/14 font-semibold text-ink'
              : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
          )}
        >
          <IconBooks
            size={18}
            className={route.view === 'library' ? 'text-accent' : 'text-ink-muted'}
          />
          {!collapsed ? (
            <span className="flex-1 truncate">{t('layout.sidebar.libraryHome')}</span>
          ) : null}
          {!collapsed && health ? (
            <span className="text-xs tabular-nums text-ink-muted">
              {health.counts.subjects}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => navigate({ view: 'mock', subjectId: route.subjectId })}
          aria-current={route.view === 'mock' ? 'page' : undefined}
          title={t('layout.sidebar.mockExam')}
          className={cn(
            'flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-start text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent',
            collapsed && 'justify-center px-0',
            route.view === 'mock'
              ? 'bg-accent/14 font-semibold text-ink'
              : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
          )}
        >
          <IconExam
            size={18}
            className={route.view === 'mock' ? 'text-accent' : 'text-ink-muted'}
          />
          {!collapsed ? (
            <span className="flex-1 truncate">{t('layout.sidebar.mockExam')}</span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() =>
            navigate({
              view: 'organize',
              subjectId: route.subjectId,
              chapterId: route.chapterId,
            })
          }
          aria-current={route.view === 'organize' ? 'page' : undefined}
          title={t('layout.sidebar.organizeContent')}
          className={cn(
            'flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-start text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent',
            collapsed && 'justify-center px-0',
            route.view === 'organize'
              ? 'bg-accent/14 font-semibold text-ink'
              : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
          )}
        >
          <IconSplit
            size={18}
            className={route.view === 'organize' ? 'text-accent' : 'text-ink-muted'}
          />
          {!collapsed ? (
            <span className="flex-1 truncate">{t('layout.sidebar.organizeContent')}</span>
          ) : null}
        </button>

        {/* Pinned Subjects & Pinned Chapters Tree */}
        {pinnedSubjects.length > 0 ? (
          <>
            {!collapsed ? (
              <div className="pt-3 pb-1 ps-2.5 text-xs font-semibold text-ink-muted">
                {t('layout.sidebar.pinnedSubjectsHeading')}
              </div>
            ) : (
              <div className="mx-auto my-2 h-px w-7 bg-hairline" />
            )}

            <div className="space-y-1">
              {pinnedSubjects.map((subject) => {
                const subjectChapters = chaptersBySubject[subject.id] ?? [];
                const pinnedChapters = subjectChapters.filter((ch) => pinnedSet.has(ch.id));
                return (
                  <SubjectNavItem
                    key={subject.id}
                    subject={subject}
                    allChapters={subjectChapters}
                    pinnedChapters={pinnedChapters}
                    collapsed={collapsed}
                    expanded={Boolean(expandedSubjectIds[subject.id])}
                    activeSubjectId={route.subjectId}
                    activeChapterId={route.chapterId}
                    activeView={route.view}
                    onToggleExpand={() => toggleSubjectExpanded(subject.id)}
                    onSelectSubject={() =>
                      navigate({ view: 'subject', subjectId: subject.id })
                    }
                    onSelectChapter={(chapterId) =>
                      navigate({
                        view: 'chapter',
                        subjectId: subject.id,
                        chapterId,
                      })
                    }
                    onUnpinSubject={() => togglePinSubject(subject.id)}
                    onUnpinChapter={(chapterId) => togglePinChapter(chapterId, subject.id)}
                  />
                );
              })}
            </div>
          </>
        ) : null}
      </nav>

      {/* Bottom Docked Utilities: Archive, Backups & Help */}
      <div
        data-testid="sidebar-bottom-utilities"
        className="shrink-0 space-y-0.5 border-t border-hairline px-2.5 py-2"
      >
        <button
          type="button"
          onClick={() =>
            navigate({ view: 'trash_archive', archiveTab: 'trashed' })
          }
          aria-current={route.view === 'trash_archive' ? 'page' : undefined}
          title={t('layout.sidebar.archiveTrash')}
          className={cn(
            'flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-start text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent',
            collapsed && 'justify-center px-0',
            route.view === 'trash_archive'
              ? 'bg-accent/14 font-semibold text-ink'
              : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
          )}
        >
          <IconArchive
            size={18}
            className={
              route.view === 'trash_archive' ? 'text-accent' : 'text-ink-muted'
            }
          />
          {!collapsed ? (
            <>
              <span className="flex-1 truncate">{t('layout.sidebar.archiveTrash')}</span>
              {lifecycleTotal > 0 ? (
                <Badge tone="neutral" className="tabular-nums">
                  {lifecycleTotal}
                </Badge>
              ) : null}
            </>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => navigate({ view: 'settings', settingsTab: 'general' })}
          aria-current={
            route.view === 'settings' || route.view === 'backups' ? 'page' : undefined
          }
          title={t('layout.sidebar.settings')}
          className={cn(
            'flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-start text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent',
            collapsed && 'justify-center px-0',
            route.view === 'settings' || route.view === 'backups'
              ? 'bg-accent/14 font-semibold text-ink'
              : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
          )}
        >
          <IconGear
            size={18}
            className={
              route.view === 'settings' || route.view === 'backups'
                ? 'text-accent'
                : 'text-ink-muted'
            }
          />
          {!collapsed ? (
            <span className="flex-1 truncate">{t('layout.sidebar.settings')}</span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => navigate({ view: 'help' })}
          aria-current={route.view === 'help' ? 'page' : undefined}
          title={t('layout.sidebar.helpGuide')}
          className={cn(
            'flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-start text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent',
            collapsed && 'justify-center px-0',
            route.view === 'help'
              ? 'bg-accent/14 font-semibold text-ink'
              : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
          )}
        >
          <IconQuestion
            size={18}
            className={route.view === 'help' ? 'text-accent' : 'text-ink-muted'}
          />
          {!collapsed ? (
            <span className="flex-1 truncate">{t('layout.sidebar.helpGuide')}</span>
          ) : null}
        </button>
      </div>

      {/* Quiet Version & Saved Status Footer */}
      <div className="shrink-0 border-t border-hairline px-3 py-2.5">
        {collapsed ? (
          <div
            className="flex flex-col items-center justify-center gap-1"
            title={`StudyDrill v${appVersion} — ${dbStatusLabel}`}
          >
            <StatusDot tone={dbDotTone} />
            <span dir="ltr" className="font-mono text-[10px] text-ink-muted">
              v{appVersion.split('.')[0]}
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 px-1.5 py-0.5">
            <span className="flex min-w-0 items-center gap-2 text-xs text-ink-secondary">
              <StatusDot tone={dbDotTone} />
              <span className="truncate">{dbStatusLabel}</span>
            </span>
            <span dir="ltr" className="shrink-0 font-mono text-xs text-ink-muted">
              v{appVersion}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

interface SubjectNavItemProps {
  subject: SubjectWithStats;
  allChapters: ChapterWithStats[];
  pinnedChapters: ChapterWithStats[];
  collapsed: boolean;
  expanded: boolean;
  activeSubjectId: string | null;
  activeChapterId: string | null;
  activeView: string;
  onToggleExpand: () => void;
  onSelectSubject: () => void;
  onSelectChapter: (chapterId: string) => void;
  onUnpinSubject: () => void;
  onUnpinChapter: (chapterId: string) => void;
}

function SubjectNavItem({
  subject,
  allChapters,
  pinnedChapters,
  collapsed,
  expanded,
  activeSubjectId,
  activeChapterId,
  activeView,
  onToggleExpand,
  onSelectSubject,
  onSelectChapter,
  onUnpinSubject,
  onUnpinChapter,
}: SubjectNavItemProps) {
  const { t } = useI18n();
  const isSubjectActive =
    activeView === 'subject' && activeSubjectId === subject.id;

  if (collapsed) {
    const popoverChapters =
      pinnedChapters.length > 0 ? pinnedChapters : allChapters.slice(0, 6);
    return (
      <PopoverRoot>
        <PopoverTrigger asChild>
          <button
            type="button"
            title={`${subject.name} (${t('common.questionsCount', { count: subject.question_count })})`}
            aria-label={subject.name}
            className={cn(
              'mx-auto flex h-10 w-10 cursor-pointer items-center justify-center rounded-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-accent',
              activeSubjectId === subject.id
                ? 'bg-accent/14 text-accent'
                : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
            )}
          >
            <SubjectGlyph icon={subject.icon} subjectId={subject.id} size={18} />
          </button>
        </PopoverTrigger>
        <PopoverContent side="left" align="start" className="w-64 p-2">
          <button
            type="button"
            onClick={onSelectSubject}
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-start text-xs font-semibold text-ink hover:bg-surface-card"
          >
            <BidiText as="span" className="truncate">{subject.name}</BidiText>
            <span className="text-xs tabular-nums text-ink-muted">
              {subject.code ? <bdi dir="ltr">{subject.code}</bdi> : subject.question_count}
            </span>
          </button>
          {popoverChapters.length > 0 ? (
            <div className="mt-1 space-y-0.5 border-t border-hairline pt-1.5">
              {popoverChapters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelectChapter(ch.id)}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-start text-xs transition-colors',
                    activeChapterId === ch.id
                      ? 'bg-accent/14 font-semibold text-ink'
                      : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
                  )}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    {pinnedChapters.length > 0 ? (
                      <IconPin size={12} filled className="shrink-0 text-accent" />
                    ) : null}
                    <BidiText as="span" className="truncate">{ch.name}</BidiText>
                  </span>
                  <span className="text-xs tabular-nums text-ink-muted">
                    {ch.mastery.total}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </PopoverContent>
      </PopoverRoot>
    );
  }

  const hasPinned = pinnedChapters.length > 0;

  return (
    <div className="space-y-0.5">
      <div
        className={cn(
          'group flex items-center gap-1 rounded-[10px] pe-1.5 transition-colors',
          isSubjectActive
            ? 'bg-accent/14 text-ink'
            : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
        )}
      >
        <button
          type="button"
          onClick={onSelectSubject}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-2 ps-2.5 text-start text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px]"
            style={{
              backgroundColor: `${subject.color}1F`,
              color: subject.color,
            }}
          >
            <SubjectGlyph icon={subject.icon} subjectId={subject.id} size={14} />
          </span>
          <span className="min-w-0 flex-1">
            <BidiText as="span" className="block truncate text-sm font-medium text-ink">
              {subject.name}
            </BidiText>
            <span className="block truncate text-xs text-ink-muted">
              {subject.code ? <bdi dir="ltr">{subject.code}</bdi> : null}
              {subject.code ? ' · ' : ''}
              {t('common.questionsCount', { count: subject.question_count })}
            </span>
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={onUnpinSubject}
            aria-label={t('layout.sidebar.unpinSubject', { name: subject.name })}
            title={t('layout.sidebar.unpinSubject', { name: subject.name })}
            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-ink-muted opacity-0 transition-opacity hover:bg-surface-subtle hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
          >
            <IconPin size={12} filled />
          </button>
          {hasPinned ? (
            <button
              type="button"
              onClick={onToggleExpand}
              aria-expanded={expanded}
              aria-label={
                expanded
                  ? t('layout.sidebar.collapseSubjectChapters', { name: subject.name })
                  : t('layout.sidebar.expandSubjectChapters', { name: subject.name })
              }
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <IconCaretDown
                size={13}
                className={cn(
                  'transition-transform duration-200 ease-[var(--ease-spring)]',
                  !expanded && 'rotate-90 rtl:-rotate-90'
                )}
              />
            </button>
          ) : null}
        </div>
      </div>

      {hasPinned && expanded ? (
        <ul className="ms-4 space-y-0.5 border-s border-hairline ps-2.5 pt-0.5">
          {pinnedChapters.map((ch) => {
            const isActive = activeView === 'chapter' && activeChapterId === ch.id;
            const pct = masteryPercent(ch.mastery.mastered, ch.mastery.total);
            return (
              <li key={ch.id} className="group/pin flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onSelectChapter(ch.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-[10px] px-2.5 py-1.5 text-start text-xs transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                    isActive
                      ? 'bg-accent/14 font-semibold text-ink'
                      : 'text-ink-secondary hover:bg-surface-card hover:text-ink'
                  )}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <IconPin size={11} filled className="shrink-0 text-accent/80" />
                    <BidiText as="span" className="min-w-0 flex-1 truncate">
                      {ch.name}
                    </BidiText>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-xs tabular-nums text-ink-muted">
                    {pct > 0 ? (
                      <>
                        <span className="text-success">{pct}%</span>
                        <span aria-hidden="true">·</span>
                      </>
                    ) : null}
                    <span>{ch.mastery.total}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onUnpinChapter(ch.id)}
                  aria-label={t('layout.sidebar.unpinChapter', { name: ch.name })}
                  title={t('layout.sidebar.unpinChapter', { name: ch.name })}
                  className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-ink-muted opacity-0 transition-opacity hover:bg-surface-card hover:text-ink focus-visible:opacity-100 group-hover/pin:opacity-100"
                >
                  <IconPin size={12} filled />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
