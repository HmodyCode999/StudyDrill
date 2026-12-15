import { afterEach, describe, expect, it, vi } from 'vitest';
import { BridgeClient, BridgeError, bridgeClient } from '@/engine/platform/bridgeClient';
import { TickManager } from '@/engine/platform/tickManager';
import { useCatalogStore } from '@/stores/useCatalogStore';
import { useSessionStore } from '@/stores/useSessionStore';
import { useUIStore } from '@/stores/useUIStore';
import type { PyWebViewBridgeApi } from '@/types';

function createMockTransport(overrides: Partial<PyWebViewBridgeApi> = {}): PyWebViewBridgeApi {
  const base: Partial<PyWebViewBridgeApi> = {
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
    list_subjects: vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: 'infosec',
          name: 'Information Security',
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
          mastery: { total: 300, mastered: 45, learning: 15, weak: 10, new: 230 },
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
          name: 'Chapter 1: Information Security Basics',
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
          mastery: { total: 300, mastered: 45, learning: 15, weak: 10, new: 230 },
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
    record_attempt: vi.fn(async (qid: string, isCorrect: boolean) => ({
      ok: true as const,
      data: {
        question_id: qid,
        attempts: 1,
        correct: isCorrect ? 1 : 0,
        wrong: isCorrect ? 0 : 1,
        streak: isCorrect ? 1 : 0,
        guessed_count: 0,
        last_result: isCorrect ? ('correct' as const) : ('wrong' as const),
        last_answered_at: Date.now(),
        updated_at: new Date().toISOString(),
        mastery_status: isCorrect ? ('learning' as const) : ('weak' as const),
      },
      error: null,
    })),
    ...overrides,
  };
  return base as PyWebViewBridgeApi;
}

afterEach(() => {
  bridgeClient.setTransport(null);
  useSessionStore.getState().resetTimer();
});

describe('BridgeClient state transitions, timeout, and error envelopes', () => {
  it('transitions idle -> pending -> reconciled on successful RPC', async () => {
    const client = new BridgeClient({ timeoutMs: 2000 });
    client.setTransport(createMockTransport());

    const seenStatuses: string[] = [];
    const unsubscribe = client.subscribeSync((snap) => {
      seenStatuses.push(snap.status);
    });

    const data = await client.invoke('ping', []);
    unsubscribe();

    expect(data.journal_mode).toBe('wal');
    expect(data.counts.questions).toBe(835);
    expect(seenStatuses).toEqual(['idle', 'pending', 'reconciled']);
    expect(client.getSyncSnapshot().lastReconciledAt).not.toBeNull();
  });

  it('rejects with explicit BridgeError on backend error envelope', async () => {
    const client = new BridgeClient({ timeoutMs: 2000 });
    client.setTransport(
      createMockTransport({
        get_subject: vi.fn(async () => ({
          ok: false as const,
          data: null,
          error: { code: 'NOT_FOUND', message: 'Subject not found' },
        })),
      })
    );

    await expect(client.invoke('get_subject', ['missing'])).rejects.toMatchObject({
      name: 'BridgeError',
      code: 'NOT_FOUND',
      message: 'Subject not found',
    });
    expect(client.getSyncSnapshot().status).toBe('error');
  });

  it('rejects with TIMEOUT when backend stalls beyond timeoutMs', async () => {
    const client = new BridgeClient({ timeoutMs: 30 });
    client.setTransport(
      createMockTransport({
        ping: vi.fn(
          () =>
            new Promise<never>(() => {
              // Intentionally unresolved to test timeout
            })
        ),
      })
    );

    await expect(client.invoke('ping', [])).rejects.toBeInstanceOf(BridgeError);
    expect(client.getSyncSnapshot().lastError?.code).toBe('TIMEOUT');
  });

  it('waits past an empty PyWebView api stub until ping is attached', async () => {
    const originalPyWebView = window.pywebview;
    const mockApi = createMockTransport();
    const client = new BridgeClient({ timeoutMs: 2000, readyTimeoutMs: 2000 });

    try {
      // Simulate PyWebView creating window.pywebview.api = {} before injecting Python methods
      window.pywebview = { api: {} as PyWebViewBridgeApi };
      expect(client.isBridgePresent()).toBe(false);

      const readyPromise = client.waitForReady(2000);

      window.setTimeout(() => {
        window.pywebview = { api: mockApi };
        window.dispatchEvent(new Event('pywebviewready'));
      }, 30);

      const resolvedApi = await readyPromise;
      expect(resolvedApi).toBe(mockApi);
      expect(client.isBridgePresent()).toBe(true);
    } finally {
      window.pywebview = originalPyWebView;
    }
  });
});

describe('Zustand Stores (Catalog, UI, Session) and TickManager', () => {
  it('hydrates CatalogStore and applies UIStore theme cleanly', async () => {
    bridgeClient.setTransport(createMockTransport());

    await useCatalogStore.getState().hydrate();
    const catalog = useCatalogStore.getState();

    expect(catalog.hydrated).toBe(true);
    expect(catalog.syncStatus).toBe('reconciled');
    expect(catalog.health?.journal_mode).toBe('wal');
    expect(catalog.subjects).toHaveLength(1);
    expect(catalog.chaptersBySubject.infosec).toHaveLength(1);

    useUIStore.getState().setTheme('light', false);
    expect(useUIStore.getState().theme).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    useUIStore.getState().setTheme('dark', false);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('records attempts through SessionStore', async () => {
    bridgeClient.setTransport(createMockTransport());
    const progress = await useSessionStore.getState().recordAttempt('q-1', true, false);
    expect(progress?.mastery_status).toBe('learning');
    expect(useSessionStore.getState().syncStatus).toBe('reconciled');
  });

  it('auto-starts and auto-stops TickManager based on active subscribers', () => {
    const tm = new TickManager();
    expect(tm.isRunning).toBe(false);
    expect(tm.subscriberCount).toBe(0);

    const unsub1 = tm.subscribe(() => {});
    const unsub2 = tm.subscribe(() => {});
    expect(tm.subscriberCount).toBe(2);
    expect(tm.isRunning).toBe(true);

    unsub1();
    expect(tm.subscriberCount).toBe(1);
    expect(tm.isRunning).toBe(true);

    unsub2();
    expect(tm.subscriberCount).toBe(0);
    expect(tm.isRunning).toBe(false);
  });
});
