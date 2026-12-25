import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChoiceRenderer } from '@/components/drill';
import { AiBridgeBar, SdtfSplitStudio } from '@/components/studio';
import { BidiText, detectDir, splitLtrBidi } from '@/components/primitives';
import {
  AR_DICTIONARY_MODULES,
  DICTIONARY_MODULE_NAMES,
  EN_DICTIONARY_MODULES,
  arDict,
  enDict,
} from '@/engine/i18n/dictionaries';
import {
  formatSdtfDiagnostic,
  getDictionaryKeys,
  isRtlLocale,
  translate,
  useI18nStore,
  type TranslationKey,
} from '@/engine/i18n';
import { bridgeClient } from '@/engine/platform/bridgeClient';
import { parseSdtf } from '@/engine/sdtf';
import { useCatalogStore, useUIStore, type DrillSessionState } from '@/stores';
import type { PyWebViewBridgeApi, Question } from '@/types';
import { HelpView } from '@/views/help/HelpView';
import { SessionFeedbackPanel } from '@/views/session/SessionFeedbackPanel';
import { SessionSummaryPanel } from '@/views/session/SessionSummaryPanel';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const FRONTEND_SRC = path.resolve(REPO_ROOT, 'frontend/src');

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function walkDirs(dir: string, out: string[] = []): string[] {
  out.push(dir);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      walkDirs(path.join(dir, entry.name), out);
    }
  }
  return out;
}

function flattenDictionary(
  node: Record<string, unknown>,
  prefix = ''
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(node)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') {
      result[fullKey] = v;
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(result, flattenDictionary(v as Record<string, unknown>, fullKey));
    }
  }
  return result;
}

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

afterEach(() => {
  cleanup();
  bridgeClient.setTransport(null);
  useI18nStore.getState().setLocale('ar', false);
  useCatalogStore.setState({ preferences: {} });
});

