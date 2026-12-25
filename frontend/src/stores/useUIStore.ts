import { create } from 'zustand';
import { configureSoundEngine } from '@/engine/audio';
import { runViewTransition } from '@/engine/platform/viewTransitions';
import { lifecycleService } from '@/services';
import type { ExternalSdtfFile } from '@/types';

export type ThemeMode = 'dark' | 'light' | 'paper';

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'dark' || value === 'light' || value === 'paper';
}

export type AppView =
  | 'library'
  | 'subject'
  | 'chapter'
  | 'studio'
  | 'external_file'
  | 'organize'
  | 'session'
  | 'mock'
  | 'trash_archive'
  | 'backups'
  | 'settings'
  | 'help';

export type ArchiveTab = 'trashed' | 'archived' | 'snapshots' | 'backups';
export type SettingsTab = 'general' | 'backup';
export type OrganizeMode =
  | 'browse_edit'
  | 'split_chapter'
  | 'merge_chapters'
  | 'merge_topics';

export interface AppRoute {
  view: AppView;
  subjectId: string | null;
  chapterId: string | null;
  topicId: string | null;
  archiveTab?: ArchiveTab;
  settingsTab?: SettingsTab;
  organizeMode?: OrganizeMode;
  sessionMode?: 'review' | 'cram' | 'mock';
}

export interface GlobalLoaderState {
  visible: boolean;
  label?: string;
}

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

export interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
  title: string;
  description?: string;
  action?: ToastAction;
}

export interface UnsavedChangesGuard {
  id: string;
  title: string;
  description: string;
  canSave: boolean;
  onSave: () => Promise<boolean>;
  onDiscard?: () => void;
}

export type PendingExitAction =
  | { kind: 'navigate'; next: Partial<AppRoute> & { view: AppView } }
  | { kind: 'open_external'; file: ExternalSdtfFile }
  | { kind: 'close_app' };

export interface UIState {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  zenFocusActive: boolean;
  mobileDrawerOpen: boolean;
  commandPaletteOpen: boolean;
  route: AppRoute;
  expandedSubjectIds: Record<string, boolean>;
  pinnedSubjectIds: string[];
  pinnedChapterIds: string[];
  showKeyboardHints: boolean;
  soundEnabled: boolean;
  soundVolume: number;
  visualEffectsEnabled: boolean;
  heraldicThemeEnabled: boolean;
  splashReplayNonce: number;
  globalLoader: GlobalLoaderState;
  toasts: ToastMessage[];
  activeExternalFile: ExternalSdtfFile | null;
  unsavedGuard: UnsavedChangesGuard | null;
  pendingExitAction: PendingExitAction | null;

  openExternalFile: (file: ExternalSdtfFile) => void;
  updateActiveExternalFile: (patch: Partial<ExternalSdtfFile>) => void;
  closeExternalFile: () => void;
  setUnsavedGuard: (guard: UnsavedChangesGuard | null) => void;
  requestAppClose: () => void;
  cancelPendingExit: () => void;
  resolvePendingExitDiscard: () => void;
  resolvePendingExitSave: () => Promise<void>;

  setTheme: (theme: ThemeMode, persist?: boolean) => void;
  toggleTheme: () => void;
  setSidebarCollapsed: (collapsed: boolean, persist?: boolean) => void;
  setZenFocusActive: (active: boolean) => void;
  toggleSidebar: () => void;
  setShowKeyboardHints: (show: boolean, persist?: boolean) => void;
  toggleKeyboardHints: () => void;
  setSoundEnabled: (enabled: boolean, persist?: boolean) => void;
  toggleSoundEnabled: () => void;
  setSoundVolume: (volume: number, persist?: boolean) => void;
  setVisualEffectsEnabled: (enabled: boolean, persist?: boolean) => void;
  setHeraldicThemeEnabled: (enabled: boolean, persist?: boolean) => void;
  triggerSplashReplay: () => void;
  showGlobalLoader: (label?: string) => void;
  hideGlobalLoader: () => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  toggleSubjectExpanded: (subjectId: string) => void;
  setSubjectExpanded: (subjectId: string, expanded: boolean) => void;
  ensureExpandedSubjects: (subjectIds: readonly string[]) => void;
  togglePinSubject: (subjectId: string) => boolean;
  togglePinChapter: (chapterId: string, subjectId?: string) => boolean;
  navigate: (next: Partial<AppRoute> & { view: AppView }) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>, durationMs?: number) => string;
  dismissToast: (id: string) => void;
  applyPersistedPreferences: (prefs: Record<string, unknown>) => void;
}

