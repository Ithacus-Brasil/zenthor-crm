import { describe, expect, it } from 'vitest';
import type {
  AgentConfig,
  ConversationState,
  InventoryItem,
} from '../src/index.js';
import {
  buildSystemPromptV2,
  formatChargeCost,
  naturalList,
  rainText,
} from '../src/prompt-v2.js';
import { computeConversationState } from '../src/state.js';
import { makeConfig, makeContact, PRODUCT, TEST_NOW } from './fixtures.js';

function emptyState(
  overrides: Partial<ConversationState> = {},
): ConversationState {
  return {
    greeted: false,
    lineupShown: false,
    modelsShown: [],
    name: {
      value: null,
      known: false,
      asked: 0,
      ignoredLastTurn: false,
      settled: false,
    },
    model: {
      value: null,
      known: false,
      asked: 0,
      ignoredLastTurn: false,
      settled: false,
    },
    city: {
      value: null,
      known: false,
      asked: 0,
      ignoredLastTurn: false,
      settled: false,
    },
    openQuestions: [],
    nextAskSlot: null,
    ...overrides,
  };
}

function prompt({
  config = makeConfig(),
  inventory = [PRODUCT],
  state = emptyState(),
}: {
  config?: AgentConfig;
  inventory?: InventoryItem[];
  state?: ConversationState;
} = {}): string {
  return buildSystemPromptV2(config, inventory, makeContact(), state, TEST_NOW);
}

describe('buildSystemPromptV2', () => {
  it('joins payment labels naturally while preserving Pix', () => {
    expect(naturalList(['Cartão de crédito', 'Pix', 'Dinheiro'])).toBe(
      'cartão de crédito, Pix ou dinheiro',
    );
  });

  it('matches the default prompt snapshot', () => {
    const state = computeConversationState({
      history: [],
      previousTurns: [],
      contact: makeContact(),
      inventory: [PRODUCT],
    });

    expect(prompt({ state })).toMatchSnapshot();
  });

  it('never describes models as being in the same price range', () => {
    expect(prompt().toLowerCase()).not.toContain('mesma faixa');
  });

  it('includes range and charge cost in model records with seller-confirmation fallbacks', () => {
    const withData: InventoryItem = {
      ...PRODUCT,
      rangeKm: 70,
      chargeCostBrl: 2,
      ipRating: 'IP67',
    };
    const withoutData: InventoryItem = {
      ...PRODUCT,
      productId: 'product-without-range-or-charge-cost',
      label: 'Zenthor ZWS',
      rangeKm: null,
      chargeCostBrl: null,
      ipRating: null,
    };
    const result = prompt({ inventory: [withData, withoutData] });

    expect(result).toContain('custo aproximado por carga completa de R$ 2;');
    expect(result).toContain(
      'custo aproximado por carga completa de o vendedor confirma;',
    );
    expect(result).toContain(
      'autonomia (sempre diga junto o custo da carga): o vendedor confirma,',
    );
  });

  it.each([
    ['IP67', 'pode rodar na chuva (IP67)'],
    ['IPX4', 'pode rodar na chuva (IPX4)'],
    ['IPX0', 'não é indicada para chuva (IPX0)'],
    ['IP20', 'não é indicada para chuva (IP20)'],
    [null, 'o vendedor confirma'],
  ] as const)('maps rain rating %s to %s', (rating, expected) => {
    expect(rainText(rating)).toBe(expected);
  });

  it('formats charge costs with ordinary spaces and sensible decimals', () => {
    expect(formatChargeCost(2)).toBe('R$ 2');
    expect(formatChargeCost(2.5)).toBe('R$ 2,50');
    expect(formatChargeCost(2.5)).not.toContain('\u00a0');
  });

  it('lists configured methods in the payment and financing instructions', () => {
    const config = makeConfig();
    config.paymentMethods = [
      {
        key: 'credit_card',
        label: 'Cartão da casa',
        requires_down_payment: false,
        allows_installments: true,
      },
      {
        key: 'pix',
        label: 'Pix',
        requires_down_payment: false,
        allows_installments: false,
      },
    ];
    const result = prompt({ config });

    expect(result).toContain(
      'Formas de pagamento configuradas: cartão da casa ou Pix.',
    );
    expect(result).toContain(
      'Não trabalhamos com financiamento, mas dá pra pagar com cartão da casa ou Pix.',
    );
  });

  it('uses max_installments in the installment instruction', () => {
    const result = prompt({ config: makeConfig({ max_installments: 8 }) });

    expect(result).toContain(
      'Parcelamento: dá pra parcelar no cartão em até 8x.',
    );
  });

  it('asks the seller to confirm payment methods when none are configured', () => {
    const config = makeConfig();
    config.paymentMethods = [];
    const result = prompt({ config });

    expect(result).toContain('o vendedor confirma as formas de pagamento');
  });

  it('counts only offerable models in the inventory summary', () => {
    const unavailable: InventoryItem = {
      ...PRODUCT,
      productId: 'sold-out-model',
      label: 'Zenthor ZWS',
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };
    const result = prompt({ inventory: [PRODUCT, unavailable] });

    expect(result).toContain(
      'Trabalhamos atualmente com 1 modelo (os de "Em estoque").',
    );
  });
});
