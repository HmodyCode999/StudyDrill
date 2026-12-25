import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrandInlineLoader } from '@/components/brand';
import { playSelectSound, playSessionCompleteSound } from '@/engine/audio';
import {
  gradeQuestionResponse,
  isObjectiveQuestion,
  pickWeightedMockQuestions,
  shuffleArray,
  type UserQuestionResponse,
} from '@/engine/drill';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import { tickManager } from '@/engine/platform/tickManager';
import { useDrillLauncher, useViewEntranceLoader, withMinBrandLoader } from '@/hooks';
import { catalogService, sessionService } from '@/services';
import {
  useCatalogStore,
  useSessionStore,
  useUIStore,
  type MockExamSessionState,
} from '@/stores';
import type { MockExam, Question, TopicWithDetails } from '@/types';
import { MockActiveRunner } from './MockActiveRunner';
import { MockResultsPanel } from './MockResultsPanel';
import { MockSetupPanel } from './MockSetupPanel';

type MockPhase = 'setup' | 'active' | 'result';

function parseMockState(raw: Record<string, unknown> | undefined): MockExamSessionState | null {
  if (!raw || !Array.isArray(raw.questionIds) || raw.questionIds.length === 0) return null;
  return {
    subjectId: String(raw.subjectId ?? ''),
    chapterIds: Array.isArray(raw.chapterIds) ? (raw.chapterIds as string[]) : [],
    chapterWeights:
      raw.chapterWeights && typeof raw.chapterWeights === 'object'
        ? (raw.chapterWeights as Record<string, number>)
        : {},
    questionIds: raw.questionIds as string[],
    currentIndex: Math.max(0, Number(raw.currentIndex ?? 0)),
    answers:
      raw.answers && typeof raw.answers === 'object'
        ? (raw.answers as Record<string, UserQuestionResponse>)
        : {},
    flaggedIds: Array.isArray(raw.flaggedIds) ? (raw.flaggedIds as string[]) : [],
    durationSec: Math.max(0, Number(raw.durationSec ?? 0)),
    elapsedSec: Math.max(0, Number(raw.elapsedSec ?? 0)),
    lastCheckpointMs: Number(raw.lastCheckpointMs ?? Date.now()),
  };
}

function isResponseFilled(res: UserQuestionResponse | undefined): boolean {
  if (!res) return false;
  if (res.kind === 'multi') return res.selectedIndices.length > 0;
  if (res.kind === 'short') return res.text.trim().length > 0;
  if (res.kind === 'order') return res.orderedIndices.length > 0;
  return true;
}

