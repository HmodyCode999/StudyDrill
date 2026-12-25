import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SdtfSourceEditor } from '@/components/studio';
import { bridgeClient } from '@/engine/platform/bridgeClient';
import { useCatalogStore, useUIStore } from '@/stores';
import type { ChapterDetail, PyWebViewBridgeApi, SubjectDetail } from '@/types';
import { TrashArchiveView } from '@/views/archive';
import { LibraryView } from '@/views/library';
import { ContentStudioView } from '@/views/studio';
import { SubjectView } from '@/views/subject';

const BASE_SUBJECTS = [
  {
    id: 'infosec',
    name: 'أمن المعلومات',
    name_en: 'Information Security',
    code: 'IT304',
    description: 'أساسيات الأمن السيبراني',
    icon: 'shield',
    color: '#6366f1',
    exam_date: '2026-12-20',
    sort_order: 0,
    status: 'active' as const,
    archived_at: null,
    trashed_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    chapter_count: 2,
    question_count: 300,
    mastery: { total: 300, mastered: 90, learning: 30, weak: 15, new: 165 },
  },
  {
    id: 'bigdata',
    name: 'البيانات الضخمة',
    name_en: 'Big Data',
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
    chapter_count: 1,
    question_count: 120,
    mastery: { total: 120, mastered: 40, learning: 10, weak: 5, new: 65 },
  },
];

const BASE_CHAPTERS = [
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
    topic_count: 2,
    mastery: { total: 300, mastered: 90, learning: 30, weak: 15, new: 165 },
  },
  {
    id: 'ch2',
    subject_id: 'infosec',
    num: 2,
    name: 'الفصل الثاني: التشفير',
    name_en: 'Chapter 2',
    description: '',
    meta: {},
    sort_order: 1,
    status: 'active' as const,
    archived_at: null,
    trashed_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    topic_count: 1,
    mastery: { total: 40, mastered: 10, learning: 5, weak: 2, new: 23 },
  },
];

const BASE_TOPICS = [
  {
    id: 'ch1:cia',
    chapter_id: 'ch1',
    slug: 'cia',
    title: 'ثالوث CIA',
    sort_order: 0,
    status: 'active' as const,
    archived_at: null,
    trashed_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    primer: {
      topic_id: 'ch1:cia',
      summary: 'السرية والسلامة والتوافر.',
      points: [],
      compare: [],
      updated_at: '2026-01-01T00:00:00Z',
    },
    mastery: { total: 150, mastered: 50, learning: 20, weak: 5, new: 75 },
  },
  {
    id: 'ch1:auth',
    chapter_id: 'ch1',
    slug: 'auth',
    title: 'المصادقة والتفويض',
    sort_order: 1,
    status: 'active' as const,
    archived_at: null,
    trashed_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    primer: null,
    mastery: { total: 150, mastered: 40, learning: 10, weak: 10, new: 90 },
  },
];

const SAMPLE_CHAPTER_DETAIL: ChapterDetail = {
  ...BASE_CHAPTERS[0]!,
  topics: BASE_TOPICS,
  glossary_count: 5,
};

const SAMPLE_SUBJECT_DETAIL: SubjectDetail = {
  ...BASE_SUBJECTS[0]!,
  chapters: BASE_CHAPTERS,
};

