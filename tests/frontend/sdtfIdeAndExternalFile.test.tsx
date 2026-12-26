import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/layout';
import { SdtfSplitStudio } from '@/components/studio';
import {
  formatSdtfDiagnosticHint,
  translate,
  useI18nStore,
  type TranslationKey,
} from '@/engine/i18n';
import { bridgeClient } from '@/engine/platform/bridgeClient';
import {
  deleteQuestionInSdtf,
  parseSdtf,
  replaceQuestionInSdtf,
  tokenizeSdtfDocument,
  updateTopicHeaderInSdtf,
  updateTopicSummaryInSdtf,
} from '@/engine/sdtf';
import { useCatalogStore, useUIStore } from '@/stores';
import type { PyWebViewBridgeApi } from '@/types';
import { ExternalFileView } from '@/views/external';
import { SettingsView } from '@/views/settings';
import { ContentStudioView } from '@/views/studio';

const SAMPLE_SUBJECTS = [
  {
    id: 'net305',
    name: 'شبكات الحاسب',
    name_en: 'Computer Networks',
    code: 'CS305',
    description: '',
    icon: 'network',
    color: '#10b981',
    exam_date: null,
    sort_order: 0,
    status: 'active' as const,
    archived_at: null,
    trashed_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    chapter_count: 1,
    question_count: 10,
    mastery: { total: 10, mastered: 4, learning: 2, weak: 1, new: 3 },
  },
];

const SAMPLE_CHAPTERS = [
  {
    id: 'net-ch1',
    subject_id: 'net305',
    num: 1,
    name: 'الفصل الأول',
    name_en: 'Chapter 1',
    description: '',
    meta: {},
    sort_order: 0,
    status: 'active' as const,
    archived_at: null,
    trashed_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    topic_count: 1,
    mastery: { total: 10, mastered: 4, learning: 2, weak: 1, new: 3 },
  },
];

afterEach(() => {
  cleanup();
  bridgeClient.setTransport(null);
  useI18nStore.getState().setLocale('ar', false);
  useUIStore.setState({
    route: { view: 'library', subjectId: null, chapterId: null, topicId: null },
    activeExternalFile: null,
    unsavedGuard: null,
    pendingExitAction: null,
    toasts: [],
  });
});

