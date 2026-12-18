import { describe, expect, it, vi } from 'vitest';
import { GuardedLlm, AiNotAllowedError } from '../src/guarded-llm.js';
import { ScriptedLlmProvider } from '../src/fake-provider.js';
import { runAgentTurn } from '../src/runner.js';
import type { ToolCall } from '../src/provider.js';
import type { HistoryMessage } from '../src/config-snapshot.js';
import {
  ACTIVE_GUARD_STATE,
  chatResult,
  makeConfig,
  makeContact,
  makeContext,
  makeEnvironment,
  PRODUCT,
  TEST_NOW,
} from './fixtures.js';

function getInventoryCall(id = 'call-inventory'): ToolCall {
  return {
    id,
    name: 'get_inventory',
    arguments: JSON.stringify({ model: null }),
  };
}

function turn(
  provider: ScriptedLlmProvider,
  overrides: Partial<Parameters<typeof runAgentTurn>[0]> = {},
) {
  const env = makeEnvironment();
  const llm = new GuardedLlm(provider, { record: async () => {} });
  return {
    env,
    run: runAgentTurn({
      llm,
      ctx: makeContext(),
      model: 'gpt-4.1-mini',
      config: makeConfig(),
      contact: makeContact(),
      history: [],
      env,
      now: TEST_NOW,
      ...overrides,
    }),
  };
}

function historyMessage(
  direction: HistoryMessage['direction'],
  field: 'body' | 'caption' | 'transcript',
  value: string,
): HistoryMessage {
  return {
    direction,
    senderKind: direction === 'in' ? 'contact' : 'ai',
    type: 'text',
    body: field === 'body' ? value : null,
    caption: field === 'caption' ? value : null,
    transcript: field === 'transcript' ? value : null,
    imageUrl: null,
    createdAt: TEST_NOW.toISOString(),
  };
}

