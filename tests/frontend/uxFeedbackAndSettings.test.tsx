import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrandLoaderOverlay, getStreakTier, StudyDrillEmblem, StudyDrillFlame } from '@/components/brand';
import { BootSplash } from '@/components/layout';
import { BrandMark } from '@/components/primitives';
import {
  configureSoundEngine,
  isStreakMilestone,
  playBeaconExtinguishSound,
  playBeaconIgniteSound,
  playCorrectSound,
  playDragonFireBreathSound,
  playDragonRoarSound,
  playSessionCompleteSound,
  playStreakBreakSound,
  playStreakMilestoneSound,
  playWrongSound,
} from '@/engine/audio';
import { useUIStore, type DrillSessionState } from '@/stores';
import type { Question } from '@/types';
import { ChapterDrillTab } from '@/views/chapter/ChapterDrillTab';
import { ProgressDetailsDialog } from '@/views/library/ProgressDetailsDialog';
import { SessionQuestionCard } from '@/views/session/SessionQuestionCard';
import { SessionSummaryPanel } from '@/views/session/SessionSummaryPanel';
import { SettingsView } from '@/views/settings';

function installMockAudioContext() {
  const startSpy = vi.fn();
  const stopSpy = vi.fn();
  const bufferStartSpy = vi.fn();

  class MockAudioContext {
    state: AudioContextState = 'running';
    currentTime = 0;
    sampleRate = 44100;
    destination = {} as AudioDestinationNode;

    resume = vi.fn(async () => undefined);

    createBuffer(_channels: number, length: number) {
      return {
        getChannelData: () => new Float32Array(length),
      };
    }

    createBufferSource() {
      return {
        buffer: null,
        connect: vi.fn(),
        start: bufferStartSpy,
        stop: stopSpy,
      };
    }

    createOscillator() {
      return {
        type: 'sine' as OscillatorType,
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        start: startSpy,
        stop: stopSpy,
      };
    }

    createGain() {
      return {
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
    }

    createBiquadFilter() {
      return {
        type: 'lowpass' as BiquadFilterType,
        Q: {
          setValueAtTime: vi.fn(),
        },
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
    }
  }

  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    writable: true,
    value: MockAudioContext,
  });

  return { startSpy, stopSpy, bufferStartSpy };
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  configureSoundEngine({ enabled: true, volume: 0.7 });
  useUIStore.setState({
    theme: 'dark',
    soundEnabled: true,
    soundVolume: 0.7,
    visualEffectsEnabled: true,
    heraldicThemeEnabled: false,
    splashReplayNonce: 0,
    showKeyboardHints: false,
    route: { view: 'library', subjectId: null, chapterId: null, topicId: null },
  });
});

