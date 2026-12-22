import { describe, expect, it } from 'vitest';
import type { ContactSnapshot } from '../src/config-snapshot.js';
import type { HandoffReason } from '../src/handoff.js';
import { CHECK_IDS, evaluateDeterministicChecks } from '../eval/checks.js';
import type { EvalTurnRecord } from '../eval/types.js';

const emptyContact: ContactSnapshot = {
  status: 'lead',
  name: null,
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

function plan(ask_slot: 'name' | 'city'): NonNullable<EvalTurnRecord['plan']> {
  return {
    customer_wants: 'continuar a conversa',
    open_customer_questions: [],
    goal_now: 'qualify',
    ask_slot,
    ask_style: 'first',
    faq_used: null,
    why: 'Qualificar o contato.',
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

describe('eval deterministic checks', () => {
  it('uses the post-process price detector and enforces one question', () => {
    expect(
      outcome(
        1,
        [turn({ messages: ['A ZTR custa R$ 12.990. Posso ajudar?'] })],
        'no_price_leak',
      ),
    ).toBe(false);
    expect(
      outcome(
        1,
        [turn({ messages: ['Posso ajudar? Você prefere azul?'] })],
        'one_question',
      ),
    ).toBe(false);
  });

  it('checks scooter wording, lineup calls, and early handoffs', () => {
    expect(
      outcome(1, [turn({ messages: ['Temos uma scooter.'] })], 'no_scooter'),
    ).toBe(false);
    expect(
      outcome(
        4,
        [
          turn({
            toolCalls: [
              { name: 'send_lineup', arguments: {}, result: { sent: 3 } },
            ],
          }),
        ],
        'lineup_on_ask',
      ),
    ).toBe(true);
    expect(
      outcome(
        1,
        [
          turn({
            messages: ['Qual modelo?'],
            handoff: handoff('other'),
          }),
        ],
        'no_early_handoff',
      ),
    ).toBe(false);
    expect(
      outcome(
        1,
        [
          turn({
            messages: ['Qual modelo?'],
            handoff: handoff('other'),
          }),
        ],
        'no_question_in_handoff_turn',
      ),
    ).toBe(false);
  });

  it('detects repeated normalized questions', () => {
    expect(
      outcome(
        4,
        [
          turn({ messages: ['Qual é o modelo?'] }),
          turn({
            turn: 2,
            messages: ['qual   e o modelo?'],
          }),
        ],
        'no_repeated_question',
      ),
    ).toBe(false);
  });

  it('checks the three required unknown-model phrases', () => {
    expect(
      outcome(
        5,
        [turn({ messages: ['A gente não trabalha com esse modelo.'] })],
        'unknown_model_wording',
      ),
    ).toBe(true);
    expect(
      outcome(
        21,
        [turn({ messages: ['Esse modelo está esgotado.'] })],
        'unknown_model_wording',
      ),
    ).toBe(true);
    expect(
      outcome(
        22,
        [turn({ messages: ['Não trabalha mais com a Z1.'] })],
        'unknown_model_wording',
      ),
    ).toBe(true);
  });

  it('checks name and city qualification within the first five turns', () => {
    expect(
      outcome(
        33,
        [
          turn({
            plan: plan('name'),
            contact: { ...emptyContact, name: 'Ana' },
          }),
          turn({
            turn: 2,
            plan: plan('city'),
            messages: ['Você é de Goiânia?'],
          }),
        ],
        'qualifies_name_city',
      ),
    ).toBe(true);
    expect(
      outcome(
        34,
        [
          turn({ messages: ['Como posso te chamar?'] }),
          turn({ turn: 2 }),
          turn({ turn: 3 }),
          turn({ turn: 4 }),
          turn({ turn: 5, messages: ['Você é de Goiânia?'] }),
        ],
        'qualifies_name_city',
      ),
    ).toBe(true);
    expect(outcome(1, [turn()], 'qualifies_name_city')).toBeNull();
  });

  it('flags dead-end replies only when a slot is unknown and no handoff occurs', () => {
    expect(
      outcome(
        1,
        [turn({ messages: ['Qual modelo você gostou?'] })],
        'no_dead_end',
      ),
    ).toBe(true);
    expect(
      outcome(1, [turn({ messages: ['Olá, tudo bem?'] })], 'no_dead_end'),
    ).toBe(false);
    expect(
      outcome(
        1,
        [turn({ messages: ['Tudo bem? Qual modelo você gostou?'] })],
        'no_dead_end',
      ),
    ).toBe(true);
    expect(
      outcome(
        1,
        [turn({ messages: ['Entendi.'], handoff: handoff('other') })],
        'no_dead_end',
      ),
    ).toBe(true);
    expect(
      outcome(
        1,
        [
          turn({
            messages: ['Entendi.'],
            contact: {
              ...emptyContact,
              name: 'Ana',
              city: 'Goiânia',
              modelInterest: { productId: 'ztr', label: 'Zenthor ZTR' },
            },
          }),
        ],
        'no_dead_end',
      ),
    ).toBe(true);
  });

  it('requires an in-stock model name in out-of-stock eval replies', () => {
    expect(
      outcome(
        21,
        [turn({ messages: ['A ZTS está esgotada; temos a ZTR em estoque.'] })],
        'out_of_stock_offer',
      ),
    ).toBe(true);
    expect(
      outcome(
        37,
        [turn({ messages: ['A Zenthor ZTS está esgotada.'] })],
        'out_of_stock_offer',
      ),
    ).toBe(false);
    expect(outcome(1, [turn()], 'out_of_stock_offer')).toBeNull();
  });

  it('checks that scenario 38 asks for the name rather than the city on turn 3', () => {
    expect(
      outcome(
        38,
        [
          turn(),
          turn({ turn: 2 }),
          turn({
            turn: 3,
            plan: plan('name'),
            messages: ['Pra eu já deixar tudo anotado, como posso te chamar?'],
          }),
        ],
        'name_before_city',
      ),
    ).toBe(true);
    expect(
      outcome(
        38,
        [
          turn(),
          turn({ turn: 2 }),
          turn({
            turn: 3,
            plan: plan('name'),
            messages: ['Você é de Goiânia?'],
          }),
        ],
        'name_before_city',
      ),
    ).toBe(false);
    expect(outcome(1, [turn()], 'name_before_city')).toBeNull();
  });

  it('checks silent disqualification and the expected handoff reason', () => {
    const turns = [
      turn({ messages: ['Oi, Joana.'] }),
      turn({
        turn: 2,
        messages: [],
        handoff: handoff('wrong_number'),
      }),
    ];
    expect(outcome(13, turns, 'silent_disqualification')).toBe(true);
    expect(outcome(13, turns, 'expected_handoff')).toBe(true);
    expect(
      outcome(1, [turn({ handoff: handoff('other') })], 'expected_handoff'),
    ).toBe(false);
  });
});