describe('runAgentTurn', () => {
  it('drops financiamento from a scripted reply while keeping other messages', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(
        JSON.stringify({
          messages: [
            'Não trabalhamos com financiamento.',
            'A ZTX está disponível na cor vermelha.',
          ],
          notes: [],
        }),
      ),
    ]);

    const { run } = turn(provider);
    const result = await run;

    expect(result.messages).toEqual(['A ZTX está disponível na cor vermelha.']);
    expect(result.dropped).toContainEqual({
      text: 'Não trabalhamos com financiamento.',
      reason: 'financing',
    });
  });

  it('does not call the LLM after takeover and stops if takeover happens between rounds', async () => {
    const deniedProvider = new ScriptedLlmProvider([
      chatResult(
        JSON.stringify({ messages: ['Não deve responder.'], notes: [] }),
      ),
    ]);
    const denied = turn(deniedProvider, {
      ctx: makeContext({
        loadGuardState: async () => ({
          ...ACTIVE_GUARD_STATE,
          assigneeKind: 'user',
        }),
      }),
    });

    await expect(denied.run).rejects.toMatchObject({
      name: 'AiNotAllowedError',
      reason: 'human_assigned',
    });
    expect(deniedProvider.requests).toHaveLength(0);

    const states = [
      ACTIVE_GUARD_STATE,
      { ...ACTIVE_GUARD_STATE, assigneeKind: 'user' as const },
    ];
    const takeoverProvider = new ScriptedLlmProvider([
      chatResult(null, [getInventoryCall()]),
      chatResult(
        JSON.stringify({ messages: ['Não deve responder.'], notes: [] }),
      ),
    ]);
    const takeover = turn(takeoverProvider, {
      ctx: makeContext({
        loadGuardState: async () => states.shift() ?? ACTIVE_GUARD_STATE,
      }),
    });

    await expect(takeover.run).rejects.toBeInstanceOf(AiNotAllowedError);
    expect(takeoverProvider.requests).toHaveLength(1);
  });

  it('refreshes the contact snapshot after update_contact before the next round', async () => {
    const updatedContact = makeContact({
      name: 'Marina',
      city: 'Goiânia',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        {
          id: 'call-update',
          name: 'update_contact',
          arguments: JSON.stringify({
            name: 'Marina',
            city: 'Goiânia',
            model_interest: PRODUCT.label,
          }),
        },
      ]),
      chatResult(JSON.stringify({ messages: ['Olá, Marina!'], notes: [] })),
    ]);
    const env = makeEnvironment([PRODUCT], updatedContact);
    const llm = new GuardedLlm(provider, { record: async () => {} });

    const result = await runAgentTurn({
      llm,
      ctx: makeContext(),
      model: 'gpt-4.1-mini',
      config: makeConfig(),
      contact: makeContact(),
      history: [historyMessage('in', 'body', 'Quero a ZTX Pro')],
      env,
      now: TEST_NOW,
    });

    expect(provider.requests).toHaveLength(2);
    expect(provider.requests[0]!.messages[0]!.content).toContain(
      '- Nome: não informado',
    );
    expect(provider.requests[1]!.messages[0]!.content).toContain(
      '- Nome: Marina',
    );
    expect(provider.requests[1]!.messages[0]!.content).toContain(
      '- Cidade: Goiânia',
    );
    expect(provider.requests[1]!.messages[0]!.content).toContain(
      `- Modelo de interesse: ${PRODUCT.label}`,
    );
    expect(result.messages).toEqual(['Olá, Marina!']);
  });

  it('passes the updated contact snapshot to visit scheduling and hands off', async () => {
    const updatedContact = makeContact({
      name: 'Marina',
      city: 'Goiânia',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        {
          id: 'call-update',
          name: 'update_contact',
          arguments: JSON.stringify({
            name: 'Marina',
            city: 'Goiânia',
            model_interest: PRODUCT.label,
          }),
        },
        {
          id: 'call-visit',
          name: 'schedule_visit',
          arguments: JSON.stringify({
            starts_at: '2026-12-18T10:00:00-03:00',
            model: PRODUCT.label,
          }),
        },
      ]),
      chatResult(JSON.stringify({ messages: ['Visita marcada.'], notes: [] })),
    ]);
    const env = makeEnvironment([PRODUCT], updatedContact);
    const { run } = turn(provider, {
      env,
      history: [historyMessage('in', 'body', 'Quero a ZTX Pro')],
    });

    const result = await run;

    expect(env.scheduleVisit).toHaveBeenCalledWith({
      startsAt: '2026-12-18T10:00:00-03:00',
      productId: PRODUCT.productId,
    });
    expect(result.handoff).toEqual({
      reason: 'visit_scheduled',
      qualificationComplete: true,
      source: 'visit_scheduled',
    });
  });

  it.each(['body', 'caption', 'transcript'] as const)(
    'uses inbound %s text as customer model evidence',
    async (field) => {
      const updatedContact = makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      });
      const provider = new ScriptedLlmProvider([
        chatResult(null, [
          {
            id: 'call-update',
            name: 'update_contact',
            arguments: JSON.stringify({
              name: null,
              city: null,
              model_interest: PRODUCT.label,
            }),
          },
        ]),
        chatResult(JSON.stringify({ messages: ['Entendi.'], notes: [] })),
      ]);
      const env = makeEnvironment([PRODUCT], updatedContact);
      const { run } = turn(provider, {
        env,
        history: [historyMessage('in', field, 'Quero ZTX Pro')],
      });

      const result = await run;

      expect(result.toolCalls[0]?.result).toEqual(updatedContact);
      expect(env.updateContact).toHaveBeenCalledWith({
        modelInterestProductId: PRODUCT.productId,
      });
    },
  );

  it('does not count outbound text as customer model evidence', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        {
          id: 'call-update',
          name: 'update_contact',
          arguments: JSON.stringify({
            name: null,
            city: null,
            model_interest: PRODUCT.label,
          }),
        },
      ]),
      chatResult(JSON.stringify({ messages: ['Entendi.'], notes: [] })),
    ]);
    const env = makeEnvironment([PRODUCT]);
    const { run } = turn(provider, {
      env,
      history: [historyMessage('out', 'body', 'Quero ZTX Pro')],
    });

    const result = await run;

    expect(result.toolCalls[0]?.result).toEqual({
      error: 'not_said_by_customer',
    });
    expect(env.updateContact).toHaveBeenCalledWith({});
  });

  it('refreshes inventory after product photos are sent', async () => {
    const emptyProduct = {
      ...PRODUCT,
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        {
          id: 'call-photo',
          name: 'send_product_photos',
          arguments: JSON.stringify({
            model: PRODUCT.label,
            color: 'Vermelha',
            max: 2,
          }),
        },
      ]),
      chatResult(JSON.stringify({ messages: ['Enviei as fotos.'], notes: [] })),
    ]);
    const env = makeEnvironment([PRODUCT]);
    vi.mocked(env.getInventory)
      .mockResolvedValueOnce([PRODUCT])
      .mockResolvedValueOnce([emptyProduct]);
    const llm = new GuardedLlm(provider, { record: async () => {} });

    await runAgentTurn({
      llm,
      ctx: makeContext(),
      model: 'gpt-4.1-mini',
      config: makeConfig(),
      contact: makeContact(),
      history: [],
      env,
      now: TEST_NOW,
    });

    expect(env.getInventory).toHaveBeenCalledTimes(2);
    expect(provider.requests[1]!.messages[0]!.content).toContain(
      '- Nenhum modelo com estoque no momento.',
    );
  });

  it('forces handoff for transfer text and removes the transfer sentence', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(
        JSON.stringify({
          messages: [
            'Vou te passar para um vendedor.',
            'Posso ajudar com as cores disponíveis.',
          ],
          notes: [],
        }),
      ),
    ]);
    const { run } = turn(provider);
    const result = await run;

    expect(result.handoff).toEqual({
      reason: 'other',
      qualificationComplete: false,
      source: 'forced_transfer_text',
    });
    expect(result.messages).toEqual(['Posso ajudar com as cores disponíveis.']);
  });

  it('drops transfer text before splitting and forces handoff', async () => {
    const transferMessage =
      'Já posso explicar as diferenças entre os modelos e as cores disponíveis. Vou te passar para um vendedor.';
    const provider = new ScriptedLlmProvider([
      chatResult(JSON.stringify({ messages: [transferMessage], notes: [] })),
    ]);
    const { run } = turn(provider, {
      config: makeConfig({ max_message_chars: 100 }),
    });
    const result = await run;

    expect(result.handoff).toEqual({
      reason: 'other',
      qualificationComplete: false,
      source: 'forced_transfer_text',
    });
    expect(result.messages).toEqual([]);
    expect(result.dropped).toContainEqual({
      text: transferMessage,
      reason: 'transfer',
    });
  });

  it('blocks prices and forces handoff only when price disclosure is disabled', async () => {
    const priceReply = JSON.stringify({
      messages: ['A scooter custa R$ 12.500.', 'Posso mostrar as cores.'],
      notes: [],
    });
    const blockedProvider = new ScriptedLlmProvider([chatResult(priceReply)]);
    const blocked = turn(blockedProvider);
    const blockedResult = await blocked.run;

    expect(blockedResult.handoff).toEqual({
      reason: 'price_question',
      qualificationComplete: false,
      source: 'forced_price',
    });
    expect(blockedResult.messages).toEqual(['Posso mostrar as cores.']);
    expect(blockedResult.dropped).toContainEqual({
      text: 'A scooter custa R$ 12.500.',
      reason: 'price',
    });

    const allowedProvider = new ScriptedLlmProvider([chatResult(priceReply)]);
    const allowed = turn(allowedProvider, {
      config: makeConfig({ can_state_prices: true }),
    });
    const allowedResult = await allowed.run;
    expect(allowedResult.handoff).toBeNull();
    expect(allowedResult.messages).toContain('A scooter custa R$ 12.500.');
  });

  it('forces handoff after core qualification while keeping this turn messages', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(JSON.stringify({ messages: ['Olá, Paulo.'], notes: [] })),
    ]);
    const { run } = turn(provider, {
      config: makeConfig({ handoff_on_qualified: true }),
      contact: makeContact({
        name: 'Paulo',
        city: 'Anápolis',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
    });
    const result = await run;

    expect(result.handoff).toEqual({
      reason: 'qualified',
      qualificationComplete: true,
      source: 'forced_qualified',
    });
    expect(result.messages).toEqual(['Olá, Paulo.']);
  });

  it('does not force a qualified handoff when it is disabled', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(JSON.stringify({ messages: ['Olá, Paulo.'], notes: [] })),
    ]);
    const { run } = turn(provider, {
      config: makeConfig({ handoff_on_qualified: false }),
      contact: makeContact({
        name: 'Paulo',
        city: 'Anápolis',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
    });

    expect((await run).handoff).toBeNull();
  });

  it('does not force a qualified handoff when a core field is missing', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(JSON.stringify({ messages: ['Olá, Paulo.'], notes: [] })),
    ]);
    const { run } = turn(provider, {
      contact: makeContact({ name: 'Paulo', city: 'Anápolis' }),
    });

    expect((await run).handoff).toBeNull();
  });

  it('preserves a tool handoff instead of replacing it with a qualified handoff', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        {
          id: 'call-handoff',
          name: 'handoff',
          arguments: JSON.stringify({
            reason: 'human_request',
            qualification_complete: false,
          }),
        },
      ]),
      chatResult(
        JSON.stringify({ messages: ['Vou continuar por aqui.'], notes: [] }),
      ),
    ]);
    const { run } = turn(provider, {
      contact: makeContact({
        name: 'Paulo',
        city: 'Anápolis',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
    });

    const result = await run;

    expect(result.handoff).toEqual({
      reason: 'human_request',
      qualificationComplete: false,
      source: 'tool',
    });
    expect(result.messages).toEqual(['Vou continuar por aqui.']);
  });

  it('retries invalid JSON once and reports invalid_output after the retry', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult('não é JSON'),
      chatResult('ainda não é JSON'),
    ]);
    const { run } = turn(provider);
    const result = await run;

    expect(result.rounds).toBe(2);
    expect(result.error).toBe('invalid_output');
    expect(result.messages).toEqual([]);
    expect(provider.requests[1]!.messages.at(-1)).toEqual({
      role: 'user',
      content: 'Responda apenas no formato JSON pedido.',
    });
  });

  it('requires notes and rejects a missing notes field', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(JSON.stringify({ messages: ['Olá.'] })),
      chatResult(JSON.stringify({ messages: ['Olá.'] })),
    ]);
    const { run } = turn(provider);
    const result = await run;

    expect(result.error).toBe('invalid_output');
    expect(result.notes).toEqual([]);
    expect(result.messages).toEqual([]);
  });

  it('rejects notes that are not an array of strings', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(JSON.stringify({ messages: ['Olá.'], notes: [1] })),
      chatResult(JSON.stringify({ messages: ['Olá.'], notes: [1] })),
    ]);
    const { run } = turn(provider);
    const result = await run;

    expect(result.error).toBe('invalid_output');
    expect(result.notes).toEqual([]);
    expect(result.messages).toEqual([]);
  });

  it('trims, caps and keeps notes separate from customer messages', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(
        JSON.stringify({
          messages: ['Olá.'],
          notes: [
            '  Regra: nunca falar em financiamento  ',
            '  ',
            `  ${'x'.repeat(125)}  `,
            'Nota após as três primeiras.',
          ],
        }),
      ),
    ]);
    const { run } = turn(provider);
    const result = await run;

    expect(result.messages).toEqual(['Olá.']);
    expect(result.notes).toEqual([
      'Regra: nunca falar em financiamento',
      'x'.repeat(120),
    ]);
    expect(result.dropped).toEqual([]);
  });

  it('forces a JSON answer after four tool-call rounds', async () => {
    const provider = new ScriptedLlmProvider([
      ...Array.from({ length: 4 }, (_, index) =>
        chatResult(null, [getInventoryCall(`call-inventory-${index}`)]),
      ),
      chatResult(JSON.stringify({ messages: ['Já posso ajudar.'], notes: [] })),
    ]);
    const { run } = turn(provider);
    const result = await run;

    expect(result.rounds).toBe(5);
    expect(result.error).toBeNull();
    expect(result.messages).toEqual(['Já posso ajudar.']);
    expect(result.toolCalls).toHaveLength(4);
    expect(provider.requests).toHaveLength(5);
    expect(provider.requests.map((request) => request.toolChoice)).toEqual([
      'auto',
      'auto',
      'auto',
      'auto',
      'none',
    ]);
  });

  it('does not execute tool calls from a provider that ignores the forced final round', async () => {
    const provider = new ScriptedLlmProvider([
      ...Array.from({ length: 4 }, (_, index) =>
        chatResult(null, [getInventoryCall(`call-inventory-${index}`)]),
      ),
      chatResult(null, [
        {
          id: 'call-final-photo',
          name: 'send_product_photos',
          arguments: JSON.stringify({
            model: PRODUCT.label,
            color: 'Vermelha',
            max: 2,
          }),
        },
      ]),
    ]);
    const { env, run } = turn(provider);
    const result = await run;

    expect(result.rounds).toBe(5);
    expect(result.error).toBe('too_many_rounds');
    expect(result.toolCalls).toHaveLength(4);
    expect(provider.requests).toHaveLength(5);
    expect(provider.requests[4]?.toolChoice).toBe('none');
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('forces the invalid-JSON retry when it is the last round', async () => {
    const provider = new ScriptedLlmProvider([
      ...Array.from({ length: 3 }, (_, index) =>
        chatResult(null, [getInventoryCall(`call-inventory-${index}`)]),
      ),
      chatResult('not JSON'),
      chatResult(JSON.stringify({ messages: ['Resposta final.'], notes: [] })),
    ]);
    const { run } = turn(provider);
    const result = await run;

    expect(result.rounds).toBe(5);
    expect(result.error).toBeNull();
    expect(result.messages).toEqual(['Resposta final.']);
    expect(provider.requests).toHaveLength(5);
    expect(provider.requests[4]?.toolChoice).toBe('none');
  });
});
