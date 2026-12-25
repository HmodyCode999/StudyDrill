import { useMemo } from 'react';
import {
  BidiText,
  Button,
  IconCaretLeft,
  IconCaretRight,
  IconMenu,
  IconSearch,
  Kbd,
  StatusDot,
} from '@/components/primitives';
import { useI18n } from '@/engine/i18n';
import { cn } from '@/engine/theme';
import { useCatalogStore, useUIStore } from '@/stores';

interface Crumb {
  label: string;
  onClick?: () => void;
}

export function TopBar() {
  const { t, isRTL } = useI18n();
  const setMobileDrawerOpen = useUIStore((s) => s.setMobileDrawerOpen);
  const setCommandPaletteOpen = useUIStore((s) => s.setCommandPaletteOpen);
  const route = useUIStore((s) => s.route);
  const activeExternalFile = useUIStore((s) => s.activeExternalFile);
  const navigate = useUIStore((s) => s.navigate);
  const showKeyboardHints = useUIStore((s) => s.showKeyboardHints);

  const subjects = useCatalogStore((s) => s.subjects);
  const chapters = useCatalogStore((s) => s.chapters);
  const syncStatus = useCatalogStore((s) => s.syncStatus);

  const crumbs = useMemo<Crumb[]>(() => {
    const list: Crumb[] = [
      {
        label: t('layout.topBar.libraryCrumb'),
        onClick:
          route.view === 'library' ? undefined : () => navigate({ view: 'library' }),
      },
    ];

    const activeSubject = route.subjectId
      ? subjects.find((s) => s.id === route.subjectId)
      : undefined;
    const activeChapter = route.chapterId
      ? chapters.find((c) => c.id === route.chapterId)
      : undefined;

    if (route.view === 'subject' && activeSubject) {
      list.push({ label: activeSubject.name });
    } else if (route.view === 'chapter') {
      if (activeSubject) {
        list.push({
          label: activeSubject.name,
          onClick: () =>
            navigate({ view: 'subject', subjectId: activeSubject.id }),
        });
      }
      list.push({
        label: activeChapter?.name ?? route.chapterId ?? t('layout.topBar.chapterFallback'),
      });
    } else if (route.view === 'studio') {
      if (activeSubject) {
        list.push({
          label: activeSubject.name,
          onClick: () =>
            navigate({ view: 'subject', subjectId: activeSubject.id }),
        });
      }
      if (activeChapter) {
        list.push({
          label: activeChapter.name,
          onClick: () =>
            navigate({
              view: 'chapter',
              subjectId: activeChapter.subject_id,
              chapterId: activeChapter.id,
            }),
        });
      }
      list.push({ label: t('layout.topBar.studioCrumb') });
    } else if (route.view === 'external_file') {
      list.push({
        label: activeExternalFile?.filename ?? t('layout.topBar.externalFileCrumb'),
      });
    } else if (route.view === 'organize') {
      list.push({ label: t('layout.topBar.organizeCrumb') });
    } else if (route.view === 'trash_archive') {
      list.push({ label: t('layout.topBar.archiveCrumb') });
    } else if (route.view === 'backups') {
      list.push({ label: t('layout.topBar.backupsCrumb') });
    } else if (route.view === 'settings') {
      list.push({ label: t('layout.topBar.settingsCrumb') });
    } else if (route.view === 'help') {
      list.push({ label: t('layout.topBar.helpCrumb') });
    } else if (route.view === 'session') {
      list.push({ label: t('layout.topBar.sessionCrumb') });
    } else if (route.view === 'mock') {
      list.push({ label: t('layout.topBar.mockCrumb') });
    }

    return list;
  }, [route, activeExternalFile, subjects, chapters, navigate, t]);

  return (
    <header className="z-[var(--z-sticky)] flex h-14 shrink-0 items-center justify-between gap-3 border-b border-hairline bg-canvas px-4 sm:px-6">
      {/* Start: Sidebar controls + Breadcrumbs */}
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setMobileDrawerOpen(true)}
          aria-label={t('layout.topBar.openMobileMenu')}
          className="lg:hidden"
        >
          <IconMenu size={18} />
        </Button>

        <nav aria-label={t('layout.topBar.breadcrumbAria')} className="flex min-w-0 items-center gap-1.5">
          <ol className="flex min-w-0 items-center gap-1.5 text-sm">
            {crumbs.map((crumb, index) => {
              const isLast = index === crumbs.length - 1;
              return (
                <li key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1.5">
                  {index > 0 ? (
                    isRTL ? (
                      <IconCaretLeft size={13} className="text-ink-muted" />
                    ) : (
                      <IconCaretRight size={13} className="text-ink-muted" />
                    )
                  ) : null}
                  {crumb.onClick && !isLast ? (
                    <button
                      type="button"
                      onClick={crumb.onClick}
                      className="max-w-[180px] cursor-pointer truncate rounded-[8px] px-1.5 py-1 text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <BidiText>{crumb.label}</BidiText>
                    </button>
                  ) : (
                    <span
                      aria-current={isLast ? 'page' : undefined}
                      className={cn(
                        'max-w-[260px] truncate px-1.5 py-1',
                        isLast ? 'font-semibold text-ink' : 'text-ink-secondary'
                      )}
                    >
                      <BidiText>{crumb.label}</BidiText>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      {/* End: CommandPalette Trigger + Sync Pill + Locale Toggle + Theme Menu */}
      <div className="flex shrink-0 items-center gap-2">
        {syncStatus === 'pending' || syncStatus === 'error' ? (
          <span
            className={cn(
              'hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex',
              syncStatus === 'error'
                ? 'bg-danger/14 text-danger'
                : 'bg-warning/16 text-warning'
            )}
          >
            <StatusDot
              tone={syncStatus === 'error' ? 'danger' : 'warning'}
              pulse={syncStatus === 'pending'}
            />
            {syncStatus === 'error'
              ? t('layout.topBar.syncError')
              : t('layout.topBar.syncPending')}
          </span>
        ) : null}

        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          aria-label={t('layout.topBar.commandPaletteAria')}
          className="inline-flex h-9 cursor-pointer items-center gap-2.5 rounded-[10px] border border-control bg-surface-subtle ps-3 pe-2 text-sm text-ink-secondary transition-colors hover:bg-surface-card hover:text-ink focus-visible:outline-2 focus-visible:outline-accent sm:min-w-[220px] sm:justify-between"
        >
          <span className="inline-flex items-center gap-2">
            <IconSearch size={15} className="text-ink-muted" />
            <span className="hidden whitespace-nowrap sm:inline">
              {t('layout.topBar.quickSearchPlaceholder')}
            </span>
          </span>
          {showKeyboardHints ? <Kbd>Ctrl K</Kbd> : null}
        </button>
      </div>
    </header>
  );
}