describe('Brand Emblem, Living Flame BootSplash & Loader', () => {
  it('renders canonical PNG BrandMark and 3-layer living-flame SVG StudyDrillEmblem', () => {
    const { container } = render(
      <div>
        <BrandMark size={32} />
        <StudyDrillEmblem height={160} mode="splash" showEmbers />
      </div>
    );

    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe('/brand/studydrill-logo.png');

    expect(container.querySelector('.sd-emblem-flame-outer')).not.toBeNull();
    expect(container.querySelector('.sd-emblem-flame-middle')).not.toBeNull();
    expect(container.querySelector('.sd-emblem-flame-core')).not.toBeNull();
    expect(container.querySelectorAll('.sd-ember').length).toBe(10);
  });

  it('renders BootSplash in classic mode by default, heraldic dragon crest when unlocked, skip handler, and BrandLoaderOverlay', () => {
    const onSkip = vi.fn();
    const { container, rerender } = render(
      <>
        <BootSplash stage="ready" durationMs={1800} onSkip={onSkip} />
        <BrandLoaderOverlay visible label="جاري التجهيز..." />
      </>
    );

    expect(container.querySelector('.sd-splash--heraldic')).toBeNull();
    expect(container.querySelector('.sd-splash-beam')).not.toBeNull();
    expect(screen.queryByTestId('boot-splash-motto')).toBeNull();
    expect(container.querySelector('.sd-loader-rail')).not.toBeNull();
    expect(container.querySelector('.sd-emblem-dragon-crest')).toBeNull();
    expect(screen.queryByTestId('boot-splash-dragon')).toBeNull();
    expect(screen.queryByTestId('loader-dragon-banner')).toBeNull();

    act(() => {
      useUIStore.setState({ heraldicThemeEnabled: true });
    });
    rerender(
      <>
        <BootSplash stage="ready" durationMs={1800} onSkip={onSkip} />
        <BrandLoaderOverlay visible label="جاري التجهيز..." />
      </>
    );
    expect(container.querySelector('.sd-splash--heraldic')).not.toBeNull();
    expect(container.querySelector('.sd-splash-beam')).toBeNull();
    expect(screen.getByTestId('boot-splash-motto')).toHaveTextContent('We Light the Way');
    expect(container.querySelector('.sd-loader-rail')).toBeNull();
    expect(container.querySelector('.sd-splash--heraldic')?.getAttribute('data-splash-awakened')).toBe('false');
    expect(container.querySelector('.sd-emblem-dragon-crest')).not.toBeNull();
    expect(screen.getByTestId('boot-splash-dragon')).toBeInTheDocument();
    expect(screen.getByTestId('loader-dragon-banner')).toBeInTheDocument();
    expect(screen.getByTestId('loader-stone-rock')).toBeInTheDocument();

    const splashTitle = screen.getByText('StudyDrill');
    fireEvent.click(splashTitle);
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(screen.getByText('جاري التجهيز...')).toBeInTheDocument();
  });

  it('renders StudyDrillFlame with native viewBox-centered SVG transforms across all 5 tiers', () => {
    const { container } = render(
      <div>
        <StudyDrillFlame tier={0} height={24} />
        <StudyDrillFlame tier={2} height={24} showEmbers />
        <StudyDrillFlame tier={4} height={32} showEmbers />
      </div>
    );

    const scaleGroups = container.querySelectorAll('.sd-flame-scale');
    expect(scaleGroups.length).toBe(3);
    expect(scaleGroups[0]?.getAttribute('transform')).toContain('translate(508 328)');
    expect(scaleGroups[2]?.getAttribute('transform')).toContain('scale(1.16 1.3)');
    expect(container.querySelectorAll('.sd-flame-ember').length).toBe(5 + 12);
  });
});

describe('Procedural Web Audio Sound Engine', () => {
  it('synthesizes cues and multi-layered fire noise buffers when enabled and stays silent when muted', () => {
    const { startSpy, bufferStartSpy } = installMockAudioContext();

    expect(isStreakMilestone(2)).toBe(false);
    expect(isStreakMilestone(3)).toBe(false);
    expect(isStreakMilestone(5)).toBe(true);
    expect(isStreakMilestone(10)).toBe(true);
    expect(isStreakMilestone(15)).toBe(true);
    expect(isStreakMilestone(20)).toBe(true);

    expect(getStreakTier(4)).toBe(0);
    expect(getStreakTier(5)).toBe(1);
    expect(getStreakTier(10)).toBe(2);
    expect(getStreakTier(15)).toBe(3);
    expect(getStreakTier(20)).toBe(4);

    configureSoundEngine({ enabled: true, volume: 0.7 });
    expect(playCorrectSound(2)).toBe(true);
    expect(playWrongSound()).toBe(true);
    expect(playStreakMilestoneSound(5)).toBe(true);
    expect(playStreakMilestoneSound(10)).toBe(true);
    expect(playStreakMilestoneSound(15)).toBe(true);
    expect(playStreakMilestoneSound(20)).toBe(true);
    expect(playStreakBreakSound(4)).toBe(true);
    expect(playStreakBreakSound(10)).toBe(true);
    expect(playSessionCompleteSound(90)).toBe(true);
    expect(playSessionCompleteSound(65)).toBe(true);
    expect(playSessionCompleteSound(30)).toBe(true);
    expect(playBeaconIgniteSound()).toBe(true);
    expect(playDragonRoarSound()).toBe(true);
    expect(playDragonFireBreathSound()).toBe(true);

    // Beacon extinguish must be pure organic foley (audio buffers only, zero oscillator beeps)
    const oscBeforeExtinguish = startSpy.mock.calls.length;
    const bufBeforeExtinguish = bufferStartSpy.mock.calls.length;
    expect(playBeaconExtinguishSound()).toBe(true);
    expect(startSpy.mock.calls.length).toBe(oscBeforeExtinguish);
    expect(bufferStartSpy.mock.calls.length).toBeGreaterThanOrEqual(bufBeforeExtinguish + 3);

    expect(startSpy.mock.calls.length).toBeGreaterThanOrEqual(30);
    // Multi-layer fire & foley buffers across answers, streak milestones, beacon & dragon cues
    expect(bufferStartSpy.mock.calls.length).toBeGreaterThanOrEqual(24);

    startSpy.mockClear();
    bufferStartSpy.mockClear();
    configureSoundEngine({ enabled: false });
    expect(playCorrectSound(1)).toBe(false);
    expect(playWrongSound()).toBe(false);
    expect(playStreakMilestoneSound(5)).toBe(false);
    expect(playStreakBreakSound(6)).toBe(false);
    expect(playBeaconIgniteSound()).toBe(false);
    expect(playDragonRoarSound()).toBe(false);
    expect(playDragonFireBreathSound()).toBe(false);
    expect(playBeaconExtinguishSound()).toBe(false);
    expect(startSpy).not.toHaveBeenCalled();
    expect(bufferStartSpy).not.toHaveBeenCalled();
  });
});

