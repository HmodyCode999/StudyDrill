import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BidiText,
  DialogContent,
  DialogRoot,
  IconArchive,
  IconBooks,
  IconCommand,
  IconDatabase,
  IconExam,
  IconFileCode,
  IconFolder,
  IconGear,
  IconMoon,
  IconPalette,
  IconPlus,
  IconQuestion,
  IconRefresh,
  IconSearch,
  IconSidebar,
  IconSplit,
  IconSun,
  Kbd,
  SubjectGlyph,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { matchesShortcutKey } from '@/engine/platform';
import { cn } from '@/engine/theme';
import { studioService } from '@/services';
import { useCatalogStore, useUIStore } from '@/stores';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  keywords: string;
  shortcut?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

export function CommandPalette() {
  const { t, toggleLocale } = useI18n();
  const open = useUIStore((s) => s.commandPaletteOpen);
  const setOpen = useUIStore((s) => s.setCommandPaletteOpen);
  const toggleCommandPalette = useUIStore((s) => s.toggleCommandPalette);
  const navigate = useUIStore((s) => s.navigate);
  const openExternalFile = useUIStore((s) => s.openExternalFile);
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const route = useUIStore((s) => s.route);
  const pushToast = useUIStore((s) => s.pushToast);

  const subjects = useCatalogStore((s) => s.subjects);
  const chapters = useCatalogStore((s) => s.chapters);
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        matchesShortcutKey(event, 'KeyK', 'k')
      ) {
        event.preventDefault();
        toggleCommandPalette();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleCommandPalette]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const subjectLookup = useMemo(
    () => new Map(subjects.map((sub) => [sub.id, sub])),
    [subjects]
  );

  const allItems = useMemo<CommandItem[]>(() => {
    const groupActions = t('layout.commandPalette.groupActions');
    const groupSubjects = t('layout.commandPalette.groupSubjects');
    const groupChapters = t('layout.commandPalette.groupChapters');

    const actions: CommandItem[] = [
      {
        id: 'act-studio',
        group: groupActions,
        label: t('layout.commandPalette.openStudioLabel'),
        subtitle: t('layout.commandPalette.openStudioSub'),
        keywords: 'studio add import sdtf content',
        icon: <IconPlus size={16} className="text-accent" />,
        onSelect: () => {
          navigate({
            view: 'studio',
            subjectId: route.subjectId,
            chapterId: route.chapterId,
          });
          setOpen(false);
        },
      },
      {
        id: 'act-open-external-sdtf',
        group: groupActions,
        label: t('layout.commandPalette.openExternalSdtfLabel'),
        subtitle: t('layout.commandPalette.openExternalSdtfSub'),
        keywords: 'open file sdtf external document edit auto save',
        icon: <IconFileCode size={16} className="text-accent" />,
        onSelect: () => {
          setOpen(false);
          void studioService
            .openExternalSdtf(null)
            .then((res) => {
              if (!res.cancelled && res.file) {
                openExternalFile(res.file);
              }
            })
            .catch(() => {
              navigate({ view: 'external_file' });
            });
        },
      },
      {
        id: 'act-library',
        group: groupActions,
        label: t('layout.commandPalette.goLibraryLabel'),
        subtitle: t('layout.commandPalette.goLibrarySub'),
        keywords: 'library home subjects',
        icon: <IconBooks size={16} className="text-ink-secondary" />,
        onSelect: () => {
          navigate({ view: 'library' });
          setOpen(false);
        },
      },
      {
        id: 'act-mock',
        group: groupActions,
        label: t('layout.commandPalette.goMockLabel'),
        subtitle: t('layout.commandPalette.goMockSub'),
        keywords: 'mock exam test timer',
        icon: <IconExam size={16} className="text-accent" />,
        onSelect: () => {
          navigate({ view: 'mock', subjectId: route.subjectId });
          setOpen(false);
        },
      },
      {
        id: 'act-theme',
        group: groupActions,
        label:
          theme === 'dark'
            ? t('layout.commandPalette.switchThemeLight')
            : t('layout.commandPalette.switchThemeDark'),
        keywords: 'theme dark light appearance',
        icon:
          theme === 'dark' ? (
            <IconSun size={16} className="text-warning" />
          ) : (
            <IconMoon size={16} className="text-accent" />
          ),
        onSelect: () => {
          toggleTheme();
          setOpen(false);
        },
      },
      ...(theme !== 'paper'
        ? [
            {
              id: 'act-theme-paper',
              group: groupActions,
              label: t('layout.commandPalette.switchThemePaper'),
              keywords: 'theme paper warm reading appearance',
              icon: <IconPalette size={16} className="text-accent" />,
              onSelect: () => {
                setTheme('paper', true);
                setOpen(false);
              },
            },
          ]
        : []),
      {
        id: 'act-locale',
        group: groupActions,
        label: t('layout.commandPalette.switchLanguageLabel'),
        subtitle: t('layout.commandPalette.switchLanguageSub'),
        keywords: 'language locale arabic english rtl ltr ar en',
        icon: <IconCommand size={16} className="text-accent" />,
        onSelect: () => {
          toggleLocale();
          setOpen(false);
        },
      },
      {
        id: 'act-sidebar',
        group: groupActions,
        label: t('layout.commandPalette.toggleSidebarLabel'),
        keywords: 'sidebar rail toggle collapse',
        icon: <IconSidebar size={16} className="text-ink-secondary" />,
        onSelect: () => {
          toggleSidebar();
          setOpen(false);
        },
      },
      {
        id: 'act-organize',
        group: groupActions,
        label: t('layout.sidebar.organizeContent'),
        subtitle: t('organize.subtitle'),
        keywords: 'organize split merge chapters topics',
        icon: <IconSplit size={16} className="text-accent" />,
        onSelect: () => {
          navigate({
            view: 'organize',
            subjectId: route.subjectId,
            chapterId: route.chapterId,
          });
          setOpen(false);
        },
      },
      {
        id: 'act-archive',
        group: groupActions,
        label: t('layout.commandPalette.openArchiveLabel'),
        keywords: 'archive trash restore',
        icon: <IconArchive size={16} className="text-ink-secondary" />,
        onSelect: () => {
          navigate({ view: 'trash_archive', archiveTab: 'trashed' });
          setOpen(false);
        },
      },
      {
        id: 'act-settings',
        group: groupActions,
        label: t('layout.sidebar.settings'),
        subtitle: t('settings.subtitle'),
        keywords: 'settings preferences audio sound volume effects theme',
        icon: <IconGear size={16} className="text-accent" />,
        onSelect: () => {
          navigate({ view: 'settings', settingsTab: 'general' });
          setOpen(false);
        },
      },
      {
        id: 'act-backups',
        group: groupActions,
        label: t('layout.sidebar.backupsData'),
        keywords: 'backup backups snapshot restore export database',
        icon: <IconDatabase size={16} className="text-ink-secondary" />,
        onSelect: () => {
          navigate({ view: 'settings', settingsTab: 'backup' });
          setOpen(false);
        },
      },
      {
        id: 'act-help',
        group: groupActions,
        label: t('layout.sidebar.helpGuide'),
        subtitle: t('help.subtitle'),
        keywords: 'help guide mastery shortcuts how to',
        icon: <IconQuestion size={16} className="text-accent" />,
        onSelect: () => {
          navigate({ view: 'help' });
          setOpen(false);
        },
      },
      {
        id: 'act-refresh',
        group: groupActions,
        label: t('layout.commandPalette.refreshDbLabel'),
        keywords: 'refresh reload sync sqlite',
        icon: <IconRefresh size={16} className="text-success" />,
        onSelect: () => {
          setOpen(false);
          void refreshCatalog().then(() => {
            pushToast({
              tone: 'success',
              title: t('layout.commandPalette.catalogSyncedToast'),
            });
          });
        },
      },
    ];

    const subjectItems: CommandItem[] = subjects.map((sub) => ({
      id: `sub-${sub.id}`,
      group: groupSubjects,
      label: sub.name,
      subtitle: `${sub.code ? `${sub.code} · ` : ''}${t('common.chaptersCount', { count: sub.chapter_count })} · ${t('common.questionsCount', { count: sub.question_count })}`,
      keywords: `${sub.id} ${sub.name} ${sub.name_en} ${sub.code}`,
      icon: (
        <SubjectGlyph
          icon={sub.icon}
          subjectId={sub.id}
          size={16}
          className="text-accent"
        />
      ),
      onSelect: () => {
        navigate({ view: 'subject', subjectId: sub.id });
        setOpen(false);
      },
    }));

    const chapterItems: CommandItem[] = chapters.map((ch) => {
      const parent = subjectLookup.get(ch.subject_id);
      return {
        id: `ch-${ch.id}`,
        group: groupChapters,
        label: ch.name,
        subtitle: `${parent?.name ?? ch.subject_id} · ${t('common.questionsCount', { count: ch.mastery.total })}`,
        keywords: `${ch.id} ${ch.name} ${ch.name_en} ${parent?.name ?? ''} ${parent?.code ?? ''}`,
        icon: <IconFolder size={16} className="text-ink-secondary" />,
        onSelect: () => {
          navigate({
            view: 'chapter',
            subjectId: ch.subject_id,
            chapterId: ch.id,
          });
          setOpen(false);
        },
      };
    });

    return [...actions, ...subjectItems, ...chapterItems];
  }, [
    subjects,
    chapters,
    subjectLookup,
    navigate,
    openExternalFile,
    setOpen,
    theme,
    setTheme,
    toggleTheme,
    toggleLocale,
    toggleSidebar,
    route.subjectId,
    route.chapterId,
    refreshCatalog,
    pushToast,
    t,
  ]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.subtitle?.toLowerCase().includes(q) ?? false) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [allItems, query]);

  const clampedIndex =
    filteredItems.length === 0
      ? 0
      : Math.min(activeIndex, filteredItems.length - 1);

  const grouped = useMemo(() => {
    const map = new Map<string, Array<{ item: CommandItem; flatIndex: number }>>();
    filteredItems.forEach((item, flatIndex) => {
      const list = map.get(item.group) ?? [];
      list.push({ item, flatIndex });
      map.set(item.group, list);
    });
    return Array.from(map.entries());
  }, [filteredItems]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredItems.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filteredItems.length > 0) {
        setActiveIndex(
          (prev) => (prev - 1 + filteredItems.length) % filteredItems.length
        );
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      filteredItems[clampedIndex]?.onSelect();
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={setOpen}>
      <DialogContent
        title={t('layout.commandPalette.title')}
        description={t('layout.commandPalette.description')}
        hideTitle
        hideCloseButton
        size="lg"
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px]">
          <div className="flex shrink-0 items-center gap-3 border-b border-hairline px-4 py-3.5">
            <IconSearch size={18} className="text-accent" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder={t('layout.commandPalette.searchPlaceholder')}
              aria-label={t('layout.commandPalette.searchAria')}
              className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
            />
            <Kbd>ESC</Kbd>
          </div>

          <div
            role="listbox"
            aria-label={t('layout.commandPalette.resultsAria')}
            className="min-h-0 max-h-[380px] flex-1 overflow-y-auto p-2"
          >
            {grouped.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <IconCommand size={24} className="mb-2 text-ink-muted" />
                <p className="text-sm font-medium text-ink">
                  {t('layout.commandPalette.noResultsTitle')}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {t('layout.commandPalette.noResultsDesc')}
                </p>
              </div>
            ) : (
              grouped.map(([groupName, entries]) => (
                <div key={groupName} className="mb-2 last:mb-0">
                  <div className="px-2.5 py-1.5 text-xs font-semibold text-ink-muted">
                    {groupName}
                  </div>
                  <div className="space-y-0.5">
                    {entries.map(({ item, flatIndex }) => {
                      const isSelected = flatIndex === clampedIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={item.onSelect}
                          className={cn(
                            'flex w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2.5 text-start transition-colors',
                            isSelected
                              ? 'bg-accent/14 text-ink'
                              : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                          )}
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-surface-subtle">
                            {item.icon}
                          </span>
                          <span className="min-w-0 flex-1">
                            <BidiText as="span" className="block truncate text-sm font-medium text-ink">
                              {item.label}
                            </BidiText>
                            {item.subtitle ? (
                              <span className="block truncate text-xs text-ink-muted">
                                {item.subtitle}
                              </span>
                            ) : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between border-t border-hairline bg-surface-subtle px-4 py-2 text-xs text-ink-muted">
            <span>{t('layout.commandPalette.footerHint')}</span>
            <span dir="ltr" className="font-mono">StudyDrill Command</span>
          </div>
        </div>
      </DialogContent>
    </DialogRoot>
  );
}
