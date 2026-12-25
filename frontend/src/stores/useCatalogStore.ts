import { create } from 'zustand';
import { BridgeError } from '@/engine/platform/bridgeClient';
import { catalogService, lifecycleService } from '@/services';
import type {
  ChapterDetail,
  ChapterWithStats,
  EntityType,
  LifecycleItems,
  PingData,
  PreferencesMap,
  SubjectDetail,
  SubjectWithStats,
  SyncStatus,
} from '@/types';

export interface HydrateCatalogResult {
  ok: boolean;
  preferences?: PreferencesMap;
  subjectIds?: string[];
  error?: string;
}

export interface CatalogState {
  syncStatus: SyncStatus;
  hydrated: boolean;
  error: string | null;
  lastSyncedAt: number | null;
  health: PingData | null;
  preferences: PreferencesMap;
  subjects: SubjectWithStats[];
  chapters: ChapterWithStats[];
  chaptersBySubject: Record<string, ChapterWithStats[]>;
  activeSubjectDetail: SubjectDetail | null;
  activeChapterDetail: ChapterDetail | null;
  archivedItems: LifecycleItems | null;
  trashedItems: LifecycleItems | null;

  hydrate: () => Promise<HydrateCatalogResult>;
  refreshCatalog: () => Promise<boolean>;
  loadSubjectDetail: (subjectId: string) => Promise<SubjectDetail | null>;
  loadChapterDetail: (chapterId: string) => Promise<ChapterDetail | null>;
  archiveEntity: (entityType: EntityType, entityId: string) => Promise<boolean>;
  trashEntity: (entityType: EntityType, entityId: string) => Promise<boolean>;
  restoreEntity: (entityType: EntityType, entityId: string) => Promise<boolean>;
  reorderSubjects: (orderedIds: string[]) => Promise<boolean>;
  reorderChapters: (subjectId: string, orderedIds: string[]) => Promise<boolean>;
  reorderTopics: (chapterId: string, orderedIds: string[]) => Promise<boolean>;
  setPreferenceLocal: (key: string, value: unknown) => void;
  clearError: () => void;
}

function groupChaptersBySubject(
  chapters: ChapterWithStats[]
): Record<string, ChapterWithStats[]> {
  const grouped: Record<string, ChapterWithStats[]> = {};
  for (const ch of chapters) {
    const bucket = grouped[ch.subject_id] ?? [];
    bucket.push(ch);
    grouped[ch.subject_id] = bucket;
  }
  return grouped;
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof BridgeError) {
    return `${err.message} (${err.code})`;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

async function pingWithStartupRetry(maxAttempts = 3, retryDelayMs = 250): Promise<PingData> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await catalogService.ping();
    } catch (err) {
      lastError = err;
      const isTransientBridgeBoot =
        err instanceof BridgeError &&
        (err.code === 'BRIDGE_UNAVAILABLE' || err.code === 'TIMEOUT');
      if (!isTransientBridgeBoot || attempt >= maxAttempts) {
        throw err;
      }
      await delayMs(retryDelayMs * attempt);
    }
  }
  throw lastError;
}