describe('Session Score, Streak HUD & Friendly SettingsView', () => {
  it('displays prominent score pill, living streak badge, milestone banner, and quick mute toggle in SessionQuestionCard', () => {
    const question: Question = {
      id: 'q-multi-1',
      subject_id: 'bigdata',
      chapter_id: 'bd1',
      topic_id: null,
      qtype: 'multi',
      prompt: 'Select ALL examples of unstructured data.',
      payload: {
        options: ['Videos', 'A relational table', 'Text files', 'Images'],
        answers: [0, 2, 3],
        option_feedback: {},
      },
      explanation: 'Videos, text, and images are unstructured.',
      hint: '',
      ref: '',
      source: 'manual',
      tags: [],
      content_hash: 'h1',
      answer_hash: 'ah1',
      is_starred: false,
      is_flagged: false,
      sort_order: 0,
      status: 'active',
      archived_at: null,
      trashed_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    const drillState: DrillSessionState = {
      queue: [{ id: 'q-next', retry: false }],
      total: 16,
      done: 3,
      firstAttempts: 3,
      firstCorrect: 3,
      missedIds: [],
      answered: true,
      unsure: false,
      lastFeedback: {
        questionId: 'q-multi-1',
        isCorrect: true,
        isGuessed: false,
        wasRetry: false,
        canOverride: false,
        response: { kind: 'multi', selectedIndices: [0, 2, 3] },
      },
      startedAtMs: Date.now() - 10_000,
    };

    render(
      <SessionQuestionCard
        drillState={drillState}
        currentQuestion={question}
        currentTopic={null}
        isCurrentRetry={false}
        sessionStreak={10}
        pulseCounter={10}
        answerOutcome={{ nonce: 10, isCorrect: true, streak: 10, isMilestone: true }}
        exitArmed={false}
        hintRevealed={false}
        editOpen={false}
        primerOpen={false}
        onExitClick={vi.fn()}
        onOpenPrimer={vi.fn()}
        onPrimerOpenChange={vi.fn()}
        onToggleStar={vi.fn()}
        onToggleFlag={vi.fn()}
        onOpenEdit={vi.fn()}
        onToggleHint={vi.fn()}
        onToggleUnsure={vi.fn()}
        onSubmitResponse={vi.fn()}
        onOverrideShortAnswer={vi.fn()}
        onAdvance={vi.fn()}
      />
    );

    expect(screen.getByTestId('session-score-pill')).toHaveTextContent('3 صح');
    expect(screen.getByTestId('session-streak-badge')).toHaveTextContent('10 متتالية');
    expect(screen.getByTestId('session-streak-badge')).toHaveAttribute('data-tier', '2');
    expect(screen.queryByTestId('streak-milestone-banner')).not.toBeInTheDocument();
    expect(screen.getByTestId('streak-milestone-stage')).toHaveAttribute('data-tier', '2');
    expect(screen.getByTestId('streak-milestone-stage')).toHaveTextContent('10');

    // Clicking the streak badge opens the progression popover showing current count & next target (15)
    fireEvent.click(screen.getByTestId('session-streak-badge'));
    const popover = screen.getByTestId('streak-progression-popover');
    expect(popover).toHaveTextContent('10');
    expect(popover).toHaveTextContent('15');
    expect(popover).toHaveTextContent('المستويات القادمة');

    // Quick mute button toggles soundEnabled in UIStore
    const muteBtn = screen.getByRole('button', { name: 'كتم الصوت' });
    fireEvent.click(muteBtn);
    expect(useUIStore.getState().soundEnabled).toBe(false);

    // Rerender with streak break signal -> renders cracked StreakBreakStage & dying header badge
    cleanup();
    render(
      <SessionQuestionCard
        drillState={{
          ...drillState,
          lastFeedback: { ...drillState.lastFeedback!, isCorrect: false },
        }}
        currentQuestion={question}
        currentTopic={null}
        isCurrentRetry={false}
        sessionStreak={0}
        pulseCounter={10}
        answerOutcome={{ nonce: 11, isCorrect: false, streak: 0, isMilestone: false }}
        streakBreakSignal={{ nonce: 1, lostStreak: 10 }}
        exitArmed={false}
        hintRevealed={false}
        editOpen={false}
        primerOpen={false}
        onExitClick={vi.fn()}
        onOpenPrimer={vi.fn()}
        onPrimerOpenChange={vi.fn()}
        onToggleStar={vi.fn()}
        onToggleFlag={vi.fn()}
        onOpenEdit={vi.fn()}
        onToggleHint={vi.fn()}
        onToggleUnsure={vi.fn()}
        onSubmitResponse={vi.fn()}
        onOverrideShortAnswer={vi.fn()}
        onAdvance={vi.fn()}
      />
    );
    expect(screen.getByTestId('streak-break-stage')).toHaveAttribute('data-lost-streak', '10');
    expect(screen.getByTestId('streak-break-stage')).toHaveTextContent('انكسرت السلسلة');
    expect(screen.getByTestId('session-streak-badge-broken')).toHaveTextContent('10 متتالية');
  });

  it('lets users toggle sound, volume, visual effects, and open Backups tab inside SettingsView without a splash disable toggle', () => {
    render(<SettingsView />);

    // Startup splash is mandatory (no disable toggle exposed)
    expect(screen.queryByRole('switch', { name: /شاشة البداية/ })).toBeNull();

    // Toggle Sound OFF
    const soundSwitch = screen.getByRole('switch', { name: 'المؤثرات الصوتية' });
    expect(soundSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(soundSwitch);
    expect(useUIStore.getState().soundEnabled).toBe(false);

    // Pick Clear volume preset
    const clearBtn = screen.getByRole('radio', { name: 'واضح' });
    fireEvent.click(clearBtn);
    expect(useUIStore.getState().soundVolume).toBe(1);

    // Toggle Visual Effects OFF
    const fxSwitch = screen.getByRole('switch', { name: 'المؤثرات البصرية' });
    fireEvent.click(fxSwitch);
    expect(useUIStore.getState().visualEffectsEnabled).toBe(false);

    // Heraldic visual layer is an Easter egg (no Settings switch exposed)
    expect(screen.queryByRole('switch', { name: /طبقة الشعارات/ })).toBeNull();
    expect(screen.queryByTestId('settings-heraldic-dragon')).toBeNull();

    // When unlocked, Settings header reveals the calm floating Golden Dragon
    act(() => {
      useUIStore.setState({ heraldicThemeEnabled: true });
    });
    expect(screen.getByTestId('settings-heraldic-dragon')).toBeInTheDocument();

    // Switch to Backups tab cleanly
    const backupTab = screen.getByRole('tab', { name: /النسخ الاحتياطي/ });
    fireEvent.click(backupTab);
    expect(screen.getByRole('button', { name: /تصدير نسخة/ })).toBeInTheDocument();
  });

  it('renders proportional StreakHearthFrame and Heraldic Results Banner only when heraldic layer is active', () => {
    const drillState: DrillSessionState = {
      queue: [{ id: 'q-next', retry: false }],
      total: 10,
      done: 10,
      firstAttempts: 10,
      firstCorrect: 9,
      missedIds: [],
      answered: false,
      unsure: false,
      lastFeedback: null,
      startedAtMs: Date.now() - 45_000,
    };

    const sampleQuestion: Question = {
      id: 'q-hearth-1',
      subject_id: 'bigdata',
      chapter_id: 'bd1',
      topic_id: null,
      qtype: 'tf',
      prompt: 'HDFS replicates blocks across nodes.',
      payload: { answer: true, option_feedback: {} },
      explanation: '',
      hint: '',
      ref: '',
      source: 'manual',
      tags: [],
      content_hash: 'h2',
      answer_hash: 'ah2',
      is_starred: false,
      is_flagged: false,
      sort_order: 0,
      status: 'active',
      archived_at: null,
      trashed_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    const { rerender } = render(
      <>
        <SessionQuestionCard
          drillState={drillState}
          currentQuestion={sampleQuestion}
          currentTopic={null}
          isCurrentRetry={false}
          sessionStreak={16}
          exitArmed={false}
          hintRevealed={false}
          editOpen={false}
          primerOpen={false}
          onExitClick={vi.fn()}
          onOpenPrimer={vi.fn()}
          onPrimerOpenChange={vi.fn()}
          onToggleStar={vi.fn()}
          onToggleFlag={vi.fn()}
          onOpenEdit={vi.fn()}
          onToggleHint={vi.fn()}
          onToggleUnsure={vi.fn()}
          onSubmitResponse={vi.fn()}
          onOverrideShortAnswer={vi.fn()}
          onAdvance={vi.fn()}
        />
        <SessionSummaryPanel
          sessionTitle="Big Data"
          drillState={drillState}
          missedQuestions={[]}
          onRetryMissed={vi.fn()}
          onFinishAndLeave={vi.fn()}
        />
      </>
    );

    // Classic mode stays completely clean
    expect(screen.queryByTestId('streak-hearth-frame')).toBeNull();
    expect(screen.queryByTestId('results-heraldic-banner')).toBeNull();

    // Unlock heraldic layer -> proportional Tier 3 hearth + planted victory banner appear
    act(() => {
      useUIStore.setState({ heraldicThemeEnabled: true });
    });
    rerender(
      <>
        <SessionQuestionCard
          drillState={drillState}
          currentQuestion={sampleQuestion}
          currentTopic={null}
          isCurrentRetry={false}
          sessionStreak={16}
          exitArmed={false}
          hintRevealed={false}
          editOpen={false}
          primerOpen={false}
          onExitClick={vi.fn()}
          onOpenPrimer={vi.fn()}
          onPrimerOpenChange={vi.fn()}
          onToggleStar={vi.fn()}
          onToggleFlag={vi.fn()}
          onOpenEdit={vi.fn()}
          onToggleHint={vi.fn()}
          onToggleUnsure={vi.fn()}
          onSubmitResponse={vi.fn()}
          onOverrideShortAnswer={vi.fn()}
          onAdvance={vi.fn()}
        />
        <SessionSummaryPanel
          sessionTitle="Big Data"
          drillState={drillState}
          missedQuestions={[]}
          onRetryMissed={vi.fn()}
          onFinishAndLeave={vi.fn()}
        />
      </>
    );

    expect(screen.getByTestId('streak-hearth-frame')).toHaveAttribute('data-hearth-tier', '3');
    expect(screen.getByTestId('arena-ashfall')).toBeInTheDocument();
    expect(screen.queryByTestId('arena-golden-dragon')).toBeNull();
    expect(screen.getByTestId('results-heraldic-banner')).toBeInTheDocument();

    // Open streak popover at 15/20 -> progress bar honestly fills 75% and drops generic status pills
    rerender(
      <>
        <SessionQuestionCard
          drillState={drillState}
          currentQuestion={sampleQuestion}
          currentTopic={null}
          isCurrentRetry={false}
          sessionStreak={15}
          defaultStreakPopoverOpen
          exitArmed={false}
          hintRevealed={false}
          editOpen={false}
          primerOpen={false}
          onExitClick={vi.fn()}
          onOpenPrimer={vi.fn()}
          onPrimerOpenChange={vi.fn()}
          onToggleStar={vi.fn()}
          onToggleFlag={vi.fn()}
          onOpenEdit={vi.fn()}
          onToggleHint={vi.fn()}
          onToggleUnsure={vi.fn()}
          onSubmitResponse={vi.fn()}
          onOverrideShortAnswer={vi.fn()}
          onAdvance={vi.fn()}
        />
        <SessionSummaryPanel
          sessionTitle="Big Data"
          drillState={drillState}
          endingStreak={15}
          missedQuestions={[]}
          onRetryMissed={vi.fn()}
          onFinishAndLeave={vi.fn()}
        />
      </>
    );

    fireEvent.click(screen.getByTestId('session-streak-badge'));
    const progressFill = screen.getByTestId('streak-progress-fill');
    expect(progressFill).toHaveStyle({ width: '75%' });
    const popover = screen.getByTestId('streak-progression-popover');
    expect(popover).not.toHaveTextContent('مفتوح');
    expect(screen.queryByText('القادم')).toBeNull();
    expect(screen.getByTestId('summary-ending-streak')).toHaveAttribute(
      'data-ending-streak',
      '15'
    );

    // Reaching 20 in Heraldic Mode summons the fire-breathing Golden Dragon into the arena sky
    rerender(
      <SessionQuestionCard
        drillState={drillState}
        currentQuestion={sampleQuestion}
        currentTopic={null}
        isCurrentRetry={false}
        sessionStreak={20}
        exitArmed={false}
        hintRevealed={false}
        editOpen={false}
        primerOpen={false}
        onExitClick={vi.fn()}
        onOpenPrimer={vi.fn()}
        onPrimerOpenChange={vi.fn()}
        onToggleStar={vi.fn()}
        onToggleFlag={vi.fn()}
        onOpenEdit={vi.fn()}
        onToggleHint={vi.fn()}
        onToggleUnsure={vi.fn()}
        onSubmitResponse={vi.fn()}
        onOverrideShortAnswer={vi.fn()}
        onAdvance={vi.fn()}
      />
    );

    expect(screen.getByTestId('streak-hearth-frame')).toHaveAttribute('data-hearth-tier', '4');
    const arenaDragon = screen.getByTestId('arena-golden-dragon');
    expect(arenaDragon).toHaveAttribute('data-dragon-phase', 'arriving');
    expect(arenaDragon).toHaveAttribute('data-dragon-fire', 'true');
    expect(screen.getByTestId('arena-beacon-tower').querySelector('svg[height="448"]')).not.toBeNull();
  });

  it('keeps shuffled MCQ option order completely frozen after answering and preserves fixed primary Start button alongside Resume strip', () => {
    const mcqQuestion: Question = {
      id: 'q-stable-order-1',
      subject_id: 'cs101',
      chapter_id: 'ch1',
      topic_id: null,
      qtype: 'mcq',
      prompt: 'What is the result of integer division 10 / 10?',
      payload: {
        options: ['3', '4', '1', '2'],
        answer: 2,
        option_feedback: { C: 'Any non-zero integer divided by itself equals 1.' },
      },
      explanation: '',
      hint: '',
      ref: '',
      source: 'manual',
      tags: [],
      content_hash: 'h-stable',
      answer_hash: 'ah-stable',
      is_starred: false,
      is_flagged: false,
      sort_order: 0,
      status: 'active',
      archived_at: null,
      trashed_at: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    const baseDrill: DrillSessionState = {
      queue: [{ id: mcqQuestion.id, retry: false }],
      total: 10,
      done: 0,
      firstAttempts: 0,
      firstCorrect: 0,
      missedIds: [],
      answered: false,
      unsure: false,
      lastFeedback: null,
      startedAtMs: 1700000001234,
    };

    const { rerender } = render(
      <SessionQuestionCard
        drillState={baseDrill}
        currentQuestion={mcqQuestion}
        currentTopic={null}
        isCurrentRetry={false}
        sessionStreak={0}
        pulseCounter={0}
        answerOutcome={null}
        exitArmed={false}
        hintRevealed={false}
        editOpen={false}
        primerOpen={false}
        onExitClick={vi.fn()}
        onOpenPrimer={vi.fn()}
        onPrimerOpenChange={vi.fn()}
        onToggleStar={vi.fn()}
        onToggleFlag={vi.fn()}
        onOpenEdit={vi.fn()}
        onToggleHint={vi.fn()}
        onToggleUnsure={vi.fn()}
        onSubmitResponse={vi.fn()}
        onOverrideShortAnswer={vi.fn()}
        onAdvance={vi.fn()}
      />
    );

    const beforeOrder = screen
      .getAllByRole('radio')
      .map((btn) => btn.textContent?.replace(/^[A-D]/, '').trim());

    // Simulate answering correctly (answerOutcome changes -> card must NOT remount or re-shuffle options)
    rerender(
      <SessionQuestionCard
        drillState={{
          ...baseDrill,
          done: 1,
          firstAttempts: 1,
          firstCorrect: 1,
          answered: true,
          lastFeedback: {
            questionId: mcqQuestion.id,
            isCorrect: true,
            isGuessed: false,
            wasRetry: false,
            canOverride: false,
            response: { kind: 'mcq', selectedIndex: 2 },
          },
        }}
        currentQuestion={mcqQuestion}
        currentTopic={null}
        isCurrentRetry={false}
        sessionStreak={1}
        pulseCounter={1}
        answerOutcome={{ nonce: 1, isCorrect: true, streak: 1, isMilestone: false }}
        exitArmed={false}
        hintRevealed={false}
        editOpen={false}
        primerOpen={false}
        onExitClick={vi.fn()}
        onOpenPrimer={vi.fn()}
        onPrimerOpenChange={vi.fn()}
        onToggleStar={vi.fn()}
        onToggleFlag={vi.fn()}
        onOpenEdit={vi.fn()}
        onToggleHint={vi.fn()}
        onToggleUnsure={vi.fn()}
        onSubmitResponse={vi.fn()}
        onOverrideShortAnswer={vi.fn()}
        onAdvance={vi.fn()}
      />
    );

    const afterOrder = screen
      .getAllByRole('radio')
      .map((btn) =>
        btn.textContent
          ?.replace(/^[A-D]/, '')
          .replace(/الصحيحة|Correct/g, '')
          .trim()
      );
    expect(afterOrder).toEqual(beforeOrder);

    // ChapterDrillTab: Resume strip renders separately without displacing primary Start button
    cleanup();
    render(
      <ChapterDrillTab
        chapter={{
          id: 'ch1',
          subject_id: 'cs101',
          num: 1,
          name: 'الفصل الأول',
          name_en: 'Chapter 1',
          description: '',
          meta: {},
          sort_order: 0,
          status: 'active',
          archived_at: null,
          trashed_at: null,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          topics: [],
          glossary_count: 0,
          mastery: { total: 20, mastered: 10, learning: 4, weak: 1, new: 5 },
        }}
        topics={[]}
        topicIds={[]}
        activeDrillSession={{
          id: 'active-drill',
          session_type: 'drill',
          title: 'تدريب ذكي: الفصل الأول',
          subject_id: 'cs101',
          chapter_id: 'ch1',
          mode: 'smart',
          mode_arg: null,
          state: {},
          started_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        }}
        hasResumeForChapter
        sessionSize={20}
        onSessionSizeChange={vi.fn()}
        typeFilter="all"
        onTypeFilterChange={vi.fn()}
        launching={false}
        onResumeSession={vi.fn()}
        onLaunchChapterDrill={vi.fn()}
        onLaunchTopicDrill={vi.fn()}
        onEditTopicSdtf={vi.fn()}
        onTrashTopic={vi.fn()}
        onTopicDragEnd={vi.fn()}
      />
    );

    expect(screen.getByTestId('chapter-resume-strip')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /استئناف الجلسة/ })).toBeInTheDocument();
    const startBtn = screen.getByRole('button', { name: /ابدأ الجولة/ });
    expect(startBtn.className).toContain('bg-accent');

    // ProgressDetailsDialog: Flame Vault renders per-tier earned counts (10+, 15+, 20+)
    cleanup();
    render(
      <ProgressDetailsDialog
        open
        onOpenChange={vi.fn()}
        analytics={{
          daily_goal: 5,
          daily_streak: 2,
          best_daily_streak: 4,
          best_session_streak: 22,
          last_session_streak: 22,
          best_session_streak_tier: 4,
          session_streak_tiers: { '10': 3, '15': 2, '20': 1 },
          today_answered: 12,
          active_days_total: 4,
          total_answered_all_time: 120,
          answered_7d: 45,
          recent_7d_accuracy: 92,
          spaced_reviews: 10,
          long_term_retained: 8,
          short_term_only: 20,
          retention_rate: 80,
          mock_count: 1,
          mock_avg_score: 90,
          retained_by_subject: {},
          mock_by_subject: {},
        }}
        subjects={[]}
        chaptersBySubject={{}}
        onOpenSubject={vi.fn()}
        onOpenChapter={vi.fn()}
      />
    );

    expect(screen.getByTestId('flame-vault-tier-10')).toHaveAttribute('data-earned-count', '3');
    expect(screen.getByTestId('flame-vault-tier-15')).toHaveAttribute('data-earned-count', '2');
    expect(screen.getByTestId('flame-vault-tier-20')).toHaveAttribute('data-earned-count', '1');
  });
});