const DEFAULT_ROUTE: AppRoute = {
  view: 'library',
  subjectId: null,
  chapterId: null,
  topicId: null,
};

export function routeToHash(route: AppRoute): string {
  const params = new URLSearchParams();
  if (route.subjectId) params.set('subject', route.subjectId);
  if (route.chapterId) params.set('chapter', route.chapterId);
  if (route.topicId) params.set('topic', route.topicId);
  if (route.archiveTab && route.view === 'trash_archive') {
    params.set('tab', route.archiveTab);
  }
  const qs = params.toString();
  switch (route.view) {
    case 'studio':
      return qs ? `#/studio?${qs}` : '#/studio';
    case 'external_file':
      return '#/external-file';
    case 'organize':
      return qs ? `#/organize?${qs}` : '#/organize';
    case 'subject':
      return route.subjectId ? `#/subject/${encodeURIComponent(route.subjectId)}` : '#/library';
    case 'chapter':
      return route.chapterId
        ? `#/chapter/${encodeURIComponent(route.chapterId)}${qs ? `?${qs}` : ''}`
        : '#/library';
    case 'trash_archive':
      return qs ? `#/trash-archive?${qs}` : '#/trash-archive';
    case 'backups':
      return qs ? `#/backups?${qs}` : '#/backups';
    case 'settings':
      return route.settingsTab === 'backup' ? '#/settings?tab=backup' : '#/settings';
    case 'help':
      return '#/help';
    case 'session':
      return qs ? `#/session?${qs}` : '#/session';
    case 'mock':
      return qs ? `#/mock?${qs}` : '#/mock';
    case 'library':
    default:
      return '#/library';
  }
}

export function hashToRoute(hash: string): AppRoute | null {
  const clean = hash.replace(/^#\/?/, '').trim();
  if (!clean) return null;
  const [pathPart = '', queryPart = ''] = clean.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart);
  const head = segments[0]?.toLowerCase();

  if (head === 'studio') {
    return {
      view: 'studio',
      subjectId: params.get('subject'),
      chapterId: params.get('chapter'),
      topicId: params.get('topic'),
    };
  }
  if (head === 'external-file' || head === 'external_file') {
    return {
      view: 'external_file',
      subjectId: null,
      chapterId: null,
      topicId: null,
    };
  }
  if (head === 'organize') {
    return {
      view: 'organize',
      subjectId: params.get('subject'),
      chapterId: params.get('chapter'),
      topicId: null,
    };
  }
  if (head === 'backups') {
    const tab = params.get('tab') as ArchiveTab | null;
    return {
      view: 'backups',
      subjectId: null,
      chapterId: null,
      topicId: null,
      archiveTab: tab === 'snapshots' || tab === 'backups' ? tab : 'backups',
      settingsTab: 'backup',
    };
  }
  if (head === 'settings') {
    const tab = params.get('tab');
    return {
      view: 'settings',
      subjectId: null,
      chapterId: null,
      topicId: null,
      settingsTab: tab === 'backup' ? 'backup' : 'general',
    };
  }
  if (head === 'help') {
    return {
      view: 'help',
      subjectId: null,
      chapterId: null,
      topicId: null,
    };
  }
  if (head === 'subject' && segments[1]) {
    return {
      view: 'subject',
      subjectId: decodeURIComponent(segments[1]),
      chapterId: null,
      topicId: null,
    };
  }
  if (head === 'chapter' && segments[1]) {
    return {
      view: 'chapter',
      subjectId: params.get('subject'),
      chapterId: decodeURIComponent(segments[1]),
      topicId: params.get('topic'),
    };
  }
  if (head === 'trash-archive' || head === 'trash_archive') {
    const tab = params.get('tab') as ArchiveTab | null;
    return {
      view: 'trash_archive',
      subjectId: null,
      chapterId: null,
      topicId: null,
      archiveTab:
        tab === 'trashed' || tab === 'archived' || tab === 'snapshots' || tab === 'backups'
          ? tab
          : 'trashed',
    };
  }
  if (head === 'session') {
    const mode = params.get('mode');
    return {
      view: 'session',
      subjectId: params.get('subject'),
      chapterId: params.get('chapter'),
      topicId: params.get('topic'),
      sessionMode: mode === 'review' || mode === 'cram' ? mode : undefined,
    };
  }
  if (head === 'mock') {
    return {
      view: 'mock',
      subjectId: params.get('subject'),
      chapterId: params.get('chapter'),
      topicId: null,
      sessionMode: 'mock',
    };
  }
  if (head === 'library') {
    return DEFAULT_ROUTE;
  }
  return null;
}

