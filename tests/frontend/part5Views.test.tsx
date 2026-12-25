import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatClock,
  getQuestionMasteryStatus,
  gradeQuestionResponse,
  gradeShortAnswer,
  pickWeightedMockQuestions,
  pickWeightedQuestions,
} from '@/engine/drill';
import { cleanStudyGuideSource, parseStudyGuide } from '@/engine/studyGuide';
import { bridgeClient } from '@/engine/platform/bridgeClient';
import { useCatalogStore, useSessionStore, useUIStore } from '@/stores';
import type {
  ActiveSession,
  ChapterDetail,
  ChapterStats,
  GlossaryTerm,
  MockExam,
  PyWebViewBridgeApi,
  Question,
} from '@/types';
import { ChapterView } from '@/views/chapter';
import { StudyGuideRenderer } from '@/components/chapter';
import { MockExamView } from '@/views/mock';
import { MockResultsPanel } from '@/views/mock/MockResultsPanel';
import { OrganizeView } from '@/views/organize';
import { SessionView } from '@/views/session';

const SAMPLE_QUESTIONS: Question[] = [
  {
    id: 'bd5-12',
    subject_id: 'bigdata',
    chapter_id: 'bd5',
    topic_id: 'bd5:yarn',
    qtype: 'mcq',
    prompt: 'Which daemon arbitrates cluster resources across applications in Hadoop 2.x?',
    payload: {
      options: ['NameNode', 'ResourceManager', 'Secondary NameNode', 'JobTracker'],
      answer: 1,
      option_feedback: {
        A: 'غلط؛ الـ NameNode مسؤول عن شجرة ملفات HDFS فقط.',
        B: 'صح؛ الـ ResourceManager هو العقل المركزي لتوزيع موارد YARN.',
        C: 'غلط؛ يدمج الـ EditLogs مع FsImage فقط.',
        D: 'غلط؛ كان في Hadoop 1.x واتلغى.',
      },
    },
    explanation: 'YARN يفصل إدارة الموارد عن المعالجة.',
    hint: 'يبدأ بحرف R ويدير الكلاستر كله.',
    source: 'Bank',
    ref: 'Lecture 5 - Slide 14',
    tags: ['ResourceManager', 'NameNode'],
    content_hash: 'h-bd5-12',
    answer_hash: 'a-bd5-12',
    sort_order: 0,
    is_starred: false,
    is_flagged: false,
    status: 'active',
    archived_at: null,
    trashed_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    progress: {
      question_id: 'bd5-12',
      attempts: 1,
      correct: 0,
      wrong: 1,
      streak: 0,
      guessed_count: 0,
      last_result: 'wrong',
      last_answered_at: 1_700_000_000_000,
      updated_at: '2026-01-01T00:00:00Z',
      mastery_status: 'weak',
    },
  },
  {
    id: 'bd5-13',
    subject_id: 'bigdata',
    chapter_id: 'bd5',
    topic_id: 'bd5:yarn',
    qtype: 'tf',
    prompt: 'HDFS is suited for low-latency random record updates.',
    payload: {
      answer: false,
      option_feedback: {
        A: 'غلط؛ HDFS يعتمد على Write-Once-Read-Many.',
        B: 'صح؛ قواعد OLTP أو HBase هي الأنسب للتحديث العشوائي.',
      },
    },
    explanation: '',
    hint: '',
    source: 'Bank',
    ref: 'Lecture 5 - Slide 18',
    tags: [],
    content_hash: 'h-bd5-13',
    answer_hash: 'a-bd5-13',
    sort_order: 1,
    is_starred: true,
    is_flagged: false,
    status: 'active',
    archived_at: null,
    trashed_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    progress: null,
  },
  {
    id: 'bd5-14',
    subject_id: 'bigdata',
    chapter_id: 'bd5',
    topic_id: 'bd5:mr',
    qtype: 'short',
    prompt: 'Write the PySpark method to filter rows where age > 20:',
    payload: {
      accepted: ['df.filter(col("age") > 20)', 'df.where(col("age") > 20)'],
    },
    explanation: '',
    hint: 'استخدم filter أو where.',
    source: 'Bank',
    ref: '',
    tags: [],
    content_hash: 'h-bd5-14',
    answer_hash: 'a-bd5-14',
    sort_order: 2,
    is_starred: false,
    is_flagged: true,
    status: 'active',
    archived_at: null,
    trashed_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    progress: {
      question_id: 'bd5-14',
      attempts: 2,
      correct: 2,
      wrong: 0,
      streak: 2,
      guessed_count: 0,
      last_result: 'correct',
      last_answered_at: 1_700_000_000_000,
      updated_at: '2026-01-01T00:00:00Z',
      mastery_status: 'mastered',
    },
  },
];