export const useCatalogStore = create<CatalogState>((set, get) => ({
  syncStatus: 'idle',
  hydrated: false,
  error: null,
  lastSyncedAt: null,
  health: null,
  preferences: {},
  subjects: [],
  chapters: [],
  chaptersBySubject: {},
  activeSubjectDetail: null,
  activeChapterDetail: null,
  archivedItems: null,
  trashedItems: null,

  hydrate: async () => {
    set({ syncStatus: 'pending', error: null });
    try {
      // Establish and verify the PyWebView + SQLite WAL connection first before querying tables.
      const pingData = await pingWithStartupRetry();
      const [subjects, chapters, prefs, archivedItems, trashedItems] =
        await Promise.all([
          catalogService.listSubjects('active', true),
          catalogService.listChapters(null, 'active', true),
          lifecycleService.getPreferences(),
          lifecycleService.listLifecycleItems('archived'),
          lifecycleService.listLifecycleItems('trashed'),
        ]);

      set({
        syncStatus: 'reconciled',
        hydrated: true,
        error: null,
        lastSyncedAt: Date.now(),
        health: pingData,
        preferences: prefs,
        subjects,
        chapters,
        chaptersBySubject: groupChaptersBySubject(chapters),
        archivedItems,
        trashedItems,
      });

      return {
        ok: true,
        preferences: prefs,
        subjectIds: subjects.map((s) => s.id),
      };
    } catch (err) {
      const error = formatErrorMessage(err);
      set({
        syncStatus: 'error',
        error,
      });
      return { ok: false, error };
    }
  },

  refreshCatalog: async () => {
    set({ syncStatus: 'pending', error: null });
    try {
      const [pingData, subjects, chapters, archivedItems, trashedItems] =
        await Promise.all([
          catalogService.ping(),
          catalogService.listSubjects('active', true),
          catalogService.listChapters(null, 'active', true),
          lifecycleService.listLifecycleItems('archived'),
          lifecycleService.listLifecycleItems('trashed'),
        ]);

      set({
        syncStatus: 'reconciled',
        hydrated: true,
        error: null,
        lastSyncedAt: Date.now(),
        health: pingData,
        subjects,
        chapters,
        chaptersBySubject: groupChaptersBySubject(chapters),
        archivedItems,
        trashedItems,
      });
      return true;
    } catch (err) {
      set({
        syncStatus: 'error',
        error: formatErrorMessage(err),
      });
      return false;
    }
  },

  loadSubjectDetail: async (subjectId) => {
    set({ syncStatus: 'pending', error: null });
    try {
      const detail = await catalogService.getSubject(subjectId);
      set({
        activeSubjectDetail: detail,
        syncStatus: 'reconciled',
        lastSyncedAt: Date.now(),
      });
      return detail;
    } catch (err) {
      set({
        syncStatus: 'error',
        error: formatErrorMessage(err),
      });
      return null;
    }
  },

  loadChapterDetail: async (chapterId) => {
    set({ syncStatus: 'pending', error: null });
    try {
      const detail = await catalogService.getChapter(chapterId);
      set({
        activeChapterDetail: detail,
        syncStatus: 'reconciled',
        lastSyncedAt: Date.now(),
      });
      return detail;
    } catch (err) {
      set({
        syncStatus: 'error',
        error: formatErrorMessage(err),
      });
      return null;
    }
  },

  archiveEntity: async (entityType, entityId) => {
    set({ syncStatus: 'pending', error: null });
    try {
      await lifecycleService.archiveEntity(entityType, entityId);
      await get().refreshCatalog();
      return true;
    } catch (err) {
      set({ syncStatus: 'error', error: formatErrorMessage(err) });
      return false;
    }
  },

  trashEntity: async (entityType, entityId) => {
    set({ syncStatus: 'pending', error: null });
    try {
      await lifecycleService.trashEntity(entityType, entityId);
      await get().refreshCatalog();
      return true;
    } catch (err) {
      set({ syncStatus: 'error', error: formatErrorMessage(err) });
      return false;
    }
  },

  restoreEntity: async (entityType, entityId) => {
    set({ syncStatus: 'pending', error: null });
    try {
      await lifecycleService.restoreEntity(entityType, entityId);
      await get().refreshCatalog();
      return true;
    } catch (err) {
      set({ syncStatus: 'error', error: formatErrorMessage(err) });
      return false;
    }
  },

  reorderSubjects: async (orderedIds) => {
    const prevSubjects = get().subjects;
    const byId = new Map(prevSubjects.map((s) => [s.id, s]));
    const optimistic = orderedIds
      .map((id, index) => {
        const sub = byId.get(id);
        return sub ? { ...sub, sort_order: index } : null;
      })
      .filter((s): s is SubjectWithStats => s !== null);

    if (optimistic.length === prevSubjects.length) {
      set({ subjects: optimistic, syncStatus: 'pending', error: null });
    } else {
      set({ syncStatus: 'pending', error: null });
    }

    try {
      await catalogService.reorderEntities('subject', orderedIds, null);
      set({ syncStatus: 'reconciled', lastSyncedAt: Date.now() });
      return true;
    } catch (err) {
      set({
        subjects: prevSubjects,
        syncStatus: 'error',
        error: formatErrorMessage(err),
      });
      return false;
    }
  },

  reorderChapters: async (subjectId, orderedIds) => {
    const prevChapters = get().chapters;
    const prevBySub = get().chaptersBySubject;
    const prevDetail = get().activeSubjectDetail;

    const subChapters = prevBySub[subjectId] ?? [];
    const byId = new Map(subChapters.map((c) => [c.id, c]));
    const reorderedSub = orderedIds
      .map((id, index) => {
        const ch = byId.get(id);
        return ch ? { ...ch, sort_order: index } : null;
      })
      .filter((c): c is ChapterWithStats => c !== null);

    if (reorderedSub.length === subChapters.length) {
      const nextBySub = { ...prevBySub, [subjectId]: reorderedSub };
      const otherChapters = prevChapters.filter((c) => c.subject_id !== subjectId);
      const nextDetail =
        prevDetail && prevDetail.id === subjectId
          ? { ...prevDetail, chapters: reorderedSub }
          : prevDetail;
      set({
        chapters: [...otherChapters, ...reorderedSub],
        chaptersBySubject: nextBySub,
        activeSubjectDetail: nextDetail,
        syncStatus: 'pending',
        error: null,
      });
    } else {
      set({ syncStatus: 'pending', error: null });
    }

    try {
      await catalogService.reorderEntities('chapter', orderedIds, subjectId);
      set({ syncStatus: 'reconciled', lastSyncedAt: Date.now() });
      return true;
    } catch (err) {
      set({
        chapters: prevChapters,
        chaptersBySubject: prevBySub,
        activeSubjectDetail: prevDetail,
        syncStatus: 'error',
        error: formatErrorMessage(err),
      });
      return false;
    }
  },

  reorderTopics: async (chapterId, orderedIds) => {
    const prevChapter = get().activeChapterDetail;
    if (prevChapter && prevChapter.id === chapterId) {
      const byId = new Map(prevChapter.topics.map((t) => [t.id, t]));
      const reordered = orderedIds
        .map((id, index) => {
          const topic = byId.get(id);
          return topic ? { ...topic, sort_order: index } : null;
        })
        .filter((t): t is NonNullable<typeof t> => t !== null);
      if (reordered.length === prevChapter.topics.length) {
        set({
          activeChapterDetail: { ...prevChapter, topics: reordered },
          syncStatus: 'pending',
          error: null,
        });
      }
    } else {
      set({ syncStatus: 'pending', error: null });
    }

    try {
      await catalogService.reorderEntities('topic', orderedIds, chapterId);
      set({ syncStatus: 'reconciled', lastSyncedAt: Date.now() });
      return true;
    } catch (err) {
      set({
        activeChapterDetail: prevChapter,
        syncStatus: 'error',
        error: formatErrorMessage(err),
      });
      return false;
    }
  },

  setPreferenceLocal: (key, value) =>
    set((state) => ({
      preferences: { ...state.preferences, [key]: value },
    })),

  clearError: () => set({ error: null }),
}));
