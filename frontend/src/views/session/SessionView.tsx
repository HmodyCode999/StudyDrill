import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrandInlineLoader } from '@/components/brand';
import { QuestionEditDialog } from '@/components/drill';
import {
  Button,
  EmptyState,
  IconPlay,
  IconWarning,
} from '@/components/primitives';
import {
  isStreakMilestone,
  playCorrectSound,
  playDragonRoarSound,
  playOverrideSound,
  playSelectSound,
  playSessionCompleteSound,
  playStreakBreakSound,
  playStreakMilestoneSound,
  playWrongSound,
} from '@/engine/audio';
import {
  gradeQuestionResponse,
  isObjectiveQuestion,
  pickPreExamQuestions,
  pickWeightedQuestions,
  shuffleArray,
  type UserQuestionResponse,
} from '@/engine/drill';
import { formatErrorWithI18n, useI18n } from '@/engine/i18n';
import {
  hasBlockingDialog,
  isTypingTarget,
  matchesShortcutKey,
} from '@/engine/platform';
import { useDrillLauncher, withMinBrandLoader } from '@/hooks';
import { catalogService, sessionService } from '@/services';
import {
  useCatalogStore,
  useSessionStore,
  useUIStore,
  type DrillSessionState,
} from '@/stores';
import type { ActiveSession, Question, TopicWithDetails } from '@/types';
import { PrimerReader } from './PrimerReader';
import { SessionQuestionCard } from './SessionQuestionCard';
import { SessionSummaryPanel } from './SessionSummaryPanel';

function parseDrillState(raw: Record<string, unknown> | undefined): DrillSessionState | null {
  if (!raw || !Array.isArray(raw.queue)) return null;
  return {
    queue: raw.queue as DrillSessionState['queue'],
    total: Number(raw.total ?? raw.queue.length),
    done: Number(raw.done ?? 0),
    firstAttempts: Number(raw.firstAttempts ?? 0),
    firstCorrect: Number(raw.firstCorrect ?? 0),
    missedIds: Array.isArray(raw.missedIds) ? (raw.missedIds as string[]) : [],
    answered: Boolean(raw.answered),
    unsure: Boolean(raw.unsure),
    lastFeedback: (raw.lastFeedback as DrillSessionState['lastFeedback']) ?? null,
    startedAtMs: Number(raw.startedAtMs ?? Date.now()),
  };
}