describe('SDTF IDE Language Engine: Diagnostics, Syntax Tokenizer & Surgical Patcher', () => {
  it('emits granular IDE diagnostics with exact column spans, offending text, and localized fix hints', () => {
    const broken = [
      '## Topic: Wrong Level',
      '',
      'Broken star spacing?',
      'A: One',
      '* B: Two',
      '',
      'Parenthesis option?',
      'A) Wrong',
      '*B: Right',
      '',
      'Dot ordering:',
      '1. First',
      '2. Second',
    ].join('\n');

    const res = parseSdtf(broken);
    expect(res.valid).toBe(false);

    const byCode = new Map(res.errors.map((e) => [e.code, e]));
    expect(byCode.get('MALFORMED_HEADER')?.line).toBe(1);
    expect(byCode.get('MALFORMED_HEADER')?.category).toBe('structure');

    const starErr = byCode.get('MALFORMED_OPTION_STAR');
    expect(starErr?.line).toBe(5);
    expect(starErr?.column).toBe(1);
    expect(starErr?.offendingText).toBe('* B:');

    const delimErr = byCode.get('MALFORMED_OPTION_DELIMITER');
    expect(delimErr?.line).toBe(8);
    expect(delimErr?.offendingText).toBe('A)');

    const ordErr = byCode.get('MALFORMED_ORDER_DELIMITER');
    expect(ordErr?.line).toBe(12);
    expect(ordErr?.offendingText).toBe('1.');

    const arHint = formatSdtfDiagnosticHint(starErr!, (k, p) =>
      translate('ar', k as TranslationKey, p)
    );
    const enHint = formatSdtfDiagnosticHint(starErr!, (k, p) =>
      translate('en', k as TranslationKey, p)
    );
    expect(arHint).toContain('*B:');
    expect(enHint).toContain('*B:');
  });

  it('tokenizes SDTF syntax elements cleanly and attaches wavy error diagnostics to broken spans', () => {
    const doc = [
      '### Topic: OSI Model | osi',
      'Summary: Layered networking.',
      '',
      '[@id: q-1]',
      'Which layer routes packets?',
      'A: Physical',
      '*B: Network',
      'b: Handles IP routing.',
      'Ans: RPO | Recovery Point Objective',
    ].join('\n');

    const parsed = parseSdtf(doc);
    const lines = tokenizeSdtfDocument(doc, parsed.errors);
    expect(lines[0]!.tokens.some((tok) => tok.kind === 'header-sigil')).toBe(true);
    expect(lines[0]!.tokens.some((tok) => tok.kind === 'pipe')).toBe(true);
    expect(lines[1]!.tokens.some((tok) => tok.kind === 'directive-key')).toBe(true);
    expect(lines[3]!.tokens.some((tok) => tok.kind === 'id-tag')).toBe(true);
    expect(lines[4]!.tokens.some((tok) => tok.kind === 'prompt-text')).toBe(true);
    expect(lines[5]!.tokens.some((tok) => tok.kind === 'option-letter')).toBe(true);
    expect(lines[6]!.tokens.some((tok) => tok.kind === 'option-star')).toBe(true);
    expect(lines[7]!.tokens.some((tok) => tok.kind === 'feedback-key')).toBe(true);
    // Line 9 has an Ans conflict diagnostic attached to tokens
    expect(lines[8]!.severity).toBe('error');
  });

  it('surgically patches questions, topics, and Arabic True/False blocks without corrupting surrounding SDTF', () => {
    const original = [
      '### Topic: الشبكات | net',
      'Summary: ملخص قديم',
      '',
      '[@id: q-keep]',
      'نص جملة صح أو غلط.',
      'A: صح',
      '*B: غلط',
      '',
      'سؤال ثانٍ؟',
      '*A: صحيح',
      'B: خطأ',
    ].join('\n');

    const parsed = parseSdtf(original);
    expect(parsed.valid).toBe(true);
    expect(parsed.questions).toHaveLength(2);

    // Flip TF answer from False -> True while preserving Arabic صح/غلط labels and [@id: q-keep]
    const q0 = parsed.questions[0]!;
    const patched = replaceQuestionInSdtf(original, q0, {
      ...q0,
      payload: { answer: true, option_feedback: {} },
    });
    expect(patched).toContain('[@id: q-keep]');
    expect(patched).toContain('*A: صح');
    expect(patched).toContain('B: غلط');
    expect(patched).toContain('سؤال ثانٍ؟');

    const withTopic = updateTopicHeaderInSdtf(patched, 1, 'أساسيات الشبكات', 'net');
    expect(withTopic).toContain('### Topic: أساسيات الشبكات | net');

    const withSummary = updateTopicSummaryInSdtf(withTopic, 1, 'ملخص جديد محدّث');
    expect(withSummary).toContain('Summary: ملخص جديد محدّث');

    const afterDelete = deleteQuestionInSdtf(withSummary, parseSdtf(withSummary).questions[1]!);
    expect(parseSdtf(afterDelete).questions).toHaveLength(1);
    expect(afterDelete).toContain('[@id: q-keep]');
  });
});

