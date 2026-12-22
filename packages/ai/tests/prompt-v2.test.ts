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

  it.each([false, true])(
    'uses the store welcome and avoids forbidden price phrases when can_state_prices is %s',
    (canStatePrices) => {
      const config = makeConfig({ can_state_prices: canStatePrices });
      const result = prompt({ config });
      const forbiddenRule =
        '- Nunca diga que o preço muda, varia ou depende do modelo ou da cor, e nunca diga que todos os modelos custam exatamente o mesmo.';
      const noDoubleQuestionRule =
        '- Nunca faça duas perguntas seguidas e nunca pergunte "quer que eu envie fotos?": se o cliente escolheu um modelo, mande as fotos direto.';
      const sendLineupRule =
        '- Chame send_lineup só quando o cliente pedir fotos ou o catálogo ("tem foto", "catálogo", "quais modelos tem", "quais tem") ou mandar a foto de uma moto perguntando se vocês têm. Quando ele perguntar como é cada um ou a diferença entre eles, não chame send_lineup: responda em texto. Nunca diga que não há catálogo.';
      const descriptionRule =
        '- Para descrever ou comparar dois ou mais modelos, chame describe_models (com os modelos, ou sem argumentos para todos os em estoque). O sistema envia uma linha por modelo com os dados das especificações. Não repita esses dados nas suas mensagens: escreva só a frase de qualidade (se ainda não foi usada) e a pergunta da "Próxima pergunta de qualificação".';
      const unchosenModelRule =
        '- Se "Modelo de interesse" está vazio no "Estado da conversa" e o cliente não citou nenhum modelo na conversa, ele ainda não escolheu: nunca suponha o modelo pelo contexto ("o modelo", "esse", "ele") e nunca descreva um modelo só. Se ele perguntou o preço, diga que nossos modelos estão na mesma faixa de preço e siga a regra "Preço sem modelo definido".';
      const comparisonRule =
        '- Para comparar modelos, use só os números das especificações de "Em estoque". Nunca diga que um modelo é mais leve, aguenta mais carga, anda mais ou serve mais para cidade ou para trabalho se as especificações não mostram essa diferença. Se os números são iguais, diga que são iguais. Fale de velocidade máxima e potência só se o cliente perguntar.';
      const qualityRule =
        '- Na mensagem seguinte, se a frase de posicionamento ainda não foi usada na conversa, escreva uma frase curta sobre o padrão de qualidade, como "Nossa qualidade é muito superior à média do mercado, com peças de primeira linha e estrutura mais robusta." Termine com a pergunta da "Próxima pergunta de qualificação" ("Qual te interessou mais?" só quando ela for o modelo de interesse).';
      const photosRule =
        '- Mande as fotos de um modelo (send_product_photos) quando o cliente escolher esse modelo ou pedir fotos dele, a menos que o "Estado da conversa" mostre que já foram mostradas. Não mande fotos só porque o modelo foi citado. Não reenvie fotos já mostradas, a não ser que o cliente peça.';
      const greetedRule =
        '- Se "Já cumprimentou o cliente" é sim, não cumprimente de novo: vá direto à resposta.';
      const nextQuestionRule =
        '- O "Estado da conversa" mostra a "Próxima pergunta de qualificação", calculada pelo sistema. Depois de responder o cliente, a única pergunta do turno é essa, com palavras naturais e, quando o motivo não for óbvio, um motivo curto. Exemplos: nome, "Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?"; cidade, "Você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja."';
      const nameReasonRule =
        '- Use "Pra eu já deixar tudo anotado pro vendedor" só para pedir o nome, nunca junto com a pergunta da cidade.';
      const nextQuestionAvoidanceRule =
        '- Quando a próxima pergunta for nome ou cidade, não pergunte de novo qual modelo ele prefere ("Qual te interessou mais?", "Qual modelo você viu?") nem para que ele vai usar. Pergunte o uso só quando a próxima pergunta for "nenhuma".';
      const promptWithoutForbiddenRule = result
        .split('\n')
        .filter((line) => !line.startsWith('- Nunca diga que o preço'))
        .join('\n');
      const descriptionExample =
        result
          .split('Cliente: como é cada um deles?\n')[1]
          ?.split('\n\nCliente:')[0] ?? '';
      const examplesBlock =
        result
          .split('# Exemplos de estilo\n')[1]
          ?.split('\n\n# Formato da resposta')[0] ?? '';
      const photoQuestionOccurrences =
        result.match(/quer que eu envie fotos/g) ?? [];

      expect(result).toContain(
        `Olá, tudo bem? Seja bem-vindo à ${config.store.name}!`,
      );
      expect(result).toContain(forbiddenRule);
      expect(result).toContain(noDoubleQuestionRule);
      expect(result).toContain(sendLineupRule);
      expect(result).toContain(descriptionRule);
      expect(result).toContain(unchosenModelRule);
      expect(result).toContain(comparisonRule);
      expect(result).toContain(qualityRule);
      expect(result).toContain(photosRule);
      expect(result).toContain(greetedRule);
      expect(result).toContain(nextQuestionRule);
      expect(result).toContain(nameReasonRule);
      expect(result.indexOf(nameReasonRule)).toBeGreaterThan(
        result.indexOf(nextQuestionRule),
      );
      expect(result).toContain(nextQuestionAvoidanceRule);
      expect(result).toContain('(primeira mensagem da conversa)');
      expect(result).not.toContain(
        'Quando um modelo aparecer pela primeira vez',
      );
      expect(photoQuestionOccurrences).toHaveLength(1);
      expect(
        result
          .split('\n')
          .find((line) => line.includes('quer que eu envie fotos')),
      ).toBe(noDoubleQuestionRule);
      expect(hasForbiddenPricePhrase(promptWithoutForbiddenRule)).toBe(false);
      expect(descriptionExample).not.toContain('[send_lineup]');
      expect(descriptionExample).toContain('[describe_models]');
      expect(descriptionExample).not.toContain('faz cerca de');
      expect(examplesBlock).not.toContain('Você vai usar mais pra quê');
      expect(examplesBlock).not.toMatch(/\d/u);
      expect(examplesBlock.toLocaleLowerCase('pt-BR')).not.toMatch(
        /mais leve|mais carga|pra cidade|pra trabalho|é bom pra/u,
      );
      if (!canStatePrices) {
        expect(result).toContain(
          '- "Qual o mais barato?" ou "qual o mais em conta?": diga que nossos modelos estão na mesma faixa de preço e faça a pergunta da "Próxima pergunta de qualificação". Se ela for "nenhuma", pergunte o uso para indicar o modelo certo.',
        );
        expect(result).toContain(
          '- Preço sem modelo definido: diga que nossos modelos estão na mesma faixa de preço e que o valor exato e as condições de pagamento quem passa é o vendedor. Se o nome ainda não é conhecido, pergunte o nome e o modelo numa pergunta só: "Como posso te chamar, e qual modelo você viu?" (ask_slot "name"). Se o nome já é conhecido, pergunte qual modelo ele viu. Se ele pedir, mostre os modelos (send_lineup). Não chame handoff só por isso.',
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

    const nextNameState = computeConversationState({
      history: [],
      previousTurns: [],
      contact: makeContact({
        modelInterest: { productId: PRODUCT.productId, label: PRODUCT.label },
      }),
      inventory: [PRODUCT],
    });
    expect(prompt({ state: nextNameState })).toContain(
      '- Próxima pergunta de qualificação: nome',
    );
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