describe('i18n Dictionary Parity & Runtime Engine (lan/ar/*.json <-> lan/en/*.json)', () => {
  it('loads every modular JSON file from lan/ar and lan/en with matching filenames and per-file parity', () => {
    const arDir = path.resolve(REPO_ROOT, 'lan/ar');
    const enDir = path.resolve(REPO_ROOT, 'lan/en');

    const readJsonBasenames = (dir: string): string[] =>
      fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
        .map((entry) => entry.name.replace(/\.json$/, ''))
        .sort();

    const arFiles = readJsonBasenames(arDir);
    const enFiles = readJsonBasenames(enDir);
    const registeredModules = [...DICTIONARY_MODULE_NAMES].sort();

    expect(arFiles.length).toBeGreaterThan(1);
    expect(enFiles).toEqual(arFiles);
    expect(registeredModules).toEqual(arFiles);

    for (const moduleName of DICTIONARY_MODULE_NAMES) {
      const arModFlat = flattenDictionary(
        AR_DICTIONARY_MODULES[moduleName] as unknown as Record<string, unknown>
      );
      const enModFlat = flattenDictionary(
        EN_DICTIONARY_MODULES[moduleName] as unknown as Record<string, unknown>
      );
      expect(
        Object.keys(enModFlat).sort(),
        `Key parity mismatch inside ${moduleName}.json`
      ).toEqual(Object.keys(arModFlat).sort());
    }
  });

  it('enforces 100% key parity, placeholder parity, and non-empty strings between ar and en dictionaries', () => {
    const arFlat = flattenDictionary(arDict as unknown as Record<string, unknown>);
    const enFlat = flattenDictionary(enDict as unknown as Record<string, unknown>);

    const arKeys = Object.keys(arFlat).sort();
    const enKeys = Object.keys(enFlat).sort();

    expect(arKeys.length).toBeGreaterThan(200);
    expect(enKeys).toEqual(arKeys);
    expect(getDictionaryKeys('ar')).toEqual(getDictionaryKeys('en'));

    for (const key of arKeys) {
      const arVal = arFlat[key]!;
      const enVal = enFlat[key]!;
      expect(arVal.trim().length, `Empty ar value for ${key}`).toBeGreaterThan(0);
      expect(enVal.trim().length, `Empty en value for ${key}`).toBeGreaterThan(0);
      expect(
        extractPlaceholders(enVal),
        `Placeholder mismatch for key "${key}"`
      ).toEqual(extractPlaceholders(arVal));
    }
  });

  it('interpolates parameters and switches ar (rtl) <-> en (ltr) with preference persistence', async () => {
    const setPreferenceSpy = vi.fn(async (key: string, value: unknown) => ({
      ok: true as const,
      data: { key, value },
      error: null,
    }));

    bridgeClient.setTransport({
      set_preference: setPreferenceSpy,
    } as unknown as PyWebViewBridgeApi);

    expect(translate('ar', 'common.questionsCount', { count: 42 })).toBe('42 سؤال');
    expect(translate('en', 'common.questionsCount', { count: 42 })).toBe('42 questions');

    useI18nStore.getState().setLocale('en', true);
    expect(useI18nStore.getState().locale).toBe('en');
    expect(isRtlLocale(useI18nStore.getState().locale)).toBe(false);
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');

    await waitFor(() => {
      expect(setPreferenceSpy).toHaveBeenCalledWith('ui_locale', 'en');
    });

    useI18nStore.getState().toggleLocale();
    expect(useI18nStore.getState().locale).toBe('ar');
    expect(isRtlLocale(useI18nStore.getState().locale)).toBe(true);
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('formats pure SDTF engine diagnostics cleanly in both Arabic and English', () => {
    const parsed = parseSdtf('A: Option without a prompt\n*B: Second option');
    expect(parsed.valid).toBe(false);
    const diag = parsed.errors.find((e) => e.code === 'MISSING_PROMPT');
    expect(diag).toBeDefined();
    expect(diag?.messageKey).toBe('sdtf.diag.MISSING_PROMPT');

    const arMsg = formatSdtfDiagnostic(diag!, (key, params) =>
      translate('ar', key as TranslationKey, params)
    );
    const enMsg = formatSdtfDiagnostic(diag!, (key, params) =>
      translate('en', key as TranslationKey, params)
    );

    expect(arMsg).toContain('السؤال');
    expect(enMsg).toContain('prompt');
  });

  it('preserves mixed Arabic/English logical order in BidiText based on starting language direction', () => {
    const { container, rerender } = render(<BidiText>{'خدنا الtest دا قبل كدا؟'}</BidiText>);
    const rtlSpan = container.querySelector('span');
    expect(rtlSpan).toHaveAttribute('dir', 'rtl');
    const ltrBdi = rtlSpan?.querySelector('bdi');
    expect(ltrBdi).toHaveAttribute('dir', 'ltr');
    expect(ltrBdi?.textContent).toBe('test');

    rerender(<BidiText>{'Biba = Integrity: ممنوع تدفق المعلومات'}</BidiText>);
    const ltrSpan = container.querySelector('span');
    expect(ltrSpan).toHaveAttribute('dir', 'ltr');
    const rtlBdi = ltrSpan?.querySelector('bdi');
    expect(rtlBdi).toHaveAttribute('dir', 'rtl');
    expect(rtlBdi?.textContent).toBe('ممنوع تدفق المعلومات');
  });

  it('keeps Arabic prose starting with an English technical term in RTL and never captures leading Arabic commas in splitLtrBidi', () => {
    const mixedExplanation = 'Cybersecurity جزء (Subset) من InfoSec، مش العكس.';
    expect(detectDir(mixedExplanation, 'rtl')).toBe('rtl');
    expect(detectDir('What is Confidentiality (السرية)?', 'rtl')).toBe('ltr');
    expect(detectDir('True (صح)', 'rtl')).toBe('ltr');

    const { container } = render(<BidiText as="p">{mixedExplanation}</BidiText>);
    const p = container.querySelector('p');
    expect(p).toHaveAttribute('dir', 'rtl');
    const isolatedTerms = Array.from(p?.querySelectorAll('bdi') ?? []).map((el) => ({
      dir: el.getAttribute('dir'),
      text: el.textContent,
    }));
    expect(isolatedTerms).toEqual([
      { dir: 'ltr', text: 'Cybersecurity' },
      { dir: 'ltr', text: 'Subset' },
      { dir: 'ltr', text: 'InfoSec' },
    ]);

    const ltrSegments = splitLtrBidi('InfoSec، مش العكس.');
    const rtlSegment = ltrSegments.find((seg) => seg.rtl);
    expect(rtlSegment?.value).toBe('مش العكس');
  });

  it('aligns numbering, option letter badges, and mixed Arabic explanations cleanly in SessionSummaryPanel and ChoiceRenderer', () => {
    const drillState: DrillSessionState = {
      queue: [],
      done: 2,
      total: 2,
      firstAttempts: 2,
      firstCorrect: 0,
      missedIds: ['q1', 'q2', 'q3'],
      answered: false,
      unsure: false,
      lastFeedback: null,
      startedAtMs: Date.now() - 60_000,
    };

    const baseQuestionFields = {
      subject_id: 'infosec',
      chapter_id: 'ch1',
      topic_id: 't1',
      hint: '',
      source: 'sdtf',
      ref: '',
      tags: [] as string[],
      content_hash: 'ch',
      answer_hash: 'ah',
      is_starred: false,
      is_flagged: false,
      status: 'active' as const,
      archived_at: null,
      trashed_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      progress: null,
    };

    const missedQuestions: Question[] = [
      {
        ...baseQuestionFields,
        id: 'q1',
        qtype: 'mcq',
        prompt: 'What is the structural relationship between Cybersecurity and InfoSec?',
        payload: {
          options: ['Opt A', 'Opt B', 'Opt C', 'Cybersecurity is a subset of broader InfoSec'],
          answer: 3,
          option_feedback: {
            D: 'Cybersecurity جزء (Subset) من InfoSec، مش العكس.',
          },
        },
        explanation: 'Cybersecurity جزء (Subset) من InfoSec، مش العكس.',
        sort_order: 1,
      },
      {
        ...baseQuestionFields,
        id: 'q2',
        qtype: 'multi',
        prompt: 'Select all core CIA triad properties:',
        payload: {
          options: ['Confidentiality', 'Latency', 'Integrity'],
          answers: [0, 2],
          option_feedback: {},
        },
        explanation: '',
        sort_order: 2,
      },
      {
        ...baseQuestionFields,
        id: 'q3',
        qtype: 'mcq',
        prompt: 'ما هو الهدف الأساسي من أمن المعلومات؟',
        payload: {
          options: ['أ', 'ب', 'ج', 'حماية البيانات والأنظمة'],
          answer: 3,
          option_feedback: {},
        },
        explanation: 'الهدف الأساسي هو حماية السرية والنزاهة والتوافر.',
        sort_order: 3,
      },
    ];

    const { container } = render(
      <SessionSummaryPanel
        sessionTitle="الأساسيات: Data و Lifecycle و InfoSec"
        drillState={drillState}
        missedQuestions={missedQuestions}
        onRetryMissed={vi.fn()}
        onFinishAndLeave={vi.fn()}
      />
    );

    const cards = container.querySelectorAll('article');
    expect(cards).toHaveLength(3);

    // Card 1: English prompt -> header (#1) & answer box ([D]) are LTR, Arabic explanation starting with English term is RTL
    const card1Header = cards[0]!.firstElementChild;
    expect(card1Header).toHaveAttribute('dir', 'ltr');
    const card1AnswerText = screen.getByText('Cybersecurity is a subset of broader InfoSec');
    const card1AnswerBox = card1AnswerText.closest('div[dir]');
    expect(card1AnswerBox).toHaveAttribute('dir', 'ltr');
    const card1ExplainBox = cards[0]!.querySelector('p[dir="rtl"]')?.closest('div[dir]');
    expect(card1ExplainBox).toHaveAttribute('dir', 'rtl');

    // Card 2: Multi-select renders both A and C inside LTR answer container
    expect(screen.getByText('Confidentiality').closest('div[dir]')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('Integrity').closest('div[dir]')).toHaveAttribute('dir', 'ltr');

    // Card 3: Arabic prompt -> header (#3) & answer box ([D]) are RTL
    expect(cards[2]!.firstElementChild).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('حماية البيانات والأنظمة').closest('div[dir]')).toHaveAttribute(
      'dir',
      'rtl'
    );

    // ChoiceRenderer: English question keeps d: marker LTR while mixed Arabic feedback renders RTL
    cleanup();
    render(
      <div dir="ltr">
        <ChoiceRenderer
          question={missedQuestions[0]!}
          mode="drill"
          locked
          submittedResponse={{ kind: 'mcq', selectedIndex: 3 }}
          multiDraft={[]}
          onMultiDraftChange={vi.fn()}
          revealOtherFeedback={false}
          onToggleRevealOther={vi.fn()}
          onSubmit={vi.fn()}
        />
      </div>
    );
    const feedbackCallout = screen.getByTestId('option-feedback-d');
    expect(feedbackCallout.querySelector('span[dir="ltr"]')?.textContent).toBe('d:');
    expect(feedbackCallout.querySelector('span[dir="rtl"]')).not.toBeNull();
    expect(feedbackCallout.className).toContain('sd-anim-option-fb-correct');

    // SessionFeedbackPanel places Ref inline on the verdict row when no explanation body sits below
    cleanup();
    render(
      <SessionFeedbackPanel
        question={{ ...missedQuestions[0]!, explanation: '', ref: 'Lecture 02 - Slide 10' }}
        feedback={{
          questionId: 'q1',
          isCorrect: true,
          isGuessed: false,
          wasRetry: false,
          canOverride: false,
          response: { kind: 'mcq', selectedIndex: 3 },
        }}
        onOverrideShortAnswer={vi.fn()}
      />
    );
    expect(screen.getByTestId('feedback-ref-inline')).toHaveTextContent('Ref: Lecture 02 - Slide 10');
  });

  it('hides answers and option feedback by default in SdtfSplitStudio preview with icons on reveal and sync-scroll buttons', () => {
    const sampleSdtf = [
      'Which OSI layer routes packets?',
      'A: Data Link Layer',
      'a: Layer 2 uses MAC addresses.',
      '*B: Network Layer',
      'b: Layer 3 routes IP packets.',
      'Explain: Network layer handles logical addressing.',
    ].join('\n');

    const { container } = render(<SdtfSplitStudio value={sampleSdtf} onChange={vi.fn()} />);

    const revealBtn = screen.getByRole('button', { name: /إظهار الإجابات والردود/ });
    expect(revealBtn).toHaveAttribute('aria-pressed', 'false');
    expect(revealBtn.querySelector('svg')).not.toBeNull();

    const syncBtn = screen.getByRole('button', { name: /تمرير متزامن/ });
    expect(syncBtn).toHaveAttribute('aria-pressed', 'true');
    expect(syncBtn).not.toHaveAttribute('title');
    expect(syncBtn.querySelector('svg')).not.toBeNull();

    const previewCard = container.querySelector('article')!;
    expect(previewCard).not.toBeNull();

    // Answers & feedback must be hidden by default inside the preview card
    expect(within(previewCard).queryByText(/Layer 3 routes IP packets\./)).not.toBeInTheDocument();
    expect(
      within(previewCard).queryByText(/Network layer handles logical addressing\./)
    ).not.toBeInTheDocument();

    // Toggling reveal shows all answers, option feedback, and explanation in the preview card
    fireEvent.click(revealBtn);
    expect(revealBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(previewCard).getByText(/Layer 3 routes IP packets\./)).toBeInTheDocument();
    expect(
      within(previewCard).getByText(/Network layer handles logical addressing\./)
    ).toBeInTheDocument();
  });

  it('renders large animated emblem, We Light the Way motto, AI.md copy CTA, fast course path, and plain Hmody Code + Releases links without hover titles in HelpView', async () => {
    const getAppHelpDocSpy = vi.fn(async () => ({
      ok: true as const,
      data: { path: 'AI.md', content: '# StudyDrill — Application Map' },
      error: null,
    }));
    const clipboardSpy = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText: clipboardSpy } });
    bridgeClient.setTransport({
      get_app_help_doc: getAppHelpDocSpy,
    } as unknown as PyWebViewBridgeApi);

    useUIStore.setState({ heraldicThemeEnabled: false });
    const { container } = render(<HelpView />);

    expect(screen.getByText(/أسرع طريقة لإضافة مادة وفصول بالـ AI/)).toBeInTheDocument();

    const copyGuideBtn = screen.getByRole('button', { name: /انسخ الدليل للـ AI المفضل/ });
    expect(copyGuideBtn.textContent).not.toContain('AI.md');
    fireEvent.click(copyGuideBtn);
    await waitFor(() => {
      expect(getAppHelpDocSpy).toHaveBeenCalledTimes(1);
      expect(clipboardSpy).toHaveBeenCalledWith('# StudyDrill — Application Map');
    });

    // Classic emblem, motto, and credits sit cleanly above the unlit coastal lighthouse
    const emblem = container.querySelector('svg.sd-emblem--flame');
    expect(emblem).not.toBeNull();
    expect(emblem).toHaveAttribute('height', '116');
    expect(emblem?.querySelector('.sd-emblem-embers')).not.toBeNull();
    expect(screen.getByText(/We Light the Way/)).toBeInTheDocument();

    const creatorLink = screen.getByRole('link', { name: /Hmody Code/i });
    expect(creatorLink).toHaveAttribute('href', 'https://hmody.pages.dev/');
    expect(creatorLink).toHaveAttribute('target', '_blank');
    expect(creatorLink).not.toHaveAttribute('title');

    const versionLink = screen.getByRole('link', { name: /v3\.1\.0/i });
    expect(versionLink).toHaveAttribute(
      'href',
      'https://github.com/HmodyCode999/StudyDrill/releases'
    );
    expect(versionLink).toHaveAttribute('target', '_blank');
    expect(versionLink).not.toHaveAttribute('title');

    const castleWrap = screen.getByTestId('citadel-flame-castle');
    const bannerWrap = screen.getByTestId('citadel-dragon-banner');
    const redKeepWrap = screen.getByTestId('citadel-red-keep');
    const castleSvg = castleWrap.querySelector('svg[data-flame]');
    expect(castleSvg).toHaveAttribute('data-flame', 'off');
    // Unlit beacon tower must genuinely hide all 3 flame layers & glow (no double-flame regression)
    const castleFlamePaths = Array.from(
      castleSvg?.querySelectorAll('[data-castle-flame-group="true"] path') ?? []
    ) as SVGPathElement[];
    expect(castleFlamePaths).toHaveLength(3);
    for (const flamePath of castleFlamePaths) {
      expect(flamePath.style.opacity).toBe('0');
    }
    const castleGlow = castleSvg?.querySelector('ellipse[rx="118"]') as SVGEllipseElement | null;
    expect(castleGlow?.style.opacity).toBe('0');
    expect(redKeepWrap.querySelector('svg[data-burning]')).toHaveAttribute('data-burning', 'false');
    expect(bannerWrap).toHaveAttribute('data-raised', 'false');
    expect(screen.queryByTestId('citadel-golden-dragon')).toBeNull();

    const emblemZone = screen.getByTestId('emblem-flame-dropzone');
    vi.spyOn(emblemZone, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 100,
      right: 220,
      bottom: 240,
      width: 120,
      height: 140,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });
    vi.spyOn(castleWrap, 'getBoundingClientRect').mockReturnValue({
      left: 400,
      top: 320,
      right: 580,
      bottom: 520,
      width: 180,
      height: 200,
      x: 400,
      y: 320,
      toJSON: () => ({}),
    });

    // Dropping flame anywhere outside the lighthouse does nothing (no dashed target ring hints)
    fireEvent.pointerDown(screen.getByTestId('emblem-flame-handle'), {
      button: 0,
      pointerType: 'mouse',
      clientX: 160,
      clientY: 120,
    });
    expect(screen.getByTestId('dragged-flame-orb')).toBeInTheDocument();
    expect(container.querySelector('.sd-flame-drop-ring')).toBeNull();
    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 15, clientY: 15 }));
    expect(useUIStore.getState().heraldicThemeEnabled).toBe(false);

    // Drag flame from StudyDrill emblem onto the unlit lighthouse brazier -> ignites Easter egg
    fireEvent.pointerDown(screen.getByTestId('emblem-flame-handle'), {
      button: 0,
      pointerType: 'mouse',
      clientX: 160,
      clientY: 120,
    });
    fireEvent(
      window,
      new MouseEvent('pointermove', { bubbles: true, clientX: 490, clientY: 380 })
    );
    fireEvent(
      window,
      new MouseEvent('pointerup', { bubbles: true, clientX: 490, clientY: 380 })
    );

    expect(useUIStore.getState().heraldicThemeEnabled).toBe(true);
    expect(bannerWrap).toHaveAttribute('data-raised', 'true');
    expect(castleWrap.querySelector('svg[data-flame]')).toHaveAttribute('data-flame', 'high');
    // Beacon grab handle sits above FlameCastle (z-30) so dragging the fire back is never occluded
    const beaconHandle = screen.getByTestId('beacon-flame-handle');
    expect(beaconHandle.className).toContain('z-30');
    expect(
      await screen.findByTestId('citadel-golden-dragon', {}, { timeout: 2200 })
    ).toBeInTheDocument();

    // Drag flame BACK from the lit lighthouse to the StudyDrill emblem -> extinguishes & dragon flies off
    fireEvent.pointerDown(beaconHandle, {
      button: 0,
      pointerType: 'mouse',
      clientX: 490,
      clientY: 360,
    });
    fireEvent(
      window,
      new MouseEvent('pointermove', { bubbles: true, clientX: 160, clientY: 140 })
    );
    fireEvent(
      window,
      new MouseEvent('pointerup', { bubbles: true, clientX: 160, clientY: 140 })
    );

    expect(useUIStore.getState().heraldicThemeEnabled).toBe(false);
    expect(bannerWrap).toHaveAttribute('data-raised', 'false');
    expect(castleWrap.querySelector('svg[data-flame]')).toHaveAttribute('data-flame', 'off');
    expect(redKeepWrap.querySelector('svg[data-burning]')).toHaveAttribute('data-burning', 'false');
    expect(screen.getByTestId('citadel-golden-dragon')).toHaveAttribute('data-phase', 'exiting');
  }, 10_000);
});

