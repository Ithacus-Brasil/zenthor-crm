import { describe, expect, it } from 'vitest';
import { MAX_MESSAGE_CHARS } from '../src/constants.js';
import { AiNotAllowedError, GuardedLlm } from '../src/guarded-llm.js';
import { ScriptedLlmProvider } from '../src/fake-provider.js';
import {
  hasPriceMention,
  hasQuestion,
  mentionsTransferText,
  splitSentences,
} from '../src/post-process.js';
import { describeModelLine } from '../src/model-description.js';
import { runAgentTurn } from '../src/runner.js';
import type {
  HistoryMessage,
  InventoryItem,
  ReplySlots,
} from '../src/config-snapshot.js';
import type { ToolCall } from '../src/provider.js';
import type { PreviousTurn } from '../src/state.js';
import { hasForbiddenPricePhrase } from './forbidden-price-phrases.js';
import {
  ACTIVE_GUARD_STATE,
  chatResult,
  EMPTY_SLOTS,
  MODEL_INVENTORY,
  makeConfig,
  makeContact,
  makeContext,
  makeEnvironment,
  makeHistoryMessage,
  PRODUCT,
  TEST_NOW,
} from './fixtures.js';

function finalResponse(messages: string[], slots: Partial<ReplySlots> = {}) {
  return chatResult(
    JSON.stringify({
      messages,
      notes: [],
      slots: { ...EMPTY_SLOTS, ...slots },
    }),
    [],
    'gpt-4.1-mini',
    false,
  );
}

function v2Response(
  messages: string[],
  plan: Record<string, unknown> = {},
  slots: Partial<ReplySlots> = {},
) {
  return chatResult(
    JSON.stringify({
      plan: {
        customer_wants: 'saber sobre a moto',
        open_customer_questions: [],
        goal_now: 'answer',
        ask_slot: null,
        ask_style: null,
        faq_used: null,
        why: 'Responder à dúvida antes de qualificar.',
        ...plan,
      },
      messages,
      slots: { ...EMPTY_SLOTS, ...slots },
    }),
    [],
    'gpt-4.1-mini',
    false,
  );
}

function getInventoryCall(id = 'call-inventory'): ToolCall {
  return {
    id,
    name: 'get_inventory',
    arguments: JSON.stringify({ model: null }),
  };
}

function toolCall(name: string, args: unknown, id = 'call-1'): ToolCall {
  return { id, name, arguments: JSON.stringify(args) };
}

function turn(
  provider: ScriptedLlmProvider,
  overrides: Partial<Parameters<typeof runAgentTurn>[0]> = {},
) {
  const env = overrides.env ?? makeEnvironment();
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
      previousTurns: [],
      agentVersion: 'v1',
      env,
      now: TEST_NOW,
      ...overrides,
    }),
  };
}

function inbound(body: string): HistoryMessage {
  return makeHistoryMessage({ body });
}

function outboundAi(body: string): HistoryMessage {
  return makeHistoryMessage({ direction: 'out', senderKind: 'ai', body });
}

function transferStagingContact() {
  return makeContact({
    name: 'Pedro',
    modelInterest: {
      productId: PRODUCT.productId,
      label: PRODUCT.label,
    },
  });
}

function transferStagingHistory(lastInbound: string): HistoryMessage[] {
  return [
    inbound('oi'),
    outboundAi(`Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`),
    outboundAi(
      'Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?',
    ),
    inbound(lastInbound),
  ];
}

function descriptionInventory(): InventoryItem[] {
  return [
    {
      ...PRODUCT,
      productId: 'description-ztr',
      label: 'Zenthor ZTR',
      rangeKm: 70,
      maxLoadKg: 200,
      ipRating: 'IP67',
    },
    {
      ...PRODUCT,
      productId: 'description-ztx',
      label: 'Zenthor ZTX',
      rangeKm: 80,
      maxLoadKg: 200,
      ipRating: 'IP67',
    },
    {
      ...PRODUCT,
      productId: 'description-zws',
      label: 'Zenthor ZWS',
      rangeKm: 80,
      maxLoadKg: 200,
      ipRating: 'IP67',
    },
  ];
}

function setStock(
  inventory: InventoryItem[],
  inStockProductIds: string[],
): InventoryItem[] {
  const inStockIds = new Set(inStockProductIds);
  return inventory.map((item) => ({
    ...item,
    colors: item.colors.map((color) => ({
      ...color,
      quantity: inStockIds.has(item.productId) ? 1 : 0,
    })),
  }));
}

function greetedHistory(message: string): HistoryMessage[] {
  const welcome = `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`;
  return [
    inbound('oi'),
    outboundAi(welcome),
    outboundAi('Como posso te ajudar?'),
    inbound(message),
  ];
}

function qualificationTurn(
  askSlot: 'name' | 'model' | 'city',
  createdAt: string,
): PreviousTurn {
  return {
    createdAt,
    plan: {
      customer_wants: 'qualificar',
      open_customer_questions: [],
      goal_now: 'answer',
      ask_slot: askSlot,
      ask_style: 'first',
      faq_used: null,
      why: 'Perguntar a próxima informação de qualificação.',
    },
    toolCalls: [],
  };
}

