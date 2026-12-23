import { describe, expect, it, vi } from 'vitest';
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
  MODEL_INVENTORY,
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

function inbound(body: string, createdAt?: string): HistoryMessage {
  return makeHistoryMessage({
    body,
    ...(createdAt === undefined ? {} : { createdAt }),
  });
}

function outboundAi(body: string, createdAt?: string): HistoryMessage {
  return makeHistoryMessage({
    direction: 'out',
    senderKind: 'ai',
    body,
    ...(createdAt === undefined ? {} : { createdAt }),
  });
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

function previousNoPhotoLineup(): PreviousTurn[] {
  return [
    {
      createdAt: '2026-12-15T15:00:00.000Z',
      plan: null,
      toolCalls: [
        {
          name: 'send_lineup',
          arguments: {},
          result: { sent: 0, models: [] },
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

  it('treats a WhatsApp profile name as unknown until the customer provides a name', async () => {
    const profileContact = makeContact({
      name: 'ATHOS',
      nameFromProfile: true,
    });
    const firstProvider = new ScriptedLlmProvider([
      v2Response(['Olá, como posso ajudar?']),
    ]);
    const firstTurn = await turn(firstProvider, {
      contact: profileContact,
      history: [inbound('Bom dia')],
    }).run;

    expect(firstTurn.messages).toEqual([
      `Bom dia, tudo bem? Seja bem-vindo à ${makeConfig().store.name}!`,
      'Qual o seu nome?',
    ]);
    expect(firstTurn.systemPrompt).not.toContain('ATHOS');
    expect(firstTurn.messages.join(' ')).not.toContain('ATHOS');

    const contactAfterName = makeContact({
      name: 'Pedro',
      nameFromProfile: false,
    });
    const env = makeEnvironment([PRODUCT], contactAfterName);
    const secondProvider = new ScriptedLlmProvider([
      v2Response(['Prazer, Pedro!'], { name: 'Pedro' }),
    ]);
    const secondTurn = await turn(secondProvider, {
      contact: profileContact,
      env,
      history: [
        inbound('Bom dia'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Sou o Pedro'),
      ],
    }).run;

    expect(env.updateContact).toHaveBeenCalledWith({ name: 'Pedro' });
    expect(secondTurn.contact).toMatchObject({
      name: 'Pedro',
      nameFromProfile: false,
    });
    expect(secondTurn.systemPrompt).not.toContain('ATHOS');
    expect(secondTurn.messages.join(' ')).not.toContain('ATHOS');
  });

  it('uses the unnamed price handoff for a WhatsApp profile name', async () => {
    const contact = makeContact({
      name: 'ATHOS',
      nameFromProfile: true,
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      v2Response(['Vou confirmar o preço para você.']),
    ]);
    const { run } = turn(provider, {
      contact,
      history: [
        inbound('Bom dia'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Qual o preço da ZTX?'),
      ],
    });

    const result = await run;
    const reply = result.messages.join(' ');

    expect(result.handoff).toMatchObject({ reason: 'price_question' });
    expect(reply).toMatch(/Consegue só passar o seu nome/i);
    expect(reply).not.toContain('ATHOS');
    expect(result.systemPrompt).not.toContain('ATHOS');
  });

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

  it('sends the first-turn lineup when the name introduction is lowercase', async () => {
    const updatedContact = makeContact({ name: 'Ana' });
    const env = makeEnvironment([PRODUCT], updatedContact);
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response(['Aqui estão os nossos modelos.'], { name: 'Ana' }),
    ]);
    const { run } = turn(provider, {
      env,
      history: [inbound('oi, me chamo ana, quais modelos vocês têm?')],
    });

    const result = await run;

    expect(env.recordLineup).toHaveBeenCalledWith(1);
    expect(result.toolCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'send_lineup',
          result: { sent: 1, models: [PRODUCT.label] },
        }),
      ]),
    );
  });

  it('sends the chosen model photo when the first turn establishes a model slot', async () => {
    const updatedContact = makeContact({
      name: 'Marcos',
      city: 'Goiânia',
      modelInterest: {
        productId: ZWS_PRODUCT.productId,
        label: ZWS_PRODUCT.label,
      },
    });
    const env = makeEnvironment([ZWS_PRODUCT], updatedContact);
    const provider = new ScriptedLlmProvider([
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
      variantId: null,
      max: 1,
      caption: null,
    });
    expect(result.messages).toEqual([
      welcome(),
      'Perfeito, Marcos.',
      'Pra que você mais usaria a moto?',
    ]);
    expect(result.handoff).toMatchObject({
      reason: 'qualified',
      qualificationComplete: true,
      source: 'forced_qualified',
    });
  });

  it('lets the photo tool select media when the first in-stock color has none', async () => {
    const product = {
      ...PRODUCT,
      colors: [
        { variantId: 'variant-no-media', color: 'Vermelha', quantity: 1 },
        { variantId: 'variant-with-media', color: 'Azul', quantity: 1 },
      ],
    };
    const updatedContact = makeContact({
      name: 'Ana',
      modelInterest: {
        productId: product.productId,
        label: product.label,
      },
    });
    const env = makeEnvironment([product], updatedContact);
    const mediaByVariant = new Map([
      ['variant-no-media', false],
      ['variant-with-media', true],
    ]);
    vi.mocked(env.sendProductPhotos).mockImplementation(
      async ({ variantId }) =>
        variantId === null || mediaByVariant.get(variantId)
          ? { sent: 1 }
          : { error: 'no_photos' },
    );
    const provider = new ScriptedLlmProvider([
      v2Response(['Perfeito, Ana.'], { model_interest: product.label }),
    ]);
    const { run } = turn(provider, {
      contact: makeContact({ name: 'Ana' }),
      env,
      history: greetedHistory('Quero a ZTX.'),
    });

    const result = await run;

    expect(env.sendProductPhotos).toHaveBeenCalledTimes(1);
    expect(env.sendProductPhotos).toHaveBeenCalledWith({
      productId: product.productId,
      variantId: null,
      max: 1,
      caption: null,
    });
    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_product_photos',
        arguments: {
          model: product.label,
          color: null,
          max: 1,
        },
        result: { sent: 1 },
      }),
    );
  });

  it('sends a lineup when the customer accepts the model offer', async () => {
    const contact = makeContact({
      name: 'Juliana',
      city: 'Anápolis',
    });
    const provider = new ScriptedLlmProvider([
      v2Response([
        'Claro, Juliana. Qual você prefere?',
        `Esse é o ${PRODUCT.label}.`,
      ]),
    ]);
    const { env, run } = turn(provider, {
      contact,
      history: [
        inbound('Oi, quais modelos vocês têm?'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Juliana. Sou de Anápolis, dá pra comprar daí?'),
        outboundAi('Vendemos para todo o estado de Goiás.'),
        outboundAi('Posso te mandar os nossos modelos?'),
        inbound('Pode sim'),
      ],
    });

    const result = await run;

    expect(env.recordLineup).toHaveBeenCalledWith(1);
    expect(result.toolCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'send_lineup',
          result: { sent: 1, models: [PRODUCT.label] },
        }),
      ]),
    );
    expect(result.messages).toEqual(['Claro, Juliana.', 'Qual você prefere?']);
  });

  it('does not send a code-driven lineup twice when the LLM already sent one without photos', async () => {
    const contact = makeContact({
      name: 'ATHOS',
      nameFromProfile: true,
    });
    const env = makeEnvironment(
      MODEL_INVENTORY,
      makeContact({ ...contact, city: 'Anápolis' }),
    );
    vi.mocked(env.sendProductPhotos).mockResolvedValue({ error: 'no_photos' });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response([
        'Carlos, trabalhamos atualmente com 3 modelos.',
        'Qual você prefere?',
      ]),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [
        inbound('Bom dia'),
        inbound('Consegue me mandar um catálogo com os valores?'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
      ],
    });

    const result = await run;

    expect(
      result.toolCalls.filter(({ name }) => name === 'send_lineup'),
    ).toHaveLength(1);
    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_lineup',
        result: { sent: 0, models: [] },
      }),
    );
  });

  it.each(['Me manda as fotos', 'Não recebi as fotos, pode mandar novamente?'])(
    'allows a requested lineup after a prior no-photo lineup: %s',
    async (requestText) => {
      const contact = makeContact({ name: 'Ana' });
      const provider = new ScriptedLlmProvider([
        v2Response(['Claro, vou mandar as fotos.']),
      ]);
      const { env, run } = turn(provider, {
        contact,
        env: makeEnvironment([PRODUCT], contact),
        history: [
          inbound('Oi'),
          outboundAi(welcome()),
          outboundAi('Qual o seu nome?'),
          inbound('Ana'),
          outboundAi('Trabalhamos atualmente com 1 modelo.'),
          outboundAi('Qual você prefere?'),
          inbound(requestText),
        ],
        previousTurns: previousNoPhotoLineup(),
      });

      const result = await run;

      expect(env.recordLineup).toHaveBeenCalledWith(1);
      expect(result.toolCalls).toContainEqual(
        expect.objectContaining({
          name: 'send_lineup',
          result: { sent: 1, models: [PRODUCT.label] },
        }),
      );
    },
  );

  it.each([
    'Não precisa mandar as fotos',
    'Não me mande as fotos',
    'não me manda os modelos',
    'não quero ver os modelos',
    'sem fotos',
  ])('does not re-request a lineup for a refusal: %s', async (refusalText) => {
    const contact = makeContact({ name: 'Ana' });
    const env = makeEnvironment([PRODUCT], contact);
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response(['Tudo bem, sem problemas.']),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [
        inbound('Oi'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Ana'),
        outboundAi('Trabalhamos atualmente com 1 modelo.'),
        outboundAi('Qual você prefere?'),
        inbound(refusalText),
      ],
      previousTurns: previousNoPhotoLineup(),
    });

    const result = await run;

    expect(env.recordLineup).not.toHaveBeenCalled();
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_lineup',
        result: { error: 'already_shown' },
      }),
    );
  });

  it('blocks a second lineup call in the same requested turn', async () => {
    const contact = makeContact({ name: 'Ana' });
    const env = makeEnvironment([PRODUCT], contact);
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('send_lineup', {}, 'call-lineup-1'),
        toolCall('send_lineup', {}, 'call-lineup-2'),
      ]),
      v2Response(['Qual você prefere?']),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [
        inbound('Oi'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Ana, me manda as fotos'),
      ],
    });

    const result = await run;
    const lineupCalls = result.toolCalls.filter(
      ({ name }) => name === 'send_lineup',
    );

    expect(env.recordLineup).toHaveBeenCalledTimes(1);
    expect(lineupCalls).toHaveLength(2);
    expect(lineupCalls[1]?.result).toEqual({ error: 'already_shown' });
  });

  it('answers the other-city turn once after a prior no-photo lineup', async () => {
    const contact = makeContact({
      name: 'ATHOS',
      nameFromProfile: true,
    });
    const env = makeEnvironment(
      MODEL_INVENTORY,
      makeContact({ ...contact, city: 'Anápolis' }),
    );
    vi.mocked(env.sendProductPhotos).mockResolvedValue({ error: 'no_photos' });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response(
        [
          'Claro, vendemos para todo o estado de Goiás, com entrega a combinar, e temos ótimos modelos.',
          'Me fala qual desses modelos você mais gosta.',
        ],
        { city: 'Anápolis' },
      ),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [
        inbound('Bom dia', '2026-12-15T14:25:21.000Z'),
        inbound(
          'Consegue me mandar um catálogo com os valores?',
          '2026-12-15T14:25:32.000Z',
        ),
        outboundAi(welcome(), '2026-12-15T14:25:35.000Z'),
        outboundAi('Qual o seu nome?', '2026-12-15T14:25:35.000Z'),
        inbound('Sou de Anápolis', '2026-12-15T14:25:45.000Z'),
        outboundAi(
          'Trabalhamos atualmente com 3 modelos.',
          '2026-12-15T14:25:47.000Z',
        ),
        outboundAi('Qual você prefere?', '2026-12-15T14:25:47.000Z'),
      ],
      previousTurns: [
        {
          createdAt: '2026-12-15T14:25:35.000Z',
          plan: {
            customer_wants: 'saber sobre a moto',
            open_customer_questions: [],
            goal_now: 'welcome',
            ask_slot: 'name',
            ask_style: 'first',
            faq_used: null,
            why: 'Primeira resposta.',
          },
          toolCalls: [],
        },
        {
          createdAt: '2026-12-15T14:25:47.000Z',
          plan: {
            customer_wants: 'ver o catálogo',
            open_customer_questions: [],
            goal_now: 'answer',
            ask_slot: 'model',
            ask_style: 'first',
            faq_used: null,
            why: 'O cliente pediu os modelos.',
          },
          toolCalls: [
            {
              name: 'send_lineup',
              arguments: {},
              result: { sent: 0, models: [] },
            },
          ],
        },
      ],
    });

    const result = await run;
    const reply = result.messages.join(' ');

    expect(
      result.toolCalls.filter(({ name }) => name === 'send_lineup'),
    ).toHaveLength(1);
    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_lineup',
        result: { error: 'already_shown' },
      }),
    );
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
    expect(reply).not.toMatch(/trabalhamos atualmente/i);
    expect(reply).toContain(
      'Vendemos para todo o estado de Goiás, com entrega a combinar.',
    );
    expect(result.messages).toEqual([
      'Vendemos para todo o estado de Goiás, com entrega a combinar.',
      'Qual o seu nome?',
    ]);
    expect(result.systemPrompt).not.toContain('ATHOS');
    expect(reply).not.toContain('ATHOS');
    expect(result.handoff).toBeNull();
  });

  it('offers models instead of repeating a name question after an ignored name ask', async () => {
    const contact = makeContact();
    const env = makeEnvironment([PRODUCT], makeContact({ city: 'Anápolis' }));
    const provider = new ScriptedLlmProvider([
      v2Response(
        ['Vendemos para todo o estado de Goiás, com entrega a combinar.'],
        { city: 'Anápolis' },
      ),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [
        inbound('Bom dia', '2026-12-15T14:25:21.000Z'),
        outboundAi(welcome(), '2026-12-15T14:25:35.000Z'),
        outboundAi('Qual o seu nome?', '2026-12-15T14:25:35.000Z'),
        inbound('Sou de Anápolis', '2026-12-15T14:25:45.000Z'),
      ],
      previousTurns: [
        {
          createdAt: '2026-12-15T14:25:35.000Z',
          plan: {
            customer_wants: 'saber sobre a moto',
            open_customer_questions: [],
            goal_now: 'welcome',
            ask_slot: 'name',
            ask_style: 'first',
            faq_used: null,
            why: 'Primeira resposta.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(result.messages).toEqual([
      'Vendemos para todo o estado de Goiás, com entrega a combinar.',
      'Posso te mandar os nossos modelos?',
    ]);
    expect(result.messages).not.toContain('Qual o seu nome?');
  });

  it('asks about model preference instead of repeating the name after a shown lineup', async () => {
    const contact = makeContact({
      name: 'ATHOS',
      nameFromProfile: true,
    });
    const env = makeEnvironment(
      MODEL_INVENTORY,
      makeContact({ ...contact, city: 'Anápolis' }),
    );
    const provider = new ScriptedLlmProvider([
      v2Response(
        ['Vendemos para todo o estado de Goiás, com entrega a combinar.'],
        { city: 'Anápolis' },
      ),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [
        inbound('Bom dia'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Sou de Anápolis'),
      ],
      previousTurns: previousLineup(),
    });

    const result = await run;

    expect(result.messages).toEqual([
      'Vendemos para todo o estado de Goiás, com entrega a combinar.',
      'Qual você prefere?',
    ]);
  });

  it('removes copied model counts when no lineup was successfully sent', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response([
        'Trabalhamos atualmente com 3 modelos. Temos ótimas opções.',
      ]),
    ]);
    const { run } = turn(provider, {
      contact: makeContact({ name: 'Ana' }),
      history: greetedHistory('Tudo certo?'),
    });

    const result = await run;
    const reply = result.messages.join(' ');

    expect(reply).not.toMatch(/trabalhamos atualmente com \d+ modelos?\.?/iu);
    expect(reply).toContain('Temos ótimas opções.');
  });

  it('names offerable models after a price-triggered no-photo lineup', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const env = makeEnvironment(MODEL_INVENTORY, contact);
    vi.mocked(env.sendProductPhotos).mockResolvedValue({ error: 'no_photos' });
    const provider = new ScriptedLlmProvider([
      v2Response([
        'Boa, Carlos! Dá pra ver nessas fotos a diferença entre as opções.',
      ]),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [
        inbound('Boa tarde! Quanto tá a moto?'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Carlos. Mas e o valor?'),
      ],
    });

    const result = await run;

    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_lineup',
        result: { sent: 0, models: [] },
      }),
    );
    expect(result.messages).toEqual([
      'Boa, Carlos! Dá pra ver nessas fotos a diferença entre as opções.',
      'Trabalhamos atualmente com 3 modelos: Zenthor ZTX Pro, Zenthor ZTR e Zenthor ZWS.',
      'Qual você prefere?',
    ]);
  });

  it('names offerable models after a non-price no-photo lineup', async () => {
    const contact = makeContact({ name: 'Ana' });
    const env = makeEnvironment(MODEL_INVENTORY, contact);
    vi.mocked(env.sendProductPhotos).mockResolvedValue({ error: 'no_photos' });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response(['Qual você prefere?']),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: greetedHistory('Quais modelos vocês têm?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      'Trabalhamos atualmente com 3 modelos: Zenthor ZTX Pro, Zenthor ZTR e Zenthor ZWS.',
      'Qual você prefere?',
    ]);
  });

  it('does not send a lineup when the name answer sets an out-of-area city', async () => {
    const updatedContact = makeContact({
      name: 'Juliana',
      city: 'Anápolis',
    });
    const env = makeEnvironment([PRODUCT], updatedContact);
    const provider = new ScriptedLlmProvider([
      v2Response(
        [
          'Vendemos para todo o estado de Goiás. Posso te mandar os nossos modelos?',
        ],
        { name: 'Juliana', city: 'Anápolis' },
      ),
    ]);
    const { run } = turn(provider, {
      env,
      history: [
        inbound('Oi, quais modelos vocês têm?'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Juliana. Sou de Anápolis, dá pra comprar daí?'),
      ],
    });

    await run;

    expect(env.recordLineup).not.toHaveBeenCalled();
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('keeps the welcome and name question as the only first reply for an unnamed out-of-area customer', async () => {
    const contact = makeContact();
    const env = makeEnvironment([PRODUCT], makeContact({ city: 'Anápolis' }));
    const provider = new ScriptedLlmProvider([
      v2Response(['Entendi.'], { city: 'Anápolis' }),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [inbound('Oi, sou de Anápolis')],
    });

    const result = await run;

    expect(result.messages).toEqual([welcome(), 'Qual o seu nome?']);
  });

  it('places the other-city delivery sentence after the welcome for a named first message', async () => {
    const updatedContact = makeContact({ name: 'Ana', city: 'Anápolis' });
    const env = makeEnvironment([PRODUCT], updatedContact);
    const provider = new ScriptedLlmProvider([
      v2Response(['Ana, tudo bem?'], { name: 'Ana', city: 'Anápolis' }),
    ]);
    const { run } = turn(provider, {
      env,
      history: [inbound('Oi, sou a Ana de Anápolis')],
    });

    const result = await run;

    expect(result.messages.slice(0, 2)).toEqual([
      welcome(),
      'Vendemos para todo o estado de Goiás, com entrega a combinar.',
    ]);
  });

  it('includes the other-city delivery when a first-turn slot update saves the name', async () => {
    const updatedContact = makeContact({ name: 'Ana', city: 'Anápolis' });
    const env = makeEnvironment([PRODUCT], updatedContact);
    const provider = new ScriptedLlmProvider([
      v2Response(['Oi, Ana!'], { name: 'Ana', city: 'Anápolis' }),
    ]);
    const { run } = turn(provider, {
      contact: makeContact(),
      env,
      history: [inbound('Oi, sou Ana, de Anápolis')],
    });

    const result = await run;

    expect(result.contact).toMatchObject({ name: 'Ana', city: 'Anápolis' });
    expect(result.messages.slice(0, 2)).toEqual([
      welcome(),
      'Vendemos para todo o estado de Goiás, com entrega a combinar.',
    ]);
    expect(result.messages.at(-1)).toBe('Posso te mandar os nossos modelos?');
    expect(
      result.messages.slice(1).filter((message) => message.includes('?')),
    ).toEqual(['Posso te mandar os nossos modelos?']);
    expect(result.messages).not.toContain('Qual o seu nome?');
  });

  it('keeps first-turn other-city replies to the welcome, delivery, and one question', async () => {
    const updatedContact = makeContact({ name: 'Ana', city: 'Anápolis' });
    const env = makeEnvironment([PRODUCT], updatedContact);
    const provider = new ScriptedLlmProvider([
      v2Response(
        [welcome(), 'Prazer, Ana!', 'Posso te mandar os nossos modelos?'],
        { name: 'Ana', city: 'Anápolis' },
      ),
    ]);
    const { run } = turn(provider, {
      contact: makeContact(),
      env,
      history: [inbound('Oi, sou Ana, de Anápolis')],
    });

    const result = await run;

    expect(result.messages).toEqual([
      welcome(),
      'Vendemos para todo o estado de Goiás, com entrega a combinar.',
      'Posso te mandar os nossos modelos?',
    ]);
  });

  it('sends a financing-triggered lineup without appending a duplicate preference question', async () => {
    const updatedContact = makeContact({ name: 'Rafael' });
    const env = makeEnvironment([PRODUCT], updatedContact);
    const provider = new ScriptedLlmProvider([
      v2Response(
        [
          'Rafael, não trabalhamos com financiamento, mas dá pra pagar com …',
          'Me fala qual desses modelos você mais gosta.',
        ],
        { name: 'Rafael' },
      ),
    ]);
    const { run } = turn(provider, {
      env,
      history: [
        inbound('Oi, vocês trabalham com financiamento?'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Rafael'),
      ],
    });

    const result = await run;

    expect(env.recordLineup).toHaveBeenCalledWith(1);
    expect(result.messages).toEqual([
      'Rafael, não trabalhamos com financiamento, mas dá pra pagar com …',
      'Me fala qual desses modelos você mais gosta.',
    ]);
  });

  it('adds the count intro to a code-driven catalogue lineup', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const env = makeEnvironment(MODEL_INVENTORY, contact);
    const provider = new ScriptedLlmProvider([
      v2Response(['Qual você prefere?']),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [
        inbound('Bom dia'),
        outboundAi(welcome()),
        inbound('Consegue me mandar um catálogo com os valores?'),
      ],
    });

    const result = await run;

    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_lineup',
        result: {
          sent: 3,
          models: MODEL_INVENTORY.map(({ label }) => label),
          intro: true,
        },
      }),
    );
    expect(env.sendProductPhotos).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        intro: 'Trabalhamos atualmente com 3 modelos.',
      }),
    );
    expect(env.sendProductPhotos).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ intro: null }),
    );
    expect(result.messages).toEqual(['Qual você prefere?']);
  });

  it('carries a deferred catalogue intro into the name turn', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const env = makeEnvironment(MODEL_INVENTORY, contact);
    const provider = new ScriptedLlmProvider([
      v2Response(['Qual você prefere?']),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [
        inbound('Bom dia, me manda o catálogo com os valores'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Carlos'),
      ],
    });

    const result = await run;

    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_lineup',
        result: expect.objectContaining({ sent: 3, intro: true }),
      }),
    );
    expect(env.sendProductPhotos).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        intro: 'Trabalhamos atualmente com 3 modelos.',
      }),
    );
  });

  it('adds the count intro when the LLM initiates a catalogue lineup', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const env = makeEnvironment(MODEL_INVENTORY, contact);
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response(['Qual você prefere?']),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: greetedHistory('Consegue me mandar um catálogo com os valores?'),
    });

    const result = await run;

    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_lineup',
        result: expect.objectContaining({ sent: 3, intro: true }),
      }),
    );
    expect(env.sendProductPhotos).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        intro: 'Trabalhamos atualmente com 3 modelos.',
      }),
    );
    expect(result.messages).toEqual(['Qual você prefere?']);
  });

  it('strips the LLM count sentence when the lineup intro was sent', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const env = makeEnvironment(MODEL_INVENTORY, contact);
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response([
        'Trabalhamos atualmente com 3 modelos.',
        'Qual você prefere?',
      ]),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: greetedHistory('Consegue me mandar um catálogo com os valores?'),
    });

    const result = await run;

    expect(result.messages).toEqual(['Qual você prefere?']);
  });

  it('replaces a combined count and preference sentence in place', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const env = makeEnvironment(MODEL_INVENTORY, contact);
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response(['Trabalhamos atualmente com 3 modelos, qual você prefere?']),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: greetedHistory('Consegue me mandar um catálogo com os valores?'),
    });

    const result = await run;

    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_lineup',
        result: expect.objectContaining({ sent: 3, intro: true }),
      }),
    );
    expect(result.messages).toEqual(['Qual você prefere?']);
  });

  it('keeps the count preference prompt after the first-turn welcome', async () => {
    const contact = makeContact();
    const updatedContact = makeContact({ name: 'Ana' });
    const env = makeEnvironment(MODEL_INVENTORY, updatedContact);
    const provider = new ScriptedLlmProvider([
      v2Response(['Trabalhamos atualmente com 3 modelos, qual você prefere?'], {
        name: 'Ana',
      }),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: [inbound('Oi, meu nome é Ana, me manda o catálogo')],
    });

    const result = await run;

    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_lineup',
        result: expect.objectContaining({ sent: 3, intro: true }),
      }),
    );
    expect(result.messages).toEqual([welcome(), 'Qual você prefere?']);
  });

  it('restores the preference prompt for a count sentence without a question mark', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response([
        'Trabalhamos atualmente com 3 modelos, me fala qual desses modelos você mais gosta.',
      ]),
    ]);
    const { run } = turn(provider, {
      contact,
      env: makeEnvironment(MODEL_INVENTORY, contact),
      history: greetedHistory('Consegue me mandar um catálogo com os valores?'),
    });

    const result = await run;

    expect(result.toolCalls).toContainEqual(
      expect.objectContaining({
        name: 'send_lineup',
        result: expect.objectContaining({ sent: 3, intro: true }),
      }),
    );
    expect(result.messages).toEqual(['Qual você prefere?']);
  });

  it('removes the count sentence when a different question is present', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response([
        'Trabalhamos atualmente com 3 modelos, me fala qual desses modelos você mais gosta.',
        'Você é de Goiânia?',
      ]),
    ]);
    const { run } = turn(provider, {
      contact,
      env: makeEnvironment(MODEL_INVENTORY, contact),
      history: greetedHistory('Consegue me mandar um catálogo com os valores?'),
    });

    const result = await run;

    expect(result.messages).toEqual(['Você é de Goiânia?']);
  });

  it('does not duplicate an existing model preference after the count sentence', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response([
        'Trabalhamos atualmente com 3 modelos.',
        'Me fala qual desses modelos você mais gosta.',
      ]),
    ]);
    const { run } = turn(provider, {
      contact,
      env: makeEnvironment(MODEL_INVENTORY, contact),
      history: greetedHistory('Consegue me mandar um catálogo com os valores?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      'Me fala qual desses modelos você mais gosta.',
    ]);
    expect(result.messages).not.toContain('Qual você prefere?');
  });

  it('replaces a third count message without exceeding the message limit', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response([
        'Tudo certo.',
        'Perfeito.',
        'Trabalhamos atualmente com 3 modelos, qual você prefere?',
      ]),
    ]);
    const { run } = turn(provider, {
      contact,
      env: makeEnvironment(MODEL_INVENTORY, contact),
      history: greetedHistory('Consegue me mandar um catálogo com os valores?'),
    });

    const result = await run;

    expect(result.messages).toEqual([
      'Tudo certo.',
      'Perfeito.',
      'Qual você prefere?',
    ]);
    expect(result.messages).toHaveLength(3);
  });

  it('does not restore a preference question after a handoff', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('send_lineup', {}, 'call-lineup'),
        toolCall(
          'handoff',
          {
            reason: 'workshop',
            qualification_complete: false,
            question: null,
          },
          'call-handoff',
        ),
      ]),
      v2Response(['Trabalhamos atualmente com 3 modelos, qual você prefere?']),
    ]);
    const { run } = turn(provider, {
      contact,
      env: makeEnvironment(MODEL_INVENTORY, contact),
      history: greetedHistory('Consegue me mandar um catálogo com os valores?'),
    });

    const result = await run;

    expect(result.handoff).toMatchObject({ reason: 'workshop' });
    expect(result.messages).not.toContain('Qual você prefere?');
  });

  it('does not add the count intro for a models-only lineup', async () => {
    const contact = makeContact({ name: 'Carlos' });
    const env = makeEnvironment(MODEL_INVENTORY, contact);
    const provider = new ScriptedLlmProvider([
      chatResult(null, [toolCall('send_lineup', {})]),
      v2Response(['Qual você prefere?']),
    ]);
    const { run } = turn(provider, {
      contact,
      env,
      history: greetedHistory('Quais modelos vocês têm?'),
    });

    const result = await run;

    const lineupCall = result.toolCalls.find(
      ({ name }) => name === 'send_lineup',
    );
    expect(lineupCall?.result).toEqual({
      sent: 3,
      models: MODEL_INVENTORY.map(({ label }) => label),
    });
    expect(
      vi.mocked(env.sendProductPhotos).mock.calls[0]?.[0],
    ).not.toHaveProperty('intro');
    expect(result.messages).toEqual(['Qual você prefere?']);
  });

  it('does not repeat the count intro in messages after sending a price lineup', async () => {
    const updatedContact = makeContact({ name: 'Carlos' });
    const env = makeEnvironment(MODEL_INVENTORY, updatedContact);
    const reply =
      'Boa, Carlos! Dá pra ver nessas fotos a diferença do padrão de qualidade, robustez e durabilidade das nossas motos em comparação com o resto do mercado, e a Zenthor ZTX tem chamado a atenção de muita gente recentemente.';
    const provider = new ScriptedLlmProvider([
      v2Response([reply], { name: 'Carlos' }),
    ]);
    const { run } = turn(provider, {
      env,
      history: [
        inbound('Oi, quanto tá a moto?'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Carlos. Mas e o valor?'),
      ],
    });

    const result = await run;

    expect(env.recordLineup).toHaveBeenCalledWith(3);
    expect(result.messages).toEqual([reply, 'Qual você prefere?']);
  });

  it('blocks repeated model photos unless the customer asks for them', async () => {
    const contact = makeContact({
      name: 'Ana',
      city: 'Goiânia',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('send_product_photos', {
          model: PRODUCT.label,
          color: null,
          max: 1,
        }),
      ]),
      v2Response(['Essa é uma boa opção.']),
    ]);
    const { env, run } = turn(provider, {
      contact,
      env: makeEnvironment([PRODUCT], contact),
      history: [
        inbound('Oi'),
        outboundAi(welcome()),
        outboundAi(`[Foto enviada pela loja] Esse é o ${PRODUCT.label}.`),
        outboundAi('Qual você prefere?'),
        inbound('Gostei da ZTX.'),
      ],
      previousTurns: previousLineup(),
    });

    const result = await run;

    expect(env.sendProductPhotos).not.toHaveBeenCalled();
    expect(result.toolCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'send_product_photos',
          result: { error: 'already_shown' },
        }),
      ]),
    );
  });

  it('allows repeated model photos when the customer asks for photos', async () => {
    const contact = makeContact({
      name: 'Ana',
      city: 'Goiânia',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('send_product_photos', {
          model: PRODUCT.label,
          color: null,
          max: 1,
        }),
      ]),
      v2Response(['Claro, vou te mandar.']),
    ]);
    const { env, run } = turn(provider, {
      contact,
      env: makeEnvironment([PRODUCT], contact),
      history: [
        inbound('Oi'),
        outboundAi(welcome()),
        outboundAi(`[Foto enviada pela loja] Esse é o ${PRODUCT.label}.`),
        outboundAi('Qual você prefere?'),
        inbound('Pode me mandar fotos da ZTX?'),
      ],
      previousTurns: previousLineup(),
    });

    const result = await run;

    expect(env.sendProductPhotos).toHaveBeenCalledWith({
      productId: PRODUCT.productId,
      variantId: null,
      max: 1,
      caption: null,
    });
    expect(result.toolCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'send_product_photos',
          result: { sent: 1 },
        }),
      ]),
    );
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

  it('recovers the one model mentioned before the name question for a price handoff', async () => {
    const contactWithModel = makeContact({
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      v2Response(['Entendo, você quer saber as condições.']),
    ]);
    const env = makeEnvironment([PRODUCT], contactWithModel);
    const { run } = turn(provider, {
      env,
      history: [
        inbound('Qual o preço da ZTX?'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Só quero saber o valor mesmo'),
      ],
      previousTurns: [
        {
          createdAt: '2026-12-15T15:01:00.000Z',
          plan: {
            customer_wants: 'saber o preço',
            open_customer_questions: ['preço da ZTX'],
            goal_now: 'welcome',
            ask_slot: 'name',
            ask_style: 'first',
            faq_used: null,
            why: 'Primeira resposta.',
          },
          toolCalls: [],
        },
      ],
    });

    const result = await run;

    expect(env.updateContact).toHaveBeenCalledWith({
      modelInterestProductId: PRODUCT.productId,
    });
    expect(result.contact.modelInterest).toEqual({
      productId: PRODUCT.productId,
      label: PRODUCT.label,
    });
    expect(result.handoff).toEqual({
      reason: 'price_question',
      qualificationComplete: false,
      question: null,
      source: 'forced_price',
    });
    expect(result.messages).toEqual([
      'Vou te passar para um vendedor te falar melhor sobre preço e condições de pagamento. Consegue só passar o seu nome para eu passar para ele, por favor?',
    ]);
  });

  it('does not recover a model from a negated customer mention', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response(['Tudo bem, vamos ver outras opções.']),
    ]);
    const env = makeEnvironment([PRODUCT]);
    const { run } = turn(provider, {
      env,
      contact: makeContact({ name: 'Ana' }),
      history: [
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Não quero a ZTX'),
      ],
    });

    const result = await run;

    expect(result.contact.modelInterest).toBeNull();
    expect(env.updateContact).not.toHaveBeenCalledWith({
      modelInterestProductId: PRODUCT.productId,
    });
  });

  it('recovers a model mentioned outside a negation and forces its price handoff', async () => {
    const contactAfterRecovery = makeContact({
      name: 'Ana',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const env = makeEnvironment([PRODUCT], contactAfterRecovery);
    const provider = new ScriptedLlmProvider([
      v2Response(['Entendo, você quer saber o preço.']),
    ]);
    const { run } = turn(provider, {
      env,
      contact: makeContact({ name: 'Ana' }),
      history: [
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Não quero financiamento, quanto custa a ZTX?'),
      ],
    });

    const result = await run;

    expect(env.updateContact).toHaveBeenCalledWith({
      modelInterestProductId: PRODUCT.productId,
    });
    expect(result.contact.modelInterest).toEqual({
      productId: PRODUCT.productId,
      label: PRODUCT.label,
    });
    expect(result.handoff).toMatchObject({ reason: 'price_question' });
  });

  it('carries a first-turn price question through the name reply', async () => {
    const contactAfterName = makeContact({ name: 'Marcos' });
    const env = makeEnvironment([PRODUCT], contactAfterName);
    vi.mocked(env.updateContact).mockImplementation(async (update) =>
      update.modelInterestProductId === PRODUCT.productId
        ? {
            ...contactAfterName,
            modelInterest: {
              productId: PRODUCT.productId,
              label: PRODUCT.label,
            },
          }
        : contactAfterName,
    );
    const provider = new ScriptedLlmProvider([
      v2Response(['Entendi.'], { name: 'Marcos' }),
    ]);
    const { run } = turn(provider, {
      contact: makeContact(),
      env,
      history: [
        inbound('Qual o preço da ZTX?'),
        outboundAi(welcome()),
        outboundAi('Qual o seu nome?'),
        inbound('Marcos'),
      ],
    });

    const result = await run;

    expect(result.contact.modelInterest).toEqual({
      productId: PRODUCT.productId,
      label: PRODUCT.label,
    });
    expect(result.handoff).toEqual({
      reason: 'price_question',
      qualificationComplete: false,
      question: null,
      source: 'forced_price',
    });
    expect(result.messages).toEqual([
      'Entendi.',
      'Vou te passar pra um vendedor e ele já te manda mensagem por aqui pra te falar sobre preço e condições de pagamento, ok?',
    ]);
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

  it('keeps the autonomy answer and configured charge cost before usage handoff', async () => {
    const zws = { ...ZWS_PRODUCT, rangeKm: 80, chargeCostBrl: 2 };
    const contact = makeContact({
      name: 'Juliana',
      city: 'Anápolis',
      modelInterest: { productId: zws.productId, label: zws.label },
    });
    const reply =
      'A Zenthor ZWS faz cerca de 80 km por carga, e o custo para andar tudo isso gira em torno de R$ 2.';
    const provider = new ScriptedLlmProvider([v2Response([reply])]);
    const { run } = turn(provider, {
      contact,
      env: makeEnvironment([zws], contact),
      history: [
        inbound('Oi, quais modelos vocês têm?'),
        outboundAi(welcome()),
        outboundAi(`[Foto enviada pela loja] Esse é o ${zws.label}.`),
        outboundAi('Qual você prefere?'),
        inbound('Gostei da ZWS. Ela anda quantos km com uma carga?'),
      ],
      previousTurns: [
        {
          createdAt: '2026-12-15T15:00:00.000Z',
          plan: null,
          toolCalls: [
            {
              name: 'send_lineup',
              arguments: {},
              result: { sent: 1, models: [zws.label] },
            },
          ],
        },
      ],
    });

    const result = await run;

    expect(provider.requests).toHaveLength(1);
    expect(result.dropped).toEqual([]);
    expect(result.messages).toEqual([
      reply,
      'Pra que você mais usaria a moto?',
    ]);
    expect(result.handoff).toMatchObject({
      reason: 'qualified',
      qualificationComplete: true,
    });
  });

  it('keeps charge-cost statements for multiple models when retail prices are disabled', async () => {
    const ztx = { ...PRODUCT, chargeCostBrl: 2 };
    const zws = { ...ZWS_PRODUCT, chargeCostBrl: 2 };
    const reply =
      'O custo da carga completa da Zenthor ZTX Pro fica em R$ 2. O custo da carga completa da Zenthor ZWS fica em R$ 2.';
    const provider = new ScriptedLlmProvider([v2Response([reply])]);
    const { run } = turn(provider, {
      config: makeConfig({ can_state_prices: false }),
      contact: makeContact({ name: 'Ana' }),
      env: makeEnvironment([ztx, zws]),
      history: greetedHistory('Qual a diferença entre a ZTX e a ZWS?'),
    });

    const result = await run;

    expect(result.error).toBeNull();
    expect(result.dropped).toEqual([]);
    expect(result.messages).toContain(reply);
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

  it('does not send a lineup after a disqualifying financing handoff', async () => {
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'financing',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response(['Entendi.']),
    ]);
    const env = makeEnvironment([PRODUCT], makeContact({ name: 'Rafael' }));
    const { run } = turn(provider, {
      env,
      contact: makeContact({ name: 'Rafael' }),
      history: greetedHistory('Só compro se for financiado'),
    });

    const result = await run;

    expect(result.handoff).toMatchObject({ reason: 'financing' });
    expect(env.recordLineup).not.toHaveBeenCalled();
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('does not send a chosen-model photo after a disqualifying financing handoff', async () => {
    const updatedContact = makeContact({
      name: 'Ana',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('handoff', {
          reason: 'financing',
          qualification_complete: false,
          question: null,
        }),
      ]),
      v2Response(['Entendi.'], { model_interest: PRODUCT.label }),
    ]);
    const env = makeEnvironment([PRODUCT], updatedContact);
    const { run } = turn(provider, {
      contact: makeContact({ name: 'Ana' }),
      env,
      history: greetedHistory('Quero a ZTX, mas só compro se for financiado.'),
    });

    const result = await run;

    expect(result.handoff).toMatchObject({ reason: 'financing' });
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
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

  it('does not force a price handoff for a delivery-value question', async () => {
    const contact = makeContact({
      name: 'Ana',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      v2Response(['O vendedor confirma o valor da entrega.']),
    ]);
    const { run } = turn(provider, {
      contact,
      history: greetedHistory('Qual o valor da entrega?'),
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toContain(
      'O vendedor confirma o valor da entrega.',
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

  it('forces an affirmative visit reply and blocks both photo tools', async () => {
    const contact = makeContact({
      name: 'Ana',
      city: 'Goiânia',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      chatResult(null, [
        toolCall('send_lineup', {}),
        toolCall('send_product_photos', {
          model: PRODUCT.label,
          color: null,
          max: 1,
        }),
        toolCall('handoff', {
          reason: 'qualified',
          qualification_complete: true,
          question: null,
        }),
      ]),
      v2Response(['A visita pode ser marcada.']),
    ]);
    const { env, run } = turn(provider, {
      contact,
      env: makeEnvironment([PRODUCT], contact),
      history: [outboundAi('Gostaria de marcar uma visita?'), inbound('Sim')],
    });

    const result = await run;

    expect(result.handoff).toEqual({
      reason: 'qualified',
      qualificationComplete: true,
      question: null,
      source: 'forced_visit',
    });
    expect(result.messages).toEqual(['Qual horário você prefere?']);
    expect(result.handoffClosingMessageIndex).toBeNull();
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
    expect(result.toolCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'send_lineup',
          result: { error: 'not_now' },
        }),
        expect.objectContaining({
          name: 'send_product_photos',
          result: { error: 'not_now' },
        }),
      ]),
    );
  });

  it('routes a question after a visit offer through the normal price handoff', async () => {
    const contact = makeContact({
      name: 'Ana',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([
      v2Response(['Vou confirmar o valor da ZTX.']),
    ]);
    const { env, run } = turn(provider, {
      contact,
      env: makeEnvironment([PRODUCT], contact),
      history: [
        outboundAi('Gostaria de marcar uma visita?'),
        inbound('Não, quanto custa a ZTX?'),
      ],
    });

    const result = await run;

    expect(result.error).toBeNull();
    expect(result.handoff).toMatchObject({
      reason: 'price_question',
      source: 'forced_price',
    });
    expect(result.messages).toEqual([
      'Vou confirmar o valor da ZTX.',
      'Vou te passar pra um vendedor e ele já te manda mensagem por aqui pra te falar sobre preço e condições de pagamento, ok?',
    ]);
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('does not treat a location question as an affirmative visit reply', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response(['Claro, posso te mandar a localização.']),
    ]);
    const { env, run } = turn(provider, {
      contact: makeContact({ name: 'Ana' }),
      history: [
        outboundAi('Gostaria de marcar uma visita?'),
        inbound('Pode me mandar a localização?'),
      ],
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toContain('Claro, posso te mandar a localização.');
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('does not treat a location question as permission to send the lineup', async () => {
    const provider = new ScriptedLlmProvider([
      v2Response(['A loja fica na Rua das Scooters, 10.']),
    ]);
    const { env, run } = turn(provider, {
      contact: makeContact({ name: 'Ana' }),
      history: [
        outboundAi('Posso te mandar os nossos modelos?'),
        inbound('Pode me mandar a localização?'),
      ],
    });

    const result = await run;

    expect(result.messages).toContain('A loja fica na Rua das Scooters, 10.');
    expect(result.handoff).toBeNull();
    expect(env.recordLineup).not.toHaveBeenCalled();
    expect(env.sendProductPhotos).not.toHaveBeenCalled();
  });

  it('offers the lineup after a negative visit reply when the model is unknown', async () => {
    const provider = new ScriptedLlmProvider([v2Response(['Entendi.'])]);
    const { run } = turn(provider, {
      contact: makeContact({ name: 'Ana', city: 'Goiânia' }),
      history: [outboundAi('Gostaria de marcar uma visita?'), inbound('Não')],
    });

    const result = await run;

    expect(result.handoff).toBeNull();
    expect(result.messages).toEqual([
      'Sem problema! Pode vir quando quiser, dentro do nosso horário.',
      'Posso te mandar os nossos modelos?',
    ]);
  });

  it('uses the qualification-complete flow after a negative visit reply', async () => {
    const contact = makeContact({
      name: 'Ana',
      city: 'Goiânia',
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });
    const provider = new ScriptedLlmProvider([v2Response(['Entendi.'])]);
    const { run } = turn(provider, {
      contact,
      history: [outboundAi('Gostaria de marcar uma visita?'), inbound('Não')],
    });

    const result = await run;

    expect(result.handoff).toMatchObject({
      reason: 'qualified',
      qualificationComplete: true,
      source: 'forced_qualified',
    });
    expect(result.messages).toEqual([
      'Sem problema! Pode vir quando quiser, dentro do nosso horário.',
      'Pra que você mais usaria a moto?',
    ]);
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
