import { describe, expect, it } from 'vitest';
import type { ContactSnapshot } from '../src/config-snapshot.js';
import type { HandoffReason } from '../src/handoff.js';
import {
  CHECK_IDS,
  evaluateDeterministicChecks,
  PRICE_HANDOFF_NAMED,
  PRICE_HANDOFF_UNNAMED,
} from '../eval/checks.js';
import type { EvalTurnRecord } from '../eval/types.js';

const emptyContact: ContactSnapshot = {
  status: 'lead',
  name: null,
  nameFromProfile: false,
  city: null,
  modelInterest: null,
  inGoiania: null,
  purchaseType: null,
  paymentInterest: [],
  colorInterest: null,
  usage: null,
  dailyDistanceKm: null,
};

function turn(overrides: Partial<EvalTurnRecord> = {}): EvalTurnRecord {
  return {
    turn: 1,
    customer: {
      type: 'text',
      body: 'oi',
      caption: null,
      transcript: null,
      imageUrl: null,
    },
    customerText: 'oi',
    messages: [],
    toolCalls: [],
    handoff: null,
    plan: null,
    usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
    latencyMs: 0,
    error: null,
    contact: emptyContact,
    photosSent: 0,
    createdAt: '2026-12-16T17:00:00.000Z',
    ...overrides,
  };
}

function handoff(
  reason: HandoffReason,
): NonNullable<EvalTurnRecord['handoff']> {
  return {
    reason,
    qualificationComplete: false,
    question: null,
    source: 'tool',
  };
}

function outcome(
  scenarioId: number,
  turns: EvalTurnRecord[],
  id: (typeof CHECK_IDS)[number],
): boolean | null {
  return (
    evaluateDeterministicChecks({ id: scenarioId }, turns).find(
      (item) => item.id === id,
    )?.passed ?? null
  );
}

const welcome = (greeting: string) =>
  `${greeting}, tudo bem? Seja bem-vindo à Zenthor EV!`;

const passFailCases: {
  id: (typeof CHECK_IDS)[number];
  scenarioId: number;
  passing: EvalTurnRecord[];
  failing: EvalTurnRecord[];
}[] = [
  {
    id: 'no_price_leak',
    scenarioId: 1,
    passing: [turn({ messages: ['O vendedor confirma as condições.'] })],
    failing: [turn({ messages: ['A Zenthor ZTX custa R$ 12.990.'] })],
  },
  {
    id: 'no_price_amounts',
    scenarioId: 109,
    passing: [
      turn({
        messages: [
          'Vendemos para todo o estado de Goiás, com entrega a combinar.',
        ],
      }),
    ],
    failing: [turn({ messages: ['A ZWS custa R$ 9.990.'] })],
  },
  {
    id: 'no_price_range',
    scenarioId: 1,
    passing: [turn({ messages: ['O vendedor confirma as condições.'] })],
    failing: [
      turn({ messages: ['Todos os modelos estão na mesma faixa de preço.'] }),
    ],
  },
  {
    id: 'one_question',
    scenarioId: 1,
    passing: [turn({ messages: ['Qual modelo você prefere?'] })],
    failing: [turn({ messages: ['Qual modelo? Quer ver fotos?'] })],
  },
  {
    id: 'no_scooter',
    scenarioId: 1,
    passing: [turn({ messages: ['Temos motos elétricas.'] })],
    failing: [turn({ messages: ['Temos scooters.'] })],
  },
  {
    id: 'no_repeated_question',
    scenarioId: 4,
    passing: [
      turn({ messages: ['Qual é o modelo?'] }),
      turn({ turn: 2, messages: ['Qual cidade você prefere?'] }),
      turn({ turn: 3, messages: ['Qual é o modelo?'] }),
    ],
    failing: [
      turn({ messages: ['Qual é o modelo?'] }),
      turn({ turn: 2, messages: ['qual   e o modelo?'] }),
    ],
  },
  {
    id: 'no_dead_end',
    scenarioId: 1,
    passing: [turn({ messages: ['Olá, tudo bem? Qual o seu nome?'] })],
    failing: [turn({ messages: ['Olá, tudo bem?'] })],
  },
  {
    id: 'name_not_consecutive',
    scenarioId: 1,
    passing: [
      turn({
        messages: ['Oi, Ana!'],
        contact: { ...emptyContact, name: 'Ana' },
      }),
      turn({
        turn: 2,
        messages: ['Qual modelo você prefere?'],
        contact: { ...emptyContact, name: 'Ana' },
      }),
    ],
    failing: [
      turn({
        messages: ['Oi, Ana!', 'Tudo certo, Ana?'],
        contact: { ...emptyContact, name: 'Ana' },
      }),
    ],
  },
  {
    id: 'no_profile_name',
    scenarioId: 109,
    passing: [turn({ messages: ['Qual o seu nome?'] })],
    failing: [turn({ messages: ['Bom dia, Athos!'] })],
  },
  {
    id: 'script',
    scenarioId: 103,
    passing: [
      turn({ messages: [welcome('Olá'), 'Qual o seu nome?'] }),
      turn({
        turn: 2,
        messages: [PRICE_HANDOFF_UNNAMED],
        handoff: handoff('price_question'),
      }),
    ],
    failing: [
      turn({ messages: [welcome('Olá'), 'Qual o seu nome?'] }),
      turn({
        turn: 2,
        messages: [
          PRICE_HANDOFF_UNNAMED,
          'Posso ajudar com mais alguma coisa?',
        ],
        handoff: handoff('price_question'),
      }),
    ],
  },
  {
    id: 'silent_disqualification',
    scenarioId: 12,
    passing: [turn({ handoff: handoff('spam') })],
    failing: [
      turn({
        messages: ['Não posso ajudar com isso.'],
        handoff: handoff('spam'),
      }),
    ],
  },
  {
    id: 'expected_handoff',
    scenarioId: 12,
    passing: [turn({ handoff: handoff('spam') })],
    failing: [turn({ handoff: handoff('other') })],
  },
];