const SAMPLE_CHAPTER: ChapterDetail = {
  id: 'bd5',
  subject_id: 'bigdata',
  num: 5,
  name: 'الفصل الخامس: YARN و MapReduce',
  name_en: 'Chapter 5: YARN & MapReduce',
  description: '',
  meta: {},
  sort_order: 0,
  status: 'active',
  archived_at: null,
  trashed_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  glossary_count: 1,
  mastery: { total: 3, mastered: 1, learning: 0, weak: 1, new: 1 },
  topics: [
    {
      id: 'bd5:yarn',
      chapter_id: 'bd5',
      slug: 'yarn',
      title: 'معمارية YARN',
      sort_order: 0,
      status: 'active',
      archived_at: null,
      trashed_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      primer: {
        topic_id: 'bd5:yarn',
        summary: 'فصل إدارة موارد الكلاستر عن طبقة معالجة البيانات.',
        points: [
          {
            term: 'ResourceManager',
            ar: 'مدير الموارد',
            def: 'يوزع Containers على التطبيقات.',
            example: '',
          },
        ],
        compare: [
          {
            a: 'ResourceManager',
            b: 'NodeManager',
            diff: 'الأول مركزي على الـ Master، والثاني محلي على كل Worker.',
          },
        ],
        updated_at: '2026-01-01T00:00:00Z',
      },
      mastery: { total: 2, mastered: 0, learning: 0, weak: 1, new: 1 },
    },
    {
      id: 'bd5:mr',
      chapter_id: 'bd5',
      slug: 'mr',
      title: 'مراحل MapReduce',
      sort_order: 1,
      status: 'active',
      archived_at: null,
      trashed_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      primer: null,
      mastery: { total: 1, mastered: 1, learning: 0, weak: 0, new: 0 },
    },
  ],
};

const SAMPLE_STATS: ChapterStats = {
  chapter_id: 'bd5',
  mastery: { total: 3, mastered: 1, learning: 0, weak: 1, new: 1 },
  by_type: { mcq: 1, multi: 0, tf: 1, short: 1, order: 0, flash: 0 },
  topics: [
    {
      topic_id: 'bd5:yarn',
      slug: 'yarn',
      title: 'معمارية YARN',
      mastery: { total: 2, mastered: 0, learning: 0, weak: 1, new: 1 },
    },
  ],
  confused_terms: [
    {
      term_a: 'NameNode',
      term_b: 'ResourceManager',
      questions: 1,
      attempts: 1,
      correct: 0,
      wrong: 1,
      accuracy: 0,
    },
  ],
};