function readInitialRoute(): AppRoute {
  if (typeof window !== 'undefined' && window.location.hash) {
    return hashToRoute(window.location.hash) ?? DEFAULT_ROUTE;
  }
  return DEFAULT_ROUTE;
}

function syncHashSilently(route: AppRoute): void {
  if (typeof window === 'undefined') return;
  const nextHash = routeToHash(route);
  if (window.location.hash !== nextHash) {
    try {
      window.history.replaceState(null, '', nextHash);
    } catch {
      // Ignore restricted history contexts
    }
  }
}

function applyThemeToDom(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem('studydrill.theme', theme);
    } catch {
      // Ignore restricted storage contexts
    }
  }
}

function readInitialTheme(): ThemeMode {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('studydrill.theme');
      if (isThemeMode(saved)) return saved;
    } catch {
      // Ignore restricted storage contexts
    }
  }
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-theme');
    if (isThemeMode(attr)) return attr;
  }
  return 'dark';
}

const STORAGE_EXPANDED_KEY = 'studydrill.sidebar.expanded_subjects';
const STORAGE_PINNED_SUBJECTS_KEY = 'studydrill.sidebar.pinned_subjects';
const STORAGE_PINNED_KEY = 'studydrill.sidebar.pinned_chapters';
const STORAGE_COLLAPSED_KEY = 'studydrill.sidebar.collapsed';
const STORAGE_KBD_HINTS_KEY = 'studydrill.ui.show_keyboard_hints';
const STORAGE_SOUND_ENABLED_KEY = 'studydrill.audio.enabled';
const STORAGE_SOUND_VOLUME_KEY = 'studydrill.audio.volume';
const STORAGE_VISUAL_FX_KEY = 'studydrill.ui.visual_effects';
const STORAGE_HERALDIC_THEME_KEY = 'studydrill.ui.heraldic_theme';

function readBoolStorage(key: string, defaultVal: boolean): boolean {
  if (typeof window === 'undefined') return defaultVal;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return defaultVal;
    return raw === '1';
  } catch {
    return defaultVal;
  }
}

function writeBoolStorage(key: string, value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Ignore restricted storage contexts
  }
}

function readInitialSoundVolume(): number {
  if (typeof window === 'undefined') return 0.7;
  try {
    const raw = window.localStorage.getItem(STORAGE_SOUND_VOLUME_KEY);
    if (!raw) return 0.7;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 0.7;
    return Math.max(0.1, Math.min(1, parsed));
  } catch {
    return 0.7;
  }
}

function writeSoundVolume(volume: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_SOUND_VOLUME_KEY, String(volume));
  } catch {
    // Ignore restricted storage contexts
  }
}

function readInitialKeyboardHints(): boolean {
  return readBoolStorage(STORAGE_KBD_HINTS_KEY, false);
}

function writeKeyboardHints(show: boolean): void {
  writeBoolStorage(STORAGE_KBD_HINTS_KEY, show);
}

function readInitialSidebarCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORAGE_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSidebarCollapsed(collapsed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    // Ignore restricted storage contexts
  }
}

function sanitizeExpandedMap(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key === 'string' && typeof val === 'boolean') {
      out[key] = val;
    }
  }
  return out;
}

function readInitialExpandedSubjects(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_EXPANDED_KEY);
    if (!raw) return {};
    return sanitizeExpandedMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

