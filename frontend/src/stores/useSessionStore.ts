import { create } from 'zustand';
import type { UserQuestionResponse } from '@/engine/drill';
import { BridgeError } from '@/engine/platform/bridgeClient';
import { tickManager } from '@/engine/platform/tickManager';
import { sessionService } from '@/services';
import type {
  ActiveSession,
  ActiveSessionSavePayload,
  QuestionProgress,
  SessionType,
  SyncStatus,
} from '@/types';

export interface DrillQueueItem {
  id: string;
  retry: boolean;
}

export interface DrillLastFeedback {
  questionId: string;
  isCorrect: boolean;
  isGuessed: boolean;
  wasRetry: boolean;
  canOverride: boolean;
  overridden?: boolean;
  response: UserQuestionResponse;
}

export interface DrillSessionState {
  queue: DrillQueueItem[];
  total: number;
  done: number;
  firstAttempts: number;
  firstCorrect: number;
  missedIds: string[];
  answered: boolean;
  unsure: boolean;
  lastFeedback: DrillLastFeedback | null;
  startedAtMs: number;
}

export interface MockExamSessionState {
  subjectId: string;
  chapterIds: string[];
  chapterWeights: Record<string, number>;
  questionIds: string[];
  currentIndex: number;
  answers: Record<string, UserQuestionResponse>;
  flaggedIds: string[];
  durationSec: number;
  elapsedSec: number;
  lastCheckpointMs: number;
}

export interface LaunchDrillParams {
  title: string;
  subjectId: string | null;
  chapterId: string | null;
  mode: string;
  modeArg?: string | null;
  questionIds: string[];
}

export interface LaunchDrillResult {
  ok: boolean;
  session: ActiveSession | null;
  nextRoute: {
    view: 'session';
    subjectId: string | null;
    chapterId: string | null;
    topicId: string | null;
  } | null;
}

export interface SessionState {
  activeDrillSession: ActiveSession | null;
  activeMockSession: ActiveSession | null;
  syncStatus: SyncStatus;
  error: string | null;
  elapsedMs: number;
  isTimerRunning: boolean;

  hydrateSessions: () => Promise<void>;
  saveSession: (payload: ActiveSessionSavePayload) => Promise<ActiveSession | null>;
  clearSession: (sessionType: SessionType) => Promise<boolean>;
  launchDrillSession: (params: LaunchDrillParams) => Promise<LaunchDrillResult>;
  recordAttempt: (
    questionId: string,
    isCorrect: boolean,
    isGuessed?: boolean
  ) => Promise<QuestionProgress | null>;
  startTimer: () => void;
  stopTimer: () => void;
  resetTimer: () => void;
}

let timerUnsubscribe: (() => void) | null = null;

function formatErr(err: unknown): string {
  if (err instanceof BridgeError) return `${err.message} (${err.code})`;
  if (err instanceof Error) return err.message;
  return String(err);
}

export const useSessionStore = create<SessionState>((set, get) => ({
  activeDrillSession: null,
  activeMockSession: null,
  syncStatus: 'idle',
  error: null,
  elapsedMs: 0,
  isTimerRunning: false,

  hydrateSessions: async () => {
    set({ syncStatus: 'pending', error: null });
    try {
      const [drill, mock] = await Promise.all([
        sessionService.getActiveSession('drill'),
        sessionService.getActiveSession('mock'),
      ]);
      set({
        activeDrillSession: drill,
        activeMockSession: mock,
        syncStatus: 'reconciled',
      });
    } catch (err) {
      set({ syncStatus: 'error', error: formatErr(err) });
    }
  },

  saveSession: async (payload) => {
    set({ syncStatus: 'pending', error: null });
    try {
      const saved = await sessionService.saveActiveSession(payload);
      set(
        saved.session_type === 'mock'
          ? { activeMockSession: saved, syncStatus: 'reconciled' }
          : { activeDrillSession: saved, syncStatus: 'reconciled' }
      );
      return saved;
    } catch (err) {
      set({ syncStatus: 'error', error: formatErr(err) });
      return null;
    }
  },

  clearSession: async (sessionType) => {
    set({ syncStatus: 'pending', error: null });
    try {
      await sessionService.clearActiveSession(null, sessionType);
      set(
        sessionType === 'mock'
          ? { activeMockSession: null, syncStatus: 'reconciled' }
          : { activeDrillSession: null, syncStatus: 'reconciled' }
      );
      return true;
    } catch (err) {
      set({ syncStatus: 'error', error: formatErr(err) });
      return false;
    }
  },

  launchDrillSession: async ({
    title,
    subjectId,
    chapterId,
    mode,
    modeArg = null,
    questionIds,
  }) => {
    const uniqueIds = Array.from(new Set(questionIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return { ok: false, session: null, nextRoute: null };
    }

    const initialState: DrillSessionState = {
      queue: uniqueIds.map((id) => ({ id, retry: false })),
      total: uniqueIds.length,
      done: 0,
      firstAttempts: 0,
      firstCorrect: 0,
      missedIds: [],
      answered: false,
      unsure: false,
      lastFeedback: null,
      startedAtMs: Date.now(),
    };

    const saved = await get().saveSession({
      id: 'active-drill',
      session_type: 'drill',
      title,
      subject_id: subjectId,
      chapter_id: chapterId,
      mode,
      mode_arg: modeArg,
      state: initialState as unknown as Record<string, unknown>,
    });

    if (!saved) {
      return { ok: false, session: null, nextRoute: null };
    }

    return {
      ok: true,
      session: saved,
      nextRoute: {
        view: 'session',
        subjectId,
        chapterId,
        topicId: mode === 'topic' ? modeArg : null,
      },
    };
  },

  recordAttempt: async (questionId, isCorrect, isGuessed = false) => {
    set({ syncStatus: 'pending', error: null });
    try {
      const progress = await sessionService.recordAttempt(questionId, isCorrect, isGuessed);
      set({ syncStatus: 'reconciled' });
      return progress;
    } catch (err) {
      set({ syncStatus: 'error', error: formatErr(err) });
      return null;
    }
  },

  startTimer: () => {
    if (get().isTimerRunning) return;
    timerUnsubscribe?.();
    timerUnsubscribe = tickManager.subscribe((frame) => {
      set((state) => ({ elapsedMs: state.elapsedMs + frame.deltaMs }));
    });
    set({ isTimerRunning: true });
  },

  stopTimer: () => {
    timerUnsubscribe?.();
    timerUnsubscribe = null;
    set({ isTimerRunning: false });
  },

  resetTimer: () => {
    timerUnsubscribe?.();
    timerUnsubscribe = null;
    set({ elapsedMs: 0, isTimerRunning: false });
  },
}));