describe('Ghost Placeholder, Visual-First Paste Flow & Direct Mouse Editing', () => {
  it('removes the Insert Template button and displays the Ghost Example in empty ContentStudioView', () => {
    useCatalogStore.setState({
      hydrated: true,
      subjects: SAMPLE_SUBJECTS,
      chapters: SAMPLE_CHAPTERS,
      chaptersBySubject: { net305: SAMPLE_CHAPTERS },
    });
    useUIStore.setState({
      route: { view: 'studio', subjectId: null, chapterId: null, topicId: null },
    });

    render(<ContentStudioView />);

    expect(screen.queryByRole('button', { name: /إدراج قالب جاهز/ })).not.toBeInTheDocument();

    const ghost = screen.getByTestId('sdtf-ghost-placeholder');
    expect(ghost).toHaveTextContent('### Topic: اسم الموضوع');
    expect(ghost).toHaveTextContent('سؤال اختيار من متعدد؟');
    expect(ghost).toHaveTextContent('نص سؤال الترتيب:');

    // Ghost disappears the moment user starts typing
    const editor = screen.getByLabelText(/محرر SDTF/);
    fireEvent.change(editor, { target: { value: '### Topic: Test' } });
    expect(screen.queryByTestId('sdtf-ghost-placeholder')).not.toBeInTheDocument();
  });

  it('auto-switches to Visual Direct Editor on paste and updates SDTF when clicking options/editing text', async () => {
    const handleChange = vi.fn();
    const validSdtf = [
      '### Topic: OSI Model',
      '',
      'Which layer handles IP routing?',
      'A: Data Link',
      '*B: Network',
      'C: Physical',
    ].join('\n');

    const { rerender } = render(
      <SdtfSplitStudio value="" onChange={handleChange} defaultViewMode="split" />
    );

    const textarea = screen.getByLabelText(/محرر SDTF/);
    fireEvent.paste(textarea, {
      clipboardData: { getData: () => validSdtf },
    });
    fireEvent.change(textarea, { target: { value: validSdtf } });
    rerender(<SdtfSplitStudio value={validSdtf} onChange={handleChange} defaultViewMode="split" />);

    // Automatically promoted to full-width Visual Direct Editor mode
    await waitFor(() => {
      expect(screen.getByText('العرض والتعديل المباشر')).toBeInTheDocument();
    });

    // Click option A letter button to mark A as the correct answer directly on the card
    const markABtn = screen.getByRole('button', { name: /تحديد الاختيار A كإجابة صحيحة/ });
    fireEvent.click(markABtn);

    expect(handleChange).toHaveBeenCalledWith(expect.stringContaining('*A: Data Link'));
    expect(handleChange).toHaveBeenCalledWith(expect.stringContaining('B: Network'));
  });
});

describe('External .sdtf File Workspace: Visual Mode, Auto-Save & Add to Library Copy', () => {
  it('opens external file in visual mode, auto-saves edits to disk, and imports a copy into a chosen subject', async () => {
    const writeSpy = vi.fn(async (filePath: string, content: string) => ({
      ok: true as const,
      data: {
        saved: true,
        path: filePath,
        bytes_written: content.length,
        mtime_ms: Date.now(),
      },
      error: null,
    }));
    const createChapterSpy = vi.fn(async (payload: Record<string, unknown>) => ({
      ok: true as const,
      data: {
        ...SAMPLE_CHAPTERS[0]!,
        id: 'net-imported-ch',
        name: String(payload.name ?? 'Imported'),
      },
      error: null,
    }));
    const importSpy = vi.fn(async () => ({
      ok: true as const,
      data: {
        ok: true,
        source_format: 'sdtf' as const,
        created_subjects: [],
        created_chapters: [],
        created_topics: ['t-1'],
        created_questions: ['q-1'],
        primers_upserted: 0,
        glossary_upserted: 0,
        errors: [],
        warnings: [],
      },
      error: null,
    }));

    bridgeClient.setTransport({
      write_external_sdtf: writeSpy,
      create_chapter: createChapterSpy,
      import_sdtf_bundle: importSpy,
      list_subjects: vi.fn(async () => ({ ok: true as const, data: SAMPLE_SUBJECTS, error: null })),
      list_chapters: vi.fn(async () => ({ ok: true as const, data: SAMPLE_CHAPTERS, error: null })),
      get_subject: vi.fn(async () => ({
        ok: true as const,
        data: { ...SAMPLE_SUBJECTS[0]!, chapters: SAMPLE_CHAPTERS },
        error: null,
      })),
      get_chapter: vi.fn(async () => ({
        ok: true as const,
        data: { ...SAMPLE_CHAPTERS[0]!, topics: [], glossary_count: 0 },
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
      ping: vi.fn(async () => ({
        ok: true as const,
        data: {
          status: 'ok' as const,
          app_version: '3.0.0',
          db_path: 'test.db',
          journal_mode: 'wal',
          counts: {
            subjects: 1,
            chapters: 1,
            topics: 1,
            primers: 0,
            glossary_terms: 0,
            questions: 10,
          },
        },
        error: null,
      })),
    } as unknown as PyWebViewBridgeApi);

    useCatalogStore.setState({
      hydrated: true,
      subjects: SAMPLE_SUBJECTS,
      chapters: SAMPLE_CHAPTERS,
      chaptersBySubject: { net305: SAMPLE_CHAPTERS },
    });

    const externalContent = [
      '# Subject: External Course',
      '## Chapter: Lecture 3',
      '### Topic: Routing',
      '',
      'Which protocol routes packets across ASes?',
      'A: ARP',
      '*B: BGP',
    ].join('\n');

    useUIStore.setState({
      route: { view: 'external_file', subjectId: null, chapterId: null, topicId: null },
      activeExternalFile: {
        path: 'C:\\Users\\Student\\Desktop\\lecture3.sdtf',
        filename: 'lecture3.sdtf',
        directory: 'C:\\Users\\Student\\Desktop',
        content: externalContent,
        readonly: false,
        mtime_ms: 1700000000000,
        size_bytes: externalContent.length,
      },
    });

    render(<ExternalFileView />);

    // Opens directly in Visual Direct Editor with filename shown
    expect(screen.getByRole('heading', { name: 'lecture3.sdtf' })).toBeInTheDocument();
    expect(screen.getByText('العرض والتعديل المباشر')).toBeInTheDocument();

    // Toggle correct answer to A directly on the card -> marks dirty (manual save only, no auto-save)
    fireEvent.click(screen.getByRole('button', { name: /تحديد الاختيار A كإجابة صحيحة/ }));
    expect(writeSpy).not.toHaveBeenCalled();
    expect(useUIStore.getState().unsavedGuard).not.toBeNull();

    // Navigating away while dirty is intercepted by the unsaved changes guard
    useUIStore.getState().navigate({ view: 'library' });
    expect(useUIStore.getState().route.view).toBe('external_file');
    expect(useUIStore.getState().pendingExitAction).toEqual({
      kind: 'navigate',
      next: { view: 'library' },
    });
    useUIStore.getState().cancelPendingExit();

    // Explicit manual Save writes with expected_mtime_ms and clears unsaved guard
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => {
      expect(writeSpy).toHaveBeenCalledWith(
        'C:\\Users\\Student\\Desktop\\lecture3.sdtf',
        expect.stringContaining('*A: ARP'),
        1700000000000,
        false
      );
    });
    expect(useUIStore.getState().unsavedGuard).toBeNull();

    // Click "Add to Library" and import a copy into chosen subject net305
    fireEvent.click(screen.getAllByRole('button', { name: /إضافة إلى مكتبتي/ })[0]!);
    expect(await screen.findByText('إضافة نسخة إلى مكتبتي')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /إضافة النسخة للبرنامج/ }));

    await waitFor(() => {
      expect(createChapterSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          subject_id: 'net305',
          name: 'Lecture 3',
        })
      );
      expect(importSpy).toHaveBeenCalledWith(
        expect.not.stringContaining('# Subject:'),
        'net305',
        'net-imported-ch',
        null
      );
    });
  });
});

