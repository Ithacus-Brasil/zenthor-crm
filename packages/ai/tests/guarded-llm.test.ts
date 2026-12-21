import { describe, expect, it, vi } from 'vitest';
import { ScriptedLlmProvider } from '../src/fake-provider.js';
import { aiMayAct } from '../src/guard.js';
import {
  AiNotAllowedError,
  GuardedLlm,
  type UsageEvent,
} from '../src/guarded-llm.js';
import { computeCostUsd } from '../src/pricing.js';
import type { ChatRequest, TranscriptionRequest } from '../src/provider.js';
import { ACTIVE_GUARD_STATE, chatResult, makeContext } from './fixtures.js';

const request: ChatRequest = {
  model: 'gpt-4.1-mini',
  messages: [{ role: 'user', content: 'Oi.' }],
  tools: [],
  responseSchema: {
    name: 'response',
    schema: { type: 'object' },
  },
};

const transcriptionRequest: TranscriptionRequest = {
  model: 'gpt-4o-mini-transcribe',
  audio: new Uint8Array([1, 2, 3]),
  mimeType: 'audio/ogg',
  fileName: 'voice.ogg',
  durationSeconds: 30,
};

describe('aiMayAct', () => {
  it.each([
    ['ai_disabled', { aiEnabled: false }],
    ['ai_paused', { conversationAiPaused: true }],
    ['human_assigned', { assigneeKind: 'user' }],
    ['other_inbox', { inbox: 'others' }],
    ['opted_out', { optOut: true }],
    ['demo_contact', { isDemo: true }],
    ['disqualified_stage', { contactDisqualified: true }],
  ] as const)('denies %s', (reason, changes) => {
    const decision = aiMayAct('reply', {
      ...ACTIVE_GUARD_STATE,
      ...changes,
    });
    expect(decision).toEqual({ allowed: false, reason });
  });

  it('uses the specified denial order and rejects a missing live state', () => {
    expect(
      aiMayAct('reply', {
        ...ACTIVE_GUARD_STATE,
        aiEnabled: false,
        conversationAiPaused: true,
        assigneeKind: 'user',
        inbox: 'others',
        optOut: true,
      }),
    ).toEqual({ allowed: false, reason: 'ai_disabled' });
    expect(() => aiMayAct('reply', null)).toThrow(
      'Guard state is required for a live AI call.',
    );
  });

  it('allows test replies and on-demand transcription regardless of AI state', () => {
    const disabled = {
      ...ACTIVE_GUARD_STATE,
      aiEnabled: false,
      conversationAiPaused: true,
      assigneeKind: 'user' as const,
      inbox: 'others' as const,
      optOut: true,
    };
    expect(aiMayAct('test_reply', disabled)).toEqual({ allowed: true });
    expect(aiMayAct('transcription_on_demand', disabled)).toEqual({
      allowed: true,
    });
    expect(() => aiMayAct('transcription_on_demand', null)).toThrow(
      'Guard state is required for a live AI call.',
    );
    expect(
      aiMayAct('transcription_on_demand', {
        ...ACTIVE_GUARD_STATE,
        isDemo: true,
      }),
    ).toEqual({ allowed: false, reason: 'demo_contact' });
  });

  it.each([
    'reply',
    'transcription_auto',
    'transcription_on_demand',
    'test_reply',
    'follow_up',
  ] as const)('denies %s for a disqualified contact', (purpose) => {
    expect(
      aiMayAct(purpose, {
        ...ACTIVE_GUARD_STATE,
        contactDisqualified: true,
      }),
    ).toEqual({ allowed: false, reason: 'disqualified_stage' });
  });
});