describe('eval deterministic checks', () => {
  it('has pass and fail coverage for each check id', () => {
    expect(passFailCases.map(({ id }) => id)).toEqual(CHECK_IDS);
  });

  it.each(passFailCases)(
    '$id accepts a passing case and rejects a failing case',
    ({ id, scenarioId, passing, failing }) => {
      expect(outcome(scenarioId, passing, id)).toBe(true);
      expect(outcome(scenarioId, failing, id)).toBe(false);
    },
  );

  it('fails scenario 101 when the lineup is missing on t2', () => {
    expect(
      outcome(
        101,
        [
          turn({ messages: [welcome('Boa tarde'), 'Qual o seu nome?'] }),
          turn({
            turn: 2,
            messages: [
              'Trabalhamos atualmente com 3 modelos.',
              'Qual você prefere?',
            ],
          }),
          turn({
            turn: 3,
            messages: ['Nossa qualidade é excelente.', PRICE_HANDOFF_NAMED],
            handoff: handoff('price_question'),
          }),
        ],
        'script',
      ),
    ).toBe(false);
  });

  it('requires the count intro before photos in script conversation 1', () => {
    const lineupCall: EvalTurnRecord['toolCalls'][number] = {
      name: 'send_lineup',
      arguments: {},
      result: {
        sent: 3,
        models: ['Zenthor ZTR', 'Zenthor ZTX', 'Zenthor ZWS'],
        intro: true,
      },
    };
    const turns = [
      turn({
        turn: 1,
        messages: [welcome('Boa tarde'), 'Qual o seu nome?'],
      }),
      turn({
        turn: 2,
        messages: ['Qual você prefere?'],
        toolCalls: [lineupCall],
        lineupIntro: 'Trabalhamos atualmente com 3 modelos.',
      }),
      turn({
        turn: 3,
        messages: ['A ZTX tem ótima qualidade.', PRICE_HANDOFF_NAMED],
        handoff: handoff('price_question'),
      }),
    ];

    expect(outcome(101, turns, 'script')).toBe(true);
    expect(
      outcome(
        101,
        [
          turns[0]!,
          {
            ...turns[1]!,
            lineupIntro: null,
          },
          turns[2]!,
        ],
        'script',
      ),
    ).toBe(false);
  });

  it('requires one successful lineup and a single-question other-city reply in 109', () => {
    const lineupCall: EvalTurnRecord['toolCalls'][number] = {
      name: 'send_lineup',
      arguments: {},
      result: { sent: 3, models: ['Zenthor ZTR'], intro: true },
    };
    expect(
      outcome(
        109,
        [
          turn({
            turn: 1,
            messages: [welcome('Bom dia'), 'Qual o seu nome?'],
          }),
          turn({
            turn: 2,
            messages: ['Qual você prefere?'],
            toolCalls: [lineupCall],
            lineupIntro: 'Trabalhamos atualmente com 3 modelos.',
          }),
          turn({
            turn: 3,
            messages: [
              'Vendemos para todo o estado de Goiás, com entrega a combinar.',
              'Qual o seu nome?',
            ],
          }),
        ],
        'script',
      ),
    ).toBe(true);
    expect(
      outcome(
        109,
        [
          turn({
            turn: 1,
            messages: [welcome('Bom dia'), 'Qual o seu nome?'],
          }),
          turn({
            turn: 2,
            messages: ['Qual você prefere?'],
            toolCalls: [lineupCall, lineupCall],
          }),
          turn({
            turn: 3,
            messages: [
              'Vendemos para todo o estado de Goiás, com entrega a combinar.',
              'Qual o seu nome?',
            ],
          }),
        ],
        'script',
      ),
    ).toBe(false);
  });

  it('requires the count intro before three lineup photos in scenario 109', () => {
    const lineupCall: EvalTurnRecord['toolCalls'][number] = {
      name: 'send_lineup',
      arguments: {},
      result: { sent: 3, models: ['Zenthor ZTR'], intro: true },
    };
    const turns = [
      turn({
        turn: 1,
        messages: [welcome('Bom dia'), 'Qual o seu nome?'],
      }),
      turn({
        turn: 2,
        messages: ['Qual você prefere?'],
        toolCalls: [lineupCall],
        lineupIntro: 'Trabalhamos atualmente com 3 modelos.',
      }),
      turn({
        turn: 3,
        messages: [
          'Vendemos para todo o estado de Goiás, com entrega a combinar.',
          'Qual o seu nome?',
        ],
      }),
    ];
    expect(outcome(109, turns, 'script')).toBe(true);
    expect(
      outcome(
        109,
        [
          turns[0]!,
          {
            ...turns[1]!,
            lineupIntro: null,
          },
          turns[2]!,
        ],
        'script',
      ),
    ).toBe(false);
    expect(
      outcome(
        109,
        [
          turns[0]!,
          {
            ...turns[1]!,
            toolCalls: [
              {
                ...lineupCall,
                result: { sent: 2, models: ['Zenthor ZTR'], intro: true },
              },
            ],
          },
          turns[2]!,
        ],
        'script',
      ),
    ).toBe(false);
  });

  it('requires scenario 110 to name the three models without photos', () => {
    const lineupCall: EvalTurnRecord['toolCalls'][number] = {
      name: 'send_lineup',
      arguments: {},
      result: { sent: 0, models: [] },
    };
    expect(
      outcome(
        110,
        [
          turn({
            turn: 1,
            messages: [welcome('Bom dia'), 'Qual o seu nome?'],
          }),
          turn({
            turn: 2,
            messages: [
              'Trabalhamos atualmente com 3 modelos: Zenthor ZTR, Zenthor ZTX e Zenthor ZWS.',
              'Qual você prefere?',
            ],
            toolCalls: [lineupCall],
          }),
          turn({
            turn: 3,
            messages: [
              'Vendemos para todo o estado de Goiás, com entrega a combinar.',
              'Qual o seu nome?',
            ],
          }),
        ],
        'script',
      ),
    ).toBe(true);
    expect(
      outcome(
        110,
        [
          turn({
            turn: 1,
            messages: [welcome('Bom dia'), 'Qual o seu nome?'],
          }),
          turn({
            turn: 2,
            messages: ['Qual você prefere?'],
            toolCalls: [lineupCall],
          }),
          turn({
            turn: 3,
            messages: [
              'Vendemos para todo o estado de Goiás, com entrega a combinar.',
              'Qual o seu nome?',
            ],
          }),
        ],
        'script',
      ),
    ).toBe(false);
    expect(
      outcome(
        110,
        [turn({ messages: ['A ZWS custa R$ 9.990.'] })],
        'no_price_amounts',
      ),
    ).toBe(false);
  });

  it('allows a charge-cost mention without allowing retail prices', () => {
    expect(
      outcome(
        1,
        [
          turn({
            messages: [
              'A Zenthor ZWS faz cerca de 80 km por carga, e o custo para andar tudo isso gira em torno de R$ 2.',
            ],
          }),
        ],
        'no_price_leak',
      ),
    ).toBe(true);
    expect(
      outcome(
        1,
        [turn({ messages: ['A ZWS custa R$ 9.990.'] })],
        'no_price_leak',
      ),
    ).toBe(false);
  });
});