export function SessionView() {
  const { t } = useI18n();
  const route = useUIStore((s) => s.route);
  const navigate = useUIStore((s) => s.navigate);
  const pushToast = useUIStore((s) => s.pushToast);
  const setZenFocusActive = useUIStore((s) => s.setZenFocusActive);

  const refreshCatalog = useCatalogStore((s) => s.refreshCatalog);
  const activeDrillSession = useSessionStore((s) => s.activeDrillSession);
  const hydrateSessions = useSessionStore((s) => s.hydrateSessions);
  const saveSession = useSessionStore((s) => s.saveSession);
  const clearSession = useSessionStore((s) => s.clearSession);
  const recordAttempt = useSessionStore((s) => s.recordAttempt);
  const launchDrill = useDrillLauncher();

  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [questionMap, setQuestionMap] = useState<Record<string, Question>>({});
  const [topicsMap, setTopicsMap] = useState<Record<string, TopicWithDetails>>({});
  const [summaryMode, setSummaryMode] = useState(false);
  const [completedSnapshot, setCompletedSnapshot] = useState<{
    title: string;
    subjectId: string | null;
    chapterId: string | null;
    drillState: DrillSessionState;
    endingStreak: number;
  } | null>(null);
  const [hintRevealed, setHintRevealed] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [primerOpen, setPrimerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sessionStreak, setSessionStreak] = useState(0);
  const [pulseCounter, setPulseCounter] = useState(0);
  const [answerOutcome, setAnswerOutcome] = useState<{
    nonce: number;
    isCorrect: boolean;
    streak: number;
    isMilestone: boolean;
  } | null>(null);
  const [milestoneSignal, setMilestoneSignal] = useState<{
    nonce: number;
    streak: number;
  } | null>(null);
  const [streakBreakSignal, setStreakBreakSignal] = useState<{
    nonce: number;
    lostStreak: number;
  } | null>(null);
  const [primerGateDismissedFor, setPrimerGateDismissedFor] = useState<string | null>(null);
  const [exitArmed, setExitArmed] = useState(false);

  const exitTimerRef = useRef<number | null>(null);
  const streakFxTimerRef = useRef<number | null>(null);
  const autoLaunchRef = useRef(false);
  const completedRef = useRef(false);

  const clearPendingStreakFx = useCallback(() => {
    if (streakFxTimerRef.current !== null) {
      window.clearTimeout(streakFxTimerRef.current);
      streakFxTimerRef.current = null;
    }
  }, []);

  // Zen Focus Mode: auto-collapse sidebar rail while in active drill session
  useEffect(() => {
    setZenFocusActive(true);
    return () => {
      setZenFocusActive(false);
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
      clearPendingStreakFx();
    };
  }, [setZenFocusActive, clearPendingStreakFx]);

  // Boot / Resume session from SQLite OR auto-create from SubjectView route
  useEffect(() => {
    if (completedRef.current) return;
    let cancelled = false;

    async function boot() {
      setLoading(true);
      setBootError(null);
      try {
        let session: ActiveSession | null = useSessionStore.getState().activeDrillSession;
        if (!session) {
          await hydrateSessions();
          session = useSessionStore.getState().activeDrillSession;
        }

        if (!session && route.sessionMode && !autoLaunchRef.current) {
          autoLaunchRef.current = true;
          const pool = await catalogService.listQuestions({
            subject_id: route.subjectId,
            chapter_id: route.chapterId,
            status: 'active',
            include_progress: true,
          });
          const picked =
            route.sessionMode === 'cram'
              ? pickPreExamQuestions(pool, 25, true)
              : pickWeightedQuestions(pool, 25);
          if (picked.length > 0) {
            session = await launchDrill(
              {
                title:
                  route.sessionMode === 'cram'
                    ? t('session.cramTitle')
                    : t('session.reviewTitle'),
                subjectId: route.subjectId,
                chapterId: route.chapterId,
                mode: route.sessionMode,
                questionIds: picked,
              },
              { navigateAfterLaunch: false }
            );
          }
        }

        if (cancelled) return;

        if (!session) {
          setLoading(false);
          return;
        }

        const parsed = parseDrillState(session.state);
        if (!parsed) {
          setLoading(false);
          return;
        }

        const neededIds = Array.from(
          new Set([
            ...parsed.queue.map((item) => item.id),
            ...parsed.missedIds,
            ...(parsed.lastFeedback ? [parsed.lastFeedback.questionId] : []),
          ])
        );

        const scopeQuestions = await catalogService.listQuestions({
          subject_id: session.subject_id,
          chapter_id: session.chapter_id,
          status: 'active',
          include_progress: true,
        });
        const map: Record<string, Question> = {};
        for (const q of scopeQuestions) {
          map[q.id] = q;
        }

        const missingIds = neededIds.filter((id) => !map[id]);
        if (missingIds.length > 0) {
          const extras = await Promise.all(
            missingIds.map((id) => catalogService.getQuestion(id).catch(() => null))
          );
          for (const q of extras) {
            if (q) map[q.id] = q;
          }
        }

        const chapterIds = Array.from(
          new Set(Object.values(map).map((q) => q.chapter_id))
        );
        const topicLists = await Promise.all(
          chapterIds.map((chId) =>
            catalogService.listTopics(chId, 'active', true).catch(() => [] as TopicWithDetails[])
          )
        );
        const tMap: Record<string, TopicWithDetails> = {};
        for (const list of topicLists) {
          for (const topic of list) {
            tMap[topic.id] = topic;
          }
        }

        if (!cancelled) {
          setQuestionMap(map);
          setTopicsMap(tMap);
          setSummaryMode(parsed.queue.length === 0 && !parsed.answered);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setBootError(formatErrorWithI18n(err, t));
          setLoading(false);
        }
      }
    }

    void boot();
    return () => {
      cancelled = true;
    };
  }, [
    activeDrillSession?.id,
    route.subjectId,
    route.chapterId,
    route.sessionMode,
    hydrateSessions,
    launchDrill,
    t,
  ]);

  const drillState = useMemo(
    () => parseDrillState(activeDrillSession?.state),
    [activeDrillSession]
  );

  const activeQuestionId = useMemo(() => {
    if (!drillState) return null;
    if (drillState.answered && drillState.lastFeedback) {
      return drillState.lastFeedback.questionId;
    }
    return drillState.queue[0]?.id ?? null;
  }, [drillState]);

  const currentQuestion = activeQuestionId ? questionMap[activeQuestionId] ?? null : null;
  const currentQueueItem = drillState?.queue[0] ?? null;
  const isCurrentRetry =
    drillState?.answered && drillState.lastFeedback
      ? drillState.lastFeedback.wasRetry
      : Boolean(currentQueueItem?.retry);

  const currentTopic = currentQuestion?.topic_id
    ? topicsMap[currentQuestion.topic_id] ?? null
    : null;

  const chapterTopicsForEdit = useMemo(() => {
    if (!currentQuestion) return [];
    return Object.values(topicsMap).filter(
      (topic) => topic.chapter_id === currentQuestion.chapter_id
    );
  }, [topicsMap, currentQuestion]);

  useEffect(() => {
    setHintRevealed(false);
  }, [activeQuestionId]);

  const persistState = useCallback(
    async (nextState: DrillSessionState) => {
      if (!activeDrillSession) return;
      await saveSession({
        id: activeDrillSession.id,
        session_type: 'drill',
        title: activeDrillSession.title,
        subject_id: activeDrillSession.subject_id,
        chapter_id: activeDrillSession.chapter_id,
        mode: activeDrillSession.mode,
        mode_arg: activeDrillSession.mode_arg,
        state: nextState as unknown as Record<string, unknown>,
      });
    },
    [activeDrillSession, saveSession]
  );

  const handleToggleUnsure = useCallback(() => {
    if (!drillState || drillState.answered || !currentQuestion) return;
    if (!isObjectiveQuestion(currentQuestion.qtype)) return;
    playSelectSound();
    void persistState({ ...drillState, unsure: !drillState.unsure });
  }, [drillState, currentQuestion, persistState]);

  const handleToggleStar = useCallback(async () => {
    if (!currentQuestion) return;
    playSelectSound();
    const nextVal = !currentQuestion.is_starred;
    setQuestionMap((prev) => ({
      ...prev,
      [currentQuestion.id]: { ...currentQuestion, is_starred: nextVal },
    }));
    try {
      await catalogService.setQuestionFlags(currentQuestion.id, nextVal, null);
    } catch {
      setQuestionMap((prev) => ({
        ...prev,
        [currentQuestion.id]: currentQuestion,
      }));
    }
  }, [currentQuestion]);

  const handleToggleFlag = useCallback(async () => {
    if (!currentQuestion) return;
    playSelectSound();
    const nextVal = !currentQuestion.is_flagged;
    setQuestionMap((prev) => ({
      ...prev,
      [currentQuestion.id]: { ...currentQuestion, is_flagged: nextVal },
    }));
    try {
      await catalogService.setQuestionFlags(currentQuestion.id, null, nextVal);
    } catch {
      setQuestionMap((prev) => ({
        ...prev,
        [currentQuestion.id]: currentQuestion,
      }));
    }
  }, [currentQuestion]);

  const handleSubmitResponse = useCallback(
    async (response: UserQuestionResponse) => {
      if (!drillState || drillState.answered || !currentQuestion) return;
      const head = drillState.queue[0];
      if (!head) return;

      const { isCorrect, canOverride } = gradeQuestionResponse(currentQuestion, response);
      const isGuessed = Boolean(drillState.unsure);
      const remainingQueue = drillState.queue.slice(1);

      let nextDone = drillState.done;
      let nextFirstAttempts = drillState.firstAttempts;
      let nextFirstCorrect = drillState.firstCorrect;
      const nextMissed = [...drillState.missedIds];

      if (!head.retry) {
        nextFirstAttempts += 1;
        if (isCorrect) {
          nextFirstCorrect += 1;
        } else if (!nextMissed.includes(currentQuestion.id)) {
          nextMissed.push(currentQuestion.id);
        }
        const updatedProgress = await recordAttempt(
          currentQuestion.id,
          isCorrect,
          isGuessed
        );
        if (updatedProgress) {
          setQuestionMap((prev) => ({
            ...prev,
            [currentQuestion.id]: { ...currentQuestion, progress: updatedProgress },
          }));
        }
      }

      clearPendingStreakFx();

      if (isCorrect) {
        nextDone += 1;
        const nextStreak = sessionStreak + 1;
        const milestone = isStreakMilestone(nextStreak);
        setSessionStreak(nextStreak);
        setPulseCounter((prev) => prev + 1);
        setStreakBreakSignal(null);
        if (!milestone) {
          setMilestoneSignal(null);
        }
        setAnswerOutcome((prev) => ({
          nonce: (prev?.nonce ?? 0) + 1,
          isCorrect: true,
          streak: nextStreak,
          isMilestone: false,
        }));
        // Always play the question's correct chime first so feedback is immediate
        playCorrectSound(nextStreak);
        // On a streak milestone (5 / 10 / 15+), follow on its own beat with the rising flame sound & stage
        if (milestone) {
          const triggerDragonRoar =
            nextStreak === 20 && useUIStore.getState().heraldicThemeEnabled;
          streakFxTimerRef.current = window.setTimeout(() => {
            streakFxTimerRef.current = null;
            playStreakMilestoneSound(nextStreak);
            if (triggerDragonRoar) {
              playDragonRoarSound();
            }
            setMilestoneSignal((prev) => ({
              nonce: (prev?.nonce ?? 0) + 1,
              streak: nextStreak,
            }));
          }, 320);
        }
      } else {
        const lostStreak = sessionStreak;
        setSessionStreak(0);
        setMilestoneSignal(null);
        setAnswerOutcome((prev) => ({
          nonce: (prev?.nonce ?? 0) + 1,
          isCorrect: false,
          streak: 0,
          isMilestone: false,
        }));
        playWrongSound();
        // If the learner had an active streak (>=3), trigger the dedicated shatter sound & visual on its own beat
        if (lostStreak >= 3) {
          streakFxTimerRef.current = window.setTimeout(() => {
            streakFxTimerRef.current = null;
            playStreakBreakSound(lostStreak);
            setStreakBreakSignal((prev) => ({
              nonce: (prev?.nonce ?? 0) + 1,
              lostStreak,
            }));
          }, 230);
        }
        const insertAt = Math.min(3, remainingQueue.length);
        remainingQueue.splice(insertAt, 0, { id: currentQuestion.id, retry: true });
      }

      if (currentQuestion.qtype === 'flash') {
        const nextState: DrillSessionState = {
          ...drillState,
          queue: remainingQueue,
          done: nextDone,
          firstAttempts: nextFirstAttempts,
          firstCorrect: nextFirstCorrect,
          missedIds: nextMissed,
          answered: false,
          unsure: false,
          lastFeedback: null,
        };
        await persistState(nextState);
        if (remainingQueue.length === 0) {
          const acc =
            nextFirstAttempts > 0
              ? Math.round((nextFirstCorrect / nextFirstAttempts) * 100)
              : 100;
          const finalStreak = isCorrect ? sessionStreak + 1 : 0;
          const finishSubjectId = activeDrillSession?.subject_id ?? route.subjectId;
          const finishChapterId = activeDrillSession?.chapter_id ?? route.chapterId;
          const streakScopeKey = finishChapterId
            ? `chapter:${finishChapterId}`
            : finishSubjectId
              ? `subject:${finishSubjectId}`
              : 'global';
          completedRef.current = true;
          setCompletedSnapshot({
            title: activeDrillSession?.title ?? '',
            subjectId: finishSubjectId,
            chapterId: finishChapterId,
            drillState: nextState,
            endingStreak: finalStreak,
          });
          await withMinBrandLoader(
            async () => {
              await sessionService.recordSessionStreak(finalStreak, streakScopeKey).catch(() => null);
              await clearSession('drill').catch(() => false);
              await refreshCatalog().catch(() => null);
            },
            { minMs: 550, label: t('session.gradingResults') }
          );
          playSessionCompleteSound(acc);
          setSummaryMode(true);
        }
        return;
      }

      const nextState: DrillSessionState = {
        ...drillState,
        queue: remainingQueue,
        done: nextDone,
        firstAttempts: nextFirstAttempts,
        firstCorrect: nextFirstCorrect,
        missedIds: nextMissed,
        answered: true,
        lastFeedback: {
          questionId: currentQuestion.id,
          isCorrect,
          isGuessed,
          wasRetry: head.retry,
          canOverride,
          response,
        },
      };

      await persistState(nextState);
    },
    [
      activeDrillSession?.title,
      activeDrillSession?.subject_id,
      activeDrillSession?.chapter_id,
      route.subjectId,
      route.chapterId,
      drillState,
      currentQuestion,
      sessionStreak,
      recordAttempt,
      persistState,
      clearSession,
      refreshCatalog,
      clearPendingStreakFx,
      t,
    ]
  );

  const handleOverrideShortAnswer = useCallback(async () => {
    if (!drillState || !drillState.lastFeedback || drillState.lastFeedback.isCorrect) return;
    clearPendingStreakFx();
    setStreakBreakSignal(null);
    const fb = drillState.lastFeedback;
    const nextQueue = drillState.queue.filter(
      (item) => !(item.id === fb.questionId && item.retry)
    );
    const nextMissed = drillState.missedIds.filter((id) => id !== fb.questionId);

    if (!fb.wasRetry) {
      await recordAttempt(fb.questionId, true, fb.isGuessed);
    }

    const nextStreak = sessionStreak + 1;
    setSessionStreak(nextStreak);
    setPulseCounter((prev) => prev + 1);
    setAnswerOutcome((prev) => ({
      nonce: (prev?.nonce ?? 0) + 1,
      isCorrect: true,
      streak: nextStreak,
      isMilestone: isStreakMilestone(nextStreak),
    }));
    playOverrideSound();

    const nextState: DrillSessionState = {
      ...drillState,
      queue: nextQueue,
      done: drillState.done + 1,
      firstCorrect: fb.wasRetry ? drillState.firstCorrect : drillState.firstCorrect + 1,
      missedIds: nextMissed,
      lastFeedback: {
        ...fb,
        isCorrect: true,
        overridden: true,
        canOverride: false,
      },
    };
    await persistState(nextState);
    pushToast({ tone: 'success', title: t('session.overrideSuccessToast') });
  }, [drillState, sessionStreak, recordAttempt, persistState, pushToast, t, clearPendingStreakFx]);

  const handleAdvance = useCallback(async () => {
    if (!drillState || !drillState.answered) return;
    clearPendingStreakFx();
    setMilestoneSignal(null);
    setStreakBreakSignal(null);
    const nextState: DrillSessionState = {
      ...drillState,
      answered: false,
      unsure: false,
      lastFeedback: null,
    };
    await persistState(nextState);
    if (nextState.queue.length === 0) {
      const acc =
        nextState.firstAttempts > 0
          ? Math.round((nextState.firstCorrect / nextState.firstAttempts) * 100)
          : 100;
      const finalStreak = sessionStreak;
      const finishSubjectId = activeDrillSession?.subject_id ?? route.subjectId;
      const finishChapterId = activeDrillSession?.chapter_id ?? route.chapterId;
      const streakScopeKey = finishChapterId
        ? `chapter:${finishChapterId}`
        : finishSubjectId
          ? `subject:${finishSubjectId}`
          : 'global';
      completedRef.current = true;
      setCompletedSnapshot({
        title: activeDrillSession?.title ?? '',
        subjectId: finishSubjectId,
        chapterId: finishChapterId,
        drillState: nextState,
        endingStreak: finalStreak,
      });
      await withMinBrandLoader(
        async () => {
          await sessionService.recordSessionStreak(finalStreak, streakScopeKey).catch(() => null);
          await clearSession('drill').catch(() => false);
          await refreshCatalog().catch(() => null);
        },
        { minMs: 550, label: t('session.gradingResults') }
      );
      playSessionCompleteSound(acc);
      setSummaryMode(true);
    }
  }, [
    activeDrillSession?.title,
    activeDrillSession?.subject_id,
    activeDrillSession?.chapter_id,
    route.subjectId,
    route.chapterId,
    drillState,
    sessionStreak,
    persistState,
    clearSession,
    refreshCatalog,
    clearPendingStreakFx,
    t,
  ]);

  const handleFinishAndLeave = async () => {
    const subId = completedSnapshot?.subjectId ?? activeDrillSession?.subject_id ?? route.subjectId;
    const chId = completedSnapshot?.chapterId ?? activeDrillSession?.chapter_id ?? route.chapterId;
    await clearSession('drill');
    void refreshCatalog();
    if (chId) {
      navigate({ view: 'chapter', subjectId: subId, chapterId: chId });
    } else if (subId) {
      navigate({ view: 'subject', subjectId: subId });
    } else {
      navigate({ view: 'library' });
    }
  };

  const handleExitClick = () => {
    if (!exitArmed) {
      setExitArmed(true);
      exitTimerRef.current = window.setTimeout(() => setExitArmed(false), 3000);
      return;
    }
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
    }
    setExitArmed(false);
    if (drillState && drillState.firstAttempts > 0) {
      const acc = Math.round((drillState.firstCorrect / drillState.firstAttempts) * 100);
      const finalStreak = sessionStreak;
      const finishSubjectId = activeDrillSession?.subject_id ?? route.subjectId;
      const finishChapterId = activeDrillSession?.chapter_id ?? route.chapterId;
      const streakScopeKey = finishChapterId
        ? `chapter:${finishChapterId}`
        : finishSubjectId
          ? `subject:${finishSubjectId}`
          : 'global';
      completedRef.current = true;
      setCompletedSnapshot({
        title: activeDrillSession?.title ?? '',
        subjectId: finishSubjectId,
        chapterId: finishChapterId,
        drillState,
        endingStreak: finalStreak,
      });
      void withMinBrandLoader(
        async () => {
          await sessionService.recordSessionStreak(finalStreak, streakScopeKey).catch(() => null);
          await clearSession('drill').catch(() => false);
          await refreshCatalog().catch(() => null);
        },
        { minMs: 550, label: t('session.gradingResults') }
      ).then(() => {
        playSessionCompleteSound(acc);
        setSummaryMode(true);
      });
    } else {
      void handleFinishAndLeave();
    }
  };

  const handleRetryMissed = async () => {
    const effectiveState = completedSnapshot?.drillState ?? drillState;
    if (!effectiveState || effectiveState.missedIds.length === 0) return;
    const subId = completedSnapshot?.subjectId ?? activeDrillSession?.subject_id ?? route.subjectId;
    const chId = completedSnapshot?.chapterId ?? activeDrillSession?.chapter_id ?? route.chapterId;
    completedRef.current = false;
    setSummaryMode(false);
    setCompletedSnapshot(null);
    await launchDrill({
      title: t('session.retryMissedTitle'),
      subjectId: subId,
      chapterId: chId,
      mode: 'retry_missed',
      questionIds: shuffleArray(effectiveState.missedIds),
    });
  };

  // Global Session Keyboard Shortcuts (layout-independent across Arabic & English keyboards)
  useEffect(() => {
    if (loading || summaryMode || !drillState || !currentQuestion) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (hasBlockingDialog()) return;

      if (matchesShortcutKey(event, 'KeyB', 'b')) {
        event.preventDefault();
        void handleToggleStar();
        return;
      }
      if (matchesShortcutKey(event, 'KeyG', 'g')) {
        event.preventDefault();
        void handleToggleFlag();
        return;
      }
      if (
        matchesShortcutKey(event, 'KeyH', 'h') &&
        currentQuestion.hint &&
        !drillState.answered
      ) {
        event.preventDefault();
        setHintRevealed((prev) => !prev);
        return;
      }
      if (matchesShortcutKey(event, 'KeyU', 'u') && !drillState.answered) {
        event.preventDefault();
        handleToggleUnsure();
        return;
      }
      if (
        drillState.answered &&
        (event.key === 'Enter' || event.code === 'Space' || event.key === ' ')
      ) {
        event.preventDefault();
        void handleAdvance();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    loading,
    summaryMode,
    drillState,
    currentQuestion,
    handleToggleStar,
    handleToggleFlag,
    handleToggleUnsure,
    handleAdvance,
  ]);

  if (loading) {
    return <BrandInlineLoader label={t('session.loadingLabel')} />;
  }

  if (bootError) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <EmptyState
          icon={<IconWarning size={24} />}
          title={t('session.bootErrorTitle')}
          description={bootError}
          action={
            <Button variant="primary" onClick={() => navigate({ view: 'library' })}>
              {t('session.backToLibrary')}
            </Button>
          }
        />
      </div>
    );
  }

  if (summaryMode && completedSnapshot) {
    const missedQuestions = completedSnapshot.drillState.missedIds
      .map((id) => questionMap[id])
      .filter((q): q is Question => Boolean(q));

    return (
      <SessionSummaryPanel
        sessionTitle={completedSnapshot.title}
        drillState={completedSnapshot.drillState}
        endingStreak={completedSnapshot.endingStreak}
        missedQuestions={missedQuestions}
        onRetryMissed={() => void handleRetryMissed()}
        onFinishAndLeave={() => void handleFinishAndLeave()}
      />
    );
  }

  if (!activeDrillSession || !drillState) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <EmptyState
          icon={<IconPlay size={24} />}
          title={t('session.emptyTitle')}
          description={t('session.emptyDesc')}
          action={
            <Button variant="primary" onClick={() => navigate({ view: 'library' })}>
              {t('session.goToLibrary')}
            </Button>
          }
        />
      </div>
    );
  }

  if (summaryMode || (!currentQuestion && !drillState.answered)) {
    const missedQuestions = drillState.missedIds
      .map((id) => questionMap[id])
      .filter((q): q is Question => Boolean(q));

    return (
      <SessionSummaryPanel
        sessionTitle={activeDrillSession.title}
        drillState={drillState}
        endingStreak={sessionStreak}
        missedQuestions={missedQuestions}
        onRetryMissed={() => void handleRetryMissed()}
        onFinishAndLeave={() => void handleFinishAndLeave()}
      />
    );
  }

  if (!currentQuestion) {
    return <BrandInlineLoader label={t('session.loadingLabel')} />;
  }

  const gateTopic =
    activeDrillSession.mode === 'topic' && activeDrillSession.mode_arg
      ? (topicsMap[activeDrillSession.mode_arg] ?? null)
      : null;
  const gatePrimer = gateTopic?.primer ?? null;
  const gateHasContent =
    gatePrimer !== null &&
    (Boolean(gatePrimer.summary) ||
      gatePrimer.points.length > 0 ||
      gatePrimer.compare.length > 0);

  if (
    gateTopic &&
    gateHasContent &&
    drillState.done === 0 &&
    !drillState.answered &&
    primerGateDismissedFor !== activeDrillSession.id
  ) {
    return (
      <PrimerReader
        topic={gateTopic}
        questionCount={drillState.total}
        onStart={() => setPrimerGateDismissedFor(activeDrillSession.id)}
        onBack={() => void handleFinishAndLeave()}
      />
    );
  }

  return (
    <>
      <SessionQuestionCard
        drillState={drillState}
        currentQuestion={currentQuestion}
        currentTopic={currentTopic}
        isCurrentRetry={isCurrentRetry}
        sessionStreak={sessionStreak}
        pulseCounter={pulseCounter}
        answerOutcome={answerOutcome}
        milestoneSignal={milestoneSignal}
        streakBreakSignal={streakBreakSignal}
        exitArmed={exitArmed}
        hintRevealed={hintRevealed}
        editOpen={editOpen}
        primerOpen={primerOpen}
        shortcutsOpen={shortcutsOpen}
        onShortcutsOpenChange={setShortcutsOpen}
        onExitClick={handleExitClick}
        onOpenPrimer={() => setPrimerOpen(true)}
        onPrimerOpenChange={setPrimerOpen}
        onToggleStar={() => void handleToggleStar()}
        onToggleFlag={() => void handleToggleFlag()}
        onOpenEdit={() => setEditOpen(true)}
        onToggleHint={() => setHintRevealed((prev) => !prev)}
        onToggleUnsure={handleToggleUnsure}
        onSubmitResponse={(res) => void handleSubmitResponse(res)}
        onOverrideShortAnswer={() => void handleOverrideShortAnswer()}
        onAdvance={() => void handleAdvance()}
      />

      <QuestionEditDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        question={currentQuestion}
        topics={chapterTopicsForEdit}
        onSaved={(updated) => {
          setQuestionMap((prev) => ({ ...prev, [updated.id]: updated }));
        }}
      />
    </>
  );
}
