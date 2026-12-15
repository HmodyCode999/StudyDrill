import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrandLoaderOverlay, getStreakTier, StudyDrillEmblem } from '@/components/brand';
import { BootSplash } from '@/components/layout';
import { BrandMark } from '@/components/primitives';
import {
  configureSoundEngine,
  isStreakMilestone,
  playCorrectSound,
  playSessionCompleteSound,
  playStreakBreakSound,
  playStreakMilestoneSound,
  playWrongSound,
} from '@/engine/audio';
import { useUIStore, type DrillSessionState } from '@/stores';
import type { Question } from '@/types';
import { SessionQuestionCard } from '@/views/session/SessionQuestionCard';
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

  it('renders BootSplash with skip handler and BrandLoaderOverlay with label', () => {
    const onSkip = vi.fn();
    render(
      <>
        <BootSplash stage="ready" durationMs={1800} onSkip={onSkip} />
        <BrandLoaderOverlay visible label="جاري التجهيز..." />
      </>
    );

    const splashTitle = screen.getByText('StudyDrill');
    fireEvent.click(splashTitle);
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(screen.getByText('جاري التجهيز...')).toBeInTheDocument();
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

    expect(getStreakTier(4)).toBe(0);
    expect(getStreakTier(5)).toBe(1);
    expect(getStreakTier(10)).toBe(2);
    expect(getStreakTier(15)).toBe(3);

    configureSoundEngine({ enabled: true, volume: 0.7 });
    expect(playCorrectSound(2)).toBe(true);
    expect(playWrongSound()).toBe(true);
    expect(playStreakMilestoneSound(5)).toBe(true);
    expect(playStreakMilestoneSound(10)).toBe(true);
    expect(playStreakMilestoneSound(15)).toBe(true);
    expect(playStreakBreakSound(4)).toBe(true);
    expect(playStreakBreakSound(10)).toBe(true);
    expect(playSessionCompleteSound(90)).toBe(true);
    expect(startSpy.mock.calls.length).toBeGreaterThanOrEqual(24);
    // 3 fire layers (whoosh + hearth roar + crackles) for tiers 5/10/15 + apex second surge + break/complete sweeps
    expect(bufferStartSpy.mock.calls.length).toBeGreaterThanOrEqual(10);

    startSpy.mockClear();
    bufferStartSpy.mockClear();
    configureSoundEngine({ enabled: false });
    expect(playCorrectSound(1)).toBe(false);
    expect(playWrongSound()).toBe(false);
    expect(playStreakMilestoneSound(5)).toBe(false);
    expect(playStreakBreakSound(6)).toBe(false);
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

    // Switch to Backups tab cleanly
    const backupTab = screen.getByRole('tab', { name: /النسخ الاحتياطي/ });
    fireEvent.click(backupTab);
    expect(screen.getByRole('button', { name: /تصدير نسخة/ })).toBeInTheDocument();
  });
});