describe('Round 2 UX Polish: Exhaustive Diagnostics, Bottom Statusbar, Direct Edit Privacy & Yellow Highlight, Settings AI Defaults & Studio Tree', () => {
  it('detects empty Ref/Hint/Explain directives, empty feedback, missing hash headers, and malformed directives in TS parser', () => {
    const broken = [
      'Chapter: Missing Hash',
      '# Unsupported Heading',
      'Ref: Orphan Ref',
      '',
      'Question with empty ref & feedback?',
      '*A: True Choice',
      'a:',
      'B: Distractor',
      'Ref:',
      '',
      'Question with missing colon?',
      '*A: Yes',
      'B: No',
      'Hint check chapter 1',
    ].join('\n');

    const res = parseSdtf(broken);
    expect(res.valid).toBe(false);
    const codes = new Set(res.errors.map((e) => e.code));
    expect(codes.has('MALFORMED_HEADER')).toBe(true);
    expect(codes.has('UNKNOWN_HEADER_SYNTAX')).toBe(true);
    expect(codes.has('ORPHAN_QUESTION_DIRECTIVE')).toBe(true);
    expect(codes.has('EMPTY_FEEDBACK_TEXT')).toBe(true);
    expect(codes.has('EMPTY_DIRECTIVE_VALUE')).toBe(true);
    expect(codes.has('MALFORMED_DIRECTIVE')).toBe(true);
  });

  it('hides correct answers in Visual Direct Edit until Show Answers is enabled, highlights edited cards in yellow, and toggles Split <-> Direct Edit with one click', () => {
    const handleChange = vi.fn();
    const doc = [
      '### Topic: Security Basics',
      '',
      'Which protocol encrypts web traffic?',
      'A: HTTP',
      '*B: HTTPS',
      'b: Wraps HTTP inside TLS.',
    ].join('\n');

    const { container } = render(
      <SdtfSplitStudio value={doc} onChange={handleChange} defaultViewMode="visual" />
    );

    const card = container.querySelector('article')!;
    expect(card).not.toBeNull();

    // Correct answer feedback and green highlight are hidden by default when Show Answers is OFF
    expect(card.textContent).not.toContain('Wraps HTTP inside TLS.');
    const optBBtn = screen.getByRole('button', { name: /تحديد الاختيار B كإجابة صحيحة/ });
    expect(optBBtn.className).not.toContain('text-success');

    // Editing directly marks the card as modified (yellow highlight)
    fireEvent.click(screen.getByRole('button', { name: /تحديد الاختيار A كإجابة صحيحة/ }));
    expect(card).toHaveAttribute('data-modified', 'true');
    expect(card.className).toContain('border-warning');

    // Enabling Show Answers in the bottom editor statusbar reveals answers & feedback
    const statusbar = screen.getByTestId('sdtf-editor-statusbar');
    expect(statusbar).toBeInTheDocument();
    const revealBtn = screen.getByRole('button', { name: /إظهار الإجابات والردود/ });
    fireEvent.click(revealBtn);
    expect(screen.getByDisplayValue('Wraps HTTP inside TLS.')).toBeInTheDocument();

    // Single 1-click toggle switches to Split mode and shows cursor position in footer
    const toggleBtn = screen.getByTestId('sdtf-toggle-split-visual');
    fireEvent.click(toggleBtn);
    expect(screen.getByTestId('sdtf-cursor-pos')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sdtf-toggle-split-visual'));
    expect(screen.queryByTestId('sdtf-cursor-pos')).not.toBeInTheDocument();
  });

  it('removes manual subject tab from ContentStudioView, opens Quick Question modal from top bar, and toggles drag-and-drop Library Tree', async () => {
    useCatalogStore.setState({
      hydrated: true,
      subjects: SAMPLE_SUBJECTS,
      chapters: SAMPLE_CHAPTERS,
      chaptersBySubject: { net305: SAMPLE_CHAPTERS },
    });
    useUIStore.setState({
      route: { view: 'studio', subjectId: null, chapterId: null, topicId: null },
    });

    render(<ContentStudioView />);

    expect(screen.queryByRole('tab', { name: /إنشاء مادة يدوياً/ })).not.toBeInTheDocument();

    // Toggle Studio Library File Tree
    fireEvent.click(screen.getByRole('button', { name: /إظهار أو إخفاء شجرة المواد والفصول/ }));
    expect(screen.getByTestId('studio-library-tree')).toBeInTheDocument();
    expect(screen.getByTestId('studio-tree-subject-net305')).toBeInTheDocument();

    // Open Quick Single Question dialog from the top bar '+' icon
    fireEvent.click(screen.getByRole('button', { name: /إضافة سؤال فردي سريع/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('persists default AI Exam & Explanation languages in SettingsView and renders AppShell bottom statusbar', async () => {
    const setPreferenceSpy = vi.fn(async (key: string, value: unknown) => ({
      ok: true as const,
      data: { key, value },
      error: null,
    }));
    bridgeClient.setTransport({
      set_preference: setPreferenceSpy,
    } as unknown as PyWebViewBridgeApi);

    render(<SettingsView />);

    const examSelect = screen.getByLabelText(/لغة الأسئلة الافتراضية/);
    fireEvent.click(examSelect);
    fireEvent.click(await screen.findByRole('option', { name: 'German' }));

    await waitFor(() => {
      expect(setPreferenceSpy).toHaveBeenCalledWith('ai_exam_language', 'German');
      expect(useCatalogStore.getState().preferences.ai_exam_language).toBe('German');
    });

    cleanup();
    render(
      <AppShell>
        <div>Workspace Content</div>
      </AppShell>
    );
    const statusbar = screen.getByTestId('app-bottom-statusbar');
    expect(statusbar).toBeInTheDocument();
    expect(statusbar.textContent).toBe('');
  });

  it('supports saving an external .sdtf copy directly into the default Home (General) category', async () => {
    const importSpy = vi.fn(async () => ({
      ok: true as const,
      data: {
        ok: true,
        source_format: 'sdtf' as const,
        created_subjects: ['general'],
        created_chapters: ['quick-notes'],
        created_topics: ['t-1'],
        created_questions: ['q-1'],
        primers_upserted: 0,
        glossary_upserted: 0,
        errors: [],
        warnings: [],
      },
      error: null,
    }));

    bridgeClient.setTransport({
      import_sdtf_bundle: importSpy,
      list_subjects: vi.fn(async () => ({ ok: true as const, data: SAMPLE_SUBJECTS, error: null })),
      list_chapters: vi.fn(async () => ({ ok: true as const, data: SAMPLE_CHAPTERS, error: null })),
      get_subject: vi.fn(async () => ({
        ok: true as const,
        data: { ...SAMPLE_SUBJECTS[0]!, id: 'general', name: 'الرئيسية', icon: 'inbox', color: '#64748b', chapters: [] },
        error: null,
      })),
      get_chapter: vi.fn(async () => ({
        ok: true as const,
        data: { ...SAMPLE_CHAPTERS[0]!, id: 'quick-notes', subject_id: 'general', topics: [], glossary_count: 0 },
        error: null,
      })),
      ping: vi.fn(async () => ({
        ok: true as const,
        data: {
          status: 'ok' as const,
          app_version: '3.0.0',
          db_path: 'test.db',
          journal_mode: 'wal',
          counts: { subjects: 1, chapters: 1, topics: 1, primers: 0, glossary_terms: 0, questions: 1 },
        },
        error: null,
      })),
      list_lifecycle_items: vi.fn(async () => ({
        ok: true as const,
        data: { status: 'trashed' as const, subjects: [], chapters: [], topics: [], questions: [], glossary_terms: [] },
        error: null,
      })),
    } as unknown as PyWebViewBridgeApi);

    useCatalogStore.setState({
      hydrated: true,
      subjects: SAMPLE_SUBJECTS,
      chapters: SAMPLE_CHAPTERS,
      chaptersBySubject: { net305: SAMPLE_CHAPTERS },
    });
    useUIStore.getState().openExternalFile({
      path: 'C:\\Users\\Student\\Desktop\\quick_notes.sdtf',
      filename: 'quick_notes.sdtf',
      directory: 'C:\\Users\\Student\\Desktop',
      content: '### Topic: Quick\n\nQ?\n*A: Yes\nB: No\n',
      readonly: false,
      mtime_ms: Date.now(),
      size_bytes: 32,
    });

    render(<ExternalFileView />);
    fireEvent.click(screen.getAllByRole('button', { name: /إضافة إلى مكتبتي/ })[0]!);
    fireEvent.click(await screen.findByRole('radio', { name: /الرئيسية \(عام\)/ }));
    fireEvent.click(screen.getByRole('button', { name: /إضافة النسخة للبرنامج/ }));

    await waitFor(() => {
      expect(importSpy).toHaveBeenCalledWith(
        expect.stringContaining('## Chapter: quick notes'),
        null,
        null,
        null
      );
    });
  });

  it('displays an interactive Package Outline Tree and imports multi-chapter subject packages as an independent subject with selective chapters', async () => {
    const packageSdtf = [
      '# Subject: بيانات ضخمة | Big Data | IS303 | bigdata',
      'Icon: database',
      'Color: #10b981',
      'Desc: حزمة المادة الكاملة',
      '',
      '## Chapter: الفصل الأول: هادوب | Hadoop | pkg-ch1',
      'Desc: مقدمة HDFS',
      '<<<Guide: شرح Hadoop السريع',
      '# Hadoop',
      'HDFS يخزن الملفات على كتل موزعة.',
      '>>>',
      '',
      '### Topic: HDFS Basics | hdfs',
      'Term: NameNode | العقدة الرئيسية | تدير الميتاداتا',
      '',
      'HDFS replicates blocks across nodes.',
      '*A: True',
      'B: False',
      '',
      '## Chapter: الفصل الثاني: سبارك | Spark | pkg-ch2',
      '### Topic: Spark Core | spark-core',
      'Term: RDD | مجموعة موزعة | بنية بيانات في الذاكرة',
      '',
      'Spark processes data primarily in memory.',
      '*A: True',
      'B: False',
    ].join('\n');

    const importSpy = vi.fn(async () => ({
      ok: true as const,
      data: {
        ok: true,
        source_format: 'sdtf' as const,
        created_subjects: ['bigdata-copy'],
        created_chapters: ['pkg-ch2-copy'],
        created_topics: ['spark-core-copy'],
        created_questions: ['q-spark-1'],
        resolved_subject_id: 'bigdata-copy',
        resolved_chapter_id: 'pkg-ch2-copy',
        primers_upserted: 0,
        glossary_upserted: 1,
        guides_upserted: 0,
        errors: [],
        warnings: [],
      },
      error: null,
    }));

    bridgeClient.setTransport({
      import_sdtf_bundle: importSpy,
      list_subjects: vi.fn(async () => ({ ok: true as const, data: SAMPLE_SUBJECTS, error: null })),
      list_chapters: vi.fn(async () => ({ ok: true as const, data: SAMPLE_CHAPTERS, error: null })),
      get_subject: vi.fn(async () => ({
        ok: true as const,
        data: { ...SAMPLE_SUBJECTS[0]!, id: 'bigdata-copy', name: 'بيانات ضخمة', chapters: [] },
        error: null,
      })),
      ping: vi.fn(async () => ({
        ok: true as const,
        data: {
          status: 'ok' as const,
          app_version: '3.1.0',
          db_path: 'test.db',
          journal_mode: 'wal',
          counts: { subjects: 2, chapters: 2, topics: 2, primers: 0, glossary_terms: 1, questions: 2 },
        },
        error: null,
      })),
      list_lifecycle_items: vi.fn(async () => ({
        ok: true as const,
        data: { status: 'trashed' as const, subjects: [], chapters: [], topics: [], questions: [], glossary_terms: [] },
        error: null,
      })),
    } as unknown as PyWebViewBridgeApi);

    useCatalogStore.setState({
      hydrated: true,
      subjects: SAMPLE_SUBJECTS,
      chapters: SAMPLE_CHAPTERS,
      chaptersBySubject: { net305: SAMPLE_CHAPTERS },
    });
    useUIStore.getState().openExternalFile({
      path: 'C:\\Users\\Student\\Desktop\\bigdata_package.sdtf',
      filename: 'bigdata_package.sdtf',
      directory: 'C:\\Users\\Student\\Desktop',
      content: packageSdtf,
      readonly: false,
      mtime_ms: Date.now(),
      size_bytes: packageSdtf.length,
    });

    render(<ExternalFileView />);

    // Package Outline Tree renders automatically with both chapters
    expect(screen.getByTestId('sdtf-package-tree')).toBeInTheDocument();
    expect(screen.getByTestId('package-tree-chapter-pkg-ch1')).toBeInTheDocument();
    expect(screen.getByTestId('package-tree-chapter-pkg-ch2')).toBeInTheDocument();
    expect(screen.getByText('HDFS replicates blocks across nodes.')).toBeInTheDocument();
    expect(screen.getByText('Spark processes data primarily in memory.')).toBeInTheDocument();

    // Clicking Chapter 2 in the tree filters the visual feed to Chapter 2 only
    fireEvent.click(screen.getByTestId('package-tree-chapter-pkg-ch2'));
    expect(screen.queryByText('HDFS replicates blocks across nodes.')).not.toBeInTheDocument();
    expect(screen.getByText('Spark processes data primarily in memory.')).toBeInTheDocument();

    // Open Add-to-Library dialog -> auto-detects Subject Package with chapter checkboxes
    fireEvent.click(screen.getAllByRole('button', { name: /إضافة إلى مكتبتي/ })[0]!);
    const checklist = await screen.findByTestId('package-chapter-checklist');
    const checkboxes = checklist.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(checkboxes).toHaveLength(2);
    // Uncheck Chapter 1 so only Chapter 2 is imported
    fireEvent.click(checkboxes[0]!);

    fireEvent.click(screen.getByRole('button', { name: /استيراد المادة للمكتبة/ }));

    await waitFor(() => {
      expect(importSpy).toHaveBeenCalledWith(
        packageSdtf,
        null,
        null,
        null,
        expect.objectContaining({
          force_new_subject: true,
          selected_chapter_ids: ['pkg-ch2'],
          subject_overrides: expect.objectContaining({
            name: 'بيانات ضخمة',
            code: 'IS303',
            icon: 'database',
            color: '#10b981',
            description: 'حزمة المادة الكاملة',
          }),
        })
      );
    });
  });
});
