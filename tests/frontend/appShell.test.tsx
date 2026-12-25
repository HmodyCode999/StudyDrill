import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { bridgeClient } from '@/engine/platform/bridgeClient';
import { useCatalogStore, useUIStore } from '@/stores';
import type { PyWebViewBridgeApi } from '@/types';

function makeMockBridge(): PyWebViewBridgeApi {
  const api: Partial<PyWebViewBridgeApi> = {
    ping: vi.fn(async () => ({
      ok: true as const,
      data: {
        status: 'ok' as const,
        app_version: '3.0.0',
        db_path: 'C:\\StudyDrill\\studydrill.db',
        journal_mode: 'wal',
        counts: {
          subjects: 2,
          chapters: 5,
          topics: 37,
          primers: 37,
          glossary_terms: 25,
          questions: 835,
        },
      },
      error: null,
    })),
    get_preferences: vi.fn(async () => ({
      ok: true as const,
      data: { theme: 'dark', sidebar_collapsed: false },
      error: null,
    })),
    set_preference: vi.fn(async (key: string, value: unknown) => ({
      ok: true as const,
      data: { key, value },
      error: null,
    })),
    set_native_theme: vi.fn(async (theme: 'dark' | 'light' | 'paper') => ({
      ok: true as const,
      data: { theme, applied: true },
      error: null,
    })),
    list_subjects: vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: 'infosec',
          name: 'أمن المعلومات',
          name_en: 'Information Security',
          code: 'IT304',
          description: '',
          icon: 'shield',
          color: '#6366f1',
          exam_date: null,
          sort_order: 0,
          status: 'active' as const,
          archived_at: null,
          trashed_at: null,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          chapter_count: 1,
          question_count: 300,
          mastery: { total: 300, mastered: 60, learning: 20, weak: 10, new: 210 },
        },
        {
          id: 'bigdata',
          name: 'البيانات الضخمة',
          name_en: 'Big Data Analytics',
          code: 'IS303',
          description: '',
          icon: 'database',
          color: '#0ea5e9',
          exam_date: null,
          sort_order: 1,
          status: 'active' as const,
          archived_at: null,
          trashed_at: null,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          chapter_count: 4,
          question_count: 535,
          mastery: { total: 535, mastered: 120, learning: 30, weak: 25, new: 360 },
        },
      ],
      error: null,
    })),
    list_chapters: vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: 'ch1',
          subject_id: 'infosec',
          num: 1,
          name: 'الفصل الأول: أساسيات الأمن',
          name_en: 'Chapter 1',
          description: '',
          meta: {},
          sort_order: 0,
          status: 'active' as const,
          archived_at: null,
          trashed_at: null,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          topic_count: 8,
          mastery: { total: 300, mastered: 60, learning: 20, weak: 10, new: 210 },
        },
        {
          id: 'bd5',
          subject_id: 'bigdata',
          num: 5,
          name: 'الفصل الخامس: MapReduce و YARN',
          name_en: 'Chapter 5',
          description: '',
          meta: {},
          sort_order: 2,
          status: 'active' as const,
          archived_at: null,
          trashed_at: null,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          topic_count: 6,
          mastery: { total: 122, mastered: 30, learning: 10, weak: 5, new: 77 },
        },
      ],
      error: null,
    })),
    list_lifecycle_items: vi.fn(async (status?: 'archived' | 'trashed') => ({
      ok: true as const,
      data: {
        status: status ?? 'trashed',
        subjects: [],
        chapters: [],
        topics: [],
        questions: [],
        glossary_terms: [],
      },
      error: null,
    })),
    get_active_session: vi.fn(async () => ({
      ok: true as const,
      data: null,
      error: null,
    })),
  };
  return api as PyWebViewBridgeApi;
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  bridgeClient.setTransport(null);
  useCatalogStore.setState({
    hydrated: false,
    syncStatus: 'idle',
    subjects: [],
    chapters: [],
    chaptersBySubject: {},
    health: null,
  });
  useUIStore.setState({
    theme: 'dark',
    sidebarCollapsed: false,
    commandPaletteOpen: false,
    expandedSubjectIds: {},
    pinnedSubjectIds: [],
    pinnedChapterIds: [],
    showKeyboardHints: false,
    route: { view: 'library', subjectId: null, chapterId: null, topicId: null },
  });
});