function persistExpandedSubjects(next: Record<string, boolean>, syncBridge = true): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_EXPANDED_KEY, JSON.stringify(next));
    } catch {
      // Ignore restricted storage contexts
    }
  }
  if (syncBridge && lifecycleService.isBridgePresent()) {
    void lifecycleService.setPreference('sidebar_expanded_subjects', next).catch(() => {
      // Non-blocking preference sync
    });
  }
}

function sanitizePinnedIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim() && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function readInitialPinnedSubjects(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_PINNED_SUBJECTS_KEY);
    if (!raw) return [];
    return sanitizePinnedIds(JSON.parse(raw));
  } catch {
    return [];
  }
}

function persistPinnedSubjects(next: string[], syncBridge = true): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_PINNED_SUBJECTS_KEY, JSON.stringify(next));
    } catch {
      // Ignore restricted storage contexts
    }
  }
  if (syncBridge && lifecycleService.isBridgePresent()) {
    void lifecycleService.setPreference('sidebar_pinned_subjects', next).catch(() => {
      // Non-blocking preference sync
    });
  }
}

function readInitialPinnedChapters(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_PINNED_KEY);
    if (!raw) return [];
    return sanitizePinnedIds(JSON.parse(raw));
  } catch {
    return [];
  }
}

function persistPinnedChapters(next: string[], syncBridge = true): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_PINNED_KEY, JSON.stringify(next));
    } catch {
      // Ignore restricted storage contexts
    }
  }
  if (syncBridge && lifecycleService.isBridgePresent()) {
    void lifecycleService.setPreference('sidebar_pinned_chapters', next).catch(() => {
      // Non-blocking preference sync
    });
  }
}

let toastCounter = 0;

const INITIAL_SOUND_ENABLED = readBoolStorage(STORAGE_SOUND_ENABLED_KEY, true);
const INITIAL_SOUND_VOLUME = readInitialSoundVolume();
configureSoundEngine({ enabled: INITIAL_SOUND_ENABLED, volume: INITIAL_SOUND_VOLUME });