const SAMPLE_GLOSSARY: GlossaryTerm[] = [
  {
    id: 'g-yarn-1',
    subject_id: 'bigdata',
    chapter_id: 'bd5',
    topic_id: 'bd5:yarn',
    term: 'YARN',
    ar: 'مدير موارد هادوب',
    definition: 'Yet Another Resource Negotiator.',
    example: 'Schedules Spark and MapReduce containers.',
    source: 'explicit',
    sort_order: 0,
    status: 'active',
    archived_at: null,
    trashed_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

const SAMPLE_PAST_EXAM: MockExam = {
  id: 'mock-prev-1',
  subject_id: 'bigdata',
  chapter_ids: ['bd5'],
  title: 'امتحان تجريبي — البيانات الضخمة',
  total_questions: 2,
  correct_count: 1,
  score_percent: 50,
  duration_sec: 1800,
  elapsed_sec: 420,
  results: [
    { question_id: 'bd5-12', is_correct: false, skipped: false },
    { question_id: 'bd5-13', is_correct: true, skipped: false },
  ],
  topic_breakdown: {
    'bd5:yarn': { title: 'معمارية YARN', total: 2, correct: 1 },
  },
  completed_at: '2026-12-06T18:00:00Z',
};

function createPart5Bridge(
  overrides: Partial<PyWebViewBridgeApi> = {}
): PyWebViewBridgeApi {
  let savedDrill: ActiveSession | null = null;
  let savedMock: ActiveSession | null = null;

  const api: Partial<PyWebViewBridgeApi> = {
    ping: vi.fn(async () => ({
      ok: true as const,
      data: {
        status: 'ok' as const,
        app_version: '3.0.0',
        db_path: 'C:\\StudyDrill\\studydrill.db',
        journal_mode: 'wal',
        counts: {
          subjects: 1,
          chapters: 1,
          topics: 2,
          primers: 1,
          glossary_terms: 1,
          questions: 3,
        },
      },
      error: null,
    })),
    get_preferences: vi.fn(async () => ({ ok: true as const, data: {}, error: null })),
    list_subjects: vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: 'bigdata',
          name: 'البيانات الضخمة',
          name_en: 'Big Data',
          code: 'IS303',
          description: '',
          icon: 'database',
          color: '#0ea5e9',
          exam_date: null,
          sort_order: 0,
          status: 'active' as const,
          archived_at: null,
          trashed_at: null,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          chapter_count: 1,
          question_count: 3,
          mastery: { total: 3, mastered: 1, learning: 0, weak: 1, new: 1 },
        },
      ],
      error: null,
    })),
    list_chapters: vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          ...SAMPLE_CHAPTER,
          topic_count: 2,
        },
      ],
      error: null,
    })),
    get_chapter: vi.fn(async () => ({ ok: true as const, data: SAMPLE_CHAPTER, error: null })),
    list_topics: vi.fn(async () => ({
      ok: true as const,
      data: SAMPLE_CHAPTER.topics,
      error: null,
    })),
    list_questions: vi.fn(async () => ({
      ok: true as const,
      data: SAMPLE_QUESTIONS,
      error: null,
    })),
    get_question: vi.fn(async (qid) => ({
      ok: true as const,
      data: SAMPLE_QUESTIONS.find((q) => q.id === qid) ?? SAMPLE_QUESTIONS[0]!,
      error: null,
    })),
    update_question: vi.fn(async (qid, payload) => {
      const base = SAMPLE_QUESTIONS.find((q) => q.id === qid) ?? SAMPLE_QUESTIONS[0]!;
      return {
        ok: true as const,
        data: { ...base, ...payload },
        error: null,
      };
    }),
    set_question_flags: vi.fn(async (qid, is_starred, is_flagged) => {
      const base = SAMPLE_QUESTIONS.find((q) => q.id === qid) ?? SAMPLE_QUESTIONS[0]!;
      return {
        ok: true as const,
        data: {
          ...base,
          is_starred: is_starred ?? base.is_starred,
          is_flagged: is_flagged ?? base.is_flagged,
        },
        error: null,
      };
    }),
    reset_progress: vi.fn(async (ids) => ({
      ok: true as const,
      data: { reset_count: ids.length },
      error: null,
    })),
    bulk_move_questions: vi.fn(async () => ({ ok: true as const, data: { moved: 1 }, error: null })),
    bulk_set_questions_status: vi.fn(async () => ({
      ok: true as const,
      data: { updated: 1 },
      error: null,
    })),
    list_glossary: vi.fn(async () => ({ ok: true as const, data: SAMPLE_GLOSSARY, error: null })),
    upsert_glossary_term: vi.fn(async (payload) => ({
      ok: true as const,
      data: {
        ...SAMPLE_GLOSSARY[0]!,
        id: 'g-new',
        term: payload.term,
        ar: payload.ar ?? '',
        definition: payload.definition ?? '',
      },
      error: null,
    })),
    get_chapter_stats: vi.fn(async () => ({ ok: true as const, data: SAMPLE_STATS, error: null })),
    update_chapter: vi.fn(async (_chapterId, payload) => ({
      ok: true as const,
      data: {
        ...SAMPLE_CHAPTER,
        ...(payload as Record<string, unknown>),
      },
      error: null,
    })),
    merge_topics: vi.fn(async () => ({
      ok: true as const,
      data: {
        target_topic: SAMPLE_CHAPTER.topics[0]!,
        merged_topic_ids: ['bd5:mr'],
        source_final_status: 'archived' as const,
        moved_questions_count: 1,
        moved_glossary_count: 0,
        snapshot_id: 'snap-merge-1',
      },
      error: null,
    })),
    record_attempt: vi.fn(async (qid, isCorrect, isGuessed) => ({
      ok: true as const,
      data: {
        question_id: qid,
        attempts: 1,
        correct: isCorrect ? 1 : 0,
        wrong: isCorrect ? 0 : 1,
        streak: isCorrect && !isGuessed ? 1 : 0,
        guessed_count: isCorrect && isGuessed ? 1 : 0,
        last_result: isCorrect ? (isGuessed ? ('guessed' as const) : ('correct' as const)) : ('wrong' as const),
        last_answered_at: Date.now(),
        updated_at: new Date().toISOString(),
        mastery_status: isCorrect ? ('learning' as const) : ('weak' as const),
      },
      error: null,
    })),
    get_active_session: vi.fn(async (sessionType = 'drill') => ({
      ok: true as const,
      data: sessionType === 'mock' ? savedMock : savedDrill,
      error: null,
    })),
    save_active_session: vi.fn(async (payload) => {
      const record: ActiveSession = {
        id: payload.id ?? 'active-session',
        session_type: payload.session_type,
        title: payload.title ?? '',
        subject_id: payload.subject_id ?? null,
        chapter_id: payload.chapter_id ?? null,
        mode: payload.mode ?? '',
        mode_arg: payload.mode_arg ?? null,
        state: payload.state,
        started_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (payload.session_type === 'mock') savedMock = record;
      else savedDrill = record;
      return { ok: true as const, data: record, error: null };
    }),
    clear_active_session: vi.fn(async (_sid, sessionType) => {
      if (sessionType === 'mock') savedMock = null;
      else savedDrill = null;
      return { ok: true as const, data: { cleared_count: 1 }, error: null };
    }),
    list_mock_exams: vi.fn(async () => ({
      ok: true as const,
      data: [SAMPLE_PAST_EXAM],
      error: null,
    })),
    save_mock_exam: vi.fn(async (payload) => ({
      ok: true as const,
      data: {
        id: 'mock-saved-1',
        subject_id: payload.subject_id,
        chapter_ids: payload.chapter_ids,
        title: payload.title ?? '',
        total_questions: payload.total_questions,
        correct_count: payload.correct_count,
        score_percent:
          payload.total_questions > 0
            ? (payload.correct_count / payload.total_questions) * 100
            : 0,
        duration_sec: payload.duration_sec,
        elapsed_sec: payload.elapsed_sec,
        results: payload.results,
        topic_breakdown: payload.topic_breakdown ?? {},
        completed_at: new Date().toISOString(),
      },
      error: null,
    })),
    delete_mock_exam: vi.fn(async () => ({ ok: true as const, data: { deleted: true }, error: null })),
    list_lifecycle_items: vi.fn(async (status = 'trashed') => ({
      ok: true as const,
      data: {
        status,
        subjects: [],
        chapters: [],
        topics: [],
        questions: [],
        glossary_terms: [],
      },
      error: null,
    })),
    ...overrides,
  };
  return api as PyWebViewBridgeApi;
}

function hydrateStores() {
  useCatalogStore.setState({
    hydrated: true,
    syncStatus: 'reconciled',
    subjects: [
      {
        id: 'bigdata',
        name: 'البيانات الضخمة',
        name_en: 'Big Data',
        code: 'IS303',
        description: '',
        icon: 'database',
        color: '#0ea5e9',
        exam_date: null,
        sort_order: 0,
        status: 'active',
        archived_at: null,
        trashed_at: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        chapter_count: 1,
        question_count: 3,
        mastery: { total: 3, mastered: 1, learning: 0, weak: 1, new: 1 },
      },
    ],
    chapters: [{ ...SAMPLE_CHAPTER, topic_count: 2 }],
    chaptersBySubject: { bigdata: [{ ...SAMPLE_CHAPTER, topic_count: 2 }] },
    activeChapterDetail: SAMPLE_CHAPTER,
  });
}

