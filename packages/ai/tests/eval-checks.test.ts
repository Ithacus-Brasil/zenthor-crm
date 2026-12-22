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

  it('checks forbidden scooter wording', () => {
    expect(
      outcome(1, [turn({ messages: ['Temos uma scooter.'] })], 'no_scooter'),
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