export function MockExamView() {
  useViewEntranceLoader(500);

  const { t } = useI18n();
  const route = useUIStore((s) => s.route);
  const navigate = useUIStore((s) => s.navigate);
  const pushToast = useUIStore((s) => s.pushToast);
  const setZenFocusActive = useUIStore((s) => s.setZenFocusActive);

  const subjects = useCatalogStore((s) => s.subjects);
  const chaptersBySubject = useCatalogStore((s) => s.chaptersBySubject);
  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);

  const activeMockSession = useSessionStore((s) => s.activeMockSession);
  const hydrateSessions = useSessionStore((s) => s.hydrateSessions);
  const saveSession = useSessionStore((s) => s.saveSession);
  const clearSession = useSessionStore((s) => s.clearSession);
  const launchDrill = useDrillLauncher();

  const defaultSubjectId = route.subjectId || subjects[0]?.id || '';
  const [selectedSubjectId, setSelectedSubjectId] = useState(defaultSubjectId);

  const [phase, setPhase] = useState<MockPhase>('setup');
  const [loading, setLoading] = useState(true);

  // Setup state
  const [chapterWeights, setChapterWeights] = useState<Record<string, number>>({});
  const [chapterObjectiveCounts, setChapterObjectiveCounts] = useState<Record<string, number>>({});
  const [subjectQuestions, setSubjectQuestions] = useState<Question[]>([]);
  const [questionCount, setQuestionCount] = useState<number>(20);
  const [durationMin, setDurationMin] = useState<number>(30);
  const [history, setHistory] = useState<MockExam[]>([]);
  const [inspectingExam, setInspectingExam] = useState<MockExam | null>(null);

  // Active exam state
  const [examState, setExamState] = useState<MockExamSessionState | null>(null);
  const [questionMap, setQuestionMap] = useState<Record<string, Question>>({});
  const [topicTitles, setTopicTitles] = useState<Record<string, string>>({});
  const [liveElapsedSec, setLiveElapsedSec] = useState(0);
  const [navFilter, setNavFilter] = useState<'all' | 'unanswered' | 'flagged'>('all');
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Result state
  const [completedExam, setCompletedExam] = useState<MockExam | null>(null);
  const [reviewFilter, setReviewFilter] = useState<'missed' | 'all'>('missed');

  const examStateRef = useRef<MockExamSessionState | null>(null);
  examStateRef.current = examState;
  const submittingRef = useRef(false);

  useEffect(() => {
    setZenFocusActive(phase === 'active');
    return () => setZenFocusActive(false);
  }, [phase, setZenFocusActive]);

  useEffect(() => {
    if (!selectedSubjectId && subjects.length > 0) {
      setSelectedSubjectId(route.subjectId || subjects[0]!.id);
    }
  }, [selectedSubjectId, subjects, route.subjectId]);

  const hydrateQuestionsForMock = useCallback(async (state: MockExamSessionState) => {
    const qs = await catalogService.listQuestions({
      subject_id: state.subjectId || null,
      status: 'active',
      include_progress: false,
    });
    const map: Record<string, Question> = {};
    for (const q of qs) map[q.id] = q;

    const missing = state.questionIds.filter((id) => !map[id]);
    if (missing.length > 0) {
      const extras = await Promise.all(
        missing.map((id) => catalogService.getQuestion(id).catch(() => null))
      );
      for (const q of extras) {
        if (q) map[q.id] = q;
      }
    }

    const chIds = Array.from(new Set(Object.values(map).map((q) => q.chapter_id)));
    const topicLists = await Promise.all(
      chIds.map((cid) =>
        catalogService.listTopics(cid, 'active', false).catch(() => [] as TopicWithDetails[])
      )
    );
    const tMap: Record<string, string> = {};
    for (const list of topicLists) {
      for (const topic of list) tMap[topic.id] = topic.title;
    }

    setQuestionMap(map);
    setTopicTitles(tMap);
  }, []);

  // Hydrate any crash-saved mock session from SQLite on mount
  useEffect(() => {
    let cancelled = false;
    async function checkSavedMock() {
      setLoading(true);
      try {
        let saved = useSessionStore.getState().activeMockSession;
        if (!saved) {
          await hydrateSessions();
          saved = useSessionStore.getState().activeMockSession;
        }
        const parsed = parseMockState(saved?.state);
        if (parsed && !cancelled) {
          await hydrateQuestionsForMock(parsed);
          if (!cancelled) {
            setSelectedSubjectId(parsed.subjectId || defaultSubjectId);
            setExamState(parsed);
            setLiveElapsedSec(parsed.elapsedSec);
            setPhase('active');
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void checkSavedMock();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const subjectChapters = useMemo(
    () => (selectedSubjectId ? chaptersBySubject[selectedSubjectId] ?? [] : []),
    [chaptersBySubject, selectedSubjectId]
  );

  useEffect(() => {
    if (!selectedSubjectId || phase !== 'setup') return;
    let cancelled = false;

    Promise.all([
      catalogService.listQuestions({
        subject_id: selectedSubjectId,
        status: 'active',
        include_progress: false,
      }),
      sessionService.listMockExams(selectedSubjectId, 30),
    ])
      .then(([qs, exams]) => {
        if (cancelled) return;
        setSubjectQuestions(qs);
        setHistory(exams);
        const counts: Record<string, number> = {};
        for (const q of qs) {
          if (isObjectiveQuestion(q.qtype)) {
            counts[q.chapter_id] = (counts[q.chapter_id] ?? 0) + 1;
          }
        }
        setChapterObjectiveCounts(counts);

        const defaultWeights: Record<string, number> = {};
        const preselectedChapterId =
          route.chapterId && (counts[route.chapterId] ?? 0) > 0 ? route.chapterId : null;
        for (const ch of subjectChapters) {
          if ((counts[ch.id] ?? 0) > 0) {
            defaultWeights[ch.id] = preselectedChapterId
              ? ch.id === preselectedChapterId
                ? 1
                : 0
              : 1;
          }
        }
        setChapterWeights(defaultWeights);
      })
      .catch(() => {
        if (!cancelled) {
          setSubjectQuestions([]);
          setHistory([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSubjectId, phase, subjectChapters, route.chapterId]);

  const persistMockCheckpoint = useCallback(
    async (nextState: MockExamSessionState) => {
      const sub = subjects.find((s) => s.id === nextState.subjectId);
      await saveSession({
        id: 'active-mock',
        session_type: 'mock',
        title: sub
          ? t('mock.examTitleWithSubject', { name: sub.name })
          : t('mock.defaultExamTitle'),
        subject_id: nextState.subjectId || null,
        chapter_id: null,
        mode: 'mock',
        mode_arg: null,
        state: nextState as unknown as Record<string, unknown>,
      });
    },
    [subjects, saveSession, t]
  );

  const finalizeMockExam = useCallback(
    async (forcedElapsedSec?: number) => {
      const current = examStateRef.current;
      if (!current || submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setSubmitDialogOpen(false);

      try {
        const { savedExam, pct } = await withMinBrandLoader(
          async () => {
            const finalElapsed = forcedElapsedSec ?? liveElapsedSec;
            const results: Array<{
              question_id: string;
              chapter_id: string;
              topic_id: string | null;
              is_correct: boolean;
              skipped: boolean;
              user_response: UserQuestionResponse | null;
            }> = [];
            const topicBreakdown: Record<
              string,
              { title: string; total: number; correct: number }
            > = {};

            let correctCount = 0;

            for (const qId of current.questionIds) {
              const q = questionMap[qId];
              if (!q) continue;
              const resp = current.answers[qId];
              const answered = isResponseFilled(resp);
              const isCorrect =
                answered && resp ? gradeQuestionResponse(q, resp).isCorrect : false;
              if (isCorrect) correctCount += 1;

              results.push({
                question_id: q.id,
                chapter_id: q.chapter_id,
                topic_id: q.topic_id,
                is_correct: isCorrect,
                skipped: !answered,
                user_response: resp ?? null,
              });

              const tKey = q.topic_id ?? '__general';
              const bucket = topicBreakdown[tKey] ?? {
                title: q.topic_id ? topicTitles[q.topic_id] ?? q.topic_id : t('common.general'),
                total: 0,
                correct: 0,
              };
              bucket.total += 1;
              if (isCorrect) bucket.correct += 1;
              topicBreakdown[tKey] = bucket;

              await sessionService.recordAttempt(q.id, isCorrect, false).catch(() => null);
            }

            const sub = subjects.find((s) => s.id === current.subjectId);
            const examRecord = await sessionService.saveMockExam({
              subject_id: current.subjectId,
              chapter_ids: current.chapterIds,
              title: sub
                ? t('mock.examTitleWithSubject', { name: sub.name })
                : t('mock.defaultExamTitle'),
              total_questions: results.length,
              correct_count: correctCount,
              duration_sec: current.durationSec,
              elapsed_sec: finalElapsed,
              results,
              topic_breakdown: topicBreakdown,
            });

            await clearSession('mock');
            void refreshCatalog();

            const scorePct =
              results.length > 0 ? Math.round((correctCount / results.length) * 100) : 0;
            return { savedExam: examRecord, pct: scorePct };
          },
          { minMs: 550, label: t('mock.grading') }
        );

        setCompletedExam(savedExam);
        setPhase('result');
        setReviewFilter('missed');
        setExamState(null);
        playSessionCompleteSound(pct);
      } catch (err) {
        pushToast({
          tone: 'danger',
          title: t('mock.saveError'),
          description: formatErrorWithI18n(err, t),
        });
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [
      liveElapsedSec,
      questionMap,
      topicTitles,
      subjects,
      clearSession,
      refreshCatalog,
      pushToast,
      t,
    ]
  );

  // Single-RAF TickManager timer with 5-second SQLite checkpoint persistence
  useEffect(() => {
    if (phase !== 'active' || !examState) return;

    let accMs = 0;
    let currentSec = examState.elapsedSec;
    let lastSavedSec = examState.elapsedSec;

    const unsubscribe = tickManager.subscribe((frame) => {
      accMs += frame.deltaMs;
      if (accMs < 1000) return;

      const wholeSecs = Math.floor(accMs / 1000);
      accMs -= wholeSecs * 1000;
      currentSec += wholeSecs;
      setLiveElapsedSec(currentSec);

      const latest = examStateRef.current;
      if (!latest) return;

      if (latest.durationSec > 0 && currentSec >= latest.durationSec) {
        void finalizeMockExam(latest.durationSec);
        return;
      }

      if (currentSec - lastSavedSec >= 5) {
        lastSavedSec = currentSec;
        const checkpointed: MockExamSessionState = {
          ...latest,
          elapsedSec: currentSec,
          lastCheckpointMs: Date.now(),
        };
        examStateRef.current = checkpointed;
        void persistMockCheckpoint(checkpointed);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [phase, examState?.questionIds.length, finalizeMockExam, persistMockCheckpoint]);

  const activeWeightSum = useMemo(
    () => Object.values(chapterWeights).reduce((acc, w) => acc + (w > 0 ? w : 0), 0),
    [chapterWeights]
  );

  const selectedAvailablePool = useMemo(
    () =>
      subjectQuestions.filter(
        (q) => (chapterWeights[q.chapter_id] ?? 0) > 0 && isObjectiveQuestion(q.qtype)
      ),
    [subjectQuestions, chapterWeights]
  );

  const effectiveTargetCount =
    questionCount === 0
      ? selectedAvailablePool.length
      : Math.min(questionCount, selectedAvailablePool.length);

  const handleStartExam = async () => {
    if (!selectedSubjectId || effectiveTargetCount === 0) return;

    const byChapter: Record<string, Question[]> = {};
    for (const q of subjectQuestions) {
      if ((chapterWeights[q.chapter_id] ?? 0) <= 0) continue;
      const list = byChapter[q.chapter_id] ?? [];
      list.push(q);
      byChapter[q.chapter_id] = list;
    }

    const pickedIds = pickWeightedMockQuestions(
      byChapter,
      chapterWeights,
      effectiveTargetCount
    );
    if (pickedIds.length === 0) {
      pushToast({ tone: 'warning', title: t('mock.notEnoughQuestions') });
      return;
    }

    const selectedChapterIds = Object.entries(chapterWeights)
      .filter(([, w]) => w > 0)
      .map(([cid]) => cid);

    const nextState: MockExamSessionState = {
      subjectId: selectedSubjectId,
      chapterIds: selectedChapterIds,
      chapterWeights,
      questionIds: pickedIds,
      currentIndex: 0,
      answers: {},
      flaggedIds: [],
      durationSec: durationMin * 60,
      elapsedSec: 0,
      lastCheckpointMs: Date.now(),
    };

    await hydrateQuestionsForMock(nextState);
    await persistMockCheckpoint(nextState);
    setExamState(nextState);
    setLiveElapsedSec(0);
    setNavFilter('all');
    setPhase('active');
  };

  const handleUpdateAnswer = (questionId: string, response: UserQuestionResponse) => {
    if (!examState) return;
    playSelectSound();
    const next: MockExamSessionState = {
      ...examState,
      elapsedSec: liveElapsedSec,
      lastCheckpointMs: Date.now(),
      answers: {
        ...examState.answers,
        [questionId]: response,
      },
    };
    setExamState(next);
    void persistMockCheckpoint(next);
  };

  const handleJumpTo = (index: number) => {
    if (!examState) return;
    const clamped = Math.max(0, Math.min(examState.questionIds.length - 1, index));
    const next: MockExamSessionState = {
      ...examState,
      currentIndex: clamped,
      elapsedSec: liveElapsedSec,
      lastCheckpointMs: Date.now(),
    };
    setExamState(next);
    void persistMockCheckpoint(next);
  };

  const handleToggleFlagInExam = (questionId: string) => {
    if (!examState) return;
    const exists = examState.flaggedIds.includes(questionId);
    const nextFlags = exists
      ? examState.flaggedIds.filter((id) => id !== questionId)
      : [...examState.flaggedIds, questionId];
    const next: MockExamSessionState = {
      ...examState,
      flaggedIds: nextFlags,
      elapsedSec: liveElapsedSec,
      lastCheckpointMs: Date.now(),
    };
    setExamState(next);
    void persistMockCheckpoint(next);
  };

  const handleDeleteHistoryExam = async (examId: string) => {
    try {
      await sessionService.deleteMockExam(examId);
      setHistory((prev) => prev.filter((item) => item.id !== examId));
      pushToast({ tone: 'info', title: t('mock.historyDeleted') });
    } catch (err) {
      pushToast({
        tone: 'danger',
        title: t('mock.historyDeleteError'),
        description: formatErrorWithI18n(err, t),
      });
    }
  };

  const handleDrillExamMistakes = async (exam: MockExam) => {
    const missedIds = exam.results
      .filter((r) => r.is_correct === false && typeof r.question_id === 'string')
      .map((r) => String(r.question_id));
    if (missedIds.length === 0) return;
    await launchDrill({
      title: t('mock.drillMistakesTitle', { count: missedIds.length }),
      subjectId: exam.subject_id,
      chapterId: null,
      mode: 'mock_mistakes',
      questionIds: shuffleArray(missedIds),
    });
  };

  const handleExitSaveLater = async () => {
    const current = examStateRef.current;
    if (current) {
      const checkpointed: MockExamSessionState = {
        ...current,
        elapsedSec: liveElapsedSec,
        lastCheckpointMs: Date.now(),
      };
      await persistMockCheckpoint(checkpointed);
    }
    setExamState(null);
    setPhase('setup');
  };

  const handleExitDiscard = async () => {
    await clearSession('mock');
    setExamState(null);
    setPhase('setup');
  };

  if (loading) {
    return <BrandInlineLoader label={t('mock.loadingLabel')} />;
  }

  if (phase === 'active' && examState) {
    const activeSubject = subjects.find((s) => s.id === examState.subjectId);
    const activeExamTitle = activeSubject
      ? t('mock.examTitleWithSubject', { name: activeSubject.name })
      : t('mock.defaultExamTitle');
    return (
      <MockActiveRunner
        examTitle={activeExamTitle}
        examState={examState}
        questionMap={questionMap}
        liveElapsedSec={liveElapsedSec}
        navFilter={navFilter}
        onNavFilterChange={setNavFilter}
        submitDialogOpen={submitDialogOpen}
        onSubmitDialogOpenChange={setSubmitDialogOpen}
        submitting={submitting}
        onUpdateAnswer={handleUpdateAnswer}
        onJumpTo={handleJumpTo}
        onToggleFlag={handleToggleFlagInExam}
        onFinalize={() => void finalizeMockExam()}
        onExitSaveLater={() => void handleExitSaveLater()}
        onExitDiscard={() => void handleExitDiscard()}
      />
    );
  }

  if (phase === 'result' && completedExam) {
    return (
      <MockResultsPanel
        completedExam={completedExam}
        questionMap={questionMap}
        reviewFilter={reviewFilter}
        onReviewFilterChange={setReviewFilter}
        onDrillMistakes={(exam) => void handleDrillExamMistakes(exam)}
        onNewExam={() => {
          setCompletedExam(null);
          setPhase('setup');
        }}
        onBackToSubject={() =>
          selectedSubjectId
            ? navigate({ view: 'subject', subjectId: selectedSubjectId })
            : navigate({ view: 'library' })
        }
      />
    );
  }

  return (
    <MockSetupPanel
      subjects={subjects}
      selectedSubjectId={selectedSubjectId}
      onSelectSubject={setSelectedSubjectId}
      activeMockSession={activeMockSession}
      onDiscardSavedMock={() => void clearSession('mock')}
      onResumeSavedMock={async () => {
        if (!activeMockSession) return;
        const parsed = parseMockState(activeMockSession.state);
        if (!parsed) return;
        await hydrateQuestionsForMock(parsed);
        setExamState(parsed);
        setLiveElapsedSec(parsed.elapsedSec);
        setPhase('active');
      }}
      subjectChapters={subjectChapters}
      chapterObjectiveCounts={chapterObjectiveCounts}
      chapterWeights={chapterWeights}
      onChapterWeightsChange={setChapterWeights}
      activeWeightSum={activeWeightSum}
      availablePoolCount={selectedAvailablePool.length}
      questionCount={questionCount}
      onQuestionCountChange={setQuestionCount}
      durationMin={durationMin}
      onDurationMinChange={setDurationMin}
      effectiveTargetCount={effectiveTargetCount}
      onStartExam={() => void handleStartExam()}
      history={history}
      inspectingExam={inspectingExam}
      onInspectExam={setInspectingExam}
      onDeleteHistoryExam={(id) => void handleDeleteHistoryExam(id)}
      onDrillExamMistakes={(exam) => void handleDrillExamMistakes(exam)}
    />
  );
}