export const useUIStore = create<UIState>((set, get) => ({
  theme: readInitialTheme(),
  sidebarCollapsed: readInitialSidebarCollapsed(),
  zenFocusActive: false,
  mobileDrawerOpen: false,
  commandPaletteOpen: false,
  route: readInitialRoute(),
  expandedSubjectIds: readInitialExpandedSubjects(),
  pinnedSubjectIds: readInitialPinnedSubjects(),
  pinnedChapterIds: readInitialPinnedChapters(),
  showKeyboardHints: readInitialKeyboardHints(),
  soundEnabled: INITIAL_SOUND_ENABLED,
  soundVolume: INITIAL_SOUND_VOLUME,
  visualEffectsEnabled: readBoolStorage(STORAGE_VISUAL_FX_KEY, true),
  heraldicThemeEnabled: readBoolStorage(STORAGE_HERALDIC_THEME_KEY, false),
  splashReplayNonce: 0,
  globalLoader: { visible: false },
  toasts: [],
  activeExternalFile: null,
  unsavedGuard: null,
  pendingExitAction: null,

  setUnsavedGuard: (guard) => {
    const hadGuard = get().unsavedGuard !== null;
    const hasGuard = guard !== null;
    set({ unsavedGuard: guard });
    if (hadGuard !== hasGuard && lifecycleService.isBridgePresent()) {
      void lifecycleService.setHasUnsavedChanges(hasGuard).catch(() => {
        // Non-blocking native close-guard sync
      });
    }
  },

  requestAppClose: () => {
    const guard = get().unsavedGuard;
    if (guard) {
      set({ pendingExitAction: { kind: 'close_app' } });
      return;
    }
    if (lifecycleService.isBridgePresent()) {
      void lifecycleService.confirmAppClose().catch(() => {
        // Fallback if window is already closing
      });
    }
  },

  cancelPendingExit: () => set({ pendingExitAction: null }),

  resolvePendingExitDiscard: () => {
    const action = get().pendingExitAction;
    const guard = get().unsavedGuard;
    guard?.onDiscard?.();
    get().setUnsavedGuard(null);
    set({ pendingExitAction: null });
    if (!action) return;
    if (action.kind === 'navigate') {
      get().navigate(action.next);
    } else if (action.kind === 'open_external') {
      set({ activeExternalFile: action.file });
      get().navigate({ view: 'external_file' });
    } else if (action.kind === 'close_app') {
      if (lifecycleService.isBridgePresent()) {
        void lifecycleService.confirmAppClose().catch(() => {
          // Best-effort native close
        });
      }
    }
  },

  resolvePendingExitSave: async () => {
    const action = get().pendingExitAction;
    const guard = get().unsavedGuard;
    if (!guard) {
      set({ pendingExitAction: null });
      return;
    }
    const ok = await guard.onSave();
    if (!ok) {
      // Keep user on current screen so they can fix errors or resolve conflict
      set({ pendingExitAction: null });
      return;
    }
    get().setUnsavedGuard(null);
    set({ pendingExitAction: null });
    if (!action) return;
    if (action.kind === 'navigate') {
      get().navigate(action.next);
    } else if (action.kind === 'open_external') {
      set({ activeExternalFile: action.file });
      get().navigate({ view: 'external_file' });
    } else if (action.kind === 'close_app') {
      if (lifecycleService.isBridgePresent()) {
        void lifecycleService.confirmAppClose().catch(() => {
          // Best-effort native close
        });
      }
    }
  },

  openExternalFile: (file) => {
    const { unsavedGuard, route, activeExternalFile } = get();
    if (
      unsavedGuard &&
      (route.view !== 'external_file' || activeExternalFile?.path !== file.path)
    ) {
      set({ pendingExitAction: { kind: 'open_external', file } });
      return;
    }
    set({ activeExternalFile: file });
    get().navigate({ view: 'external_file' });
  },

  updateActiveExternalFile: (patch) =>
    set((state) =>
      state.activeExternalFile
        ? { activeExternalFile: { ...state.activeExternalFile, ...patch } }
        : state
    ),

  closeExternalFile: () => {
    set({ activeExternalFile: null });
    if (get().route.view === 'external_file') {
      get().navigate({ view: 'library' });
    }
  },

  setTheme: (theme, persist = true) => {
    applyThemeToDom(theme);
    set({ theme });
    if (lifecycleService.isBridgePresent()) {
      void lifecycleService.setNativeTheme(theme).catch(() => {
        // Non-blocking native titlebar sync
      });
      if (persist) {
        void lifecycleService.setPreference('theme', theme).catch(() => {
          // Non-blocking preference sync
        });
      }
    }
  },

  toggleTheme: () => {
    // Backward-compatible toggle: dark <-> light; paper returns to dark.
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next, true);
  },

  setSidebarCollapsed: (collapsed, persist = true) => {
    writeSidebarCollapsed(collapsed);
    set({ sidebarCollapsed: collapsed });
    if (persist && lifecycleService.isBridgePresent()) {
      void lifecycleService.setPreference('sidebar_collapsed', collapsed).catch(() => {
        // Non-blocking preference sync
      });
    }
  },

  setZenFocusActive: (active) => set({ zenFocusActive: active }),

  toggleSidebar: () => {
    const { zenFocusActive, sidebarCollapsed } = get();
    if (zenFocusActive) {
      set({ zenFocusActive: false, sidebarCollapsed: false });
      return;
    }
    get().setSidebarCollapsed(!sidebarCollapsed, true);
  },

  setShowKeyboardHints: (show, persist = true) => {
    writeKeyboardHints(show);
    set({ showKeyboardHints: show });
    if (persist && lifecycleService.isBridgePresent()) {
      void lifecycleService.setPreference('show_keyboard_hints', show).catch(() => {
        // Non-blocking preference sync
      });
    }
  },

  toggleKeyboardHints: () => {
    get().setShowKeyboardHints(!get().showKeyboardHints, true);
  },

  setSoundEnabled: (enabled, persist = true) => {
    writeBoolStorage(STORAGE_SOUND_ENABLED_KEY, enabled);
    configureSoundEngine({ enabled });
    set({ soundEnabled: enabled });
    if (persist && lifecycleService.isBridgePresent()) {
      void lifecycleService.setPreference('sound_enabled', enabled).catch(() => {
        // Non-blocking preference sync
      });
    }
  },

  toggleSoundEnabled: () => {
    get().setSoundEnabled(!get().soundEnabled, true);
  },

  setSoundVolume: (volume, persist = true) => {
    const clamped = Math.max(0.1, Math.min(1, Number.isFinite(volume) ? volume : 0.7));
    writeSoundVolume(clamped);
    configureSoundEngine({ volume: clamped });
    set({ soundVolume: clamped });
    if (persist && lifecycleService.isBridgePresent()) {
      void lifecycleService.setPreference('sound_volume', clamped).catch(() => {
        // Non-blocking preference sync
      });
    }
  },

  setVisualEffectsEnabled: (enabled, persist = true) => {
    writeBoolStorage(STORAGE_VISUAL_FX_KEY, enabled);
    set({ visualEffectsEnabled: enabled });
    if (persist && lifecycleService.isBridgePresent()) {
      void lifecycleService.setPreference('visual_effects_enabled', enabled).catch(() => {
        // Non-blocking preference sync
      });
    }
  },

  setHeraldicThemeEnabled: (enabled, persist = true) => {
    writeBoolStorage(STORAGE_HERALDIC_THEME_KEY, enabled);
    set({ heraldicThemeEnabled: enabled });
    if (persist && lifecycleService.isBridgePresent()) {
      void lifecycleService.setPreference('heraldic_theme_enabled', enabled).catch(() => {
        // Non-blocking preference sync
      });
    }
  },

  triggerSplashReplay: () =>
    set((state) => ({ splashReplayNonce: state.splashReplayNonce + 1 })),

  showGlobalLoader: (label) => set({ globalLoader: { visible: true, label } }),

  hideGlobalLoader: () => set({ globalLoader: { visible: false } }),

  setMobileDrawerOpen: (open) => set({ mobileDrawerOpen: open }),

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

  toggleCommandPalette: () =>
    set((state) => ({ commandPaletteOpen: !state.commandPaletteOpen })),

  toggleSubjectExpanded: (subjectId) => {
    const next = {
      ...get().expandedSubjectIds,
      [subjectId]: !get().expandedSubjectIds[subjectId],
    };
    set({ expandedSubjectIds: next });
    persistExpandedSubjects(next, true);
  },

  setSubjectExpanded: (subjectId, expanded) => {
    const next = {
      ...get().expandedSubjectIds,
      [subjectId]: expanded,
    };
    set({ expandedSubjectIds: next });
    persistExpandedSubjects(next, true);
  },

  ensureExpandedSubjects: (subjectIds) =>
    set((state) => {
      // Preserve explicit user collapse/expand choices; unseen subjects stay collapsed by default.
      const next = { ...state.expandedSubjectIds };
      let changed = false;
      for (const id of subjectIds) {
        if (!(id in next)) {
          next[id] = false;
          changed = true;
        }
      }
      return changed ? { expandedSubjectIds: next } : state;
    }),

  togglePinSubject: (subjectId) => {
    const current = get().pinnedSubjectIds;
    const isPinned = current.includes(subjectId);
    const nextPinned = isPinned
      ? current.filter((id) => id !== subjectId)
      : [...current, subjectId];
    set({ pinnedSubjectIds: nextPinned });
    persistPinnedSubjects(nextPinned, true);
    return !isPinned;
  },

  togglePinChapter: (chapterId, subjectId) => {
    const current = get().pinnedChapterIds;
    const isPinned = current.includes(chapterId);
    const nextPinned = isPinned
      ? current.filter((id) => id !== chapterId)
      : [...current, chapterId];
    const nextExpanded = { ...get().expandedSubjectIds };
    const currentPinnedSubjects = get().pinnedSubjectIds;
    let nextPinnedSubjects = currentPinnedSubjects;

    if (!isPinned && subjectId) {
      if (nextExpanded[subjectId] !== true) {
        nextExpanded[subjectId] = true;
        persistExpandedSubjects(nextExpanded, true);
      }
      if (!currentPinnedSubjects.includes(subjectId)) {
        nextPinnedSubjects = [...currentPinnedSubjects, subjectId];
        persistPinnedSubjects(nextPinnedSubjects, true);
      }
    }
    set({
      pinnedChapterIds: nextPinned,
      pinnedSubjectIds: nextPinnedSubjects,
      expandedSubjectIds: nextExpanded,
    });
    persistPinnedChapters(nextPinned, true);
    return !isPinned;
  },

  navigate: (next) => {
    const resolved: AppRoute = {
      view: next.view,
      subjectId: next.subjectId ?? null,
      chapterId: next.chapterId ?? null,
      topicId: next.topicId ?? null,
      archiveTab: next.archiveTab,
      settingsTab: next.settingsTab,
      organizeMode: next.organizeMode,
      sessionMode: next.sessionMode,
    };
    const { unsavedGuard, route: currentRoute } = get();
    if (
      unsavedGuard &&
      (resolved.view !== currentRoute.view || routeToHash(resolved) !== routeToHash(currentRoute))
    ) {
      set({ pendingExitAction: { kind: 'navigate', next } });
      return;
    }
    syncHashSilently(resolved);
    runViewTransition(() => {
      set({
        route: resolved,
        mobileDrawerOpen: false,
      });
    });
  },

  pushToast: (toast, durationMs = 4000) => {
    toastCounter += 1;
    const id = `toast-${toastCounter}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { ...toast, id }],
    }));
    if (durationMs > 0 && typeof window !== 'undefined') {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, durationMs);
    }
    return id;
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  applyPersistedPreferences: (prefs) => {
    const rawTheme = prefs.theme;
    if (isThemeMode(rawTheme)) {
      applyThemeToDom(rawTheme);
      set({ theme: rawTheme });
      if (lifecycleService.isBridgePresent()) {
        void lifecycleService.setNativeTheme(rawTheme).catch(() => {
          // Non-blocking native titlebar sync
        });
      }
    }
    if (typeof prefs.sidebar_collapsed === 'boolean') {
      writeSidebarCollapsed(prefs.sidebar_collapsed);
      set({ sidebarCollapsed: prefs.sidebar_collapsed });
    }
    if (prefs.sidebar_expanded_subjects && typeof prefs.sidebar_expanded_subjects === 'object') {
      const sanitized = sanitizeExpandedMap(prefs.sidebar_expanded_subjects);
      set({ expandedSubjectIds: sanitized });
      persistExpandedSubjects(sanitized, false);
    }
    if (Array.isArray(prefs.sidebar_pinned_subjects)) {
      const sanitized = sanitizePinnedIds(prefs.sidebar_pinned_subjects);
      set({ pinnedSubjectIds: sanitized });
      persistPinnedSubjects(sanitized, false);
    }
    if (Array.isArray(prefs.sidebar_pinned_chapters)) {
      const sanitized = sanitizePinnedIds(prefs.sidebar_pinned_chapters);
      set({ pinnedChapterIds: sanitized });
      persistPinnedChapters(sanitized, false);
    }
    if (typeof prefs.show_keyboard_hints === 'boolean') {
      writeKeyboardHints(prefs.show_keyboard_hints);
      set({ showKeyboardHints: prefs.show_keyboard_hints });
    }
    if (typeof prefs.sound_enabled === 'boolean') {
      writeBoolStorage(STORAGE_SOUND_ENABLED_KEY, prefs.sound_enabled);
      configureSoundEngine({ enabled: prefs.sound_enabled });
      set({ soundEnabled: prefs.sound_enabled });
    }
    if (typeof prefs.sound_volume === 'number' && Number.isFinite(prefs.sound_volume)) {
      const clamped = Math.max(0.1, Math.min(1, prefs.sound_volume));
      writeSoundVolume(clamped);
      configureSoundEngine({ volume: clamped });
      set({ soundVolume: clamped });
    }
    if (typeof prefs.visual_effects_enabled === 'boolean') {
      writeBoolStorage(STORAGE_VISUAL_FX_KEY, prefs.visual_effects_enabled);
      set({ visualEffectsEnabled: prefs.visual_effects_enabled });
    }
    if (typeof prefs.heraldic_theme_enabled === 'boolean') {
      writeBoolStorage(STORAGE_HERALDIC_THEME_KEY, prefs.heraldic_theme_enabled);
      set({ heraldicThemeEnabled: prefs.heraldic_theme_enabled });
    }
  },
}));