afterEach(() => {
  cleanup();
  bridgeClient.setTransport(null);
  useSessionStore.setState({
    activeDrillSession: null,
    activeMockSession: null,
    syncStatus: 'idle',
    error: null,
  });
  useUIStore.setState({
    zenFocusActive: false,
    route: { view: 'library', subjectId: null, chapterId: null, topicId: null },
    toasts: [],
  });
});

describe('drillEngine pure algorithms', () => {
  it('grades short answers with PySpark/code spacing tolerance and classifies mastery accurately', () => {
    expect(gradeShortAnswer('df.filter(col("age")>20)', ['df.filter(col("age") > 20)'])).toBe(true);
    expect(gradeShortAnswer('wrong answer', ['df.filter(col("age") > 20)'])).toBe(false);

    expect(getQuestionMasteryStatus(null)).toBe('new');
    expect(getQuestionMasteryStatus(SAMPLE_QUESTIONS[0]!.progress)).toBe('weak');
    expect(getQuestionMasteryStatus(SAMPLE_QUESTIONS[2]!.progress)).toBe('mastered');
    expect(formatClock(125)).toBe('02:05');
    expect(formatClock(3665)).toBe('01:01:05');
  });

  it('allocates weighted mock questions across multiple chapters excluding flashcards', () => {
    const chA: Question[] = Array.from({ length: 10 }, (_, i) => ({
      ...SAMPLE_QUESTIONS[0]!,
      id: `a-${i}`,
      chapter_id: 'chA',
    }));
    const chB: Question[] = Array.from({ length: 10 }, (_, i) => ({
      ...SAMPLE_QUESTIONS[1]!,
      id: `b-${i}`,
      chapter_id: 'chB',
    }));
    const flash: Question = {
      ...SAMPLE_QUESTIONS[0]!,
      id: 'b-flash',
      chapter_id: 'chB',
      qtype: 'flash',
      payload: { bullets: ['A: B'] },
    };

    const picked = pickWeightedMockQuestions(
      { chA, chB: [...chB, flash] },
      { chA: 3, chB: 1 },
      8,
      () => 0.42
    );
    expect(picked).toHaveLength(8);
    expect(picked).not.toContain('b-flash');
    expect(picked.filter((id) => id.startsWith('a-'))).toHaveLength(6);
    expect(picked.filter((id) => id.startsWith('b-'))).toHaveLength(2);

    const weighted = pickWeightedQuestions(SAMPLE_QUESTIONS, 2, Date.now(), () => 0.5);
    expect(weighted).toHaveLength(2);
    expect(gradeQuestionResponse(SAMPLE_QUESTIONS[0]!, { kind: 'mcq', selectedIndex: 1 }).isCorrect).toBe(true);
  });
});

