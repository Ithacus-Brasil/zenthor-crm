// @vitest-environment jsdom

import { act, cleanup, render } from '@/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useQualifiedLeadSound } from './use-qualified-lead-sound';

const mocks = vi.hoisted(() => {
  const channel = {
    on: vi.fn(),
    subscribe: vi.fn(),
  };
  const oscillator = {
    connect: vi.fn(),
    frequency: { setValueAtTime: vi.fn() },
    start: vi.fn(),
    stop: vi.fn(),
    type: 'sine',
  };
  const gain = {
    connect: vi.fn(),
    gain: {
      exponentialRampToValueAtTime: vi.fn(),
      setValueAtTime: vi.fn(),
    },
  };
  const audioContext = {
    currentTime: 0,
    createGain: vi.fn(() => gain),
    createOscillator: vi.fn(() => oscillator),
    destination: {},
    resume: vi.fn().mockResolvedValue(undefined),
  };
  const AudioContextConstructor = vi.fn(() => audioContext);

  channel.on.mockReturnValue(channel);
  channel.subscribe.mockReturnValue(channel);

  return {
    AudioContextConstructor,
    audioContext,
    channel,
    client: {
      channel: vi.fn(() => channel),
      removeChannel: vi.fn().mockResolvedValue(undefined),
    },
    oscillator,
  };
});

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mocks.client,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.channel.on.mockReturnValue(mocks.channel);
  mocks.channel.subscribe.mockReturnValue(mocks.channel);
  mocks.client.channel.mockReturnValue(mocks.channel);
  mocks.client.removeChannel.mockResolvedValue(undefined);
  mocks.audioContext.resume.mockResolvedValue(undefined);
  vi.stubGlobal('AudioContext', mocks.AudioContextConstructor);
});

function SoundHook({
  qualifiedStageId = 'qualified-stage-1',
}: {
  qualifiedStageId?: string | null;
}) {
  useQualifiedLeadSound('seller-1', qualifiedStageId);
  return null;
}

function contactUpdateCallback() {
  const subscription = mocks.channel.on.mock.calls.find(
    ([event, filter]) =>
      event === 'postgres_changes' && filter.table === 'contacts',
  );
  return subscription?.[2] as
    ((payload: { new: Record<string, unknown> }) => void) | undefined;
}

function emitContactUpdate(
  overrides: Partial<{
    id: string;
    stage_id: string | null;
    stage_entered_at: string | null;
    is_demo: boolean;
  }> = {},
) {
  const callback = contactUpdateCallback();
  expect(callback).toBeDefined();
  act(() =>
    callback?.({
      new: {
        id: 'contact-1',
        stage_id: 'qualified-stage-1',
        stage_entered_at: new Date(Date.now() - 30_000).toISOString(),
        is_demo: false,
        ...overrides,
      },
    }),
  );
}

async function unlockAudio() {
  await act(async () => {
    window.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
  });
}

describe('useQualifiedLeadSound', () => {
  it('plays for the assigned seller when a contact enters the qualified stage', async () => {
    render(<SoundHook />);
    expect(mocks.client.channel).toHaveBeenCalledWith(
      'qualified-lead-sound:seller-1',
    );

    const subscription = mocks.channel.on.mock.calls.find(
      ([event, filter]) =>
        event === 'postgres_changes' && filter.table === 'contacts',
    );
    expect(subscription?.[1]).toEqual({
      event: 'UPDATE',
      schema: 'public',
      table: 'contacts',
      filter: 'assignee_user_id=eq.seller-1',
    });

    await unlockAudio();
    emitContactUpdate();

    expect(mocks.oscillator.start).toHaveBeenCalledOnce();
  });

  it('does not play for another stage', async () => {
    render(<SoundHook />);
    await unlockAudio();
    emitContactUpdate({ stage_id: 'stage-in-progress' });

    expect(mocks.oscillator.start).not.toHaveBeenCalled();
  });

  it('does not replay the same stage entry timestamp', async () => {
    render(<SoundHook />);
    await unlockAudio();
    const stageEnteredAt = new Date(Date.now() - 30_000).toISOString();

    emitContactUpdate({ stage_entered_at: stageEnteredAt });
    emitContactUpdate({ stage_entered_at: stageEnteredAt });

    expect(mocks.oscillator.start).toHaveBeenCalledOnce();
  });

  it('does not play for an old stage entry', async () => {
    render(<SoundHook />);
    await unlockAudio();
    emitContactUpdate({
      stage_entered_at: new Date(Date.now() - 3 * 60_000).toISOString(),
    });

    expect(mocks.oscillator.start).not.toHaveBeenCalled();
  });

  it('does not subscribe or play when the qualified stage id is null', () => {
    render(<SoundHook qualifiedStageId={null} />);
    expect(mocks.client.channel).not.toHaveBeenCalled();
  });

  it('does not play for demo contacts', async () => {
    render(<SoundHook />);
    await unlockAudio();
    emitContactUpdate({ is_demo: true });

    expect(mocks.oscillator.start).not.toHaveBeenCalled();
  });

  it('fails silently when AudioContext is unavailable', () => {
    vi.stubGlobal('AudioContext', undefined);
    render(<SoundHook />);
    emitContactUpdate();

    expect(mocks.oscillator.start).not.toHaveBeenCalled();
  });
});
