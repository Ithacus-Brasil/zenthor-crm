import { describe, expect, it } from 'vitest';
import type { AgentPlan } from '../src/tools.js';
import {
  computeConversationState,
  nextQualificationSlot,
  toPreviousTurn,
} from '../src/state.js';
import { makeContact, makeHistoryMessage, PRODUCT } from './fixtures.js';
import type { PreviousTurn } from '../src/state.js';

function plan(overrides: Partial<AgentPlan> = {}): AgentPlan {
  return {
    customer_wants: 'ver modelos',
    open_customer_questions: [],
    goal_now: 'answer',
    ask_slot: null,
    ask_style: null,
    faq_used: null,
    why: 'Responder primeiro.',
    ...overrides,
  };
}

function previousTurn(overrides: Partial<PreviousTurn> = {}): PreviousTurn {
  return {
    createdAt: '2026-12-15T15:00:00.000Z',
    plan: plan(),
    toolCalls: [],
    ...overrides,
  };
}

function state(
  overrides: Partial<Parameters<typeof computeConversationState>[0]> = {},
) {
  return computeConversationState({
    history: [],
    previousTurns: [],
    contact: makeContact(),
    inventory: [PRODUCT],
    ...overrides,
  });
}

describe('computeConversationState', () => {
  it('validates previous plans and safely defaults malformed tool calls', () => {
    expect(
      toPreviousTurn({
        createdAt: '2026-12-15T15:00:00.000Z',
        plan: plan({ ask_slot: 'city' }),
        toolCalls: [
          { name: 'send_lineup', arguments: {}, result: { sent: 1 } },
          { id: 'without-name' },
        ],
      }),
    ).toEqual({
      createdAt: '2026-12-15T15:00:00.000Z',
      plan: plan({ ask_slot: 'city' }),
      toolCalls: [{ name: 'send_lineup', arguments: {}, result: { sent: 1 } }],
    });

    expect(
      toPreviousTurn({
        createdAt: '2026-12-15T15:00:00.000Z',
        plan: { malformed: true },
        toolCalls: null,
      }),
    ).toMatchObject({ plan: null, toolCalls: [] });
  });

  it.each(['ai', 'user', 'automation'] as const)(
    'recognizes an outbound %s message as a greeting',
    (senderKind) => {
      expect(
        state({
          history: [
            makeHistoryMessage({
              direction: 'out',
              senderKind,
            }),
          ],
        }).greeted,
      ).toBe(true);
    },
  );

  it('does not count inbound or system messages as a greeting', () => {
    expect(
      state({
        history: [
          makeHistoryMessage({ direction: 'in', senderKind: 'contact' }),
          makeHistoryMessage({ direction: 'out', senderKind: 'system' }),
        ],
      }).greeted,
    ).toBe(false);
  });

  it('collects unique models from successful lineup and photo calls in order', () => {
    const secondProduct = {
      ...PRODUCT,
      productId: 'second-product',
      label: 'Zenthor ZTX Max',
    };
    const result = state({
      inventory: [PRODUCT, secondProduct],
      previousTurns: [
        previousTurn({
          toolCalls: [
            {
              name: 'send_lineup',
              arguments: {},
              result: { sent: 2, models: ['Zenthor ZTX Pro', 'Outro'] },
            },
            {
              name: 'send_lineup',
              arguments: {},
              result: { sent: 0, models: ['Ignorado'] },
            },
            {
              name: 'send_product_photos',
              arguments: { model: secondProduct.label },
              result: { sent: 1 },
            },
            {
              name: 'send_product_photos',
              arguments: { model: 'unknown product' },
              result: { sent: 1 },
            },
          ],
        }),
      ],
    });

    expect(result.modelsShown).toEqual([
      'Zenthor ZTX Pro',
      'Outro',
      'Zenthor ZTX Max',
    ]);
  });

  it.each([
    [{ sent: 0, models: [] }, true],
    [{ error: 'no_photos' }, false],
  ])('tracks whether a prior lineup was presented: %s', (result, expected) => {
    const stateResult = state({
      previousTurns: [
        previousTurn({
          toolCalls: [{ name: 'send_lineup', arguments: {}, result }],
        }),
      ],
    });

    expect(stateResult.lineupShown).toBe(expected);
    expect(stateResult.modelsShown).toEqual([]);
  });

  it('does not count a superseded zero-photo lineup as shown', () => {
    const result = state({
      previousTurns: [
        previousTurn({
          superseded: true,
          toolCalls: [
            {
              name: 'send_lineup',
              arguments: {},
              result: { sent: 0, models: [] },
            },
          ],
        }),
      ],
    });

    expect(result.lineupShown).toBe(false);
  });

  it('counts a superseded lineup that sent photos as shown', () => {
    const result = state({
      previousTurns: [
        previousTurn({
          superseded: true,
          toolCalls: [
            {
              name: 'send_lineup',
              arguments: {},
              result: { sent: 1, models: [PRODUCT.label] },
            },
          ],
        }),
      ],
    });

    expect(result.lineupShown).toBe(true);
    expect(result.modelsShown).toEqual([PRODUCT.label]);
  });

  it('sets known slot values and settles known slots', () => {
    const result = state({
      contact: makeContact({
        name: 'Ana',
        modelInterest: { productId: PRODUCT.productId, label: PRODUCT.label },
        city: 'Goiânia',
      }),
    });

    expect(result.name).toMatchObject({
      value: 'Ana',
      known: true,
      settled: true,
    });
    expect(result.model).toMatchObject({
      value: PRODUCT.label,
      known: true,
      settled: true,
    });
    expect(result.city).toMatchObject({
      value: 'Goiânia',
      known: true,
      settled: true,
    });
  });

  it('counts asks from planned turns and settles a slot after two asks', () => {
    const result = state({
      previousTurns: [
        previousTurn({ plan: plan({ ask_slot: 'name' }) }),
        previousTurn({ plan: null }),
        previousTurn({ plan: plan({ ask_slot: 'name' }) }),
        previousTurn({ plan: plan({ ask_slot: 'city' }) }),
      ],
    });

    expect(result.name).toMatchObject({ asked: 2, settled: true });
    expect(result.city).toMatchObject({ asked: 1, settled: false });
    expect(result.model).toMatchObject({ asked: 0, settled: false });
  });

  it('chooses the name when all slots are unknown and unasked', () => {
    expect(nextQualificationSlot(state())).toBe('name');
  });

  it('keeps the name first after the model has been asked once', () => {
    const result = state({
      previousTurns: [previousTurn({ plan: plan({ ask_slot: 'model' }) })],
    });

    expect(nextQualificationSlot(result)).toBe('name');
  });

  it('chooses the model before the city after skipping an ignored name', () => {
    const result = state({
      previousTurns: [
        previousTurn({ plan: plan({ ask_slot: 'model' }) }),
        previousTurn({ plan: plan({ ask_slot: 'name' }) }),
      ],
      history: [
        makeHistoryMessage({
          createdAt: '2026-12-15T15:02:00.000Z',
          direction: 'in',
        }),
      ],
    });

    expect(result.name.ignoredLastTurn).toBe(true);
    expect(nextQualificationSlot(result)).toBe('model');
  });

  it('chooses name when model is known', () => {
    const result = state({
      contact: makeContact({
        modelInterest: { productId: PRODUCT.productId, label: PRODUCT.label },
      }),
    });

    expect(nextQualificationSlot(result)).toBe('name');
  });

  it('prefers an asked name over an unasked city when model is known', () => {
    const result = state({
      previousTurns: [previousTurn({ plan: plan({ ask_slot: 'name' }) })],
      contact: makeContact({
        modelInterest: { productId: PRODUCT.productId, label: PRODUCT.label },
      }),
    });

    expect(result.name.asked).toBe(1);
    expect(result.city.asked).toBe(0);
    expect(nextQualificationSlot(result)).toBe('name');
  });

  it('chooses city when name is settled and model is known', () => {
    const result = state({
      previousTurns: [
        previousTurn({ plan: plan({ ask_slot: 'name' }) }),
        previousTurn({ plan: plan({ ask_slot: 'name' }) }),
      ],
      contact: makeContact({
        modelInterest: { productId: PRODUCT.productId, label: PRODUCT.label },
      }),
    });

    expect(result.name.settled).toBe(true);
    expect(nextQualificationSlot(result)).toBe('city');
  });

  it('chooses city when model and name are known', () => {
    const result = state({
      contact: makeContact({
        name: 'Ana',
        modelInterest: { productId: PRODUCT.productId, label: PRODUCT.label },
      }),
    });

    expect(nextQualificationSlot(result)).toBe('city');
  });

  it('returns null when all slots are known', () => {
    const result = state({
      contact: makeContact({
        name: 'Ana',
        modelInterest: { productId: PRODUCT.productId, label: PRODUCT.label },
        city: 'Goiânia',
      }),
    });

    expect(nextQualificationSlot(result)).toBeNull();
  });

  it('chooses model after name and city are done', () => {
    const result = state({
      previousTurns: [previousTurn({ plan: plan({ ask_slot: 'model' }) })],
      contact: makeContact({
        name: 'Ana',
        city: 'Goiânia',
      }),
    });

    expect(result.model.asked).toBe(1);
    expect(result.name.known).toBe(true);
    expect(result.city.known).toBe(true);
    expect(nextQualificationSlot(result)).toBe('model');
  });

  it('marks the latest asked slot ignored when an inbound message follows', () => {
    const result = state({
      previousTurns: [
        previousTurn({
          createdAt: '2026-12-15T15:00:00.000Z',
          plan: plan({
            ask_slot: 'name',
            open_customer_questions: ['Qual é a garantia?'],
          }),
        }),
        previousTurn({
          createdAt: '2026-12-15T15:01:00.000Z',
          plan: null,
        }),
      ],
      history: [
        makeHistoryMessage({
          createdAt: '2026-12-15T15:02:00.000Z',
          direction: 'in',
        }),
      ],
    });

    expect(result.name.ignoredLastTurn).toBe(true);
    expect(result.openQuestions).toEqual(['Qual é a garantia?']);
  });

  it('does not mark a known slot or an unanswered turn without a later inbound as ignored', () => {
    const known = state({
      previousTurns: [
        previousTurn({
          plan: plan({ ask_slot: 'name' }),
        }),
      ],
      contact: makeContact({ name: 'Ana' }),
      history: [
        makeHistoryMessage({
          createdAt: '2026-12-15T15:02:00.000Z',
          direction: 'in',
        }),
      ],
    });
    const noLaterInbound = state({
      previousTurns: [
        previousTurn({
          createdAt: '2026-12-15T15:00:00.000Z',
          plan: plan({ ask_slot: 'name' }),
        }),
      ],
      history: [
        makeHistoryMessage({
          createdAt: '2026-12-15T14:59:00.000Z',
          direction: 'in',
        }),
      ],
    });

    expect(known.name.ignoredLastTurn).toBe(false);
    expect(noLaterInbound.name.ignoredLastTurn).toBe(false);
  });

  it('uses the latest non-null plan for ignored status and open questions', () => {
    const result = state({
      previousTurns: [
        previousTurn({
          createdAt: '2026-12-15T15:00:00.000Z',
          plan: plan({
            ask_slot: 'name',
            open_customer_questions: ['Pergunta antiga'],
          }),
        }),
        previousTurn({
          createdAt: '2026-12-15T15:01:00.000Z',
          plan: plan({
            ask_slot: 'city',
            open_customer_questions: ['Pergunta atual'],
          }),
        }),
      ],
      history: [
        makeHistoryMessage({
          createdAt: '2026-12-15T15:02:00.000Z',
          direction: 'in',
        }),
      ],
    });

    expect(result.name.ignoredLastTurn).toBe(false);
    expect(result.city.ignoredLastTurn).toBe(true);
    expect(result.openQuestions).toEqual(['Pergunta atual']);
  });
});
