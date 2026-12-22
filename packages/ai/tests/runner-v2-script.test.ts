import { describe, expect, it } from 'vitest';
import { GuardedLlm } from '../src/guarded-llm.js';
import { ScriptedLlmProvider } from '../src/fake-provider.js';
import { runAgentTurn } from '../src/runner.js';
import type { HistoryMessage, ReplySlots } from '../src/config-snapshot.js';
import type { ToolCall } from '../src/provider.js';
import type { PreviousTurn } from '../src/state.js';
import {
  chatResult,
  EMPTY_SLOTS,
  makeConfig,
  makeContact,
  makeContext,
  makeEnvironment,
  makeHistoryMessage,
  PRODUCT,
  TEST_NOW,
  ZWS_PRODUCT,
} from './fixtures.js';

function v2Response(
  messages: string[],
  slots: Partial<ReplySlots> = {},
  plan: Record<string, unknown> = {},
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
        why: 'Responder antes de qualificar.',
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

function toolCall(name: string, args: unknown, id = 'call-1'): ToolCall {
  return { id, name, arguments: JSON.stringify(args) };
}

function turn(
  provider: ScriptedLlmProvider,
  overrides: Partial<Parameters<typeof runAgentTurn>[0]> = {},
) {
  const env = overrides.env ?? makeEnvironment();
  const run = runAgentTurn({
    llm: new GuardedLlm(provider, { record: async () => {} }),
    ctx: makeContext(),
    model: 'gpt-4.1-mini',
    config: makeConfig(),
    contact: makeContact(),
    history: [],
    previousTurns: [],
    agentVersion: 'v2',
    env,
    now: TEST_NOW,
    ...overrides,
  });
  return { env, run };
}

function inbound(body: string): HistoryMessage {
  return makeHistoryMessage({ body });
}

function outboundAi(body: string): HistoryMessage {
  return makeHistoryMessage({ direction: 'out', senderKind: 'ai', body });
}

function welcome(): string {
  return `Olá, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`;
}

function greetedHistory(lastInbound: string): HistoryMessage[] {
  return [inbound('oi'), outboundAi(welcome()), inbound(lastInbound)];
}

function previousLineup(): PreviousTurn[] {
  return [
    {
      createdAt: '2026-12-15T15:00:00.000Z',
      plan: null,
      toolCalls: [
        {
          name: 'send_lineup',
          arguments: {},
          result: { sent: 1, models: [PRODUCT.label] },
        },
      ],
    },
  ];
}

describe('v2 approved script', () => {
  it('uses the first-turn greeting and blocks photo tools until the name is given', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('send_lineup', {}),
        toolCall('handoff', {
          reason: 'qualified',
          qualification_complete: true,
          question: null,
        }),
      ]),
      chatResult(null, [
        toolCall('send_product_photos', {
          model: PRODUCT.label,
          color: null,
          max: 5,
        }),
      ]),
      v2Response(['Quanto tá a moto?']),
    ]);
    const { env, run } = turn(provider, {
      history: [inbound('Boa tarde! … Quanto tá a moto?')],
    });

    const result = await run;

    expect(result.messages).toEqual([
      `Boa tarde, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`,
      'Qual o seu nome?',
    ]);
    expect(result.handoff).toBeNull();
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
    expect(result.toolCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'send_lineup',
          result: { error: 'ask_name_first' },
        }),
        expect.objectContaining({
          name: 'send_product_photos',
          result: { error: 'ask_name_first' },
        }),
      ]),
    );
  });

  it.each([
    ['Bom dia!', 'Bom dia'],
    ['Boa tarde!', 'Boa tarde'],
    ['Boa noite!', 'Boa noite'],
    ['Oi!', 'Olá'],
  ])(
    'chooses the %s greeting from the first inbound text',
    async (text, greeting) => {
      const provider = new ScriptedLlmProvider([v2Response(['Entendi.'])]);
      const { run } = turn(provider, { history: [inbound(text)] });

      const result = await run;

      expect(result.messages).toEqual([
        `${greeting}, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`,
        'Qual o seu nome?',
      ]);
    },
  );

  it('allows first-turn lineup photos when the customer introduces themselves', async () => {
    const inventory = [ZWS_PRODUCT];
    const updatedContact = makeContact({
      name: 'Marcos',
      city: 'Goiânia',
      modelInterest: {
        productId: ZWS_PRODUCT.productId,
        label: ZWS_PRODUCT.label,
      },
    });
    const env = makeEnvironment(inventory, updatedContact);
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response(['Perfeito, Marcos.'], {
        name: 'Marcos',
        city: 'Goiânia',
        model_interest: ZWS_PRODUCT.label,
      }),
    ]);
    const { run } = turn(provider, {
      env,
      contact: makeContact(),
      history: [inbound('Oi, aqui é o Marcos, sou de Goiânia e quero a ZWS')],
    });

    const result = await run;

    expect(env.sendProductPhotos).toHaveBeenCalledWith({
      productId: ZWS_PRODUCT.productId,
      variantId: ZWS_PRODUCT.colors[0]!.variantId,
      max: 1,
      caption: `Esse é o ${ZWS_PRODUCT.label}.`,
    });
    expect(result.handoff).toMatchObject({
      reason: 'qualified',
      qualificationComplete: true,
      source: 'forced_qualified',
    });
    expect(result.messages).toContain('Pra que você mais usaria a moto?');
    expect(result.handoffClosingMessageIndex).toBeNull();
  });

  it('recognizes the existing Oi welcome on an already greeted conversation', async () => {
    const oldWelcome = `Oi, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`;
    const provider = new ScriptedLlmProvider([
      v2Response([`${oldWelcome} Temos vários modelos. Qual você prefere?`]),
    ]);
    const { run } = turn(provider, {
      history: [
        inbound('oi'),
        outboundAi(oldWelcome),
        inbound('Quais modelos vocês têm?'),
      ],
    });

    const result = await run;

    expect(result.messages).toEqual([
      'Temos vários modelos. Qual você prefere?',
    ]);
  });

  it('uses the name-known price handoff for “Quanto que é ele?”', async () => {
    const contact = makeContact({
      name: 'Pedro',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      v2Response(['Vou confirmar as condições. Qual pagamento prefere?']),
    ]);
    const { run } = turn(provider, {
      contact,
      history: greetedHistory('Gostei desse ZTX. Quanto que é ele?'),
    });

    const result = await run;

    expect(result.handoff).toEqual({
      reason: 'price_question',
      qualificationComplete: false,
      question: null,
      source: 'forced_price',
    });
    expect(result.messages.at(-1)).toBe(
      'Vou te passar pra um vendedor e ele já te manda mensagem por aqui pra te falar sobre preço e condições de pagamento, ok?',
    );
    expect(result.handoffClosingMessageIndex).toBeNull();
  });

  it('does not retry the handoff plan when slots establish a price handoff', async () => {
    const reply =
      'Boa, Carlos! Dá pra ver nessas fotos a diferença do padrão de qualidade, robustez e durabilidade das nossas motos em comparação com o resto do mercado, e a Zenthor ZTX tem chamado a atenção de muita gente recentemente.';
    const provider = new ScriptedLlmProvider([
      v2Response(
        [reply],
        { model_interest: PRODUCT.label },
        { goal_now: 'handoff' },
      ),
      chatResult('not json', [], 'gpt-4.1-mini', false),
      chatResult('still not json', [], 'gpt-4.1-mini', false),
    ]);
    const { run } = turn(provider, {
      contact: makeContact({ name: 'Carlos' }),
      env: makeEnvironment(
        [PRODUCT],
        makeContact({
          name: 'Carlos',
          modelInterest: {
            productId: PRODUCT.productId,
            label: PRODUCT.label,
          },
        }),
      ),
      history: [
        inbound('oi'),
        outboundAi(welcome()),
        outboundAi(`[Foto enviada pela loja] Esse é o ${PRODUCT.label}.`),
        outboundAi('Qual você prefere?'),
        inbound('Gostei desse ZTX. Quanto que é ele?'),
      ],
      previousTurns: previousLineup(),
    });

    const result = await run;

    expect(result.error).toBeNull();
    expect(provider.requests).toHaveLength(1);
    expect(result.handoff).toEqual({
      reason: 'price_question',
      qualificationComplete: false,
      question: null,
      source: 'forced_price',
    });
    expect(result.messages).toEqual([
      reply,
      'Vou te passar pra um vendedor e ele já te manda mensagem por aqui pra te falar sobre preço e condições de pagamento, ok?',
    ]);
  });

  it('uses the name-unknown price handoff when a model is known', async () => {
    const contact = makeContact({
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      v2Response(['O valor depende das condições disponíveis.']),
    ]);
    const { run } = turn(provider, {
      contact,
      history: greetedHistory('Quanto custa esse modelo?'),
    });

    const result = await run;

    expect(result.handoff).toMatchObject({
      reason: 'price_question',
      source: 'forced_price',
    });
    expect(result.messages).toEqual([
      'Vou te passar para um vendedor te falar melhor sobre preço e condições de pagamento. Consegue só passar o seu nome para eu passar para ele, por favor?',
    ]);
  });

  it('does not hand off for a price question when no model is known', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'price_question',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response(['Vou verificar.']),
    ]);
    const { run } = turn(provider, {
      contact: makeContact({ name: 'Ana' }),
      history: greetedHistory('Mas e o valor?'),
    });

    const result = await run;

    expect(result.handoff).toBeNull();
  });

  it('excludes charge-cost questions from price handoffs', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'price_question',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response(['A recarga depende do uso da moto.']),
    ]);
    const { run } = turn(provider, {
      contact: makeContact({
        name: 'Ana',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      history: greetedHistory('Quanto custa a recarga?'),
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).not.toContain(
      'Vou te passar pra um vendedor e ele já te manda mensagem por aqui pra te falar sobre preço e condições de pagamento, ok?',
    );
  });

  it.each([
    { handoffOnQualified: true, earlierUsageQuestion: false },
    { handoffOnQualified: false, earlierUsageQuestion: false },
    { handoffOnQualified: false, earlierUsageQuestion: true },
  ])(
    'handles newly complete qualification with handoff setting $handoffOnQualified and prior usage question $earlierUsageQuestion',
    async ({ handoffOnQualified, earlierUsageQuestion }) => {
      const contact = makeContact({
        name: 'Marina',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      });
      const updatedContact = makeContact({
        name: 'Marina',
        city: 'Goiânia',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      });
      const history = [
        inbound('oi'),
        outboundAi(welcome()),
        ...(earlierUsageQuestion
          ? [outboundAi('Pra que você mais usaria a moto?')]
          : []),
        inbound('Sou de Goiânia sim'),
      ];
      const provider = new ScriptedLlmProvider([
        chatResult(null, [
          toolCall('handoff', {
            reason: 'qualified',
            qualification_complete: true,
            question: null,
          }),
        ]),
        v2Response(
          ['Perfeito. Você é de Goiânia?'],
          { city: 'Goiânia' },
          { goal_now: 'handoff' },
        ),
      ]);
      const { run } = turn(provider, {
        config: makeConfig({
          handoff_on_qualified: handoffOnQualified,
        }),
        contact,
        env: makeEnvironment([PRODUCT], updatedContact),
        history,
      });

      const result = await run;

      if (handoffOnQualified) {
        expect(result.handoff).toMatchObject({
          reason: 'qualified',
          qualificationComplete: true,
          question: null,
          source: 'forced_qualified',
        });
        expect(result.handoffClosingMessageIndex).toBeNull();
      } else {
        expect(result.handoff).toBeNull();
      }
      if (!handoffOnQualified && earlierUsageQuestion) {
        expect(result.messages).toEqual(['Perfeito. Você é de Goiânia?']);
      } else {
        expect(result.messages).toContain('Perfeito.');
      }
      if (earlierUsageQuestion) {
        expect(result.messages).not.toContain(
          'Pra que você mais usaria a moto?',
        );
      } else {
        expect(result.messages).toContain('Pra que você mais usaria a moto?');
      }
    },
  );

  it('keeps the visit question and qualified handoff when the previous AI turn offered a visit', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'qualified',
          qualification_complete: true,
          question: null,
        }),
      ]),
      v2Response(['Qual horário você prefere?'], {}, { goal_now: 'handoff' }),
    ]);
    const { run } = turn(provider, {
      contact: makeContact({ name: 'Ana' }),
      history: [
        outboundAi('Podemos marcar uma visita para conhecer a moto.'),
        inbound('Pode ser.'),
      ],
    });

    const result = await run;

    expect(result.handoff).toEqual({
      reason: 'qualified',
      qualificationComplete: true,
      question: 'Qual horário você prefere?',
      source: 'tool',
    });
    expect(result.messages).toEqual(['Qual horário você prefere?']);
    expect(result.handoffClosingMessageIndex).toBeNull();
  });

  it('ignores an ordinary qualified call while a qualification slot remains', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'qualified',
          qualification_complete: true,
          question: null,
        }),
      ]),
      v2Response(['Entendi.']),
    ]);
    const { run } = turn(provider, {
      contact: makeContact({ name: 'Ana' }),
      history: [outboundAi(welcome())],
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toContain('Posso te mandar os nossos modelos?');
  });

  it.each([
    {
      contact: makeContact(),
      previousTurns: [] as PreviousTurn[],
      expected: 'Qual o seu nome?',
    },
    {
      contact: makeContact({ name: 'Ana' }),
      previousTurns: [] as PreviousTurn[],
      expected: 'Posso te mandar os nossos modelos?',
    },
    {
      contact: makeContact({ name: 'Ana' }),
      previousTurns: previousLineup(),
      expected: 'Qual você prefere?',
    },
    {
      contact: makeContact({
        name: 'Ana',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
      }),
      previousTurns: [] as PreviousTurn[],
      expected: 'E você é de qual cidade?',
    },
  ])(
    'uses the ordered missing-question fallback "$expected"',
    async ({ contact, previousTurns, expected }) => {
      const provider = new ScriptedLlmProvider([v2Response(['Entendi.'])]);
      const { run } = turn(provider, {
        contact,
        history: [outboundAi(welcome())],
        previousTurns,
      });

      const result = await run;

      expect(result.messages).toContain(expected);
      expect(result.handoff).toBeNull();
    },
  );
});
