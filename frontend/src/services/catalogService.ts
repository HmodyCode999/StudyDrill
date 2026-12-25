import { bridge } from '@/engine/platform/bridgeClient';
import type {
  ChapterCreatePayload,
  ChapterUpdatePayload,
  EntityStatus,
  GlossaryTermUpsertPayload,
  QuestionCreatePayload,
  QuestionListFilters,
  QuestionUpdatePayload,
  ReorderableEntityType,
  SplitChapterPayload,
  SplitTopicPayload,
  SubjectCreatePayload,
  SubjectUpdatePayload,
  TopicCreatePayload,
  TopicPrimerPayload,
  TopicUpdatePayload,
} from '@/types';

export const catalogService = {
  ping: () => bridge.ping(),

  // Subjects
  listSubjects: (status: EntityStatus | null = 'active', includeStats = true) =>
    bridge.listSubjects(status, includeStats),
  getSubject: (subjectId: string) => bridge.getSubject(subjectId),
  createSubject: (payload: SubjectCreatePayload) => bridge.createSubject(payload),
  updateSubject: (subjectId: string, payload: SubjectUpdatePayload) =>
    bridge.updateSubject(subjectId, payload),

  // Chapters
  listChapters: (
    subjectId: string | null = null,
    status: EntityStatus | null = 'active',
    includeStats = true
  ) => bridge.listChapters(subjectId, status, includeStats),
  getChapter: (chapterId: string) => bridge.getChapter(chapterId),
  createChapter: (payload: ChapterCreatePayload) => bridge.createChapter(payload),
  updateChapter: (chapterId: string, payload: ChapterUpdatePayload) =>
    bridge.updateChapter(chapterId, payload),

  // Topics & Primers
  listTopics: (
    chapterId: string,
    status: EntityStatus | null = 'active',
    includePrimers = true
  ) => bridge.listTopics(chapterId, status, includePrimers),
  createTopic: (payload: TopicCreatePayload) => bridge.createTopic(payload),
  updateTopic: (topicId: string, payload: TopicUpdatePayload) =>
    bridge.updateTopic(topicId, payload),
  getTopicPrimer: (topicId: string) => bridge.getTopicPrimer(topicId),
  upsertTopicPrimer: (topicId: string, payload: TopicPrimerPayload) =>
    bridge.upsertTopicPrimer(topicId, payload),

  // Questions
  listQuestions: (filters?: QuestionListFilters | null) => bridge.listQuestions(filters),
  getQuestion: (questionId: string) => bridge.getQuestion(questionId),
  createQuestion: (payload: QuestionCreatePayload) => bridge.createQuestion(payload),
  updateQuestion: (questionId: string, payload: QuestionUpdatePayload) =>
    bridge.updateQuestion(questionId, payload),
  setQuestionFlags: (
    questionId: string,
    isStarred?: boolean | null,
    isFlagged?: boolean | null
  ) => bridge.setQuestionFlags(questionId, isStarred, isFlagged),
  findDuplicateQuestions: (
    qtype: string,
    prompt: string,
    chapterId?: string | null,
    excludeQuestionId?: string | null
  ) => bridge.findDuplicateQuestions(qtype, prompt, chapterId, excludeQuestionId),
  resetProgress: (questionIds: string[]) => bridge.resetProgress(questionIds),

  // Glossary
  listGlossary: (
    chapterId?: string | null,
    subjectId?: string | null,
    topicId?: string | null,
    searchQuery?: string | null,
    combined = true
  ) => bridge.listGlossary(chapterId, subjectId, topicId, searchQuery, combined),
  upsertGlossaryTerm: (payload: GlossaryTermUpsertPayload) =>
    bridge.upsertGlossaryTerm(payload),
  deleteGlossaryTerm: (termId: string) => bridge.deleteGlossaryTerm(termId),

  // Stats & Mastery
  getChapterStats: (chapterId: string) => bridge.getChapterStats(chapterId),
  getMasterySummary: (
    subjectId?: string | null,
    chapterId?: string | null,
    topicId?: string | null
  ) => bridge.getMasterySummary(subjectId, chapterId, topicId),
  getStudyAnalytics: (dailyGoal = 5) => bridge.getStudyAnalytics(dailyGoal),
  getProgressMap: (questionIds?: string[] | null) => bridge.getProgressMap(questionIds),

  // Structural Ops
  reorderEntities: (
    entityType: ReorderableEntityType,
    orderedIds: string[],
    parentId?: string | null
  ) => bridge.reorderEntities(entityType, orderedIds, parentId),
  splitChapter: (sourceChapterId: string, payload: SplitChapterPayload) =>
    bridge.splitChapter(sourceChapterId, payload),
  splitTopic: (sourceTopicId: string, payload: SplitTopicPayload) =>
    bridge.splitTopic(sourceTopicId, payload),
  mergeChapters: (
    sourceChapterIds: string[],
    targetChapterId: string,
    archiveSources = true
  ) => bridge.mergeChapters(sourceChapterIds, targetChapterId, archiveSources),
  mergeTopics: (
    sourceTopicIds: string[],
    targetTopicId: string,
    archiveSources = true
  ) => bridge.mergeTopics(sourceTopicIds, targetTopicId, archiveSources),
  moveChapter: (
    chapterId: string,
    targetSubjectId: string,
    createSnapshot = true
  ) => bridge.moveChapter(chapterId, targetSubjectId, createSnapshot),
  bulkMoveQuestions: (
    questionIds: string[],
    targetChapterId: string,
    targetTopicId?: string | null
  ) => bridge.bulkMoveQuestions(questionIds, targetChapterId, targetTopicId),
  bulkSetQuestionsStatus: (questionIds: string[], status: EntityStatus) =>
    bridge.bulkSetQuestionsStatus(questionIds, status),
};
