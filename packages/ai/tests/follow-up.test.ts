import { describe, expect, it } from 'vitest';
import { ScriptedLlmProvider } from '../src/fake-provider.js';
import {
  buildFollowUpPrompt,
  generateFollowUp,
  type FollowUpInput,
} from '../src/follow-up.js';
import { aiMayAct } from '../src/guard.js';
import { GuardedLlm, type UsageEvent } from '../src/guarded-llm.js';
import { makeContact, makeContext, makeHistoryMessage } from './fixtures.js';

const input: FollowUpInput = {
  chatModel: 'gpt-4.1-mini',
  store: 'Loja de teste',
  sellerFirstName: 'Pessoa Teste',
  step: 3,
  totalSteps: 3,
  contact: makeContact({
    name: 'Contato de teste',
    city: 'Cidade de teste',
    modelInterest: {
      productId: 'product-test',
      label: 'Modelo de teste',
    },
  }),
  modelLabel: 'Modelo de teste',
  template: 'Oi, {name}! Ficou alguma dúvida sobre {model}?',
  history: [
    makeHistoryMessage({ body: 'Gostei do modelo de teste.' }),
    makeHistoryMessage({
      direction: 'out',
      senderKind: 'user',
      body: 'Olá! Ficou alguma dúvida?',
    }),
  ],
};

function providerWithText(text: string) {
  return new ScriptedLlmProvider([
    {
      content: JSON.stringify({ text }),
      toolCalls: [],
      usage: { inputTokens: 20, cachedInputTokens: 0, outputTokens: 8 },
      model: input.chatModel,
      latencyMs: 1,
    },
  ]);
}

describe('follow-up guard', () => {
  it('requires a live state and applies demo, AI-enabled, and opt-out gates', () => {
    expect(() => aiMayAct('follow_up', null)).toThrow(
      'Guard state is required for a live AI call.',
    );
    expect(
      aiMayAct('follow_up', {
        aiEnabled: true,
        conversationAiPaused: false,
        assigneeKind: 'ai',
        inbox: 'sales',
        optOut: false,
        isDemo: true,
        contactDisqualified: false,
      }),
    ).toEqual({ allowed: false, reason: 'demo_contact' });
    expect(
      aiMayAct('follow_up', {
        aiEnabled: false,
        conversationAiPaused: false,
        assigneeKind: 'ai',
        inbox: 'sales',
        optOut: false,
        isDemo: false,
        contactDisqualified: false,
      }),
    ).toEqual({ allowed: false, reason: 'ai_disabled' });
    expect(
      aiMayAct('follow_up', {
        aiEnabled: true,
        conversationAiPaused: false,
        assigneeKind: 'ai',
        inbox: 'sales',
        optOut: true,
        isDemo: false,
        contactDisqualified: false,
      }),
    ).toEqual({ allowed: false, reason: 'opted_out' });
  });

  it('does not block on assignment, conversation pause, or inbox', () => {
    expect(
      aiMayAct('follow_up', {
        aiEnabled: true,
        conversationAiPaused: true,
        assigneeKind: 'user',
        inbox: 'others',
        optOut: false,
        isDemo: false,
        contactDisqualified: false,
      }),
    ).toEqual({ allowed: true });
  });
});

describe('buildFollowUpPrompt', () => {
  it('includes task context, required tone constraints, and formatted history', () => {
    const messages = buildFollowUpPrompt(input);
    const systemPrompt = messages[0]?.content;

    expect(typeof systemPrompt).toBe('string');
    expect(systemPrompt).toContain('Loja de teste');
    expect(systemPrompt).toContain('Pessoa Teste (não mencione este nome).');
    expect(systemPrompt).toContain('Modelo de teste');
    expect(systemPrompt).toContain('Etapa: 3 de 3');
    expect(systemPrompt).toContain('último follow-up');
    expect(systemPrompt).toContain('no máximo 2 frases e 300 caracteres');
    expect(systemPrompt).toContain('Não repita uma saudação já usada');
    expect(systemPrompt).toContain('Não invente preço, desconto, estoque');
    expect(systemPrompt).toContain('Não repita follow-ups anteriores');
    expect(messages.slice(1)).toEqual([
      { role: 'user', content: 'Gostei do modelo de teste.' },
      { role: 'assistant', content: 'Olá! Ficou alguma dúvida?' },
    ]);
  });
});

describe('generateFollowUp', () => {
  it('returns trimmed text and records usage with the follow_up purpose', async () => {
    const provider = providerWithText('  Posso ajudar com alguma dúvida?  ');
    const events: UsageEvent[] = [];
    const llm = new GuardedLlm(provider, {
      record: async (event) => {
        events.push(event);
      },
    });

    await expect(
      generateFollowUp(llm, makeContext({ purpose: 'follow_up' }), input),
    ).resolves.toEqual({ text: 'Posso ajudar com alguma dúvida?' });

    expect(provider.requests).toHaveLength(1);
    expect(events).toMatchObject([{ purpose: 'follow_up', mode: 'live' }]);
  });

  it.each([
    ['', 'empty_output'],
    ['x'.repeat(401), 'output_too_long'],
    ['- item', 'markdown_output'],
    ['* item', 'markdown_output'],
    ['# título', 'markdown_output'],
    ['Aqui é Z-Thor.', 'identity_output'],
    ['Sou assistente virtual.', 'identity_output'],
  ])('rejects unsafe text (%s)', async (text, error) => {
    const llm = new GuardedLlm(providerWithText(text), {
      record: async () => undefined,
    });

    await expect(
      generateFollowUp(llm, makeContext({ purpose: 'follow_up' }), input),
    ).resolves.toEqual({ error });
  });

  it('returns a reason-only error when the provider fails', async () => {
    const provider = new ScriptedLlmProvider([
      new Error('provider response must not be returned'),
    ]);
    const llm = new GuardedLlm(provider, { record: async () => undefined });

    await expect(
      generateFollowUp(llm, makeContext({ purpose: 'follow_up' }), input),
    ).resolves.toEqual({ error: 'provider_error' });
  });
});