describe('GuardedLlm', () => {
  it('records usage for every provider call, including failures', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(
        JSON.stringify({ messages: ['Olá.'], notes: [] }),
        [],
        'gpt-4.1-mini-2025-04-14',
      ),
      new Error('expected provider failure'),
    ]);
    const events: UsageEvent[] = [];
    const recorder = {
      record: vi.fn(async (event: UsageEvent) => {
        events.push(event);
      }),
    };
    const llm = new GuardedLlm(provider, recorder);
    const context = makeContext();

    await llm.chat(context, request);
    await expect(
      llm.chat(context, { ...request, model: 'model-not-priced' }),
    ).rejects.toThrow('expected provider failure');

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      model: 'gpt-4.1-mini-2025-04-14',
      inputTokens: 100,
      outputTokens: 30,
      costUsd: 0.000088,
      error: null,
    });
    expect(events[1]).toMatchObject({
      model: 'model-not-priced',
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      audioSeconds: null,
      costUsd: null,
      error: 'Error',
    });
    expect(recorder.record).toHaveBeenCalledTimes(2);
  });

  it('allows test_reply and transcription_on_demand with the AI disabled', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(JSON.stringify({ messages: ['Olá.'], notes: [] })),
    ]);
    const recorder = { record: vi.fn(async () => {}) };
    const llm = new GuardedLlm(provider, recorder);
    const loadGuardState = vi.fn(async () => ({
      ...ACTIVE_GUARD_STATE,
      aiEnabled: false,
    }));

    await llm.chat(
      makeContext({ purpose: 'test_reply', mode: 'test', loadGuardState }),
      request,
    );
    const transcription = await llm.transcribe(
      makeContext({
        purpose: 'transcription_on_demand',
        loadGuardState,
      }),
      transcriptionRequest,
    );

    expect(provider.requests).toHaveLength(1);
    expect(transcription.text).toBe('Transcrição de teste');
    expect(loadGuardState).toHaveBeenCalledTimes(2);
    expect(recorder.record).toHaveBeenCalledTimes(2);
  });

  it('does not call the provider or recorder when the live guard denies', async () => {
    const provider = new ScriptedLlmProvider([]);
    const recorder = { record: vi.fn(async () => {}) };
    const llm = new GuardedLlm(provider, recorder);
    const context = makeContext({
      loadGuardState: async () => ({
        ...ACTIVE_GUARD_STATE,
        assigneeKind: 'user',
      }),
    });

    await expect(llm.chat(context, request)).rejects.toBeInstanceOf(
      AiNotAllowedError,
    );
    expect(provider.requests).toHaveLength(0);
    expect(recorder.record).not.toHaveBeenCalled();
  });
});

describe('computeCostUsd', () => {
  it('covers exact, dated-model, cached-token, audio, and unknown prices', () => {
    expect(
      computeCostUsd('gpt-4.1-mini', {
        tokens: {
          inputTokens: 100,
          cachedInputTokens: 40,
          outputTokens: 50,
        },
      }),
    ).toBe(0.000108);
    expect(
      computeCostUsd('gpt-4.1-mini-2025-04-14', {
        tokens: {
          inputTokens: 100,
          cachedInputTokens: 40,
          outputTokens: 50,
        },
      }),
    ).toBe(0.000108);
    expect(
      computeCostUsd('gpt-5-mini', {
        tokens: {
          inputTokens: 100,
          cachedInputTokens: 40,
          outputTokens: 50,
        },
      }),
    ).toBe(0.000116);
    expect(
      computeCostUsd('gpt-5-mini-2025-08-07', {
        tokens: {
          inputTokens: 100,
          cachedInputTokens: 40,
          outputTokens: 50,
        },
      }),
    ).toBe(0.000116);
    expect(
      computeCostUsd('gpt-6-luna', {
        tokens: {
          inputTokens: 100,
          cachedInputTokens: 40,
          outputTokens: 50,
        },
      }),
    ).toBe(0.000031);
    expect(
      computeCostUsd('gpt-6-luna-2026-12-16', {
        tokens: {
          inputTokens: 100,
          cachedInputTokens: 40,
          outputTokens: 50,
        },
      }),
    ).toBe(0.000031);
    expect(
      computeCostUsd('gpt-4.1-2025-04-14', {
        tokens: {
          inputTokens: 100,
          cachedInputTokens: 0,
          outputTokens: 50,
        },
      }),
    ).toBe(0.0006);
    expect(
      computeCostUsd('gpt-4.1-nano', {
        tokens: {
          inputTokens: 100,
          cachedInputTokens: 0,
          outputTokens: 50,
        },
      }),
    ).toBeNull();
    expect(
      computeCostUsd('gpt-4.1-nano-2025-04-14', {
        tokens: {
          inputTokens: 100,
          cachedInputTokens: 0,
          outputTokens: 50,
        },
      }),
    ).toBeNull();
    expect(computeCostUsd('gpt-4o-mini-transcribe', { audioSeconds: 90 })).toBe(
      0.0045,
    );
    expect(computeCostUsd('gpt-4o-transcribe', { audioSeconds: 60 })).toBe(
      0.006,
    );
    expect(
      computeCostUsd('gpt-4.1', {
        tokens: {
          inputTokens: 100,
          cachedInputTokens: 0,
          outputTokens: 50,
        },
      }),
    ).toBe(0.0006);
    expect(computeCostUsd('gpt-4.1-mini', {})).toBeNull();
    expect(
      computeCostUsd('gpt-4o-mini-transcribe', { audioSeconds: null }),
    ).toBeNull();
    expect(computeCostUsd('unpriced-model', { audioSeconds: 1 })).toBeNull();
  });
});