describe('runAgentTurn', () => {
  it('does not call the LLM after takeover and stops if takeover happens between rounds', async () => {
    const deniedProvider = new ScriptedLlmProvider([
      finalResponse(['Não deve responder.']),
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
      finalResponse(['Não deve responder.']),
    ]);
    const takeover = turn(takeoverProvider, {
      ctx: makeContext({
        loadGuardState: async () => states.shift() ?? ACTIVE_GUARD_STATE,
      }),
    });

    await expect(takeover.run).rejects.toBeInstanceOf(AiNotAllowedError);
    expect(takeoverProvider.requests).toHaveLength(1);
  });

  it('applies structured slots and uses the updated contact for handoff', async () => {
    const updatedContact = makeContact({
      name: 'Marina',
      city: 'Goiânia',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
      inGoiania: true,
      purchaseType: 'own_use',
      paymentInterest: ['pix'],
      colorInterest: 'Azul petróleo',
      usage: 'both',
      dailyDistanceKm: 24,
    });
    const provider = new ScriptedLlmProvider([
      finalResponse(['Entendi, Marina.'], {
        name: '  Marina  ',
        city: ' Goiânia ',
        model_interest: PRODUCT.label,
        color: ' Azul petróleo ',
        in_goiania: true,
        purchase_type: 'own_use',
        payment_interest: ['pix'],
        usage: 'both',
        daily_distance_km: 24,
      }),
    ]);
    const env = makeEnvironment([PRODUCT], updatedContact);
    const { run } = turn(provider, {
      env,
      history: [
        inbound(
          'Meu nome é Marina, moro em Goiânia e quero a ZTX Pro azul petróleo para uso próprio. Posso ir à loja e rodo 24 km por dia.',
        ),
      ],
    });

    const result = await run;

    expect(env.updateContact).toHaveBeenCalledWith({
      name: 'Marina',
      city: 'Goiânia',
      modelInterestProductId: PRODUCT.productId,
      inGoiania: true,
      purchaseType: 'own_use',
      paymentInterest: ['pix'],
      colorInterest: 'Azul petróleo',
      usage: 'both',
      dailyDistanceKm: 24,
    });
    expect(result.contact).toEqual(updatedContact);
    expect(result.qualificationComplete).toBe(true);
    expect(result.slots).toMatchObject({
      name: '  Marina  ',
      model_interest: PRODUCT.label,
      daily_distance_km: 24,
    });
    expect(result.toolCalls.at(-1)).toEqual({
      name: 'slots',
      arguments: result.slots,
      result: updatedContact,
    });
    expect(result.handoff).toEqual({
      reason: 'qualified',
      qualificationComplete: true,
      question: null,
      source: 'forced_qualified',
    });
  });

  it('marks completed slots without handing off when qualified handoffs are disabled', async () => {
    const updatedContact = makeContact({
      name: 'Marina',
      city: 'Goiânia',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      finalResponse(['Perfeito, Marina.'], {
        name: 'Marina',
        city: 'Goiânia',
        model_interest: PRODUCT.label,
      }),
    ]);
    const env = makeEnvironment([PRODUCT], updatedContact);
    const { run } = turn(provider, {
      env,
      config: makeConfig({ handoff_on_qualified: false }),
      history: [inbound('Meu nome é Marina e moro em Goiânia.')],
    });

    const result = await run;

    expect(result.qualificationComplete).toBe(true);
    expect(result.handoff).toBeNull();
  });

  it('does not mark a qualification complete while a slot is missing', async () => {
    const updatedContact = makeContact({
      name: 'Marina',
      city: 'Goiânia',
    });
    const provider = new ScriptedLlmProvider([
      finalResponse(['Perfeito, Marina.'], {
        name: 'Marina',
        city: 'Goiânia',
      }),
    ]);
    const env = makeEnvironment([PRODUCT], updatedContact);
    const { run } = turn(provider, {
      env,
      config: makeConfig({ handoff_on_qualified: false }),
      history: [inbound('Meu nome é Marina e moro em Goiânia.')],
    });

    const result = await run;

    expect(result.qualificationComplete).toBe(false);
    expect(result.handoff).toBeNull();
  });

  it('replaces a model-asserted qualified handoff flag with the contact state', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'qualified',
          qualification_complete: true,
          question: null,
        }),
      ]),
      finalResponse(['Vou conferir.']),
    ]);
    const { run } = turn(provider, {
      contact: makeContact({ name: 'Marina', city: 'Goiânia' }),
    });

    const result = await run;

    expect(result.handoff).toMatchObject({
      reason: 'qualified',
      qualificationComplete: false,
    });
    expect(result.qualificationComplete).toBe(false);
  });

  it('cancels a premature qualified handoff and asks the city', async () => {
    const updatedContact = makeContact({
      name: 'Pedro',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const transferMessage =
      'Obrigado, Pedro. Já estou encaminhando seu interesse no modelo Zenthor ZTX para o nosso time de vendas.';
    const cityQuestion =
      'Você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.';
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'qualified',
          qualification_complete: true,
          question: null,
        }),
      ]),
      v2Response([transferMessage], { goal_now: 'handoff' }, { name: 'Pedro' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      env: makeEnvironment([PRODUCT], updatedContact),
      history: [
        inbound('oi'),
        outboundAi(
          `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`,
        ),
        outboundAi(
          'Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?',
        ),
        inbound('Pedro'),
      ],
      now: new Date('2026-12-20T15:00:00.000Z'),
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual([cityQuestion]);
    expect(result.messages.some(mentionsTransferText)).toBe(false);
    expect(result.plan).toMatchObject({
      goal_now: 'qualify',
      ask_slot: 'city',
    });
    expect(result.violations.flatMap(({ codes }) => codes)).toEqual(
      expect.arrayContaining(['premature_handoff', 'missing_question']),
    );
  });

  it('keeps a qualified handoff when name, model, and city are known', async () => {
    const contact = makeContact({
      name: 'Pedro',
      city: 'Rio Verde',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'qualified',
          qualification_complete: true,
          question: null,
        }),
      ]),
      v2Response(['Perfeito, Pedro.'], { goal_now: 'handoff' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact,
      env: makeEnvironment([PRODUCT], contact),
      history: greetedHistory('E a garantia?'),
    });

    const result = await run;

    expect(result.handoff).toMatchObject({
      reason: 'qualified',
      qualificationComplete: true,
    });
    expect(result.qualificationComplete).toBe(true);
    expect(result.messages).toEqual(['Perfeito, Pedro.']);
  });

  it('keeps a qualified handoff when the unknown name slot is settled', async () => {
    const contact = makeContact({
      city: 'Rio Verde',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const transferMessage =
      'Já estou encaminhando seu interesse no modelo Zenthor ZTX para o nosso time de vendas.';
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'qualified',
          qualification_complete: true,
          question: null,
        }),
      ]),
      v2Response([transferMessage], { goal_now: 'handoff' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact,
      env: makeEnvironment([PRODUCT], contact),
      history: greetedHistory('E a garantia?'),
      now: new Date('2026-12-20T15:00:00.000Z'),
      previousTurns: [
        {
          createdAt: '2026-12-15T14:58:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify' as const,
            ask_slot: 'name' as const,
            ask_style: 'first' as const,
            faq_used: null,
            why: 'Qualificar o contato.',
          },
          toolCalls: [],
        },
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify' as const,
            ask_slot: 'name' as const,
            ask_style: 'rephrase' as const,
            faq_used: null,
            why: 'Qualificar o contato.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.handoff).toMatchObject({
      reason: 'qualified',
      qualificationComplete: false,
    });
    expect(result.messages).toEqual([
      'Nosso time te chama assim que a loja abrir.',
    ]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'premature_handoff',
    );
  });

  it('does not mark a qualification complete on a provider error', async () => {
    const provider = new ScriptedLlmProvider([new Error('provider failed')]);
    const { run } = turn(provider, {
      contact: makeContact({
        name: 'Marina',
        city: 'Goiânia',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
    });

    const result = await run;

    expect(result.error).toBe('provider_error');
    expect(result.qualificationComplete).toBe(false);
  });

  it('does not force a qualified v2 handoff on a provider error when slots are complete', async () => {
    const provider = new ScriptedLlmProvider([new Error('provider failed')]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        name: 'Marina',
        city: 'Goiânia',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
    });

    const result = await run;

    expect(result.error).toBe('provider_error');
    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual([]);
    expect(result.qualificationComplete).toBe(false);
  });

  it('does not add a qualification question after a v2 provider error', async () => {
    const provider = new ScriptedLlmProvider([new Error('provider failed')]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        name: 'Marina',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
    });

    const result = await run;

    expect(result.error).toBe('provider_error');
    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual([]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_question',
    );
  });

  it('keeps a cannot-answer handoff qualified when a later provider call fails', async () => {
    const contact = makeContact({
      name: 'Marina',
      city: 'Goiânia',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'cannot_answer',
          qualification_complete: true,
          question: 'REVISAO   da bateria?',
        }),
      ]),
      new Error('provider failed'),
    ]);
    const { run } = turn(provider, {
      contact,
      history: [inbound('Qual é a revisão da bateria?')],
    });

    const result = await run;

    expect(result.error).toBe('provider_error');
    expect(result.handoff).toMatchObject({
      reason: 'cannot_answer',
      qualificationComplete: true,
    });
    expect(result.qualificationComplete).toBe(false);
  });

  it('allows a seller first name that the customer gives in the same turn', async () => {
    const provider = new ScriptedLlmProvider([
      finalResponse(['Prazer, Carlos!'], { name: 'Carlos' }),
    ]);
    const config = makeConfig();
    config.sellerFirstNames = ['Carlos'];
    const { run } = turn(provider, {
      config,
      history: [inbound('sou o Carlos')],
    });

    const result = await run;

    expect(result.messages).toEqual(['Prazer, Carlos!']);
    expect(result.violations).toEqual([]);
  });

  it('does not exempt a seller name from an ungrounded name slot', async () => {
    const provider = new ScriptedLlmProvider([
      finalResponse(['Prazer, Carlos!'], { name: 'Carlos' }),
      finalResponse(['Olá!']),
    ]);
    const config = makeConfig();
    config.sellerFirstNames = ['Carlos'];
    const { run } = turn(provider, {
      config,
      history: [inbound('Quero conhecer as opções disponíveis.')],
    });

    const result = await run;

    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['seller_name'],
    });
    expect(provider.requests).toHaveLength(2);
  });

  it('does not call updateContact when the extracted slots are unchanged', async () => {
    const provider = new ScriptedLlmProvider([finalResponse(['Olá.'])]);
    const { env, run } = turn(provider, {
      contact: makeContact({
        name: 'Ana',
        city: 'Goiânia',
        inGoiania: true,
      }),
    });

    const result = await run;

    expect(env.updateContact).not.toHaveBeenCalled();
    expect(result.toolCalls.at(-1)).toEqual({
      name: 'slots',
      arguments: EMPTY_SLOTS,
      result: { skipped: 'no_changes' },
    });
  });

  it('does not save a model that the customer did not mention', async () => {
    const provider = new ScriptedLlmProvider([
      finalResponse(['Posso ajudar a escolher.'], {
        model_interest: PRODUCT.label,
      }),
    ]);
    const { env, run } = turn(provider, {
      history: [inbound('Quero conhecer as opções disponíveis.')],
    });

    const result = await run;

    expect(env.updateContact).not.toHaveBeenCalled();
    expect(result.toolCalls.at(-1)?.result).toEqual({ skipped: 'no_changes' });
  });

  it('retries a content violation with the exact correction and sends a valid reply', async () => {
    const first = finalResponse(['Temos financiamento para esse modelo.']);
    const provider = new ScriptedLlmProvider([
      first,
      finalResponse(['Posso mostrar as cores disponíveis.']),
    ]);
    const { run } = turn(provider);

    const result = await run;

    expect(provider.requests).toHaveLength(2);
    expect(provider.requests[1]?.messages.slice(-2)).toEqual([
      { role: 'assistant', content: first.content },
      {
        role: 'user',
        content:
          'Reescreva a resposta corrigindo: não ofereça financiamento. Responda no mesmo formato JSON.',
      },
    ]);
    expect(result.messages).toEqual(['Posso mostrar as cores disponíveis.']);
    expect(result.violations).toEqual([{ attempt: 1, codes: ['financing'] }]);
  });

  it('uses a safe cannot-answer handoff after a second non-price violation', async () => {
    const updatedContact = makeContact({ name: 'Marina' });
    const provider = new ScriptedLlmProvider([
      finalResponse(['Temos financiamento.']),
      finalResponse(['Oferecemos crédito pessoal.'], { name: 'Marina' }),
    ]);
    const env = makeEnvironment([PRODUCT], updatedContact);
    const { run } = turn(provider, {
      env,
      history: [inbound('Meu nome é Marina.')],
    });

    const result = await run;

    expect(result.messages).toEqual([]);
    expect(result.handoff).toEqual({
      reason: 'cannot_answer',
      qualificationComplete: false,
      question: 'Meu nome é Marina.',
      source: 'forced_invalid_reply',
    });
    expect(result.violations).toEqual([
      { attempt: 1, codes: ['financing'] },
      { attempt: 2, codes: ['loan'] },
    ]);
    expect(env.updateContact).toHaveBeenCalledWith({ name: 'Marina' });
    expect(result.contact).toEqual(updatedContact);
    expect(result.slots).toMatchObject({ name: 'Marina' });
  });

  it('keeps qualification complete on a forced cannot-answer handoff', async () => {
    const contact = makeContact({
      name: 'Marina',
      city: 'Goiânia',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      finalResponse(['Temos financiamento.']),
      finalResponse(['Oferecemos crédito pessoal.']),
    ]);
    const { run } = turn(provider, { contact });

    const result = await run;

    expect(result.handoff).toMatchObject({
      reason: 'cannot_answer',
      qualificationComplete: true,
      source: 'forced_invalid_reply',
    });
    expect(result.qualificationComplete).toBe(true);
  });

  it('falls back safely when a reply violation occurs on the last allowed round', async () => {
    const provider = new ScriptedLlmProvider([
      ...Array.from({ length: 4 }, (_, index) =>
        chatResult(null, [getInventoryCall(`call-inventory-${index}`)]),
      ),
      finalResponse(['Temos financiamento.']),
    ]);
    const { run } = turn(provider);

    const result = await run;

    expect(result.rounds).toBe(5);
    expect(result.messages).toEqual([]);
    expect(result.handoff).toEqual({
      reason: 'cannot_answer',
      qualificationComplete: false,
      question: null,
      source: 'forced_invalid_reply',
    });
    expect(result.violations).toEqual([{ attempt: 1, codes: ['financing'] }]);
  });

  it('sends a grouped v2 reply without fallback on the last allowed round', async () => {
    const grouped =
      'O Zenthor ZTX Pro e o Zenthor ZWS têm autonomia de cerca de 80 km.';
    const provider = new ScriptedLlmProvider([
      ...Array.from({ length: 4 }, (_, index) =>
        chatResult(null, [getInventoryCall(`call-inventory-${index}`)]),
      ),
      v2Response([grouped]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(MODEL_INVENTORY),
      history: greetedHistory('Quais são as especificações?'),
    });

    const result = await run;

    expect(result.rounds).toBe(5);
    expect(result.messages).toEqual([
      grouped,
      'Qual modelo te interessou mais?',
    ]);
    expect(result.handoff).toBeNull();
    expect(result.violations).toEqual([
      { attempt: 1, codes: ['grouped_models', 'missing_question'] },
    ]);
  });

  it('uses the price handoff path when the retry still violates only price rules', async () => {
    const provider = new ScriptedLlmProvider([
      finalResponse(['A scooter custa R$ 12.500.']),
      finalResponse(['A parcela fica em 10x.', 'Posso mostrar as cores.']),
    ]);
    const { run } = turn(provider);

    const result = await run;

    expect(result.messages).toEqual([
      'Posso mostrar as cores.',
      'Um dos nossos vendedores já te chama aqui.',
    ]);
    expect(result.handoff).toEqual({
      reason: 'price_question',
      qualificationComplete: false,
      question: null,
      source: 'forced_price',
    });
    expect(result.violations).toEqual([
      { attempt: 1, codes: ['price'] },
      { attempt: 2, codes: ['price'] },
    ]);
  });

  it('always uses the price handoff when price disclosure is disabled', async () => {
    const provider = new ScriptedLlmProvider([
      finalResponse(['A scooter custa R$ 12.500.']),
      finalResponse(['O valor fica em 10x.']),
    ]);
    const { run } = turn(provider, {
      config: makeConfig({ can_state_prices: false }),
      history: [inbound('Quanto custa?')],
    });

    const result = await run;

    expect(result.handoff?.reason).toBe('price_question');
    expect(result.messages).toContain(
      'Um dos nossos vendedores já te chama aqui.',
    );
  });

  it('keeps a cannot-answer question grounded in this turn', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'cannot_answer',
          qualification_complete: false,
          question: 'REVISAO   da bateria?',
        }),
      ]),
      finalResponse(['Vou confirmar essa informação.']),
    ]);
    const { run } = turn(provider, {
      history: [inbound('Qual é a revisão da bateria?')],
    });

    const result = await run;

    expect(result.handoff).toMatchObject({
      reason: 'cannot_answer',
      question: 'REVISAO   da bateria?',
    });
  });

  it('falls back to the last current-turn customer text and truncates it', async () => {
    const currentText = 'x'.repeat(550);
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'cannot_answer',
          qualification_complete: false,
          question: 'pergunta de outra conversa',
        }),
      ]),
      finalResponse(['Vou verificar.']),
    ]);
    const { run } = turn(provider, {
      history: [
        inbound('A pergunta antiga é diferente.'),
        makeHistoryMessage({
          direction: 'out',
          senderKind: 'ai',
          body: 'Resposta anterior.',
        }),
        inbound(currentText),
      ],
    });

    const result = await run;

    expect(result.handoff?.question).toBe('x'.repeat(500));
  });

  it.each(['workshop', 'resale', 'financing'] as const)(
    'passes the %s handoff reason through and drops unrelated questions',
    async (reason) => {
      const provider = new ScriptedLlmProvider([
        chatResult(null, [
          toolCall('handoff', {
            reason,
            qualification_complete: false,
            question: 'Pergunta que não deve ser salva',
          }),
        ]),
        finalResponse(['Entendi.']),
      ]);
      const { run } = turn(provider, {
        config: makeConfig(),
        contact: makeContact({ status: 'customer' }),
        history: [inbound('Preciso de ajuda.')],
      });

      const result = await run;

      expect(result.handoff).toMatchObject({ reason, question: null });
    },
  );

  it.each([
    {
      reason: 'spam',
      messages: ['Obrigado pelo contato.'],
      expected: [],
    },
    {
      reason: 'no_interest',
      messages: ['Posso transferir você para um vendedor.', 'Tudo bem!'],
      expected: [],
    },
    {
      reason: 'wrong_number',
      messages: ['Um vendedor vai te chamar em breve.'],
      expected: [],
    },
    {
      reason: 'financing',
      messages: ['Sem problemas! Se mudar de ideia, é só chamar.'],
      expected: [],
    },
    {
      reason: 'just_curious',
      messages: ['Fique à vontade! Quando quiser saber mais, é só chamar.'],
      expected: [],
    },
    {
      reason: 'other_city',
      messages: ['Entendo.', 'Posso ajudar com outra opção?'],
      expected: ['Entendo.', 'Posso ajudar com outra opção?'],
    },
  ])(
    'applies the safe handoff message policy for $reason',
    async ({ reason, messages, expected }) => {
      const provider = new ScriptedLlmProvider([
        chatResult(null, [
          toolCall('handoff', {
            reason,
            qualification_complete: false,
            question: null,
          }),
        ]),
        finalResponse(messages),
      ]);
      const { run } = turn(provider, {
        history: [inbound('Não quero continuar.')],
      });

      const result = await run;

      expect(result.messages).toEqual(expected);
    },
  );

  it('inserts an announced closing before a final question', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'human_request',
          qualification_complete: false,
          question: null,
        }),
      ]),
      finalResponse(['Posso ajudar com mais alguma coisa?']),
    ]);
    const { run } = turn(provider, {
      history: [inbound('Quero falar com uma pessoa.')],
    });

    const result = await run;

    expect(result.messages).toEqual([
      'Um dos nossos vendedores já te chama aqui.',
      'Posso ajudar com mais alguma coisa?',
    ]);
    expect(result.handoffClosingMessageIndex).toBe(0);
  });

  it('uses the opening schedule to select the closed-store message', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'human_request',
          qualification_complete: false,
          question: null,
        }),
      ]),
      finalResponse(['Vou encaminhar seu pedido.']),
    ]);
    const { run } = turn(provider, {
      now: new Date('2026-12-20T15:30:00.000Z'),
      history: [inbound('Quero falar com uma pessoa.')],
    });

    const result = await run;

    expect(result.messages).toContain(
      'Um dos nossos vendedores te chama assim que a loja abrir.',
    );
  });

  it('allows price and installment messages when price disclosure is enabled', async () => {
    const provider = new ScriptedLlmProvider([
      finalResponse(['A scooter custa R$ 12.500 e pode ser parcelada em 10x.']),
    ]);
    const { run } = turn(provider, {
      config: makeConfig({ can_state_prices: true }),
    });

    const result = await run;

    expect(result.messages).toEqual([
      'A scooter custa R$ 12.500 e pode ser parcelada em 10x.',
    ]);
    expect(result.violations).toEqual([]);
    expect(result.handoff).toBeNull();
  });

  it('drops transfer text and forces a handoff without a retry violation', async () => {
    const provider = new ScriptedLlmProvider([
      finalResponse([
        'Vou te passar para um vendedor.',
        'Posso ajudar com as cores disponíveis.',
      ]),
    ]);
    const { run } = turn(provider);

    const result = await run;

    expect(provider.requests).toHaveLength(1);
    expect(result.messages).toEqual(['Posso ajudar com as cores disponíveis.']);
    expect(result.violations).toEqual([]);
    expect(result.dropped).toContainEqual({
      text: 'Vou te passar para um vendedor.',
      reason: 'transfer',
    });
    expect(result.handoff).toEqual({
      reason: 'other',
      qualificationComplete: false,
      question: null,
      source: 'forced_transfer_text',
    });
  });

  it('drops a v2 transfer announcement and forces handoff when all slots are known', async () => {
    const transferMessage =
      'Obrigado, Pedro. Já estou encaminhando sua solicitação para um de nossos vendedores.';
    const provider = new ScriptedLlmProvider([
      v2Response([transferMessage]),
      v2Response([transferMessage]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        name: 'Pedro',
        city: 'Goiânia',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: transferStagingHistory('Pedro'),
      now: new Date('2026-12-20T15:30:00.000Z'),
    });

    const result = await run;

    expect(provider.requests).toHaveLength(2);
    expect(result.dropped).toContainEqual({
      text: transferMessage,
      reason: 'transfer',
    });
    expect(result.handoff).toMatchObject({
      reason: 'other',
      source: 'forced_transfer_text',
    });
    expect(result.messages).toEqual([
      'Nosso time te chama assim que a loja abrir.',
    ]);
    expect(result.messages.flatMap(splitSentences).filter(hasQuestion)).toEqual(
      [],
    );
  });

  it('asks the city instead of forcing a v2 transfer before qualification is complete', async () => {
    const transferMessage =
      'Obrigado, Pedro. Já estou encaminhando sua solicitação para um de nossos vendedores.';
    const cityQuestion =
      'Você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.';
    const provider = new ScriptedLlmProvider([
      v2Response([transferMessage]),
      v2Response([transferMessage]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: transferStagingContact(),
      history: transferStagingHistory('Pedro'),
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual([cityQuestion]);
    expect(result.dropped).toContainEqual({
      text: transferMessage,
      reason: 'transfer',
    });
    expect(result.violations.flatMap(({ codes }) => codes)).toEqual(
      expect.arrayContaining(['premature_handoff', 'missing_question']),
    );
  });

  it('keeps a v2 transfer handoff when the customer asked for a seller', async () => {
    const transferMessage =
      'Obrigado, Pedro. Já estou encaminhando sua solicitação para um de nossos vendedores.';
    const provider = new ScriptedLlmProvider([
      v2Response([transferMessage]),
      v2Response([transferMessage]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: transferStagingContact(),
      history: transferStagingHistory('Quero falar com um vendedor'),
    });

    const result = await run;

    expect(result.handoff).toMatchObject({
      reason: 'other',
      source: 'forced_transfer_text',
    });
  });

  it.each([
    ['pode me passar pra um atendente?', true],
    ['Pode me transferir para um vendedor?', true],
    ['me encaminha pra um atendente', true],
    ['falar com alguém', true],
    ['Sou de Goiânia sim', false],
    ['Quanto custa o modelo?', false],
  ] as const)(
    'classifies person requests from the current customer text: %s',
    async (customerText, askedForPerson) => {
      const transferMessage =
        'Obrigado, Pedro. Já estou encaminhando sua solicitação para um de nossos vendedores.';
      const cityQuestion =
        'Você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.';
      const provider = new ScriptedLlmProvider([
        v2Response([transferMessage]),
        v2Response([transferMessage]),
      ]);
      const { run } = turn(provider, {
        agentVersion: 'v2',
        contact: transferStagingContact(),
        history: transferStagingHistory(customerText),
      });

      const result = await run;

      if (askedForPerson) {
        expect(result.handoff).toMatchObject({
          reason: 'other',
          source: 'forced_transfer_text',
        });
      } else {
        expect(result.handoff).toBeNull();
        expect(result.messages).toEqual([cityQuestion]);
      }
    },
  );

  it('keeps a v1 transfer handoff while city qualification is incomplete', async () => {
    const transferMessage =
      'Obrigado, Pedro. Já estou encaminhando sua solicitação para um de nossos vendedores.';
    const provider = new ScriptedLlmProvider([
      finalResponse([transferMessage]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v1',
      contact: transferStagingContact(),
      history: transferStagingHistory('Pedro'),
    });

    const result = await run;

    expect(result.handoff).toMatchObject({
      reason: 'other',
      source: 'forced_transfer_text',
    });
    expect(result.messages).not.toContain(
      'Você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.',
    );
  });

  it('passes the lineup tool through the runner and refreshes inventory', async () => {
    const secondProduct = {
      ...PRODUCT,
      productId: 'product-ztx-lite',
      label: 'Zenthor ZTX Lite',
    };
    const outOfStock = {
      ...PRODUCT,
      productId: 'product-no-stock',
      label: 'Zenthor ZTX No Stock',
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const inventory = [PRODUCT, secondProduct, outOfStock];
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      finalResponse(['Enviei as opções disponíveis.']),
    ]);
    const env = makeEnvironment(inventory);
    const { run } = turn(provider, { env });

    const result = await run;

    expect(env.sendProductPhotos).toHaveBeenCalledTimes(2);
    expect(env.sendProductPhotos).toHaveBeenNthCalledWith(1, {
      productId: PRODUCT.productId,
      variantId: 'variant-red',
      max: 1,
    });
    expect(env.sendProductPhotos).toHaveBeenNthCalledWith(2, {
      productId: secondProduct.productId,
      variantId: 'variant-red',
      max: 1,
    });
    expect(env.recordLineup).toHaveBeenCalledWith(2);
    expect(env.getInventory).toHaveBeenCalledTimes(2);
    expect(result.toolCalls[0]?.result).toEqual({
      sent: 2,
      models: [PRODUCT.label, secondProduct.label],
    });
  });

  it('allows visit scheduling when the customer can come to Goiânia', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall(
          'schedule_visit',
          {
            starts_at: '2026-12-18T10:00:00-03:00',
            model: null,
            city: null,
            in_goiania: null,
          },
          'call-visit',
        ),
      ]),
      finalResponse(['Visita marcada.']),
    ]);
    const env = makeEnvironment();
    const { run } = turn(provider, {
      env,
      contact: makeContact({ city: 'Anápolis', inGoiania: true }),
      config: makeConfig({ visit_cities: ['Goiânia'] }),
    });

    const result = await run;

    expect(env.scheduleVisit).toHaveBeenCalledOnce();
    expect(result.handoff).toEqual({
      reason: 'visit_scheduled',
      qualificationComplete: false,
      question: null,
      source: 'visit_scheduled',
    });
  });

  it('uses the updated contact after scheduling with same-turn city details', async () => {
    const updatedContact = makeContact({ city: 'Goiânia' });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall(
          'schedule_visit',
          {
            starts_at: '2026-12-18T10:00:00-03:00',
            model: null,
            city: 'Goiânia',
            in_goiania: null,
          },
          'call-visit',
        ),
      ]),
      finalResponse(['Visita marcada.']),
    ]);
    const env = makeEnvironment([PRODUCT], updatedContact);
    const { run } = turn(provider, { env, contact: makeContact() });

    const result = await run;

    expect(env.updateContact).toHaveBeenCalledWith({ city: 'Goiânia' });
    expect(result.contact).toEqual(updatedContact);
    expect(provider.requests[1]?.messages[0]?.content).toContain(
      '- Cidade: Goiânia',
    );
  });

  it('keeps the fixed greeting rule after a prior AI message', async () => {
    const provider = new ScriptedLlmProvider([
      finalResponse(['Olá novamente.']),
    ]);
    const { run } = turn(provider, {
      history: [
        makeHistoryMessage({
          direction: 'out',
          senderKind: 'ai',
          body: 'Olá.',
        }),
      ],
    });
    await run;

    const prompt = provider.requests[0]?.messages[0]?.content ?? '';
    expect(prompt).toContain('Na primeira resposta da conversa');
    expect(prompt).toContain('Não se apresente nem diga seu nome');
    expect(prompt).not.toContain('Aqui é o Z-Thor');
  });

  it('uses the same identity rules without prior AI messages', async () => {
    const provider = new ScriptedLlmProvider([finalResponse(['Olá.'])]);
    const { run } = turn(provider);
    await run;

    expect(provider.requests[0]?.messages[0]?.content).toContain(
      'Não se apresente nem diga seu nome',
    );
  });

  it('retries invalid JSON once and requires the complete strict schema', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult('não é JSON'),
      finalResponse(['Resposta válida.']),
    ]);
    const { run } = turn(provider);
    const result = await run;

    expect(result.rounds).toBe(2);
    expect(result.error).toBeNull();
    expect(result.messages).toEqual(['Resposta válida.']);
    expect(provider.requests[1]?.messages.at(-1)).toEqual({
      role: 'user',
      content: 'Responda apenas no formato JSON pedido.',
    });

    const invalid = JSON.stringify({
      messages: ['Olá.'],
      notes: [],
      slots: EMPTY_SLOTS,
      unexpected: true,
    });
    const invalidProvider = new ScriptedLlmProvider([
      chatResult(invalid, [], 'gpt-4.1-mini', false),
      chatResult(invalid, [], 'gpt-4.1-mini', false),
    ]);
    const invalidResult = await turn(invalidProvider).run;

    expect(invalidResult.error).toBe('invalid_output');
    expect(invalidResult.messages).toEqual([]);
    expect(invalidResult.slots).toBeNull();
  });

  it('forces a JSON answer after four tool-call rounds', async () => {
    const provider = new ScriptedLlmProvider([
      ...Array.from({ length: 4 }, (_, index) =>
        chatResult(null, [getInventoryCall(`call-inventory-${index}`)]),
      ),
      finalResponse(['Já posso ajudar.']),
    ]);
    const { run } = turn(provider);
    const result = await run;

    expect(result.rounds).toBe(5);
    expect(result.error).toBeNull();
    expect(result.messages).toEqual(['Já posso ajudar.']);
    expect(result.toolCalls).toHaveLength(5);
    expect(result.toolCalls.map(({ name }) => name)).toEqual([
      'get_inventory',
      'get_inventory',
      'get_inventory',
      'get_inventory',
      'slots',
    ]);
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
        toolCall(
          'send_product_photos',
          { model: PRODUCT.label, color: 'Vermelha', max: 2 },
          'call-final-photo',
        ),
      ]),
    ]);
    const { env, run } = turn(provider);
    const result = await run;

    expect(result.rounds).toBe(5);
    expect(result.error).toBe('too_many_rounds');
    expect(result.toolCalls).toHaveLength(4);
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('returns the v2 plan and exposes its why as a note', async () => {
    const plan = {
      customer_wants: 'comparar autonomia',
      open_customer_questions: ['Qual é a autonomia?'],
      goal_now: 'answer',
      ask_slot: 'model',
      ask_style: 'first',
      faq_used: '1',
      why: 'A dúvida de autonomia precisa ser respondida primeiro.',
    };
    const provider = new ScriptedLlmProvider([
      v2Response(
        ['A autonomia é de cerca de 60 km. Qual modelo você viu?'],
        plan,
      ),
    ]);
    const { run } = turn(provider, { agentVersion: 'v2' });

    const result = await run;

    expect(result.plan).toEqual(plan);
    expect(result.agentVersion).toBe('v2');
    expect(result.notes).toEqual([plan.why]);
  });

  it('does not hand off a v2 price question without a name and model', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'price_question',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response(['Nossos modelos estão na mesma faixa de preço.']),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: greetedHistory('Quanto custa?'),
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual([
      'Nossos modelos estão na mesma faixa de preço.',
      'Qual modelo te interessou mais?',
    ]);
  });

  it('keeps grouped model descriptions when no structured specs are available', async () => {
    const grouped =
      'O Zenthor ZTX Pro e o Zenthor ZWS têm autonomia de cerca de 80 km.';
    const provider = new ScriptedLlmProvider([v2Response([grouped])]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(MODEL_INVENTORY),
      history: greetedHistory('Quais são as especificações?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      grouped,
      'Qual modelo te interessou mais?',
    ]);
    expect(provider.requests).toHaveLength(1);
    expect(result.violations).toEqual([
      { attempt: 1, codes: ['grouped_models', 'missing_question'] },
    ]);
  });

  it('automatically rebuilds a grouped v2 answer without a retry or handoff', async () => {
    const inventory = descriptionInventory();
    const grouped =
      'O Zenthor ZTR faz cerca de 70 km por carga e pode rodar na chuva.\nO Zenthor ZTX e o Zenthor ZWS têm autonomia de cerca de 80 km por carga, suportam até 200 kg e podem rodar na chuva (IP67).';
    const quality =
      'Nossa qualidade é muito superior à média do mercado. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([v2Response([grouped, quality])]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      inventory.map(describeModelLine).join('\n'),
      quality,
    ]);
    expect(provider.requests).toHaveLength(1);
    expect(result.handoff).toBeNull();
    expect(result.violations).toEqual([
      { attempt: 1, codes: ['grouped_models'] },
    ]);
  });

  it('redirects a model question to the next name slot', async () => {
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`;
    const quality =
      'Nossa qualidade é muito superior à média do mercado. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      v2Response([quality], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: [
        inbound('oi'),
        outboundAi(welcome),
        outboundAi('Como posso te ajudar?'),
        inbound('Quanto custa o modelo?'),
        outboundAi('Nossos modelos estão na mesma faixa de preço.'),
        inbound('Como é cada um deles?'),
      ],
      previousTurns: [
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'saber o preço',
            open_customer_questions: [],
            goal_now: 'answer',
            ask_slot: 'model',
            ask_style: 'first',
            faq_used: null,
            why: 'Perguntar o modelo de interesse.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.systemPrompt).toContain(
      '- Próxima pergunta de qualificação: nome',
    );
    expect(result.messages).toEqual([
      'Nossa qualidade é muito superior à média do mercado. Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?',
    ]);
    expect(result.plan?.ask_slot).toBe('name');
    expect(result.plan?.ask_style).toBe('first');
    expect(result.violations).toEqual([
      { attempt: 1, codes: ['redirected_question'] },
    ]);
    expect(provider.requests).toHaveLength(1);
  });

  it('redirects a usage question to the next city slot', async () => {
    const cityQuestion =
      'Você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.';
    const provider = new ScriptedLlmProvider([
      v2Response(
        ['Você vai usar mais pra quê? Assim te indico o modelo certo.'],
        { ask_slot: null },
      ),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        name: 'Ana',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('E qual é a garantia?'),
    });

    const result = await run;

    expect(result.systemPrompt).toContain(
      '- Próxima pergunta de qualificação: cidade',
    );
    expect(result.messages).toEqual([cityQuestion]);
    expect(result.plan?.ask_slot).toBe('city');
    expect(result.plan?.ask_style).toBe('first');
    expect(result.violations).toEqual([
      { attempt: 1, codes: ['redirected_question'] },
    ]);
  });

  it.each([
    {
      message: 'Como posso te chamar, e qual modelo você viu?',
      askSlot: 'name',
      askStyle: 'first',
    },
    {
      message: 'Você é de Goiânia?',
      askSlot: 'city',
      askStyle: 'first',
    },
    {
      message: 'Como posso te chamar quando você é de Goiânia?',
      askSlot: 'name',
      askStyle: 'first',
    },
    {
      message: 'Qual te interessou mais?',
      askSlot: 'model',
      askStyle: null,
    },
  ] as const)(
    'aligns ask_slot with the last question: $message',
    async ({ message, askSlot, askStyle }) => {
      const provider = new ScriptedLlmProvider([
        v2Response([message], { ask_slot: 'model' }),
      ]);
      const { run } = turn(provider, {
        agentVersion: 'v2',
        history: greetedHistory('Quais modelos vocês têm?'),
      });

      const result = await run;

      expect(result.messages).toEqual([message]);
      expect(result.plan?.ask_slot).toBe(askSlot);
      expect(result.plan?.ask_style).toBe(askStyle);
      expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
        'redirected_question',
      );
    },
  );

  it('does not redirect a question that already asks for the name', async () => {
    const message = 'Como posso te chamar?';
    const provider = new ScriptedLlmProvider([
      v2Response([message], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('E qual é a garantia?'),
    });

    const result = await run;

    expect(result.messages).toEqual([message]);
    expect(result.plan?.ask_slot).toBe('name');
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'redirected_question',
    );
  });

  it('redirects a repeated name question to the next city slot', async () => {
    const cityQuestion =
      'Você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.';
    const provider = new ScriptedLlmProvider([
      v2Response(['Como posso te chamar?'], { ask_slot: 'name' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('E qual é a garantia?'),
      previousTurns: [
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'name',
            ask_style: 'first',
            faq_used: null,
            why: 'Registrar o nome.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.systemPrompt).toContain(
      '- Próxima pergunta de qualificação: cidade',
    );
    expect(result.messages).toEqual([cityQuestion]);
    expect(result.plan?.ask_slot).toBe('city');
    expect(result.plan?.ask_style).toBe('first');
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['redirected_question'],
    });
  });

  it('redirects a city question to the next name slot', async () => {
    const nameQuestion =
      'Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?';
    const provider = new ScriptedLlmProvider([
      v2Response(['Você é de Goiânia?'], { ask_slot: 'city' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('E qual é a garantia?'),
    });

    const result = await run;

    expect(result.messages).toEqual([nameQuestion]);
    expect(result.plan?.ask_slot).toBe('name');
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['redirected_question'],
    });
  });

  it('keeps a visit-eligibility question when the city is already known', async () => {
    const question = 'Você consegue vir até Goiânia?';
    const provider = new ScriptedLlmProvider([
      v2Response([question], { ask_slot: 'city' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        city: 'Rio Verde',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('Vocês atendem clientes de Rio Verde?'),
    });

    const result = await run;

    expect(result.systemPrompt).toContain(
      '- Próxima pergunta de qualificação: nome',
    );
    expect(result.messages).toEqual([question]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'redirected_question',
    );
  });

  it('redirects an explicit city question to the next name slot', async () => {
    const nameQuestion =
      'E qual é o seu nome? Assim o vendedor já sabe com quem vai falar.';
    const provider = new ScriptedLlmProvider([
      v2Response(['Qual é a sua cidade?'], { ask_slot: 'city' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        city: 'Rio Verde',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('E qual é a garantia?'),
      previousTurns: [
        {
          createdAt: '2026-12-15T14:58:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'name',
            ask_style: 'first',
            faq_used: null,
            why: 'Perguntar o nome.',
          },
          toolCalls: [],
        },
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'responder à garantia',
            open_customer_questions: [],
            goal_now: 'answer',
            ask_slot: null,
            ask_style: null,
            faq_used: null,
            why: 'Responder à dúvida.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.messages).toEqual([nameQuestion]);
    expect(result.plan?.ask_slot).toBe('name');
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['redirected_question'],
    });
  });

  it('drops an ignored city question when no qualification slot remains', async () => {
    const reply =
      'Entendi sua dúvida sobre a garantia. Ah, e você está em Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: 'city' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        name: 'Ana',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('E a garantia?'),
      previousTurns: [
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'city',
            ask_style: 'first',
            faq_used: null,
            why: 'Confirmar a cidade.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.systemPrompt).toContain(
      '- Próxima pergunta de qualificação: nenhuma',
    );
    expect(result.messages).toEqual([
      'Entendi sua dúvida sobre a garantia.',
      'E você é de Goiânia, Ana? Pergunto pra ver se dá pra você vir conhecer na loja.',
    ]);
    expect(result.plan?.ask_slot).toBe('city');
    expect(result.plan?.ask_style).toBe('rephrase');
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['redirected_question', 'missing_question'],
    });
  });

  it('replaces an ignored city question with the next name question', async () => {
    const nameQuestion =
      'Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?';
    const provider = new ScriptedLlmProvider([
      v2Response(
        [
          `Entendi sua dúvida sobre a garantia. Ah, e você está em Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.`,
        ],
        { ask_slot: 'city' },
      ),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('E a garantia?'),
      previousTurns: [
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'city',
            ask_style: 'first',
            faq_used: null,
            why: 'Confirmar a cidade.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.systemPrompt).toContain(
      '- Próxima pergunta de qualificação: nome',
    );
    expect(result.messages).toEqual([
      `Entendi sua dúvida sobre a garantia. ${nameQuestion}`,
    ]);
    expect(result.plan?.ask_slot).toBe('name');
    expect(result.plan?.ask_style).toBe('first');
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['redirected_question'],
    });
  });

  it('keeps an ignored name combined with the next model question', async () => {
    const reply =
      'Nossos modelos estão na mesma faixa de preço. Como posso te chamar, e qual modelo você viu?';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: 'name' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({ city: 'Goiânia' }),
      history: greetedHistory('Quanto custa?'),
      previousTurns: [
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'name',
            ask_style: 'first',
            faq_used: null,
            why: 'Registrar o nome.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.systemPrompt).toContain(
      '- Próxima pergunta de qualificação: modelo de interesse',
    );
    expect(result.messages).toEqual([reply]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'redirected_question',
    );
  });

  it('keeps an ignored name and usage question when dropping it would empty the reply', async () => {
    const reply = 'Como posso te chamar e pra que você vai usar?';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({ city: 'Goiânia' }),
      history: greetedHistory('Quanto custa?'),
      previousTurns: [
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'name',
            ask_style: 'first',
            faq_used: null,
            why: 'Registrar o nome.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.messages).toEqual([reply]);
    expect(result.messages).not.toHaveLength(0);
  });

  it('uses the updated contact when aligning the qualification question', async () => {
    const cityQuestion = 'Você é de Goiânia?';
    const updatedContact = makeContact({
      name: 'Pedro',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      v2Response([cityQuestion], { ask_slot: 'city' }, { name: 'Pedro' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment([PRODUCT], updatedContact),
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('Sou o Pedro.'),
      previousTurns: [
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'city',
            ask_style: 'first',
            faq_used: null,
            why: 'Confirmar a cidade.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.contact.name).toBe('Pedro');
    expect(result.messages).toEqual([cityQuestion]);
    expect(result.plan?.ask_slot).toBe('city');
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'redirected_question',
    );
  });

  it('asks the city after the customer gives their name without asking a question', async () => {
    const updatedContact = makeContact({
      name: 'Pedro',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      v2Response(['Prazer, Pedro!'], { ask_slot: null }, { name: 'Pedro' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      env: makeEnvironment([PRODUCT], updatedContact),
      history: greetedHistory('Sou o Pedro.'),
      previousTurns: [
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'city',
            ask_style: 'first',
            faq_used: null,
            why: 'Confirmar a cidade.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.messages).toEqual([
      'Prazer, Pedro!',
      'E você é de Goiânia, Pedro? Pergunto pra ver se dá pra você vir conhecer na loja.',
    ]);
    expect(result.plan?.ask_slot).toBe('city');
    expect(result.plan?.ask_style).toBe('rephrase');
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['missing_question'],
    });
  });

  it('uses the rephrased model question when the model was already asked', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response(['Temos algumas opções para você.'], { ask_slot: null }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({ name: 'Ana', city: 'Goiânia' }),
      history: greetedHistory('E a garantia?'),
      previousTurns: [
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'model',
            ask_style: 'first',
            faq_used: null,
            why: 'Perguntar o modelo.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.messages).toEqual([
      'Temos algumas opções para você.',
      'Algum desses modelos te chamou mais atenção?',
    ]);
    expect(result.plan?.ask_slot).toBe('model');
    expect(result.plan?.ask_style).toBe('rephrase');
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['missing_question'],
    });
  });

  it('rephrases a repeated name question from outbound history', async () => {
    const firstNameQuestion =
      'Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?';
    const provider = new ScriptedLlmProvider([
      v2Response([firstNameQuestion], { ask_slot: 'name' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: [outboundAi(firstNameQuestion), inbound('E qual é a garantia?')],
      previousTurns: [
        {
          createdAt: '2026-12-15T14:58:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'name',
            ask_style: 'first',
            faq_used: null,
            why: 'Perguntar o nome.',
          },
          toolCalls: [],
        },
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'responder à garantia',
            open_customer_questions: [],
            goal_now: 'answer',
            ask_slot: null,
            ask_style: null,
            faq_used: null,
            why: 'Responder à dúvida.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.messages).toEqual([
      'E qual é o seu nome? Assim o vendedor já sabe com quem vai falar.',
    ]);
    expect(result.plan?.ask_slot).toBe('name');
    expect(result.plan?.ask_style).toBe('rephrase');
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['redirected_question'],
    });
  });

  it('keeps a repeated visit question when the city is known', async () => {
    const visitQuestion = 'Você consegue vir até Goiânia?';
    const provider = new ScriptedLlmProvider([
      v2Response([visitQuestion], { ask_slot: 'city' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        city: 'Rio Verde',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: [outboundAi(visitQuestion), inbound('E qual é a garantia?')],
    });

    const result = await run;

    expect(result.messages).toEqual([visitQuestion]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'redirected_question',
    );
  });

  it('does not append a qualification question during handoff', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'human_request',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response(['Entendi.'], {
        goal_now: 'handoff',
        ask_slot: 'name',
      }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: greetedHistory('Quero falar com uma pessoa.'),
    });

    const result = await run;

    expect(result.handoff?.reason).toBe('human_request');
    expect(result.messages.every((message) => !hasQuestion(message))).toBe(
      true,
    );
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_question',
    );
  });

  it('does not append a qualification question when all slots are settled', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response(['Entendi.'], { ask_slot: null }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: greetedHistory('E a garantia?'),
      previousTurns: [
        ...(['model', 'name', 'city'] as const).flatMap((slot) => [
          {
            createdAt: '2026-12-15T14:58:00.000Z',
            plan: {
              customer_wants: 'qualificar',
              open_customer_questions: [],
              goal_now: 'qualify' as const,
              ask_slot: slot,
              ask_style: 'first' as const,
              faq_used: null,
              why: 'Qualificar o contato.',
            },
            toolCalls: [],
          },
          {
            createdAt: '2026-12-15T14:59:00.000Z',
            plan: {
              customer_wants: 'qualificar',
              open_customer_questions: [],
              goal_now: 'qualify' as const,
              ask_slot: slot,
              ask_style: 'rephrase' as const,
              faq_used: null,
              why: 'Qualificar o contato.',
            },
            toolCalls: [],
          },
        ]),
      ],
    });

    const result = await run;

    expect(result.messages).toEqual(['Entendi.']);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_question',
    );
  });

  it('does not append a qualification question when all slots are known', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response(['Entendi.'], { ask_slot: null }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config: makeConfig({ handoff_on_qualified: false }),
      contact: makeContact({
        name: 'Ana',
        city: 'Goiânia',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('E a garantia?'),
    });

    const result = await run;

    expect(result.messages).toEqual(['Entendi.']);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_question',
    );
  });

  it('keeps a combined name and model question when the next slot is name', async () => {
    const combined = 'Como posso te chamar, e qual modelo você viu?';
    const provider = new ScriptedLlmProvider([
      v2Response([combined], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: [
        inbound('oi'),
        outboundAi(
          `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`,
        ),
        inbound('Quais modelos vocês têm?'),
        outboundAi('Como posso te chamar?'),
        inbound('E a garantia?'),
        outboundAi('Você é de Goiânia?'),
        inbound('Qual a diferença entre eles?'),
      ],
      previousTurns: [
        {
          createdAt: '2026-12-15T14:58:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'name',
            ask_style: 'first',
            faq_used: null,
            why: 'Registrar o nome.',
          },
          toolCalls: [],
        },
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'city',
            ask_style: 'first',
            faq_used: null,
            why: 'Confirmar a cidade.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.systemPrompt).toContain(
      '- Próxima pergunta de qualificação: nome',
    );
    expect(result.messages).toEqual([combined]);
    expect(result.plan?.ask_slot).toBe('name');
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'redirected_question',
    );
  });

  it('does not redirect a model question during a handoff', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'human_request',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response(['Qual te interessou mais?'], {
        goal_now: 'handoff',
        ask_slot: 'model',
      }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        name: 'Ana',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('Quero falar com uma pessoa.'),
    });

    const result = await run;

    expect(result.handoff?.reason).toBe('human_request');
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'redirected_question',
    );
  });

  it('uses rephrase when redirecting a slot that was asked before', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response(['Qual te interessou mais?'], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: [
        inbound('oi'),
        outboundAi(
          `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`,
        ),
        inbound('Quais modelos vocês têm?'),
        outboundAi('Como posso te chamar?'),
        inbound('E a garantia?'),
        outboundAi('Você é de Goiânia?'),
        inbound('Quais modelos são mais indicados?'),
      ],
      previousTurns: [
        {
          createdAt: '2026-12-15T14:58:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'name',
            ask_style: 'first',
            faq_used: null,
            why: 'Registrar o nome.',
          },
          toolCalls: [],
        },
        {
          createdAt: '2026-12-15T14:59:00.000Z',
          plan: {
            customer_wants: 'qualificar',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'city',
            ask_style: 'first',
            faq_used: null,
            why: 'Confirmar a cidade.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.systemPrompt).toContain(
      '- Próxima pergunta de qualificação: nome',
    );
    expect(result.plan?.ask_slot).toBe('name');
    expect(result.plan?.ask_style).toBe('rephrase');
  });

  it('rebuilds grouped descriptions after a too-many-messages retry', async () => {
    const inventory = descriptionInventory();
    const grouped =
      'O Zenthor ZTR faz cerca de 70 km por carga e pode rodar na chuva.\nO Zenthor ZTX e o Zenthor ZWS têm autonomia de cerca de 80 km por carga, suportam até 200 kg e podem rodar na chuva (IP67).';
    const quality = 'Nossa qualidade é muito superior à média do mercado.';
    const question = 'Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      v2Response([
        'Entendi.',
        'Posso ajudar.',
        'Estou à disposição.',
        'Me diga o que precisa.',
      ]),
      v2Response([grouped, quality, question]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      inventory.map(describeModelLine).join('\n'),
      quality,
      question,
    ]);
    expect(provider.requests).toHaveLength(2);
    expect(result.violations).toEqual([
      {
        attempt: 1,
        codes: ['too_many_messages', 'missing_descriptions'],
      },
      { attempt: 2, codes: ['grouped_models'] },
    ]);
  });

  it('rebuilds grouped bare distances into one line per model', async () => {
    const inventory = descriptionInventory();
    const grouped = 'O Zenthor ZTX e o Zenthor ZWS têm 80 km.';
    const provider = new ScriptedLlmProvider([v2Response([grouped])]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      [describeModelLine(inventory[1]!), describeModelLine(inventory[2]!)].join(
        '\n',
      ),
      'Qual modelo te interessou mais?',
    ]);
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['grouped_models', 'missing_question'],
    });
  });

  it('uses described tool text instead of repeating model-spec claims', async () => {
    const inventory = descriptionInventory().map((item) => ({
      ...item,
      colors: item.colors.map((color) => ({ ...color, quantity: 0 })),
    }));
    const describedText = [
      describeModelLine(inventory[1]!),
      describeModelLine(inventory[2]!),
    ].join('\n');
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('describe_models', { models: ['ZTX', 'ZWS'] }),
      ]),
      v2Response([
        'O Zenthor ZTX e o Zenthor ZWS têm 80 km. O Zenthor ZTX faz 80 km por carga.',
        'Qual te interessou mais?',
      ]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      describedText,
      'Qual te interessou mais?',
    ]);
    expect(result.toolCalls[0]?.name).toBe('describe_models');
    expect(provider.requests).toHaveLength(2);
  });

  it('preserves described model line breaks when trimming extra questions', async () => {
    const inventory = setStock(descriptionInventory(), []);
    const describedText = inventory.map(describeModelLine).join('\n');
    const reply =
      'A qualidade destes modelos é muito boa. Qual te interessou mais? Quer comparar os modelos?';
    const product = inventory[1]!;
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('describe_models', {
          models: inventory.map((item) => item.label),
        }),
      ]),
      v2Response([reply]),
      v2Response([reply]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config: makeConfig({ handoff_on_qualified: false }),
      contact: makeContact({
        name: 'Pedro',
        city: 'Goiânia',
        modelInterest: {
          productId: product.productId,
          label: product.label,
        },
      }),
      env: makeEnvironment(inventory),
      history: [
        outboundAi(
          `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`,
        ),
      ],
    });

    const result = await run;
    const questions = result.messages.flatMap((message) =>
      splitSentences(message).filter(hasQuestion),
    );

    expect(describedText.split('\n')).toHaveLength(3);
    expect(result.messages[0]).toBe(describedText);
    expect(result.messages).toContain(
      'A qualidade destes modelos é muito boa. Quer comparar os modelos?',
    );
    expect(questions).toEqual(['Quer comparar os modelos?']);
  });

  it('keeps comparison text when model descriptions only contain stock status', async () => {
    const outOfStock = {
      ...PRODUCT,
      rangeKm: null,
      maxLoadKg: null,
      ipRating: 'IPX0',
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const inStock = {
      ...PRODUCT,
      productId: 'product-zws-no-specs',
      label: 'Zenthor ZWS',
      rangeKm: null,
      maxLoadKg: null,
      ipRating: 'IPX0',
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 1 })),
    };
    const inventory = [outOfStock, inStock];
    const describedText = describeModelLine(outOfStock);
    const comparison =
      'Qual a diferença de autonomia do Zenthor ZTX Pro em relação aos outros modelos?';
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('describe_models', {
          models: [outOfStock.label, inStock.label],
        }),
      ]),
      v2Response([comparison]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: inStock.productId,
          label: inStock.label,
        },
      }),
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([describedText, comparison]);
    expect(result.toolCalls[0]?.name).toBe('describe_models');
  });

  it('rewrites grouped specs with stock-only described text', async () => {
    const outOfStock = {
      ...PRODUCT,
      rangeKm: null,
      maxLoadKg: null,
      ipRating: 'IPX0',
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const inStock = {
      ...PRODUCT,
      productId: 'product-zws-specs',
      label: 'Zenthor ZWS',
      rangeKm: 70,
      maxLoadKg: 200,
      ipRating: 'IP67',
    };
    const inventory = [outOfStock, inStock];
    const describedText = describeModelLine(outOfStock);
    const grouped = 'O Zenthor ZTX Pro e o Zenthor ZWS fazem 70 km por carga.';
    const rewritten = [
      describeModelLine(outOfStock),
      describeModelLine(inStock),
    ].join('\n');
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('describe_models', { models: [outOfStock.label] }),
      ]),
      v2Response([grouped]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config: makeConfig({ handoff_on_qualified: false }),
      contact: makeContact({
        name: 'Pedro',
        city: 'Goiânia',
        modelInterest: {
          productId: inStock.productId,
          label: inStock.label,
        },
      }),
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([describedText, rewritten]);
    expect(result.messages.join(' ')).not.toContain(grouped);
    expect(result.violations.flatMap(({ codes }) => codes)).toContain(
      'grouped_models',
    );
  });

  it('places a redirected name question in its own message after descriptions', async () => {
    const inventory = descriptionInventory();
    const describedText = inventory.map(describeModelLine).join('\n');
    const nameQuestion =
      'Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?';
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('describe_models', { models: null })]),
      v2Response(['Qual te interessou mais?'], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        city: 'Goiânia',
        modelInterest: {
          productId: inventory[1]!.productId,
          label: inventory[1]!.label,
        },
      }),
      env: makeEnvironment(inventory),
      history: [
        inbound('oi'),
        outboundAi(
          `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`,
        ),
        inbound('quais tem'),
        outboundAi('Enviei as fotos dos modelos.'),
        inbound('como é cada um?'),
      ],
    });

    const result = await run;

    expect(result.messages).toEqual([describedText, nameQuestion]);
    expect(result.plan?.ask_slot).toBe('name');
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['redirected_question'],
    });
  });

  it('adds descriptions when a model comparison reply omits them', async () => {
    const inventory = descriptionInventory();
    const quality =
      'Nossa qualidade é muito superior à média do mercado. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      v2Response([quality], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: [
        inbound('quais tem'),
        outboundAi('Enviei as fotos dos modelos.'),
        inbound('como é cada um?'),
      ],
    });

    const result = await run;

    expect(result.messages).toEqual([
      inventory.map(describeModelLine).join('\n'),
      quality,
    ]);
    expect(result.toolCalls.map(({ name }) => name)).not.toContain(
      'describe_models',
    );
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['missing_descriptions'],
    });
    expect(provider.requests).toHaveLength(1);
  });

  it('does not reuse fallback descriptions from a rejected reply attempt', async () => {
    const inventory = descriptionInventory();
    const messages = [
      describeModelLine(inventory[1]!),
      describeModelLine(inventory[2]!),
    ];
    const provider = new ScriptedLlmProvider([
      v2Response(
        ['A Zenthor ZTX custa R$ 12.500.', 'Nossa qualidade é muito superior.'],
        { ask_slot: 'model' },
      ),
      v2Response(messages, { ask_slot: null }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: inventory[1]!.productId,
          label: inventory[1]!.label,
        },
      }),
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      ...messages,
      'Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?',
    ]);
    expect(provider.requests).toHaveLength(2);
  });

  it('describes only the models named in a comparison question', async () => {
    const inventory = descriptionInventory();
    const reply = 'As especificações ajudam na comparação.';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: null }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Qual a diferença entre a ZTR e a ZTX?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      [describeModelLine(inventory[0]!), describeModelLine(inventory[1]!)].join(
        '\n',
      ),
      reply,
      'Qual modelo te interessou mais?',
    ]);
    expect(result.violations.flatMap(({ codes }) => codes)).toEqual(
      expect.arrayContaining(['missing_descriptions', 'missing_question']),
    );
  });

  it('does not add descriptions when the reply already contains a model spec', async () => {
    const inventory = descriptionInventory();
    const reply =
      'O Zenthor ZTX faz cerca de 80 km por carga. Como posso te chamar?';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: 'name' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: inventory[1]!.productId,
          label: inventory[1]!.label,
        },
      }),
      env: makeEnvironment(inventory),
      history: greetedHistory('como é cada um?'),
    });

    const result = await run;

    expect(result.messages).toEqual([reply]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_descriptions',
    );
  });

  it('does not add descriptions for an unrelated customer question', async () => {
    const inventory = descriptionInventory();
    const reply =
      'Nossa qualidade é muito superior à média do mercado. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Vocês fazem entrega?'),
    });

    const result = await run;

    expect(result.messages).toEqual([reply]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_descriptions',
    );
  });

  it('does not add model descriptions for payment method comparisons', async () => {
    const inventory = descriptionInventory();
    const reply =
      'Posso explicar as diferenças entre essas formas de pagamento. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Qual a diferença do Pix pro cartão?'),
    });

    const result = await run;

    expect(result.messages).toEqual([reply]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_descriptions',
    );
  });

  it('adds descriptions when a comparison refers to the models as them', async () => {
    const inventory = descriptionInventory();
    const reply =
      'Nossa qualidade é muito superior à média do mercado. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Qual a diferença entre eles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      inventory.map(describeModelLine).join('\n'),
      reply,
    ]);
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['missing_descriptions'],
    });
  });

  it('marks out-of-stock models in the missing-description fallback', async () => {
    const inventory = setStock(descriptionInventory(), []);
    const reply =
      'Nossa qualidade é muito superior à média do mercado. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      inventory.map(describeModelLine).join('\n'),
      reply,
    ]);
    expect(result.messages[0]).toContain('está esgotado no momento');
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['missing_descriptions'],
    });
  });

  it('does not use stock-only lines as a missing-description fallback', async () => {
    const inventory = setStock(
      [
        {
          ...PRODUCT,
          rangeKm: null,
          maxLoadKg: null,
          ipRating: 'IPX0',
        },
        {
          ...PRODUCT,
          productId: 'product-zws-no-specs',
          label: 'Zenthor ZWS',
          rangeKm: null,
          maxLoadKg: null,
          ipRating: 'IPX0',
        },
      ],
      [],
    );
    const reply =
      'Nossa qualidade é muito superior à média do mercado. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([reply]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_descriptions',
    );
  });

  it('offers the closest in-stock model after an out-of-stock reply', async () => {
    const inventory = setStock(descriptionInventory(), [
      'description-ztr',
      'description-zws',
    ]);
    const target = inventory[1]!;
    const contact = makeContact({
      name: 'Pedro',
      modelInterest: { productId: target.productId, label: target.label },
    });
    const outOfStockReply = 'O modelo Zenthor ZTX está esgotado no momento.';
    const cityQuestion =
      'Você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.';
    const provider = new ScriptedLlmProvider([
      v2Response([outOfStockReply, cityQuestion], { ask_slot: 'city' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact,
      env: makeEnvironment(inventory),
      history: greetedHistory('Gostei do ZTX'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      outOfStockReply,
      'O mais parecido que temos em estoque é o Zenthor ZWS. Posso te mostrar?',
    ]);
    expect(result.plan?.ask_slot).toBeNull();
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['out_of_stock_offer'],
    });
  });

  it('offers an alternative when a shared model name only names the out-of-stock model', async () => {
    const outOfStock = {
      ...PRODUCT,
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const inStock = {
      ...PRODUCT,
      productId: 'product-ztx-max',
      label: 'Zenthor ZTX Max',
    };
    const inventory = [outOfStock, inStock];
    const outOfStockReply =
      'O modelo Zenthor ZTX Pro está esgotado no momento.';
    const provider = new ScriptedLlmProvider([
      v2Response([outOfStockReply], { ask_slot: null }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        modelInterest: {
          productId: outOfStock.productId,
          label: outOfStock.label,
        },
      }),
      env: makeEnvironment(inventory),
      history: greetedHistory('Gostei do ZTX Pro'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      outOfStockReply,
      'O mais parecido que temos em estoque é o Zenthor ZTX Max. Posso te mostrar?',
    ]);
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['out_of_stock_offer'],
    });
  });

  it('keeps the welcome when adding an out-of-stock offer on the first reply', async () => {
    const inventory = setStock(descriptionInventory(), [
      'description-ztr',
      'description-zws',
    ]);
    const target = inventory[1]!;
    const contact = makeContact({
      modelInterest: { productId: target.productId, label: target.label },
    });
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`;
    const outOfStockReply = `${welcome} O Zenthor ZTX está esgotado no momento.`;
    const provider = new ScriptedLlmProvider([
      v2Response([outOfStockReply], { ask_slot: 'city' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact,
      env: makeEnvironment(inventory),
      history: [inbound('Gostei do ZTX')],
    });

    const result = await run;

    expect(result.messages).toEqual([
      outOfStockReply,
      'O mais parecido que temos em estoque é o Zenthor ZWS. Posso te mostrar?',
    ]);
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['out_of_stock_offer'],
    });
  });

  it('does not offer an alternative when the reply names an in-stock model', async () => {
    const inventory = setStock(descriptionInventory(), [
      'description-ztr',
      'description-zws',
    ]);
    const target = inventory[1]!;
    const contact = makeContact({
      name: 'Pedro',
      modelInterest: { productId: target.productId, label: target.label },
    });
    const messages = [
      'O modelo Zenthor ZTX está esgotado no momento.',
      'O Zenthor ZTR está em estoque. Você é de Goiânia?',
    ];
    const provider = new ScriptedLlmProvider([
      v2Response(messages, { ask_slot: 'city' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact,
      env: makeEnvironment(inventory),
      history: greetedHistory('Gostei do ZTX'),
    });

    const result = await run;

    expect(result.messages).toEqual(messages);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'out_of_stock_offer',
    );
  });

  it('does not offer an alternative when no models are in stock', async () => {
    const inventory = setStock(descriptionInventory(), []);
    const target = inventory[1]!;
    const contact = makeContact({
      name: 'Pedro',
      modelInterest: { productId: target.productId, label: target.label },
    });
    const messages = [
      'O modelo Zenthor ZTX está esgotado no momento.',
      'Você é de Goiânia?',
    ];
    const provider = new ScriptedLlmProvider([
      v2Response(messages, { ask_slot: 'city' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact,
      env: makeEnvironment(inventory),
      history: greetedHistory('Gostei do ZTX'),
    });

    const result = await run;

    expect(result.messages).toEqual(messages);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'out_of_stock_offer',
    );
  });

  describe('sold-out model qualification turns', () => {
    const inventory = setStock(descriptionInventory(), []);
    const ztx = inventory.find((item) => item.label === 'Zenthor ZTX')!;
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`;
    const earlierHistory = [
      inbound('oi'),
      outboundAi(welcome),
      inbound('Quanto custa o modelo?'),
      outboundAi('Como posso te chamar, e qual modelo você viu?'),
      inbound('Como é cada um deles?'),
      outboundAi(
        'Nossa qualidade é muito superior à média do mercado. Qual te interessou mais?',
      ),
    ];
    const earlierTurns = [
      qualificationTurn('model', '2026-12-15T14:58:00.000Z'),
      qualificationTurn('model', '2026-12-15T14:59:00.000Z'),
    ];
    const turn4NameQuestion =
      'Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?';
    const turn4Message = `O modelo Zenthor ZTX está esgotado no momento. Posso te mostrar os que temos em estoque? ${turn4NameQuestion}`;
    const turn4History = [...earlierHistory, inbound('Gostei do ZTX')];
    const turn5History = [
      ...turn4History,
      outboundAi(turn4Message),
      inbound('Sou de Goiânia sim'),
    ];
    const turn5NameQuestion =
      'E qual é o seu nome? Assim o vendedor já sabe com quem vai falar.';
    const turn6History = [
      ...turn5History,
      outboundAi(turn5NameQuestion),
      inbound('Pedro'),
    ];
    const turn5PreviousTurns = [
      ...earlierTurns,
      qualificationTurn('name', '2026-12-15T14:59:30.000Z'),
    ];

    it('keeps the sold-out notice and asks one qualification question', async () => {
      const updatedContact = makeContact({
        modelInterest: { productId: ztx.productId, label: ztx.label },
      });
      const env = makeEnvironment(inventory, updatedContact);
      const provider = new ScriptedLlmProvider([
        chatResult(null, [
          toolCall('send_product_photos', {
            model: ztx.label,
            color: 'Vermelha',
            max: 2,
          }),
        ]),
        v2Response(
          [turn4Message],
          { ask_slot: 'name' },
          { model_interest: ztx.label },
        ),
        v2Response(
          [turn4Message],
          { ask_slot: 'name' },
          { model_interest: ztx.label },
        ),
      ]);
      const { run } = turn(provider, {
        agentVersion: 'v2',
        contact: makeContact(),
        env,
        history: turn4History,
        previousTurns: earlierTurns,
      });

      const result = await run;
      const questions = result.messages.flatMap((message) =>
        splitSentences(message).filter(hasQuestion),
      );

      expect(result.messages.join(' ')).toContain(
        'O modelo Zenthor ZTX está esgotado no momento.',
      );
      expect(result.messages.join(' ')).not.toContain('em estoque');
      expect(questions).toEqual([turn4NameQuestion]);
      expect(result.contact.modelInterest).toEqual({
        productId: ztx.productId,
        label: ztx.label,
      });
      expect(env.updateContact).toHaveBeenCalledWith({
        modelInterestProductId: ztx.productId,
      });
      expect(result.violations.flatMap(({ codes }) => codes)).toContain(
        'extra_questions',
      );
    });

    it('redirects a model question to the rephrased name question after city is saved', async () => {
      const contact = makeContact({
        modelInterest: { productId: ztx.productId, label: ztx.label },
      });
      const updatedContact = makeContact({
        modelInterest: { productId: ztx.productId, label: ztx.label },
        city: 'Goiânia',
      });
      const provider = new ScriptedLlmProvider([
        v2Response(
          ['Algum desses modelos te chamou mais atenção?'],
          { ask_slot: 'model' },
          { city: 'Goiânia' },
        ),
      ]);
      const { run } = turn(provider, {
        agentVersion: 'v2',
        contact,
        env: makeEnvironment(inventory, updatedContact),
        history: turn5History,
        previousTurns: turn5PreviousTurns,
      });

      const result = await run;

      expect(result.contact.city).toBe('Goiânia');
      expect(result.messages).toEqual([turn5NameQuestion]);
      expect(result.plan?.ask_slot).toBe('name');
      expect(result.plan?.ask_style).toBe('rephrase');
    });

    it('keeps the qualified handoff after the customer provides their name', async () => {
      const contact = makeContact({
        modelInterest: { productId: ztx.productId, label: ztx.label },
        city: 'Goiânia',
      });
      const updatedContact = makeContact({
        name: 'Pedro',
        modelInterest: { productId: ztx.productId, label: ztx.label },
        city: 'Goiânia',
      });
      const provider = new ScriptedLlmProvider([
        chatResult(null, [
          toolCall('handoff', {
            reason: 'qualified',
            qualification_complete: true,
            question: null,
          }),
        ]),
        v2Response(
          [
            'Obrigado, Pedro. Vou encaminhar seu contato para o vendedor continuar o atendimento.',
          ],
          { goal_now: 'handoff' },
          { name: 'Pedro' },
        ),
      ]);
      const { run } = turn(provider, {
        agentVersion: 'v2',
        contact,
        env: makeEnvironment(inventory, updatedContact),
        history: turn6History,
        now: new Date('2026-12-20T15:00:00.000Z'),
        previousTurns: [
          ...turn5PreviousTurns,
          qualificationTurn('name', '2026-12-15T14:59:45.000Z'),
        ],
      });

      const result = await run;

      expect(result.handoff).toMatchObject({
        reason: 'qualified',
        qualificationComplete: true,
      });
      expect(result.qualificationComplete).toBe(true);
      expect(result.messages).toContain(
        'Nosso time te chama assim que a loja abrir.',
      );
    });

    it('forces a qualified handoff when all slots are known and the reply is empty', async () => {
      const contact = makeContact({
        name: 'Pedro',
        city: 'Goiânia',
        modelInterest: { productId: ztx.productId, label: ztx.label },
      });
      const provider = new ScriptedLlmProvider([
        v2Response([], { goal_now: 'show' }),
        v2Response([], { goal_now: 'show' }),
      ]);
      const { run } = turn(provider, {
        agentVersion: 'v2',
        config: makeConfig({ handoff_on_qualified: false }),
        contact,
        now: new Date('2026-12-20T15:00:00.000Z'),
      });

      const result = await run;

      expect(result.handoff).toEqual({
        reason: 'qualified',
        qualificationComplete: true,
        question: null,
        source: 'forced_qualified',
      });
      expect(result.messages).toContain(
        'Nosso time te chama assim que a loja abrir.',
      );
    });

    it('asks the city instead of handing off when an empty reply has an askable slot', async () => {
      const contact = makeContact({
        name: 'Pedro',
        modelInterest: { productId: ztx.productId, label: ztx.label },
      });
      const provider = new ScriptedLlmProvider([
        v2Response([], { goal_now: 'show' }),
        v2Response([], { goal_now: 'show' }),
      ]);
      const { run } = turn(provider, {
        agentVersion: 'v2',
        config: makeConfig({ handoff_on_qualified: false }),
        contact,
        history: [inbound('Gostei do ZTX')],
      });

      const result = await run;

      expect(result.handoff).toBeNull();
      expect(result.messages).toEqual([
        'Você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.',
      ]);
      expect(result.violations.flatMap(({ codes }) => codes)).toContain(
        'missing_question',
      );
    });

    it('keeps only the last question sentence', async () => {
      const messages = ['A loja abre hoje? Quer que eu confira?'];
      const contact = makeContact({
        name: 'Pedro',
        city: 'Goiânia',
        modelInterest: { productId: ztx.productId, label: ztx.label },
      });
      const provider = new ScriptedLlmProvider([
        v2Response(messages),
        v2Response(messages),
      ]);
      const { run } = turn(provider, {
        agentVersion: 'v2',
        config: makeConfig({ handoff_on_qualified: false }),
        contact,
        history: [
          outboundAi(
            `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`,
          ),
        ],
      });

      const result = await run;

      expect(result.messages).toEqual(['Quer que eu confira?']);
      expect(result.violations.flatMap(({ codes }) => codes)).toContain(
        'extra_questions',
      );
    });
  });

  it('keeps speed comparisons that already name the compared models', async () => {
    const inventory = descriptionInventory();
    const messages = [
      'O Zenthor ZTR chega a 45 km/h.',
      'O Zenthor ZTX chega a 60 km/h.',
      'O Zenthor ZWS chega a 50 km/h.',
    ];
    const provider = new ScriptedLlmProvider([
      v2Response(messages, { ask_slot: null }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Qual a diferença de velocidade dos modelos?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      messages[0],
      messages[1],
      'O Zenthor ZWS chega a 50 km/h. Qual modelo te interessou mais?',
    ]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_descriptions',
    );
  });

  it('does not add descriptions when fewer than two selected models have specs', async () => {
    const inventory = descriptionInventory().map((item, index) =>
      index === 1
        ? { ...item, rangeKm: null, maxLoadKg: null, ipRating: 'IP20' }
        : item,
    );
    const reply = 'As especificações ajudam na comparação.';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { ask_slot: null }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Qual a diferença entre a ZTR e a ZTX?'),
    });

    const result = await run;

    expect(result.messages).toEqual([reply, 'Qual modelo te interessou mais?']);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_descriptions',
    );
  });

  it('keeps grouped speed comparisons when described model text is present', async () => {
    const inventory = descriptionInventory().map((item) => ({
      ...item,
      colors: item.colors.map((color) => ({ ...color, quantity: 0 })),
    }));
    const describedText = [
      describeModelLine(inventory[1]!),
      describeModelLine(inventory[2]!),
    ].join('\n');
    const speed = 'O Zenthor ZTX chega a 60 km/h e o Zenthor ZWS a 50 km/h.';
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('describe_models', { models: ['ZTX', 'ZWS'] }),
      ]),
      v2Response([speed, 'Qual te interessou mais?']),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      describedText,
      speed,
      'Qual te interessou mais?',
    ]);
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['grouped_models'],
    });
  });

  it('keeps spelled-out speed comparisons when described text is present', async () => {
    const inventory = descriptionInventory().map((item) => ({
      ...item,
      colors: item.colors.map((color) => ({ ...color, quantity: 0 })),
    }));
    const describedText = [
      describeModelLine(inventory[1]!),
      describeModelLine(inventory[2]!),
    ].join('\n');
    const speed =
      'O Zenthor ZTX chega a 60 km por hora e o Zenthor ZWS a 50 km por hora.';
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('describe_models', { models: ['ZTX', 'ZWS'] }),
      ]),
      v2Response([speed, 'Qual te interessou mais?']),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      describedText,
      speed,
      'Qual te interessou mais?',
    ]);
  });

  it('keeps grouped speed-only sentences unchanged without the tool', async () => {
    const speed = 'O Zenthor ZTX chega a 60 km/h e o Zenthor ZWS a 50 km/h.';
    const provider = new ScriptedLlmProvider([v2Response([speed])]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(descriptionInventory()),
      history: greetedHistory('Qual a velocidade dos modelos?'),
    });

    const result = await run;

    expect(result.messages).toEqual([speed, 'Qual modelo te interessou mais?']);
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['grouped_models', 'missing_question'],
    });
  });

  it('registers describe_models only for v2', async () => {
    const v1Provider = new ScriptedLlmProvider([finalResponse(['Olá.'])]);
    const v2Provider = new ScriptedLlmProvider([v2Response(['Olá.'])]);
    await turn(v1Provider).run;
    await turn(v2Provider, { agentVersion: 'v2' }).run;

    expect(
      v1Provider.requests[0]?.tools?.map(({ name }) => name),
    ).not.toContain('describe_models');
    expect(v2Provider.requests[0]?.tools?.map(({ name }) => name)).toContain(
      'describe_models',
    );
  });

  it('retries a single-model specification when no model was chosen', async () => {
    const assumedModel = 'Esse modelo tem bateria de 72V 40Ah.';
    const corrected =
      'Nossos modelos estão na mesma faixa de preço. Qual você gostou mais?';
    const provider = new ScriptedLlmProvider([
      v2Response([assumedModel]),
      v2Response([corrected]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(MODEL_INVENTORY),
      history: greetedHistory('Quanto custa o modelo?'),
    });

    const result = await run;

    expect(result.messages).toEqual([corrected]);
    expect(result.violations).toEqual([
      { attempt: 1, codes: ['unchosen_model'] },
    ]);
    expect(provider.requests[1]?.messages.at(-1)?.content).toContain(
      'o cliente ainda não escolheu um modelo',
    );
  });

  it('does not flag a model description after the customer named ZTX', async () => {
    const assumedModel = 'Esse modelo tem bateria de 72V 40Ah.';
    const provider = new ScriptedLlmProvider([v2Response([assumedModel])]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(MODEL_INVENTORY),
      history: greetedHistory('Estou olhando o ZTX. Quanto custa?'),
    });

    const result = await run;

    expect(provider.requests).toHaveLength(1);
    expect(result.messages).toEqual([
      assumedModel,
      'Qual modelo te interessou mais?',
    ]);
    expect(result.violations).toContainEqual({
      attempt: 1,
      codes: ['missing_question'],
    });
  });

  it.each([
    {
      contact: makeContact(),
      expected:
        'Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Como posso te chamar, e qual modelo você viu?',
      askSlot: 'name',
    },
    {
      contact: makeContact({ name: 'Ana' }),
      expected:
        'Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Qual modelo você viu?',
      askSlot: 'model',
    },
    {
      contact: makeContact({
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      expected:
        'Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Como posso te chamar?',
      askSlot: 'name',
    },
  ])(
    'uses a deterministic v2 price fallback without handoff when required contact data is missing',
    async ({ contact, expected, askSlot }) => {
      const provider = new ScriptedLlmProvider([
        v2Response(['A scooter custa R$ 12.500.']),
        v2Response(['A parcela fica em 10x.']),
      ]);
      const { run } = turn(provider, {
        agentVersion: 'v2',
        contact,
        history: greetedHistory('Quanto custa?'),
      });

      const result = await run;

      expect(result.messages).toEqual([expected]);
      expect(hasForbiddenPricePhrase(expected)).toBe(false);
      expect(hasPriceMention(expected)).toBe(false);
      expect(mentionsTransferText(expected)).toBe(false);
      expect(expected.length).toBeLessThanOrEqual(MAX_MESSAGE_CHARS);
      expect(result.handoff).toBeNull();
      expect(result.plan?.ask_slot).toBe(askSlot);
    },
  );

  it('keeps the forced price handoff when v2 knows both name and model', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response(['A scooter custa R$ 12.500.']),
      v2Response(['A parcela fica em 10x.']),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        name: 'Ana',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: [inbound('Quanto custa?')],
    });

    const result = await run;

    expect(result.handoff?.reason).toBe('price_question');
    expect(result.messages.at(-1)).toBe(
      'Um dos nossos vendedores já te chama aqui.',
    );
  });

  it('keeps the v2 price handoff when transfer text also appears', async () => {
    const transferMessage =
      'Obrigado, Pedro. Já estou encaminhando sua solicitação para um de nossos vendedores.';
    const provider = new ScriptedLlmProvider([
      v2Response(['A scooter custa R$ 12.500.', transferMessage]),
      v2Response(['A parcela fica em 10x.', transferMessage]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      contact: makeContact({
        name: 'Pedro',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: [inbound('Quanto custa o modelo?')],
    });

    const result = await run;

    expect(result.handoff).toMatchObject({
      reason: 'price_question',
      source: 'forced_price',
    });
    expect(result.violations.flatMap(({ codes }) => codes)).toContain(
      'premature_handoff',
    );
  });

  it('keeps the v2 welcome and drops real questions on non-workshop handoff', async () => {
    const config = makeConfig();
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${config.store.name}!`;
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'human_request',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response([welcome, 'Qual modelo você viu?'], { ask_slot: 'model' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config,
      history: [inbound('Quero falar com uma pessoa.')],
    });

    const result = await run;

    expect(result.messages).toEqual([
      welcome,
      'Um dos nossos vendedores já te chama aqui.',
    ]);
    expect(result.handoffClosingMessageIndex).toBe(1);
    expect(result.plan?.ask_slot).toBeNull();
  });

  it('returns the welcome when the first reply contains only a greeting', async () => {
    const config = makeConfig();
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${config.store.name}!`;
    const provider = new ScriptedLlmProvider([v2Response(['Olá.'])]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config,
      history: [inbound('oi')],
    });

    const result = await run;

    expect(result.messages).toEqual([
      welcome,
      'Qual modelo te interessou mais?',
    ]);
  });

  it('adds the first welcome before described text and strips it from the reply', async () => {
    const config = makeConfig();
    const inventory = descriptionInventory();
    const describedText = [
      describeModelLine(inventory[1]!),
      describeModelLine(inventory[2]!),
    ].join('\n');
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${config.store.name}!`;
    const quality =
      'Nossa qualidade é muito superior. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('describe_models', { models: ['ZTX', 'ZWS'] }),
      ]),
      v2Response([`${welcome} ${quality}`]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config,
      env: makeEnvironment(inventory),
      history: [inbound('Como é cada um deles?')],
    });

    const result = await run;

    expect(result.messages).toEqual([welcome, describedText, quality]);
  });

  it('removes greetings after described text when the conversation was greeted', async () => {
    const config = makeConfig();
    const inventory = descriptionInventory();
    const describedText = [
      describeModelLine(inventory[1]!),
      describeModelLine(inventory[2]!),
    ].join('\n');
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${config.store.name}!`;
    const quality =
      'Nossa qualidade é muito superior. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('describe_models', { models: ['ZTX', 'ZWS'] }),
      ]),
      v2Response([`${welcome} ${quality}`]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config,
      env: makeEnvironment(inventory),
      history: greetedHistory('Como é cada um deles?'),
    });

    const result = await run;

    expect(result.messages).toEqual([describedText, quality]);
    expect(result.messages.join(' ')).not.toContain('bem-vindo');
  });

  it('keeps the initial welcome and strips one repeated in a later message', async () => {
    const config = makeConfig();
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${config.store.name}!`;
    const quality =
      'Nossa qualidade é muito superior. Qual te interessou mais?';
    const provider = new ScriptedLlmProvider([
      v2Response([welcome, `${welcome} ${quality}`]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config,
      history: [inbound('oi')],
    });

    const result = await run;

    expect(result.messages).toEqual([welcome, quality]);
  });

  it('removes the welcome from a reply after the conversation was greeted', async () => {
    const config = makeConfig();
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${config.store.name}!`;
    const reply = `${welcome} Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Qual você gostou mais?`;
    const provider = new ScriptedLlmProvider([v2Response([reply])]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config,
      history: [
        inbound('oi'),
        outboundAi(welcome),
        outboundAi('Como posso te ajudar?'),
        inbound('Quanto custa o modelo?'),
      ],
    });

    const result = await run;

    expect(result.messages).toEqual([
      'Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Qual você gostou mais?',
    ]);
    expect(result.messages.join(' ')).not.toContain('bem-vindo');
  });

  it('adds a store welcome when the first v2 reply omitted it', async () => {
    const config = makeConfig();
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${config.store.name}!`;
    const provider = new ScriptedLlmProvider([
      v2Response([
        'Oi, tudo bem? Aqui dá pra pagar no Pix. Você já tem algum modelo em mente?',
      ]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config,
      history: [inbound('quais as formas de pagar')],
    });

    const result = await run;

    expect(result.messages).toEqual([
      welcome,
      'Aqui dá pra pagar no Pix. Você já tem algum modelo em mente?',
    ]);
  });

  it('prefixes the welcome when adding a separate message would exceed three', async () => {
    const config = makeConfig();
    const welcome = `Olá, tudo bem? Seja bem-vindo à ${config.store.name}!`;
    const provider = new ScriptedLlmProvider([
      v2Response([
        'Primeira resposta.',
        'Segunda resposta.',
        'Terceira resposta.',
      ]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config,
      history: [inbound('Quais formas de pagar?')],
    });

    const result = await run;

    expect(result.messages).toEqual([
      `${welcome} Primeira resposta.`,
      'Segunda resposta.',
      'Terceira resposta. Qual modelo te interessou mais?',
    ]);
  });

  it('does not add a welcome to a silent disqualification turn', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'financing',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response([]),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: [inbound('Só compro financiado.')],
    });

    const result = await run;

    expect(result.handoff?.reason).toBe('financing');
    expect(result.messages).toEqual([]);
    expect(result.violations.flatMap(({ codes }) => codes)).not.toContain(
      'missing_question',
    );
  });

  it('completes v2 qualification after the city was asked twice', async () => {
    const provider = new ScriptedLlmProvider([v2Response(['Entendi.'])]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      config: makeConfig(),
      contact: makeContact({
        name: 'Ana',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      previousTurns: [
        {
          createdAt: '2026-12-15T15:00:00.000Z',
          plan: {
            customer_wants: '',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'city',
            ask_style: 'first',
            faq_used: null,
            why: '',
          },
          toolCalls: [],
        },
        {
          createdAt: '2026-12-15T15:01:00.000Z',
          plan: {
            customer_wants: '',
            open_customer_questions: [],
            goal_now: 'qualify',
            ask_slot: 'city',
            ask_style: 'rephrase',
            faq_used: null,
            why: '',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.qualificationComplete).toBe(true);
    expect(result.handoff?.reason).toBe('qualified');
  });

  it('suppresses all messages for a disqualifying v2 handoff', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'financing',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response(['Sem problemas.']),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: [inbound('Só compro financiado.')],
    });

    const result = await run;

    expect(result.handoff?.reason).toBe('financing');
    expect(result.messages).toEqual([]);
  });

  it('cancels a v2 cannot_answer handoff when the plan says it can answer', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'cannot_answer',
          qualification_complete: false,
          question: 'Vocês fazem entrega?',
        }),
      ]),
      v2Response([], { goal_now: 'answer', faq_used: '2' }),
      v2Response(['Entregamos em todo o estado de Goiás.'], {
        goal_now: 'answer',
        faq_used: '2',
      }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: greetedHistory('Vocês fazem entrega?'),
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual([
      'Entregamos em todo o estado de Goiás.',
      'Qual modelo te interessou mais?',
    ]);
  });

  it('checks plan consistency after an auto-fixed grouped reply', async () => {
    const grouped =
      'O Zenthor ZTX Pro e o Zenthor ZWS têm autonomia de cerca de 80 km.';
    const handoffWithGroupedText = chatResult(
      JSON.stringify({
        plan: {
          customer_wants: 'saber as especificações',
          open_customer_questions: [],
          goal_now: 'answer',
          ask_slot: null,
          ask_style: null,
          faq_used: '2',
          why: 'Responder à dúvida.',
        },
        messages: [grouped],
        slots: EMPTY_SLOTS,
        notes: [],
      }),
      [
        toolCall('handoff', {
          reason: 'cannot_answer',
          qualification_complete: false,
          question: 'Qual a garantia da moto?',
        }),
      ],
      'gpt-4.1-mini',
      false,
    );
    const provider = new ScriptedLlmProvider([
      handoffWithGroupedText,
      v2Response([grouped], { goal_now: 'answer', faq_used: '2' }),
      v2Response([grouped], { goal_now: 'answer', faq_used: '2' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      env: makeEnvironment(MODEL_INVENTORY),
      history: greetedHistory('Qual a garantia da moto?'),
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual([
      grouped,
      'Qual modelo te interessou mais?',
    ]);
    expect(result.violations).toEqual([
      { attempt: 1, codes: ['grouped_models'] },
      { attempt: 1, codes: ['grouped_models', 'missing_question'] },
    ]);
    expect(provider.requests).toHaveLength(3);
    expect(provider.requests[2]?.messages.at(-1)?.content).toContain(
      'Você chamou handoff com cannot_answer',
    );
  });

  it('asks v2 to call handoff when the plan says handoff without the tool', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response([], { goal_now: 'close' }),
      chatResult(null, [
        toolCall('handoff', {
          reason: 'spam',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response([], { goal_now: 'close' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: [inbound('PROMOÇÃO!!! acesse bit.ly/x')],
    });

    const result = await run;

    expect(result.handoff?.reason).toBe('spam');
    expect(result.messages).toEqual([]);
  });

  it('asks v2 to write a message when it returns none without a handoff', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response([], { goal_now: 'show' }),
      v2Response(['Temos o ZTR, o ZTX e o ZWS.'], { goal_now: 'show' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: greetedHistory('Quais modelos vocês têm?'),
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual([
      'Temos o ZTR, o ZTX e o ZWS.',
      'Qual modelo te interessou mais?',
    ]);
  });

  it('corrects a v2 plan mismatch only once', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response([], { goal_now: 'show' }),
      v2Response([], { goal_now: 'show' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: [inbound('Quais modelos vocês têm?')],
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual(['Qual modelo te interessou mais?']);
    expect(provider.requests).toHaveLength(2);
  });

  it('replies with the v2 price fallback when a cancelled price handoff had no text', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'price_question',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response([], { goal_now: 'handoff' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: greetedHistory('Quanto custa?'),
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual([
      'Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Como posso te chamar, e qual modelo você viu?',
    ]);
    expect(result.plan?.ask_slot).toBe('name');
  });

  it('keeps a requested v2 transfer when the reply still leaks a price', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'human_request',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response(['A moto custa R$ 12.500.'], { goal_now: 'handoff' }),
      v2Response(['Ela sai por R$ 12.500.'], { goal_now: 'handoff' }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: [inbound('Quero falar com uma pessoa, quanto custa?')],
    });

    const result = await run;

    expect(result.handoff?.reason).toBe('human_request');
    expect(result.messages.join(' ')).not.toContain('R$');
  });

  it('clears the v2 plan ask_slot when the question was not sent', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'human_request',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response(['Entendi.', 'De qual cidade você fala?'], {
        goal_now: 'handoff',
        ask_slot: 'city',
        ask_style: 'first',
      }),
    ]);
    const { run } = turn(provider, {
      agentVersion: 'v2',
      history: [inbound('Quero falar com uma pessoa.')],
    });

    const result = await run;

    expect(result.messages).not.toContain('De qual cidade você fala?');
    expect(result.plan?.ask_slot).toBeNull();
    expect(result.plan?.ask_style).toBeNull();
  });
});