function createPart4Bridge(overrides: Partial<PyWebViewBridgeApi> = {}): PyWebViewBridgeApi {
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
          chapters: 3,
          topics: 3,
          primers: 1,
          glossary_terms: 5,
          questions: 420,
        },
      },
      error: null,
    })),
    get_preferences: vi.fn(async () => ({ ok: true as const, data: {}, error: null })),
    list_subjects: vi.fn(async () => ({ ok: true as const, data: BASE_SUBJECTS, error: null })),
    list_chapters: vi.fn(async () => ({ ok: true as const, data: BASE_CHAPTERS, error: null })),
    get_subject: vi.fn(async () => ({ ok: true as const, data: SAMPLE_SUBJECT_DETAIL, error: null })),
    get_chapter: vi.fn(async () => ({ ok: true as const, data: SAMPLE_CHAPTER_DETAIL, error: null })),
    list_topics: vi.fn(async () => ({ ok: true as const, data: BASE_TOPICS, error: null })),
    list_questions: vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: 'q-cia-1',
          subject_id: 'infosec',
          chapter_id: 'ch1',
          topic_id: 'ch1:cia',
          qtype: 'mcq' as const,
          prompt: 'Which CIA property prevents unauthorized disclosure?',
          payload: {
            options: ['Confidentiality', 'Integrity', 'Availability'],
            answer: 0,
            option_feedback: { A: 'صح؛ السرية تمنع الإفصاح غير المصرح به.' },
          },
          explanation: '',
          hint: '',
          source: 'Bank',
          ref: '',
          tags: [],
          content_hash: 'h1',
          answer_hash: 'a1',
          sort_order: 0,
          is_starred: false,
          is_flagged: false,
          status: 'active' as const,
          archived_at: null,
          trashed_at: null,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
      error: null,
    })),
    list_lifecycle_items: vi.fn(async (status?: 'archived' | 'trashed') => ({
      ok: true as const,
      data: {
        status: status ?? 'trashed',
        subjects: [],
        chapters:
          status === 'trashed'
            ? [
                {
                  ...BASE_CHAPTERS[1]!,
                  id: 'ch-old',
                  name: 'فصل محذوف تجريبي',
                  status: 'trashed' as const,
                  trashed_at: '2026-12-06T10:00:00Z',
                },
              ]
            : [],
        topics: [],
        questions: [],
        glossary_terms: [],
      },
      error: null,
    })),
    update_subject: vi.fn(async (_id, payload) => ({
      ok: true as const,
      data: { ...BASE_SUBJECTS[0]!, ...payload },
      error: null,
    })),
    archive_entity: vi.fn(async () => ({ ok: true as const, data: {}, error: null })),
    trash_entity: vi.fn(async () => ({ ok: true as const, data: {}, error: null })),
    restore_entity: vi.fn(async () => ({ ok: true as const, data: {}, error: null })),
    split_chapter: vi.fn(async () => ({
      ok: true as const,
      data: {
        source_chapter_id: 'ch1',
        new_chapter: { ...BASE_CHAPTERS[1]!, id: 'ch1-split', name: 'فصل مقسم جديد' },
        moved_topic_ids: ['ch1:cia'],
        cloned_topic_ids: [],
        moved_question_ids: ['q-cia-1'],
        moved_question_count: 1,
        moved_glossary_ids: [],
        remaining_question_count: 299,
        snapshot_id: 'snap-1',
      },
      error: null,
    })),
    merge_chapters: vi.fn(async () => ({
      ok: true as const,
      data: {
        target_chapter: BASE_CHAPTERS[0]!,
        merged_chapter_ids: ['ch2'],
        source_final_status: 'archived' as const,
        moved_topics_count: 1,
        merged_topics_count: 0,
        moved_questions_count: 40,
        moved_glossary_count: 0,
        snapshot_id: 'snap-2',
      },
      error: null,
    })),
    export_sdtf: vi.fn(async (scopeType, scopeId) => ({
      ok: true as const,
      data: {
        scope_type: scopeType,
        scope_id: scopeId,
        text: `### Topic: ثالوث CIA | cia\n\n[@id: q-cia-1]\nWhich CIA property prevents unauthorized disclosure?\n*A: Confidentiality\na: صح؛ السرية تمنع الإفصاح غير المصرح به.\nB: Integrity\nb: غلط؛ السلامة تمنع التعديل غير المصرح به.`,
        line_count: 7,
      },
      error: null,
    })),
    preview_sdtf_sync: vi.fn(async () => ({
      ok: true as const,
      data: {
        ok: true,
        dry_run: true,
        source_format: 'sdtf' as const,
        chapter_id: 'ch1',
        topic_id: null,
        created_ids: [],
        updated_ids: ['q-cia-1'],
        unchanged_ids: [],
        trashed_ids: [],
        answer_key_changed_ids: ['q-cia-1'],
        answer_key_changed_details: [
          {
            id: 'q-cia-1',
            prompt: 'Which CIA property prevents unauthorized disclosure?',
            old_answer_hash: 'old',
            new_answer_hash: 'new',
          },
        ],
        progress_reset_ids: [],
        topics_upserted: 1,
        primers_upserted: 0,
        glossary_upserted: 0,
        snapshot_id: null,
        errors: [],
        warnings: [],
      },
      error: null,
    })),
    apply_sdtf_sync: vi.fn(async (_t, _c, _tid, _dm, _rAll, resetIds) => ({
      ok: true as const,
      data: {
        ok: true,
        dry_run: false,
        source_format: 'sdtf' as const,
        chapter_id: 'ch1',
        topic_id: null,
        created_ids: [],
        updated_ids: ['q-cia-1'],
        unchanged_ids: [],
        trashed_ids: [],
        answer_key_changed_ids: ['q-cia-1'],
        answer_key_changed_details: [],
        progress_reset_ids: resetIds ?? [],
        topics_upserted: 1,
        primers_upserted: 0,
        glossary_upserted: 0,
        snapshot_id: 'snap-sync',
        errors: [],
        warnings: [],
      },
      error: null,
    })),
    get_ai_guide: vi.fn(async () => ({
      ok: true as const,
      data: { path: 'AI.md', content: '# StudyDrill AI.md Guide' },
      error: null,
    })),
    build_ai_prompt: vi.fn(async (mode) => ({
      ok: true as const,
      data: {
        mode: mode ?? 'add_content',
        prompt_text: 'Generated Context Prompt',
        ai_md_version: 'SDTF-v1',
        context_summary: {
          subject_id: 'infosec',
          chapter_id: 'ch1',
          topic_id: null,
          existing_topics_count: 2,
          style_samples_count: 3,
          char_count: 24,
          estimated_tokens: 8,
        },
      },
      error: null,
    })),
    save_text_dialog: vi.fn(async () => ({
      ok: true as const,
      data: { saved: true, cancelled: false, path: 'C:\\Exports\\infosec.sdtf', bytes_written: 120 },
      error: null,
    })),
    list_snapshots: vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: 'snap-auto-1',
          reason: 'pre_split_chapter',
          label: 'Auto snapshot before splitting ch1',
          entity_type: 'chapter',
          entity_id: 'ch1',
          snapshot_format: 'json' as const,
          file_path: null,
          size_bytes: 4096,
          created_at: '2026-12-07T01:00:00Z',
        },
      ],
      error: null,
    })),
    create_snapshot: vi.fn(async () => ({
      ok: true as const,
      data: {
        id: 'snap-manual-1',
        reason: 'manual',
        label: 'لقطة يدوية',
        entity_type: 'database',
        entity_id: null,
        snapshot_format: 'json' as const,
        file_path: null,
        size_bytes: 2048,
        created_at: '2026-12-07T02:00:00Z',
      },
      error: null,
    })),
    export_full_backup: vi.fn(async () => ({
      ok: true as const,
      data: {
        format_version: 3 as const,
        exported_at: '2026-12-07T02:00:00Z',
        tables: {
          subjects: [],
          chapters: [],
          topics: [],
          topic_primers: [],
          questions: [],
          glossary_terms: [],
          question_progress: [],
          mock_exams: [],
          app_preferences: [],
        },
      },
      error: null,
    })),
    ...overrides,
  };
  return api as PyWebViewBridgeApi;
}