describe('AppShell Desktop Workstation', () => {
  it('hydrates real SQLite catalog, switches theme via data-theme, syncs native titlebar, and enforces app-frame layout', async () => {
    const mockBridge = makeMockBridge();
    bridgeClient.setTransport(mockBridge);
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('المكتبة الدراسية')).toBeInTheDocument();
    });

    // Clean layout: bottom bar is empty & sidebar shows total question count
    expect(screen.getByTestId('app-bottom-statusbar').textContent).toBe('');
    expect(screen.getByText('835')).toBeInTheDocument();
    expect(screen.getAllByText('أمن المعلومات').length).toBeGreaterThan(0);
    expect(screen.getAllByText('البيانات الضخمة').length).toBeGreaterThan(0);

    // Desktop app-frame invariants: non-sticky fixed-height sidebar + dedicated scrolling main with overflow-x-clip
    const sidebar = screen.getByRole('complementary');
    expect(sidebar.className).not.toContain('sticky');
    expect(sidebar.className).toContain('h-full');
    const mainEl = document.getElementById('main-content');
    expect(mainEl).not.toBeNull();
    expect(mainEl?.className).toContain('overflow-y-auto');
    expect(mainEl?.className).toContain('overflow-x-clip');

    // TopBar stays clean: Theme and Language switchers live in Settings, not TopBar
    expect(screen.queryByRole('button', { name: 'مظهر التطبيق' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'لغة الواجهة' })).not.toBeInTheDocument();

    // Navigating to Settings switches theme via data-theme and notifies native titlebar
    const navSidebar = screen.getByRole('complementary', { name: 'الشريط الجانبي' });
    fireEvent.click(within(navSidebar).getByRole('button', { name: 'الإعدادات' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'فاتح' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    await waitFor(() => {
      expect(mockBridge.set_native_theme).toHaveBeenCalledWith('light');
    });
    fireEvent.click(screen.getByRole('radio', { name: 'ورقي' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('paper');
    await waitFor(() => {
      expect(mockBridge.set_native_theme).toHaveBeenCalledWith('paper');
    });

    // Settings also switches UI language cleanly between Arabic & English
    fireEvent.click(screen.getByRole('radio', { name: /English/ }));
    expect(document.documentElement.lang).toBe('en');
    fireEvent.click(screen.getByRole('radio', { name: /العربية/ }));
    expect(document.documentElement.lang).toBe('ar');

    // Ctrl+K opens viewport-safe CommandPalette dialog and searches chapters
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = await screen.findByRole('dialog');
    expect(dialog.className).toContain('max-h-[calc(100dvh-2rem)]');
    expect(dialog.className).toContain('flex-col');
    const searchInput = await screen.findByPlaceholderText('ابحث عن مادة، فصل، أو أمر سريع...');
    fireEvent.change(searchInput, { target: { value: 'YARN' } });
    const listbox = screen.getByRole('listbox', { name: 'نتائج البحث السريع' });
    const matchingOption = await within(listbox).findByRole('option', {
      name: /MapReduce.*YARN/,
    });
    expect(matchingOption).toBeInTheDocument();
  }, 10_000);

  it('displays BootSplash during fresh launch until DB hydration and splash timer complete', async () => {
    const mockBridge = makeMockBridge();
    bridgeClient.setTransport(mockBridge);
    render(<App minSplashMs={120} />);

    // Immediately shows startup splash before workstation mounts
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('المكتبة الدراسية')).not.toBeInTheDocument();

    // Reveals fully-hydrated workstation once both DB and splash timer finish
    await waitFor(
      () => {
        expect(screen.getByText('المكتبة الدراسية')).toBeInTheDocument();
      },
      { timeout: 2000 }
    );
    expect(mockBridge.ping).toHaveBeenCalled();
  });

  it('keeps dialog keyframes free of duplicate translate(-50%) that conflicts with Tailwind v4', () => {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const transitionsCss = fs.readFileSync(
      path.resolve(__dirname, '../../frontend/src/styles/transitions.css'),
      'utf-8'
    );
    const dialogKeyframesMatch = transitionsCss.match(/@keyframes sd-dialog-in\s*\{[\s\S]*?\n\}/);
    expect(dialogKeyframesMatch).not.toBeNull();
    expect(dialogKeyframesMatch?.[0]).not.toContain('translate(-50%');
  });

  it('merges collapsed sidebar logo/expand toggle preserving current route, simplifies footer to version, and persists pinned chapters + collapse state', async () => {
    const mockBridge = makeMockBridge();
    bridgeClient.setTransport(mockBridge);
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('المكتبة الدراسية')).toBeInTheDocument();
    });

    // Clean sidebar bottom footer hosts Settings directly (no "saved locally" or version clutter)
    const sidebar = screen.getByRole('complementary');
    expect(within(sidebar).queryByText('v3.0.0')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('محفوظ على جهازك')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText(/SQLite/i)).not.toBeInTheDocument();

    // Unpinned subjects and chapters are NOT dumped into the sidebar tree by default
    expect(within(sidebar).queryByText('أمن المعلومات')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('البيانات الضخمة')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('الفصل الأول: أساسيات الأمن')).not.toBeInTheDocument();

    // Utility tabs (Archive, Help) are anchored in the bottom container outside <nav>; Settings is docked at the very bottom footer
    const navEl = within(sidebar).getByRole('navigation');
    const bottomUtils = within(sidebar).getByTestId('sidebar-bottom-utilities');
    expect(within(navEl).queryByRole('button', { name: 'الأرشيف والمحذوفات' })).toBeNull();
    expect(within(bottomUtils).getByRole('button', { name: 'الأرشيف والمحذوفات' })).toBeInTheDocument();
    expect(within(bottomUtils).queryByRole('button', { name: 'الإعدادات' })).toBeNull();
    expect(within(sidebar).getByRole('button', { name: 'الإعدادات' })).toBeInTheDocument();
    expect(within(bottomUtils).getByRole('button', { name: 'المساعدة والدليل' })).toBeInTheDocument();

    // Pinning a subject shows ONLY that pinned subject in the sidebar
    act(() => {
      useUIStore.getState().togglePinSubject('bigdata');
    });
    expect(await within(sidebar).findByText('البيانات الضخمة')).toBeInTheDocument();
    expect(within(sidebar).queryByText('أمن المعلومات')).not.toBeInTheDocument();

    // Pin a chapter -> auto-pins its subject and displays the chapter under it in sidebar
    act(() => {
      useUIStore.getState().togglePinChapter('ch1', 'infosec');
    });
    expect(await within(sidebar).findByText('أمن المعلومات')).toBeInTheDocument();
    expect(await within(sidebar).findByText('الفصل الأول: أساسيات الأمن')).toBeInTheDocument();

    // Collapse the subject in sidebar -> persists and does NOT re-expand when navigating to that subject
    const collapseSubjectBtn = within(sidebar).getByRole('button', {
      name: 'طي فصول أمن المعلومات',
    });
    fireEvent.click(collapseSubjectBtn);
    expect(within(sidebar).queryByText('الفصل الأول: أساسيات الأمن')).not.toBeInTheDocument();
    expect(useUIStore.getState().expandedSubjectIds.infosec).toBe(false);

    // Navigate to studio, collapse sidebar, then expand via merged logo button -> stays on studio (does not jump to library)
    act(() => {
      useUIStore.getState().navigate({ view: 'studio', subjectId: 'infosec' });
    });
    expect(useUIStore.getState().expandedSubjectIds.infosec).toBe(false);

    const collapseSidebarBtn = within(sidebar).getByRole('button', {
      name: 'طي الشريط الجانبي',
    });
    fireEvent.click(collapseSidebarBtn);
    expect(useUIStore.getState().sidebarCollapsed).toBe(true);

    // TopBar has no separate desktop expand button; expansion lives on the collapsed sidebar logo button
    const topBar = document.querySelector('header');
    expect(within(topBar!).queryByRole('button', { name: 'توسيع الشريط الجانبي' })).toBeNull();

    const expandFromLogoBtn = within(sidebar).getByRole('button', {
      name: 'توسيع الشريط الجانبي',
    });
    fireEvent.click(expandFromLogoBtn);
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
    expect(useUIStore.getState().route.view).toBe('studio');
  });

  it('hides keyboard hints by default, removes duplicate Library archive button, and wires Organize, Backups, and Help sidebar tabs', async () => {
    const mockBridge = makeMockBridge();
    bridgeClient.setTransport(mockBridge);
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('المكتبة الدراسية')).toBeInTheDocument();
    });

    // Keyboard hints (Ctrl K) are hidden by default across TopBar and LibraryHeroBanner
    expect(screen.queryByText('Ctrl K')).not.toBeInTheDocument();

    // Library main area no longer shows a duplicate Archive & Trash button
    const main = screen.getByRole('main');
    expect(within(main).queryByRole('button', { name: 'الأرشيف والمحذوفات' })).toBeNull();

    // Sidebar has Organize, Archive & Trash, Settings, Help & Guide, and a rising waving flag dock
    const sidebar = screen.getByRole('complementary');
    const organizeBtn = within(sidebar).getByRole('button', { name: 'تنظيم المحتوى' });
    const archiveBtn = within(sidebar).getByRole('button', { name: 'الأرشيف والمحذوفات' });
    const settingsBtn = within(sidebar).getByRole('button', { name: 'الإعدادات' });
    const helpBtn = within(sidebar).getByRole('button', { name: 'المساعدة والدليل' });
    expect(organizeBtn).toBeInTheDocument();
    expect(archiveBtn).toBeInTheDocument();
    expect(settingsBtn).toBeInTheDocument();
    expect(helpBtn).toBeInTheDocument();

    // Flag starts lowered by default until the Easter egg unlocks it, then rises cleanly
    const flagDock = within(sidebar).getByTestId('sidebar-heraldic-flag');
    expect(flagDock).toHaveAttribute('data-heraldic-active', 'false');
    act(() => {
      useUIStore.getState().setHeraldicThemeEnabled(true, false);
    });
    expect(flagDock).toHaveAttribute('data-heraldic-active', 'true');
    act(() => {
      useUIStore.getState().setHeraldicThemeEnabled(false, false);
    });
    expect(flagDock).toHaveAttribute('data-heraldic-active', 'false');

    // Clicking Settings opens user-friendly Settings view with General + Backups tabs
    fireEvent.click(settingsBtn);
    expect(await screen.findByRole('heading', { name: 'الإعدادات' })).toBeInTheDocument();
    expect(screen.getByText('المؤثرات الصوتية')).toBeInTheDocument();
    expect(within(main).getByRole('tab', { name: /النسخ الاحتياطي/ })).toBeInTheDocument();

    // Clicking Help opens HelpView explaining Yellow Learning & allowing keyboard hints toggle
    fireEvent.click(helpBtn);
    expect(await screen.findByRole('heading', { name: 'المساعدة والدليل السريع' })).toBeInTheDocument();
    expect(screen.getByText(/قيد التعلّم \(أصفر\)/)).toBeInTheDocument();

    // Toggling keyboard hints ON in HelpView reveals Ctrl K in TopBar
    const hintsCheckbox = screen.getByRole('checkbox');
    fireEvent.click(hintsCheckbox);
    expect(useUIStore.getState().showKeyboardHints).toBe(true);
    const header = document.querySelector('header')!;
    expect(within(header).getByText('Ctrl K')).toBeInTheDocument();
  });
});
