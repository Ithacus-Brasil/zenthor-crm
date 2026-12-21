import { describe, expect, it } from 'vitest';
import type {
  AgentConfig,
  ConversationState,
  InventoryItem,
} from '../src/index.js';
import { buildSystemPromptV2, naturalList } from '../src/prompt-v2.js';
import { computeConversationState } from '../src/state.js';
import { hasForbiddenPricePhrase } from './forbidden-price-phrases.js';
import {
  DEFAULT_PAYMENT_METHODS,
  makeConfig,
  makeContact,
  PRODUCT,
  TEST_NOW,
} from './fixtures.js';

function emptyState(
  overrides: Partial<ConversationState> = {},
): ConversationState {
  return {
    greeted: false,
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

  it.each([false, true])(
    'uses the store welcome and avoids forbidden price phrases when can_state_prices is %s',
    (canStatePrices) => {
      const config = makeConfig({ can_state_prices: canStatePrices });
      const result = prompt({ config });
      const forbiddenRule =
        '- Nunca diga que o preço muda, varia ou depende do modelo ou da cor, e nunca diga que todos os modelos custam exatamente o mesmo.';
      const promptWithoutForbiddenRule = result
        .split('\n')
        .filter((line) => !line.startsWith('- Nunca diga que o preço'))
        .join('\n');

      expect(result).toContain(
        `Olá, tudo bem? Seja bem-vindo à ${config.store.name}!`,
      );
      expect(result).toContain(forbiddenRule);
      expect(hasForbiddenPricePhrase(promptWithoutForbiddenRule)).toBe(false);
      if (!canStatePrices) {
        expect(result).toContain(
          '- "Qual o mais barato?" ou "qual o mais em conta?": diga que nossos modelos estão na mesma faixa de preço e puxe a conversa para o que o cliente precisa (uso, distância por dia, carga) para indicar o modelo certo.',
        );
      }
    },
  );

  it('renders each slot state line', () => {
    const result = prompt({
      state: emptyState({
        name: {
          value: 'Ana',
          known: true,
          asked: 1,
          ignoredLastTurn: false,
          settled: true,
        },
        model: {
          value: null,
          known: false,
          asked: 2,
          ignoredLastTurn: false,
          settled: true,
        },
        city: {
          value: null,
          known: false,
          asked: 1,
          ignoredLastTurn: true,
          settled: false,
        },
      }),
    });

    expect(result).toContain('- Nome: já sabemos (Ana)');
    expect(result).toContain(
      '- Modelo de interesse: perguntado 2x sem resposta; não pergunte mais',
    );
    expect(result).toContain(
      '- Cidade: perguntado 1x; o cliente ignorou na última mensagem',
    );
    expect(
      prompt({
        state: emptyState({
          name: {
            value: null,
            known: false,
            asked: 1,
            ignoredLastTurn: false,
            settled: false,
          },
        }),
      }),
    ).toContain('- Nome: perguntado 1x, ainda sem resposta');
    expect(prompt()).toContain('- Nome: ainda não perguntado');
  });

  it('renders all three catalog lists and their empty labels', () => {
    const populated = prompt({
      config: {
        ...makeConfig(),
        catalog: {
          outOfStock: [
            {
              productId: 'empty',
              label: 'Zenthor ZTX',
              specs: '500 W',
              acceptsFinancing: false,
            },
          ],
          discontinued: [{ label: 'Modelo Antigo' }],
        },
      },
    });
    const empty = prompt({ inventory: [] });

    expect(populated).toContain('Em estoque:\n- Zenthor ZTX Pro');
    expect(populated).toContain(
      'Trabalhamos, mas sem estoque agora:\n- Zenthor ZTX (500 W)',
    );
    expect(populated).toContain('Não trabalhamos mais:\n- Modelo Antigo');
    expect(empty).toContain('Trabalhamos, mas sem estoque agora:\n- nenhum');
    expect(empty).toContain('Não trabalhamos mais:\n- nenhum');
  });

  it('scopes financing to non-financing models and explains accepted models', () => {
    const acceptingProduct = {
      ...PRODUCT,
      productId: 'product-accepts-financing',
      label: 'Zenthor ZTX Max',
      acceptsFinancing: true,
    };
    const result = prompt({ inventory: [PRODUCT, acceptingProduct] });

    expect(result).toContain(
      'Diga que para zenthor ZTX Pro a loja não trabalha com financiamento.',
    );
    expect(result).toContain(
      '- zenthor ZTX Max: aceita financiamento; diga isso e chame handoff com reason negotiation para o vendedor explicar as condições.',
    );
  });

  it('uses the general financing scope when no model in stock accepts financing', () => {
    expect(prompt()).toContain(
      'Diga que para esses modelos a loja não trabalha com financiamento.',
    );
    expect(prompt({ inventory: [] })).toContain(
      'Diga que para esses modelos a loja não trabalha com financiamento.',
    );
  });

  it('replaces the financing body with the exact two bullets when all in-stock models accept financing', () => {
    const result = prompt({
      inventory: [{ ...PRODUCT, acceptsFinancing: true }],
    });
    const section = result
      .split('# Financiamento\n')[1]
      ?.split('\n\n# Visitas')[0];

    expect(section).toBe(
      '- Todos os modelos em estoque aceitam financiamento, mas quem explica as condições é o vendedor: não escreva sobre financiamento, diga que o vendedor explica as formas de pagamento e chame handoff com reason negotiation.\n- Se o cliente insistir em outro modelo ou só comprar financiado, chame handoff com reason financing.',
    );
  });

  it('mentions card installments in the price rule only when a method allows them', () => {
    const settings = { can_state_prices: true, max_installments: 10 };
    const withInstallments = prompt({
      config: {
        ...makeConfig(),
        settings: { ...makeConfig().settings, ...settings },
      },
    });
    const withoutInstallments = prompt({
      config: {
        ...makeConfig(),
        settings: { ...makeConfig().settings, ...settings },
        paymentMethods: [
          {
            key: 'pix',
            label: 'Pix',
            requires_down_payment: false,
            allows_installments: false,
          },
        ],
      },
    });

    expect(withInstallments).toContain('parcelamento no cartão em até 10x');
    expect(withoutInstallments).not.toContain('parcelamento no cartão');
  });

  it('builds financing alternatives from enabled flags and falls back to active labels', () => {
    const defaultPrompt = prompt();
    const onlyCash = prompt({
      config: {
        ...makeConfig(),
        paymentMethods: [
          {
            key: 'cash',
            label: 'Dinheiro',
            requires_down_payment: false,
            allows_installments: false,
          },
        ],
      },
    });

    expect(defaultPrompt).toContain(
      'Ofereça as alternativas reais: parcelar no cartão, dar uma entrada e passar o resto no cartão ou pagar no Pix.',
    );
    expect(onlyCash).toContain(
      'Ofereça as alternativas reais: pagar com dinheiro.',
    );
    expect(DEFAULT_PAYMENT_METHODS).toHaveLength(4);
  });

  it('omits financing alternatives with no methods and replaces the payment options with the no-method instruction', () => {
    const result = prompt({
      config: { ...makeConfig(), paymentMethods: [] },
    });
    const financing = result
      .split('# Financiamento\n')[1]
      ?.split('\n\n# Visitas')[0];

    expect(financing).not.toContain('Ofereça as alternativas reais');
    expect(financing).not.toContain('Exemplo:');
    expect(
      result.match(/Nenhuma forma de pagamento está ativa;/gu),
    ).toHaveLength(1);
    expect(result).not.toContain('- Boleto:');
    expect(result).not.toContain('Exemplo: "Oi, tudo bem? Aqui dá pra pagar');
  });

  it('numbers enabled FAQs from one and uses the store offering in the identity', () => {
    const result = prompt({
      config: {
        ...makeConfig({ store_offering: 'bicicletas elétricas' }),
        faqs: [
          { question: 'Pergunta 1?', answer: 'Resposta 1.', enabled: true },
          { question: 'Desativada?', answer: 'Ignorada.', enabled: false },
          { question: 'Pergunta 2?', answer: 'Resposta 2.', enabled: true },
        ],
      },
    });

    expect(result).toContain(
      'Você é o Z-Thor, assistente virtual da Zenthor EV, loja de bicicletas elétricas em Goiânia.',
    );
    expect(result).toContain('- [1] Assunto: Pergunta 1?');
    expect(result).toContain('- [2] Assunto: Pergunta 2?');
    expect(result).not.toContain('Desativada?');
  });
});
