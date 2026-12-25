import { bridge } from '@/engine/platform/bridgeClient';
import type { ActiveSessionSavePayload, MockExamSavePayload, SessionType } from '@/types';

export const sessionService = {
  getActiveSession: (sessionType: SessionType = 'drill') =>
    bridge.getActiveSession(sessionType),

  saveActiveSession: (payload: ActiveSessionSavePayload) =>
    bridge.saveActiveSession(payload),

  clearActiveSession: (
    sessionId?: string | null,
    sessionType?: SessionType | null
  ) => bridge.clearActiveSession(sessionId, sessionType),

  recordAttempt: (questionId: string, isCorrect: boolean, isGuessed = false) =>
    bridge.recordAttempt(questionId, isCorrect, isGuessed),

  recordSessionStreak: (endingStreak: number, scopeKey?: string | null) =>
    bridge.recordSessionStreak(endingStreak, scopeKey),

  saveMockExam: (payload: MockExamSavePayload) => bridge.saveMockExam(payload),

  listMockExams: (subjectId?: string | null, limit = 50) =>
    bridge.listMockExams(subjectId, limit),

  getMockExam: (examId: string) => bridge.getMockExam(examId),

  deleteMockExam: (examId: string) => bridge.deleteMockExam(examId),
};