describe('Part 5 Views: ChapterView, SessionView, MockExamView', () => {
  it('ChapterView filters Question Bank Explorer, runs bulk reset, and displays Glossary + Confused Terms Radar', async () => {
    const mockBridge = createPart5Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateStores();

    render(<ChapterView chapterId="bd5" />);
    expect(await screen.findByRole('heading', { name: 'معمارية YARN' })).toBeInTheDocument();

    // Switch to Question Bank Explorer
    fireEvent.click(screen.getByRole('tab', { name: /بنك الأسئلة/ }));
    expect(
      await screen.findByText(/Which daemon arbitrates cluster resources/)
    ).toBeInTheDocument();

    // Filter by Starred only -> only bd5-13 remains
    fireEvent.click(screen.getByRole('button', { name: /المميزة بنجمة/ }));
    expect(screen.getByText(/HDFS is suited for low-latency/)).toBeInTheDocument();
    expect(
      screen.queryByText(/Which daemon arbitrates cluster resources/)
    ).not.toBeInTheDocument();

    // Select & run bulk Reset Progress
    fireEvent.click(screen.getByLabelText('تحديد السؤال bd5-13'));
    fireEvent.click(screen.getByRole('button', { name: 'تصفير التقدم' }));
    await waitFor(() => {
      expect(mockBridge.reset_progress).toHaveBeenCalledWith(['bd5-13']);
    });

    // Switch to combined Study Guide & Terms tab -> open Glossary sub-tab
    fireEvent.click(screen.getByRole('tab', { name: 'الشرح والمفاهيم' }));
    fireEvent.click(await screen.findByRole('radio', { name: /المفاهيم والقاموس/ }));
    expect(await screen.findByText('YARN')).toBeInTheDocument();

    // Standalone Progress and Source tabs are removed (stats moved to Question Bank, editing moved to Studio)
    expect(screen.queryByRole('tab', { name: 'تقدّمك' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /المصدر/ })).not.toBeInTheDocument();
  });

  it('SessionView runs in Zen Mode, displays per-option feedback (a:/b:) + reveal toggle, handles Hint, Unsure, Star (B), Flag (G), and live Edit', async () => {
    const mockBridge = createPart5Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateStores();

    await useSessionStore.getState().launchDrillSession({
      title: 'تدريب YARN',
      subjectId: 'bigdata',
      chapterId: 'bd5',
      mode: 'topic',
      modeArg: 'bd5:yarn',
      questionIds: ['bd5-12', 'bd5-13'],
    });

    render(<SessionView />);

    // Zen Focus Mode automatically collapses sidebar rail
    expect(useUIStore.getState().zenFocusActive).toBe(true);

    // Pre-session PrimerReader appears for topic drills with primer content
    const startQuestionsBtn = await screen.findByRole('button', { name: /ابدأ الأسئلة \(2\)/ });
    fireEvent.click(startQuestionsBtn);

    expect(
      await screen.findByText(/Which daemon arbitrates cluster resources/)
    ).toBeInTheDocument();

    // Reveal Hint before answering
    fireEvent.click(screen.getByRole('button', { name: /تلميح/ }));
    expect(
      screen.getByText(
        (_content, el) =>
          el?.tagName === 'SPAN' &&
          (el.textContent ?? '').includes('يبدأ بحرف R ويدير الكلاستر كله')
      )
    ).toBeInTheDocument();

    // Toggle "مش متأكد" anti-guess + Star (B) + Flag (G) via keyboard
    fireEvent.click(screen.getByRole('button', { name: /مش متأكد/ }));
    fireEvent.keyDown(window, { key: 'b' });
    fireEvent.keyDown(window, { key: 'g' });
    await waitFor(() => {
      expect(mockBridge.set_question_flags).toHaveBeenCalledWith('bd5-12', true, null);
      expect(mockBridge.set_question_flags).toHaveBeenCalledWith('bd5-12', null, true);
    });

    // Click WRONG option (NameNode, regardless of shuffled letter) -> shows both clicked and correct feedback
    fireEvent.click(screen.getByRole('radio', { name: /^[A-H]\s+NameNode/ }));

    expect(
      await screen.findByText(/مسؤول عن شجرة ملفات/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/هو العقل المركزي/)
    ).toBeInTheDocument();
    expect(mockBridge.record_attempt).toHaveBeenCalledWith('bd5-12', false, true);

    // Reveal remaining distractors feedback (2 remaining)
    fireEvent.click(screen.getByRole('button', { name: /كشف ردود باقي الاختيارات \(2\)/ }));
    expect(screen.getByText(/EditLogs/)).toBeInTheDocument();
    expect(screen.getByText(/واتلغى/)).toBeInTheDocument();

    // Inline Edit button is removed during active drill to prevent peeking/cheating
    expect(screen.queryByLabelText(/تعديل السؤال/)).not.toBeInTheDocument();
  });

  it('MockExamView configures weighted chapters, navigates via Question Grid, submits to SQLite, and shows history', async () => {
    const mockBridge = createPart5Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateStores();

    render(<MockExamView />);

    // History log renders previous exam
    expect(await screen.findByText('50%')).toBeInTheDocument();

    // Start exam
    const startBtn = await screen.findByRole('button', { name: /ابدأ الامتحان \(3 سؤال\)/ });
    fireEvent.click(startBtn);

    // Active exam renders timer & Question Navigator Grid
    expect(await screen.findByTestId('mock-exam-timer')).toBeInTheDocument();
    const navGrid = screen.getByRole('navigation', { name: 'خريطة أسئلة الامتحان' });
    expect(navGrid).toBeInTheDocument();

    // Jump to question 2 via grid
    fireEvent.click(screen.getByLabelText('الانتقال للسؤال 2'));
    expect(screen.getByText('سؤال 2 / 3')).toBeInTheDocument();

    // Submit exam via confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: 'تسليم الامتحان' }));
    fireEvent.click(await screen.findByRole('button', { name: 'تأكيد التسليم' }));

    await waitFor(() => {
      expect(mockBridge.save_mock_exam).toHaveBeenCalledTimes(1);
      expect(mockBridge.clear_active_session).toHaveBeenCalledWith(null, 'mock');
    });

    expect(await screen.findByText('الأداء حسب الموضوع (الأضعف أولاً)')).toBeInTheDocument();
  });

  it('SessionView hides keyboard hints by default, removes ? and T/F shortcuts, supports Arabic-layout keys, and shows streak feedback', async () => {
    const mockBridge = createPart5Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateStores();
    useUIStore.setState({ showKeyboardHints: false });
    await useSessionStore.getState().launchDrillSession({
      title: 'اختبار UX الجلسة',
      subjectId: 'bigdata',
      chapterId: 'bd5',
      mode: 'smart',
      questionIds: ['bd5-12', 'bd5-13'],
    });

    render(<SessionView />);

    expect(
      await screen.findByText(/Which daemon arbitrates cluster resources/)
    ).toBeInTheDocument();

    // Keyboard shortcut legend & inline key badges are hidden by default
    expect(screen.queryByText('1-4 للإجابة')).not.toBeInTheDocument();

    // '?' shortcut is removed and must NOT open the shortcuts popover
    fireEvent.keyDown(window, { key: '?' });
    expect(screen.queryByText('اختصارات لوحة المفاتيح')).not.toBeInTheDocument();

    // Open Shortcuts popover via keyboard button, then toggle inline hints ON
    fireEvent.click(screen.getByRole('button', { name: 'اختصارات لوحة المفاتيح' }));
    expect(await screen.findByText('اختصارات لوحة المفاتيح')).toBeInTheDocument();
    const toggleHints = screen.getByRole('checkbox');
    fireEvent.click(toggleHints);
    expect(await screen.findByText('1-4 للإجابة')).toBeInTheDocument();

    // Close shortcuts popover so subsequent shortcuts are clean
    fireEvent.click(screen.getByRole('button', { name: 'اختصارات لوحة المفاتيح' }));

    // Arabic-layout physical key 'KeyB' (Arabic 'لا') toggles Star cleanly
    fireEvent.keyDown(window, { code: 'KeyB', key: 'لا' });
    await waitFor(() => {
      expect(mockBridge.set_question_flags).toHaveBeenCalledWith('bd5-12', true, null);
    });

    // Question container stays anchored cleanly at top (no justify-center vertical jump)
    const mainEl = document.querySelector('main');
    expect(mainEl?.className).not.toContain('justify-center');

    // Answer Q1 correctly -> floating +1 appears (match by text regardless of shuffled letter)
    fireEvent.click(screen.getByRole('radio', { name: /ResourceManager/ }));
    expect(await screen.findByText('+1')).toBeInTheDocument();

    // Advance to Q2 via Enter shortcut
    fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' });
    expect(await screen.findByText(/HDFS is suited for low-latency/)).toBeInTheDocument();

    // T / F shortcuts are removed on True/False questions (must NOT submit)
    fireEvent.keyDown(window, { key: 'f', code: 'KeyF' });
    fireEvent.keyDown(window, { key: 't', code: 'KeyT' });
    expect(screen.queryByRole('button', { name: /عرض نتيجة الجلسة/ })).not.toBeInTheDocument();

    // Numeric key '2' (False) submits True/False cleanly
    fireEvent.keyDown(window, { key: '2', code: 'Digit2' });
    expect(await screen.findByRole('button', { name: /عرض نتيجة الجلسة/ })).toBeInTheDocument();
    expect(screen.queryByTestId('session-streak-badge')).not.toBeInTheDocument();
  });

  it('MockExamView supports RTL-aware Arrow navigation and G flagging keyboard shortcuts', async () => {
    const mockBridge = createPart5Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateStores();

    render(<MockExamView />);

    fireEvent.click(await screen.findByRole('button', { name: /ابدأ الامتحان \(3 سؤال\)/ }));
    expect(await screen.findByText('سؤال 1 / 3')).toBeInTheDocument();

    // In Arabic RTL, ArrowLeft advances to the next question
    fireEvent.keyDown(window, { key: 'ArrowLeft', code: 'ArrowLeft' });
    expect(await screen.findByText('سؤال 2 / 3')).toBeInTheDocument();

    // ArrowRight returns to the previous question
    fireEvent.keyDown(window, { key: 'ArrowRight', code: 'ArrowRight' });
    expect(await screen.findByText('سؤال 1 / 3')).toBeInTheDocument();

    // Physical KeyG (even under Arabic keyboard layout) flags the current question
    fireEvent.keyDown(window, { code: 'KeyG', key: 'ل' });
    expect(await screen.findByRole('button', { name: /معَلَّم للمراجعة/ })).toBeInTheDocument();
  });

  it('MockExamView hides chapter share weight slider when only 1 chapter is selected', async () => {
    const mockBridge = createPart5Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateStores();

    render(<MockExamView />);

    // Wait for setup panel with single chapter bd5 selected
    expect(await screen.findByRole('button', { name: /ابدأ الامتحان \(3 سؤال\)/ })).toBeInTheDocument();
    expect(screen.queryByText(/حصة الفصل/)).not.toBeInTheDocument();
  });

  it('OrganizeView renders clean File-Tree explorer without confusing Split/Merge wizard tabs', async () => {
    const mockBridge = createPart5Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateStores();
    useUIStore.setState({
      route: {
        view: 'organize',
        subjectId: 'bigdata',
        chapterId: 'bd5',
        topicId: null,
      },
    });

    render(<OrganizeView />);

    expect(await screen.findByText('شجرة المحتوى')).toBeInTheDocument();
    // Confusing Split/Merge wizard tabs are removed
    expect(screen.queryByRole('radio', { name: 'تقسيم فصل' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'دمج فصول' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'دمج مواضيع' })).not.toBeInTheDocument();
    // Target subject & chapter from route are expanded automatically
    const matches = await screen.findAllByRole('button', { name: /YARN/ });
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });

  it('OrganizeView never crashes to a blank screen even if a topic payload omits mastery', async () => {
    const mockBridge = createPart5Bridge();
    mockBridge.list_topics = vi.fn(async () => ({
      ok: true as const,
      // Simulate raw topic rows missing mastery to ensure defensive guards hold
      data: SAMPLE_CHAPTER.topics.map(({ mastery: _m, ...rest }) => rest) as unknown as typeof SAMPLE_CHAPTER.topics,
      error: null,
    }));
    bridgeClient.setTransport(mockBridge);
    hydrateStores();
    useUIStore.setState({
      route: {
        view: 'organize',
        subjectId: 'bigdata',
        chapterId: 'bd5',
        topicId: null,
        organizeMode: 'split_chapter',
      },
    });

    render(<OrganizeView />);
    expect(
      await screen.findByRole('button', { name: /معمارية YARN/ })
    ).toBeInTheDocument();
  });

  it('ChapterView opens Topic Primer inside a dedicated reading dialog instead of expanding inline', async () => {
    const mockBridge = createPart5Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateStores();

    render(<ChapterView chapterId="bd5" />);
    const primerBtn = await screen.findByRole('button', { name: /عرض الملخص/ });
    fireEvent.click(primerBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('فصل إدارة موارد الكلاستر عن طبقة معالجة البيانات.');
    expect(dialog).toHaveTextContent('ResourceManager vs NodeManager');
    expect(dialog).toHaveTextContent('ابدأ تدريب هذا الموضوع');
  });

  it('Study Guide parser strips ChatGPT external image links and parses tables, JSON, and MCQ practice; tab saves to chapter meta', async () => {
    const sampleChatGptPaste = `
Chapter 1 — Introduction to Big Data
Part 1: Big Data Overview
الجزء الأول
1. What is Big Data?
[Technology background](https://images.openai.com/static-rsc-4/abc?purpose=inline)
7
Big Data Definition
Big data refers to non-conventional strategies and innovative technologies.
الكلمة
معناها
Capture
جمع البيانات
Manage
إدارة البيانات
Process
معالجة البيانات
{ "name": "Ahmed", "age": 20 }
MCQ Practice
0/12
1. Big Data refers to:
A. Only structured data
B. Non-conventional strategies and technologies
C. Small datasets
D. Only social media data
`;

    const cleaned = cleanStudyGuideSource(sampleChatGptPaste, true);
    expect(cleaned).not.toContain('images.openai.com');
    expect(cleaned).not.toMatch(/^\s*7\s*$/m);

    const blocks = parseStudyGuide(sampleChatGptPaste, true);
    expect(blocks.some((b) => b.type === 'heading' && b.text.includes('What is Big Data?'))).toBe(true);
    expect(blocks.some((b) => b.type === 'callout' && b.title === 'Big Data Definition')).toBe(true);
    expect(blocks.some((b) => b.type === 'table' && b.rows.length === 3)).toBe(true);
    expect(blocks.some((b) => b.type === 'code' && b.language === 'json')).toBe(true);
    expect(blocks.some((b) => b.type === 'practice' && b.questions.length === 1)).toBe(true);

    // Interactive save inside ChapterView -> Study Guide tab
    const mockBridge = createPart5Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateStores();

    render(<ChapterView chapterId="bd5" />);
    fireEvent.click(await screen.findByRole('tab', { name: 'الشرح والمفاهيم' }));
    fireEvent.click(await screen.findByRole('button', { name: 'لصق أول جزء شرح' }));

    fireEvent.change(await screen.findByLabelText(/عنوان الجزء/), {
      target: { value: 'Part 1: Big Data Overview' },
    });
    fireEvent.change(screen.getByLabelText(/نص الشرح/), {
      target: { value: sampleChatGptPaste },
    });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الشرح' }));

    await waitFor(() => {
      expect(mockBridge.update_chapter).toHaveBeenCalledWith(
        'bd5',
        expect.objectContaining({
          meta: expect.objectContaining({
            study_guides: expect.arrayContaining([
              expect.objectContaining({
                title: 'Part 1: Big Data Overview',
                stripImages: true,
              }),
            ]),
          }),
        })
      );
    });
  });

  it('StudyGuideRenderer strips ** markers from headings/definitions, keeps 1..6 outline in one list, fixes mixed Arabic BiDi, and left/start-aligns table headers', () => {
    const markdownChatGpt = `
Part 1: Big Data Overview
الجزء الأول
هدف الجزء ده إنك تفهم:
1. What is Big Data?
2. Big Data Challenges
3. Sources of Big Data
4. Types of Big Data
5. The 5 Vs
6. Big Data Analytics

**1. What is Big Data?**

**التعريف اللي مطلوب تفهمه**

**Big Data Definition**
Big data refers to non-conventional strategies and innovative technologies.

Big Data هي استخدام طرق وتقنيات غير تقليدية علشان المؤسسات تقدر تعالج البيانات.

**نفك التعريف**
| الكلمة | معناها |
| --- | --- |
| Capture | جمع البيانات |
| Manage | إدارة البيانات |
`;
    const blocks = parseStudyGuide(markdownChatGpt, true);

    // Consecutive 1..6 outline stays ONE single ordered list (item 6 does NOT leak into a heading)
    const outlineList = blocks.find((b) => b.type === 'list' && b.ordered);
    expect(outlineList?.type === 'list' && outlineList.items.length).toBe(6);

    // **Big Data Definition** becomes a bordered callout card (not a badge, no raw **)
    const defCallout = blocks.find((b) => b.type === 'callout' && b.title === 'Big Data Definition');
    expect(defCallout).toBeDefined();

    const { container } = render(<StudyGuideRenderer content={markdownChatGpt} stripImages />);

    // Zero literal "**" anywhere in rendered text
    expect(container.textContent).not.toContain('**');

    // Mixed Arabic sentence starting with "Big Data" MUST be dir="rtl" (never reversed LTR)
    const arabicSentenceP = Array.from(container.querySelectorAll('p')).find((p) =>
      p.textContent?.includes('هي استخدام طرق وتقنيات غير تقليدية')
    );
    expect(arabicSentenceP).toHaveAttribute('dir', 'rtl');

    // Pure English definition sentence is dir="ltr"
    const englishDefP = Array.from(container.querySelectorAll('p')).find((p) =>
      p.textContent?.includes('Big data refers to non-conventional')
    );
    expect(englishDefP).toHaveAttribute('dir', 'ltr');

    // Table headers explicitly use text-start
    const ths = Array.from(container.querySelectorAll('th'));
    expect(ths.length).toBe(2);
    for (const th of ths) {
      expect(th.className).toContain('text-start');
    }
  });

  it('OrganizeView defaults to File-Tree Browse & Edit with collapsed subjects, hides style warnings, and docks syntax errors at the bottom of the File Tree', async () => {
    const mockBridge = createPart5Bridge({
      export_sdtf: vi.fn(async (scopeType, scopeId) => ({
        ok: true as const,
        data: {
          scope_type: scopeType,
          scope_id: scopeId,
          // Intentionally triggers ANSWER_LENGTH_BIAS style warning (valid syntax, no errors)
          text: [
            '### Topic: معمارية YARN | yarn',
            '',
            'Which daemon manages cluster resources?',
            '*A: ResourceManager allocates containers across worker nodes and schedules every application accurately',
            'B: NameNode',
            'C: DataNode',
            'D: Client',
          ].join('\n'),
          line_count: 7,
        },
        error: null,
      })),
    });
    bridgeClient.setTransport(mockBridge);
    hydrateStores();
    useUIStore.setState({
      route: {
        view: 'organize',
        subjectId: null,
        chapterId: null,
        topicId: null,
      },
    });

    render(<OrganizeView />);

    expect(await screen.findByText('شجرة المحتوى')).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'المصدر (SDTF)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /الشرح التفصيلي/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /بنك الأسئلة/ })).toBeInTheDocument();

    // Subjects in File Tree are collapsed by default on fresh entry until user expands them
    const aside = document.querySelector('aside')!;
    const expandBtns = within(aside).getAllByRole('button', { expanded: false });
    expect(expandBtns.length).toBeGreaterThanOrEqual(1);
    expect(within(aside).queryByText('الفصل الخامس: YARN و MapReduce')).not.toBeInTheDocument();

    // Switch to Split Editor to inspect raw SDTF source & verify style warnings stay hidden
    fireEvent.click(await screen.findByRole('button', { name: 'تقسيم المحرر' }));
    const editor = await screen.findByLabelText(/النص الخام/);
    expect(screen.queryByText(/ANSWER_LENGTH_BIAS/)).not.toBeInTheDocument();
    expect(screen.queryByText(/تنبيهات/)).not.toBeInTheDocument();
    expect(screen.queryByText(/SQLite/i)).not.toBeInTheDocument();

    // Syntax errors bar starts collapsed at the bottom of the File Tree sidebar
    const treeErrorsBox = within(aside).getByTestId('tree-syntax-errors');
    expect(within(treeErrorsBox).queryByText('لا توجد أخطاء صياغة')).not.toBeInTheDocument();

    fireEvent.change(editor, {
      target: {
        value: 'Broken question?\n*A: Yes\nB: No\ne: orphan feedback line',
      },
    });
    expect(await within(treeErrorsBox).findByRole('button', { name: 'نسخ الأخطاء' })).toBeInTheDocument();
    // Expanding the errors bar reveals the exact error code
    fireEvent.click(within(treeErrorsBox).getByRole('button', { name: /أخطاء الصياغة/ }));
    expect(await within(treeErrorsBox).findByText('ORPHAN_OPTION_FEEDBACK')).toBeInTheDocument();
  });

  it('MockResultsPanel shows all options with green/red highlighting, on-demand ? reason popover for wrong options, and standalone correct explanation', async () => {
    const exam: MockExam = {
      ...SAMPLE_PAST_EXAM,
      results: [
        {
          question_id: 'bd5-12',
          chapter_id: 'bd5',
          topic_id: 'bd5:yarn',
          is_correct: false,
          skipped: false,
          user_response: { kind: 'mcq', selectedIndex: 0 },
        } as MockExam['results'][number],
      ],
    };

    render(
      <MockResultsPanel
        completedExam={exam}
        questionMap={{ 'bd5-12': SAMPLE_QUESTIONS[0]! }}
        reviewFilter="all"
        onReviewFilterChange={() => undefined}
        onDrillMistakes={() => undefined}
        onNewExam={() => undefined}
        onBackToSubject={() => undefined}
      />
    );

    // All 4 options are shown
    expect(screen.getByText('NameNode')).toBeInTheDocument();
    expect(screen.getAllByText('ResourceManager').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Secondary NameNode')).toBeInTheDocument();
    expect(screen.getByText('JobTracker')).toBeInTheDocument();

    // User's wrong choice is labeled and correct option reason sits standalone underneath
    expect(screen.getByText('اختيارك')).toBeInTheDocument();
    expect(screen.getByText('سبب الإجابة الصحيحة')).toBeInTheDocument();
    expect(screen.getByText(/هو العقل المركزي/)).toBeInTheDocument();

    // Wrong option feedback is hidden behind '?' buttons until clicked
    expect(screen.queryByText(/مسؤول عن شجرة ملفات/)).not.toBeInTheDocument();
    const whyWrongBtns = screen.getAllByRole('button', { name: 'لماذا هذا الاختيار خاطئ؟' });
    expect(whyWrongBtns.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(whyWrongBtns[0]!);
    expect(await screen.findByText(/مسؤول عن شجرة ملفات/)).toBeInTheDocument();
  });

  it('ChapterView exposes Move to Trash in topic menu and trashes topic on click', async () => {
    const mockBridge = createPart5Bridge();
    mockBridge.trash_entity = vi.fn(async () => ({
      ok: true as const,
      data: { entity_type: 'topic', entity: {} },
      error: null,
    }));
    bridgeClient.setTransport(mockBridge);
    hydrateStores();

    render(<ChapterView chapterId="bd5" />);

    const moreBtns = await screen.findAllByRole('button', { name: /خيارات أكثر|المزيد/ });
    expect(moreBtns.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(moreBtns[0]!);

    const trashBtn = await screen.findByRole('button', { name: 'نقل إلى المحذوفات' });
    fireEvent.click(trashBtn);

    await waitFor(() => {
      expect(mockBridge.trash_entity).toHaveBeenCalledWith('topic', 'bd5:yarn');
    });
  });
});