describe('Strict UI <-> Engine Architectural Boundaries & Directory Hygiene', () => {
  it('contains zero hardcoded Arabic characters in frontend/src/**/*.{ts,tsx}', () => {
    const sourceFiles = walkFiles(FRONTEND_SRC).filter((file) =>
      /\.(ts|tsx)$/.test(file)
    );
    const offenders: string[] = [];
    const arabicRegex = /[\u0600-\u06FF]/;

    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      if (arabicRegex.test(content)) {
        offenders.push(path.relative(REPO_ROOT, file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it('forbids direct bridgeClient or nativeFileIO imports inside components/ and views/', () => {
    const uiDirs = [
      path.join(FRONTEND_SRC, 'components'),
      path.join(FRONTEND_SRC, 'views'),
    ];
    const violations: string[] = [];

    for (const dir of uiDirs) {
      for (const file of walkFiles(dir).filter((f) => /\.(ts|tsx)$/.test(f))) {
        const content = fs.readFileSync(file, 'utf-8');
        if (
          /from\s+['"][^'"]*(bridgeClient|nativeFileIO)['"]/.test(content) ||
          /from\s+['"]@\/lib\//.test(content)
        ) {
          violations.push(path.relative(REPO_ROOT, file));
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('keeps CatalogStore and SessionStore strictly decoupled from useUIStore', () => {
    const catalogStoreSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'stores/useCatalogStore.ts'),
      'utf-8'
    );
    const sessionStoreSrc = fs.readFileSync(
      path.join(FRONTEND_SRC, 'stores/useSessionStore.ts'),
      'utf-8'
    );

    expect(catalogStoreSrc).not.toMatch(/useUIStore/);
    expect(sessionStoreSrc).not.toMatch(/useUIStore/);
  });

  it('maintains domain-cohesive folders with fewer than 10 direct files in any directory', () => {
    const overcrowded: Array<{ dir: string; count: number }> = [];
    for (const dir of walkDirs(FRONTEND_SRC)) {
      const directFiles = fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isFile());
      if (directFiles.length >= 10) {
        overcrowded.push({
          dir: path.relative(REPO_ROOT, dir),
          count: directFiles.length,
        });
      }
    }
    expect(overcrowded).toEqual([]);
  });
});

describe('AiBridgeBar Language Parameterization & Persistence', () => {
  it('passes exam_language and explanation_language to build_ai_prompt and persists changes', async () => {
    const setPreferenceSpy = vi.fn(async (key: string, value: unknown) => ({
      ok: true as const,
      data: { key, value },
      error: null,
    }));
    const buildPromptSpy = vi.fn(
      async (
        _mode?: string,
        _sub?: string | null,
        _ch?: string | null,
        _topic?: string | null,
        options?: Record<string, unknown> | null
      ) => ({
        ok: true as const,
        data: {
          mode: 'add_content' as const,
          prompt_text: `Exam / Question Language: ${options?.exam_language}\nExplanation / Simplification Language: ${options?.explanation_language}`,
          context_summary: {
            mode: 'add_content' as const,
            subject_id: 'infosec',
            chapter_id: 'ch1',
            topic_id: null,
            existing_topics_count: 2,
            style_samples_count: 3,
            exam_language: String(options?.exam_language ?? 'English'),
            explanation_language: String(options?.explanation_language ?? 'Arabic'),
            estimated_tokens: 180,
          },
        },
        error: null,
      })
    );

    bridgeClient.setTransport({
      set_preference: setPreferenceSpy,
      build_ai_prompt: buildPromptSpy,
    } as unknown as PyWebViewBridgeApi);

    Object.assign(navigator, {
      clipboard: { writeText: vi.fn(async () => undefined) },
    });

    render(
      <AiBridgeBar
        mode="add_content"
        subjectId="infosec"
        chapterId="ch1"
        contextLabel="Chapter 1"
      />
    );

    // Compact bar keeps studio header clean (no bulky descriptive banner)
    expect(
      screen.queryByText(/أرفق ملف المحاضرة أو السلايدات مع البرومبت/)
    ).not.toBeInTheDocument();

    // Open streamlined customization dialog
    fireEvent.click(screen.getByRole('button', { name: /خيارات ومعاينة البرومبت/ }));

    // Bottom preview box, copy guide button, style samples, and full spec checkbox are removed
    expect(screen.queryByRole('button', { name: /تحديث المعاينة/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /نسخ دليل الصيغة/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/عدد الأمثلة من أسئلتك/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/تضمين قواعد صيغة SDTF كاملة/)).not.toBeInTheDocument();

    const examSelect = await screen.findByLabelText(/لغة الأسئلة والاختيارات/);
    const explainSelect = screen.getByLabelText(/لغة الشرح والتبسيط/);

    expect(examSelect.textContent).toContain('English');
    expect(explainSelect.textContent).toContain('Arabic');

    fireEvent.click(examSelect);
    fireEvent.click(await screen.findByRole('option', { name: /French/ }));

    fireEvent.click(explainSelect);
    fireEvent.click(await screen.findByRole('option', { name: /English/ }));

    await waitFor(() => {
      expect(setPreferenceSpy).toHaveBeenCalledWith('ai_exam_language', 'French');
      expect(setPreferenceSpy).toHaveBeenCalledWith('ai_explanation_language', 'English');
    });

    // Switch to per-type count distribution and copy prompt
    fireEvent.click(screen.getByRole('radio', { name: /عدد لكل نوع/ }));
    fireEvent.click(screen.getByRole('button', { name: /نسخ البرومبت وإغلاق/ }));

    await waitFor(() => {
      expect(buildPromptSpy).toHaveBeenCalledWith(
        'add_content',
        'infosec',
        'ch1',
        null,
        expect.objectContaining({
          exam_language: 'French',
          explanation_language: 'English',
          question_distribution: expect.objectContaining({
            mode: 'per_type',
          }),
        })
      );
    });
  });
});