function hydrateMockStore() {
  useCatalogStore.setState({
    hydrated: true,
    syncStatus: 'reconciled',
    subjects: BASE_SUBJECTS,
    chapters: BASE_CHAPTERS,
    chaptersBySubject: { infosec: BASE_CHAPTERS },
    activeSubjectDetail: SAMPLE_SUBJECT_DETAIL,
    activeChapterDetail: SAMPLE_CHAPTER_DETAIL,
    archivedItems: {
      status: 'archived',
      subjects: [],
      chapters: [],
      topics: [],
      questions: [],
      glossary_terms: [],
    },
    trashedItems: {
      status: 'trashed',
      subjects: [],
      chapters: [
        {
          ...BASE_CHAPTERS[1]!,
          id: 'ch-old',
          name: 'فصل محذوف تجريبي',
          status: 'trashed',
          trashed_at: '2026-12-06T10:00:00Z',
        },
      ],
      topics: [],
      questions: [],
      glossary_terms: [],
    },
  });
}

afterEach(() => {
  cleanup();
  bridgeClient.setTransport(null);
  useUIStore.setState({
    route: { view: 'library', subjectId: null, chapterId: null, topicId: null },
    toasts: [],
  });
});

describe('Part 4 Views & Bidirectional SDTF Studio', () => {
  it('LibraryView edits subject Hue & exam date via SubjectEditorDialog', async () => {
    const mockBridge = createPart4Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateMockStore();

    render(<LibraryView />);
    expect(screen.getByRole('heading', { name: 'أمن المعلومات' })).toBeInTheDocument();

    const customizeButtons = screen.getAllByRole('button', { name: 'تخصيص' });
    fireEvent.click(customizeButtons[0]!);

    const dialogTitle = await screen.findByText('تعديل مادة: أمن المعلومات');
    expect(dialogTitle).toBeInTheDocument();

    const hueSlider = screen.getByLabelText('درجة اللون للمادة');
    fireEvent.change(hueSlider, { target: { value: '175' } });

    const networkIconBtn = screen.getByRole('button', { name: 'شبكات' });
    expect(networkIconBtn).not.toHaveAttribute('title');
    fireEvent.click(networkIconBtn);
    expect(networkIconBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));
    await waitFor(() => {
      expect(mockBridge.update_subject).toHaveBeenCalledWith(
        'infosec',
        expect.objectContaining({ name: 'أمن المعلومات', icon: 'network' })
      );
    });
  });

  it('SubjectView exports package natively, omits Subject-level cram & split, and opens Organize Studio from chapter menu', async () => {
    const mockBridge = createPart4Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateMockStore();

    render(<SubjectView subjectId="infosec" />);

    expect(await screen.findByText('أمن المعلومات')).toBeInTheDocument();
    expect(screen.getByText(/العدّ التنازلي للامتحان/)).toBeInTheDocument();

    // Subject header keeps Comprehensive Review & Mock Exam, omitting redundant Pre-Exam Cram
    expect(screen.queryByRole('button', { name: 'مراجعة ليلة الامتحان' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'الامتحان التجريبي' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تقسيم' })).not.toBeInTheDocument();

    // Trigger native export of the subject via progressive-disclosure tools menu
    fireEvent.click(screen.getByRole('button', { name: 'أدوات المادة' }));
    fireEvent.click(await screen.findByRole('button', { name: /تصدير المادة/ }));
    await waitFor(() => {
      expect(mockBridge.export_sdtf).toHaveBeenCalledWith('subject', 'infosec', true, true, true, true);
      expect(mockBridge.save_text_dialog).toHaveBeenCalled();
    });

    // Chapter card 3-dots menu removes duplicate Pin and Split Chapter, offering Edit in Studio instead
    fireEvent.click(screen.getByRole('button', { name: /خيارات فصل الفصل الأول/ }));
    const editStudioBtn = await screen.findByRole('button', { name: 'تحرير في الاستوديو' });
    const chapterMenu = editStudioBtn.parentElement!;
    expect(within(chapterMenu).queryByRole('button', { name: 'تقسيم الفصل' })).not.toBeInTheDocument();
    expect(
      within(chapterMenu).queryByRole('button', { name: 'تثبيت في الشريط الجانبي' })
    ).not.toBeInTheDocument();

    fireEvent.click(editStudioBtn);
    expect(useUIStore.getState().route).toMatchObject({
      view: 'organize',
      subjectId: 'infosec',
      chapterId: 'ch1',
    });
  });

  it('ContentStudioView adapts to chapter context, flags orphan option feedback live, and invokes AI.md bridge', async () => {
    const mockBridge = createPart4Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateMockStore();
    useUIStore.setState({
      route: { view: 'studio', subjectId: 'infosec', chapterId: 'ch1', topicId: null },
    });

    render(<ContentStudioView />);
    expect(screen.getByText('سياق: إضافة / تعديل محتوى قسم')).toBeInTheDocument();

    const editor = screen.getByLabelText(/محرر SDTF/);
    fireEvent.change(editor, {
      target: {
        value: `Which layer routes packets?\n*A: Network\na: صح\nB: Physical\ne: خطأ يتيم بدون خيار E`,
      },
    });

    // Live linter catches orphan option feedback `e:`, keeps Problems drawer collapsed until user clicks it
    expect(screen.queryByTestId('sdtf-diagnostics-panel')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /حفظ المحتوى/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /1 أخطاء/ }));
    expect(await screen.findByText('ORPHAN_OPTION_FEEDBACK')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'نسخ الأخطاء' })).toBeInTheDocument();

    // AI.md smart prompt bridge
    fireEvent.click(screen.getByRole('button', { name: 'نسخ برومبت AI' }));
    await waitFor(() => {
      expect(mockBridge.build_ai_prompt).toHaveBeenCalledWith(
        'add_content',
        'infosec',
        'ch1',
        null,
        expect.any(Object)
      );
    });
  });

  it('SdtfSourceEditor detects answer-key change and passes selective reset IDs on sync', async () => {
    const mockBridge = createPart4Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateMockStore();

    render(<SdtfSourceEditor chapter={SAMPLE_CHAPTER_DETAIL} />);

    // SdtfSourceEditor opens in Visual Direct Edit mode by default; toggle to Split Editor to edit raw SDTF
    const splitToggle = await screen.findByRole('button', { name: 'تقسيم المحرر' });
    fireEvent.click(splitToggle);

    const editor = await screen.findByLabelText(/النص الخام/);
    await waitFor(() => {
      expect((editor as HTMLTextAreaElement).value).toContain('[@id: q-cia-1]');
    });
    // Hidden while clean / auto-save mode is active
    expect(screen.queryByRole('button', { name: /فحص وحفظ التعديلات/ })).not.toBeInTheDocument();

    // Edit answer key from *A to *B -> manual Review & Save button appears immediately
    const modified = (editor as HTMLTextAreaElement).value
      .replace('*A: Confidentiality', 'A: Confidentiality')
      .replace('B: Integrity', '*B: Integrity');
    fireEvent.change(editor, { target: { value: modified } });

    fireEvent.click(screen.getByRole('button', { name: /فحص وحفظ التعديلات/ }));
    expect(await screen.findByText(/تغيّر مفتاح الإجابة الصحيحة لـ 1 سؤال/)).toBeInTheDocument();

    // Opt-in to reset progress for q-cia-1
    const resetCheckbox = screen.getByLabelText(/Which CIA property prevents unauthorized disclosure/);
    fireEvent.click(resetCheckbox);

    fireEvent.click(screen.getByRole('button', { name: 'تأكيد وحفظ' }));
    await waitFor(() => {
      expect(mockBridge.apply_sdtf_sync).toHaveBeenCalledWith(
        modified,
        'ch1',
        null,
        false,
        false,
        ['q-cia-1']
      );
    });
  });

  it('SdtfSourceEditor never silently appends full chapter replacements and enables Replace toggle in Confirm Sync', async () => {
    const mockBridge = createPart4Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateMockStore();

    render(<SdtfSourceEditor chapter={SAMPLE_CHAPTER_DETAIL} />);
    fireEvent.click(await screen.findByRole('button', { name: 'تقسيم المحرر' }));

    const editor = await screen.findByLabelText(/النص الخام/);
    await waitFor(() => {
      expect((editor as HTMLTextAreaElement).value).toContain('[@id: q-cia-1]');
    });

    // Replace the entire chapter text with a brand-new question (omitting [@id: q-cia-1])
    const replacement = [
      '### Topic: Binary Basics | binary-basics',
      '',
      'How many bits are in a byte?',
      '*A: 8',
      'B: 4',
    ].join('\n');
    fireEvent.change(editor, { target: { value: replacement } });

    // Review & Save stays enabled (auto-save must NOT silently append and lock the button)
    const saveBtn = screen.getByRole('button', { name: /فحص وحفظ التعديلات/ });
    expect(saveBtn).toBeEnabled();
    expect(mockBridge.apply_sdtf_sync).not.toHaveBeenCalled();

    // Clicking Review & Save defaults to deleteMissing = true for full replacement and exposes the Replace checkbox
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(mockBridge.preview_sdtf_sync).toHaveBeenCalledWith(replacement, 'ch1', null, true);
    });
    expect(await screen.findByText(/استبدال المحتوى/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'تأكيد وحفظ' }));
    await waitFor(() => {
      expect(mockBridge.apply_sdtf_sync).toHaveBeenCalledWith(
        replacement,
        'ch1',
        null,
        true,
        false,
        []
      );
    });
  });

  it('TrashArchiveView restores trashed items, lists snapshots, and exports full backup without legacy v2 UI', async () => {
    const mockBridge = createPart4Bridge();
    bridgeClient.setTransport(mockBridge);
    hydrateMockStore();

    render(<TrashArchiveView />);

    expect(screen.getByText('فصل محذوف تجريبي')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'استعادة للنشط' }));
    await waitFor(() => {
      expect(mockBridge.restore_entity).toHaveBeenCalledWith('chapter', 'ch-old');
    });

    // Snapshots tab
    fireEvent.click(screen.getByRole('tab', { name: /اللقطات/ }));
    expect(await screen.findByText('Auto snapshot before splitting ch1')).toBeInTheDocument();

    // Pure Backups tab (zero Legacy v2 or JSON mentions)
    fireEvent.click(screen.getByRole('tab', { name: 'النسخ الاحتياطي' }));
    expect(screen.queryByText(/Legacy v2/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/StudyDrill v2/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'تصدير نسخة احتياطية' }));
    await waitFor(() => {
      expect(mockBridge.export_full_backup).toHaveBeenCalled();
      expect(mockBridge.save_text_dialog).toHaveBeenCalled();
    });
  });
});
