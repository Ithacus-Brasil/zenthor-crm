import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/prompt.js';
import { hasForbiddenPricePhrase } from './forbidden-price-phrases.js';
import {
  DEFAULT_PAYMENT_METHODS,
  makeConfig,
  makeContact,
  PRODUCT,
  TEST_NOW,
} from './fixtures.js';

describe('buildSystemPrompt', () => {
  it.each([false, true])(
    'avoids forbidden price phrases when can_state_prices is %s',
    (canStatePrices) => {
      const result = buildSystemPrompt(
        makeConfig({ can_state_prices: canStatePrices }),
        [],
        makeContact(),
        TEST_NOW,
      );

      expect(hasForbiddenPricePhrase(result)).toBe(false);
    },
  );

  it('matches the fixed prompt snapshot with dynamic settings and customer slots', () => {
    const config = makeConfig({
      can_state_prices: true,
      handoff_notes: 'Atenda com atenção.',
      max_installments: 12,
      payment_condition: 'Entrada e o restante parcelado no cartão de crédito.',
      visit_cities: ['Goiânia', 'Anápolis'],
    });
    config.paymentMethods = DEFAULT_PAYMENT_METHODS.slice(0, 3);
    config.faqs = [
      {
        question: 'Tem garantia?',
        answer: 'A garantia é de 12 meses.',
        enabled: true,
      },
    ];
    config.sellerNotes = [
      {
        productId: PRODUCT.productId,
        notes: 'Motor robusto,\n  bom para subidas.',
      },
    ];
    const prompt = buildSystemPrompt(
      config,
      [PRODUCT],
      makeContact({
        name: 'Marina',
        city: 'Goiânia',
        modelInterest: {
          productId: PRODUCT.productId,
          label: PRODUCT.label,
        },
        inGoiania: true,
        purchaseType: 'own_use',
        paymentInterest: ['pix', 'credit_card'],
        colorInterest: 'Azul',
        usage: 'both',
        dailyDistanceKm: 24,
      }),
      TEST_NOW,
    );

    expect(prompt).not.toContain('Nunca fale em financiamento.');
    expect(
      prompt.split('\n\n').map((section) => section.split('\n')[0]),
    ).toEqual([
      'Você é o Z-Thor, assistente virtual da Zenthor EV, loja de scooters e motos elétricas em Goiânia. Você atende clientes pelo WhatsApp.',
      '# Identidade e tom',
      '# Regras que você nunca quebra',
      '# Qualificação',
      '# Regras da conversa',
      '# Preço',
      '# Pagamento',
      '# Visitas',
      '# Loja',
      '# Perguntas frequentes',
      '# Estoque disponível',
      '# Contexto do vendedor sobre os modelos',
      '# Dados do cliente',
      '# Passagem para a equipe',
      '# Formato da resposta',
    ]);
    expect(prompt).toContain(
      '- Nunca ofereça modelo ou cor que não esteja em "Estoque disponível".',
    );
    expect(prompt).toContain('Cartão de crédito, Pix, Dinheiro');
    expect(prompt).toContain('até 12x');
    expect(prompt).toContain('- Está ou pode vir a Goiânia: sim');
    expect(prompt).toContain('- Tipo de compra: uso próprio');
    expect(prompt).toContain(
      '- Pagamento de interesse: Pix, cartão de crédito',
    );
    expect(prompt).toContain('- Km por dia: 24');
    expect(prompt).toMatchSnapshot();
  });

  it('uses one-line seller context only for matching inventory products', () => {
    const config = makeConfig();
    config.sellerNotes = [
      {
        productId: PRODUCT.productId,
        notes: 'Motor robusto,\n  bom para subidas.',
      },
      {
        productId: 'product-not-in-inventory',
        notes: 'Unmatched seller note',
      },
    ];
    const prompt = buildSystemPrompt(
      config,
      [PRODUCT],
      makeContact(),
      TEST_NOW,
    );

    expect(prompt).toContain(
      '# Contexto do vendedor sobre os modelos\nIsto é o que quem vende acha que torna cada modelo especial. Use só para entender o modelo e dar o viés certo na conversa. Não copie, não cite e não repita estas frases.\n- Zenthor ZTX Pro: Motor robusto, bom para subidas.',
    );
    expect(prompt).not.toContain('Unmatched seller note');
  });

  it('omits seller context when there are no notes', () => {
    const prompt = buildSystemPrompt(
      makeConfig(),
      [PRODUCT],
      makeContact(),
      TEST_NOW,
    );

    expect(prompt).not.toContain('# Contexto do vendedor sobre os modelos');
  });

  it('omits seller context when no seller note matches inventory', () => {
    const config = makeConfig();
    config.sellerNotes = [
      { productId: 'product-not-in-inventory', notes: 'Unmatched seller note' },
    ];
    const prompt = buildSystemPrompt(
      config,
      [PRODUCT],
      makeContact(),
      TEST_NOW,
    );

    expect(prompt).not.toContain('# Contexto do vendedor sobre os modelos');
    expect(prompt).not.toContain('Unmatched seller note');
  });

  it('uses explicit disqualification guidance in handoff rules', () => {
    const prompt = buildSystemPrompt(
      makeConfig(),
      [PRODUCT],
      makeContact(),
      TEST_NOW,
    );

    expect(prompt).toContain(
      '- o cliente insistir em financiamento (reason financing);',
    );
    expect(prompt).toContain(
      '- o cliente disser que entrou em contato com a loja por engano e não queria falar conosco (reason wrong_number);',
    );
    expect(prompt).toContain(
      '- a mensagem for claramente spam ou uma comunicação automática/promocional (reason spam);',
    );
    expect(prompt).toContain(
      '- o cliente disser claramente que não tem interesse (reason no_interest);',
    );
    expect(prompt).toContain(
      '- depois de uma tentativa de ajudar, o cliente disser que está só curioso e não pretende comprar (reason just_curious);',
    );
    expect(prompt).toContain(
      'Só use esses motivos quando o cliente disser isso claramente; na dúvida, continue atendendo.',
    );
    expect(prompt).toContain(
      'Quando chamar handoff, não escreva mensagem de transferência nem prometa que alguém vai entrar em contato. Para reasons financing, wrong_number, spam, no_interest e just_curious, não escreva nada: a conversa encerra sem resposta. Nos demais motivos, não escreva despedida: o sistema decide se adiciona uma mensagem. Para reason workshop, escreva somente a empatia e a pergunta sobre o modelo e desde quando.',
    );
    expect(prompt).toContain('reason other_city');
    expect(prompt).toContain('reason resale');
    expect(prompt).toContain('reason workshop');
  });

  it('does not self-introduce in the greeting rule', () => {
    const prompt = buildSystemPrompt(makeConfig(), [], makeContact(), TEST_NOW);

    expect(prompt).not.toContain('Aqui é o Z-Thor');
    expect(prompt).not.toContain('apresente-se');
    expect(prompt).toContain(
      '- Na primeira resposta da conversa: se o cliente só cumprimentou, responda "Olá, tudo bem? Seja bem-vindo à Zenthor EV!" e pergunte como pode ajudar. Se o cliente já perguntou algo, cumprimente em poucas palavras e responda.',
    );
  });

  it('identifies Z-Thor only when the customer asks who is speaking', () => {
    const prompt = buildSystemPrompt(makeConfig(), [], makeContact(), TEST_NOW);

    expect(prompt).toContain('- Não se apresente nem diga seu nome.');
    expect(prompt).toContain('"quem é você?"');
    expect(prompt).toContain('"com quem eu falo?"');
    expect(prompt).toContain('"é robô?"');
    expect(prompt).toContain('assistente virtual da Zenthor EV');
    expect(prompt).toContain('ofereça falar com alguém do time');
    expect(prompt).toContain('Nunca finja ser humano');
  });

  it('uses the fixed handoff reasons for sales and workshop requests', () => {
    const leadPrompt = buildSystemPrompt(
      makeConfig(),
      [],
      makeContact(),
      TEST_NOW,
    );
    const customerPrompt = buildSystemPrompt(
      makeConfig(),
      [],
      makeContact({ status: 'customer' }),
      TEST_NOW,
    );

    expect(leadPrompt).toContain(
      'Se o cliente insistir ou só comprar financiado, chame handoff com reason financing.',
    );
    expect(leadPrompt).toContain('chame handoff com reason negotiation.');
    expect(leadPrompt).toContain('chame handoff com reason resale.');
    expect(leadPrompt).toContain('o cliente pedir para falar com uma pessoa;');
    expect(leadPrompt).toContain(
      '- um cliente que já comprou com a loja (porque disse isso ou porque "Cliente existente" é sim) tiver um problema ou pedir assistência: peça desculpas brevemente, pergunte o modelo e desde quando o problema acontece, e chame handoff com reason workshop;',
    );
    expect(customerPrompt).toContain('- Cliente existente: sim');
    expect(customerPrompt).toContain(
      '- um cliente que já comprou com a loja (porque disse isso ou porque "Cliente existente" é sim) tiver um problema ou pedir assistência: peça desculpas brevemente, pergunte o modelo e desde quando o problema acontece, e chame handoff com reason workshop;',
    );
    expect(customerPrompt).toContain('chame handoff com reason workshop');
    expect(customerPrompt).toContain(
      'Para reason workshop, escreva somente a empatia e a pergunta sobre o modelo e desde quando.',
    );
  });

  it('asks for the model before handing off a price question', () => {
    const prompt = buildSystemPrompt(
      makeConfig({ can_state_prices: false }),
      [],
      makeContact(),
      TEST_NOW,
    );

    expect(prompt).toContain(
      '- Se o cliente perguntar o preço sem ter dito o modelo: peça o nome e o modelo na mesma mensagem e ofereça mandar as opções.',
    );
    expect(prompt).toContain(
      '- Se perguntar o preço e o modelo já for conhecido: mande as fotos do modelo com send_product_photos; numa mensagem, diga bateria, autonomia, carga máxima e resistência à chuva do "Estoque disponível" e a frase de qualidade; depois diga que nossos modelos estão na mesma faixa de preço e que o valor exato e as condições de pagamento quem passa é o vendedor. Chame handoff com reason price_question.',
    );
  });

  it('uses configured payment methods without inventing cards', () => {
    const config = makeConfig({ can_state_prices: false });
    config.paymentMethods = [DEFAULT_PAYMENT_METHODS[1]!];
    const prompt = buildSystemPrompt(config, [], makeContact(), TEST_NOW);
    const paymentSection = prompt
      .split('\n\n')
      .find((section) => section.startsWith('# Pagamento'));

    expect(paymentSection).toContain(
      '- Pode dizer quais formas de pagamento a loja aceita (Pix), sem citar valores nem número de parcelas.',
    );
    expect(paymentSection).toContain(
      '- Boleto: diga que a loja trabalha com Pix.',
    );
    expect(paymentSection).toContain(
      'não trabalhamos com financiamento, mas a loja aceita Pix.',
    );
    expect(paymentSection).not.toContain('cartão');
  });

  it('uses custom payment method labels in the prompt', () => {
    const config = makeConfig();
    config.paymentMethods = [
      {
        key: 'bank_transfer',
        label: 'Transferência bancária',
        requires_down_payment: false,
        allows_installments: false,
      },
    ];

    const prompt = buildSystemPrompt(config, [], makeContact(), TEST_NOW);

    expect(prompt).toContain(
      '- Formas de pagamento aceitas: Transferência bancária.',
    );
    expect(prompt).not.toContain('Cartão de crédito');
  });

  it('does not suggest installments when no method allows them', () => {
    const config = makeConfig();
    config.paymentMethods = DEFAULT_PAYMENT_METHODS.slice(1, 3);

    const prompt = buildSystemPrompt(config, [], makeContact(), TEST_NOW);
    const paymentSection = prompt
      .split('\n\n')
      .find((section) => section.startsWith('# Pagamento'));

    expect(paymentSection).toContain(
      'não trabalhamos com financiamento, mas a loja aceita Pix, Dinheiro.',
    );
    expect(paymentSection).not.toContain('mais de um cartão');
  });

  it('does not advertise payment options when no method is enabled', () => {
    const config = makeConfig({
      can_state_prices: true,
      max_installments: 12,
    });
    config.paymentMethods = [];

    const prompt = buildSystemPrompt(config, [], makeContact(), TEST_NOW);
    const paymentSection = prompt
      .split('\n\n')
      .find((section) => section.startsWith('# Pagamento'));
    const priceSection = prompt
      .split('\n\n')
      .find((section) => section.startsWith('# Preço'));

    expect(paymentSection).toContain(
      '- Nenhuma forma de pagamento está ativa; não ofereça nem invente opções.',
    );
    expect(paymentSection).not.toContain('Formas de pagamento aceitas: .');
    expect(paymentSection).not.toContain('a loja aceita .');
    expect(paymentSection).not.toContain('trabalha com .');
    expect(priceSection).not.toContain('parcelamento no cartão');
    expect(priceSection).toContain(
      'não informe opções ou condições de pagamento sem uma forma ativa',
    );
  });

  it('matches a minimal prompt snapshot while keeping stock and response format', () => {
    const config = makeConfig({
      can_state_prices: false,
      handoff_notes: '',
      handoff_on_qualified: false,
      handoff_on_visit_scheduled: false,
      max_installments: null,
    });
    config.faqs = [];
    config.store = {
      name: 'Loja',
      address: null,
      mapLink: null,
      phone: null,
    };
    config.openingHours = [];
    config.upcomingHolidays = [];

    const prompt = buildSystemPrompt(config, [], makeContact(), TEST_NOW);

    expect(
      prompt.split('\n\n').map((section) => section.split('\n')[0]),
    ).toEqual([
      'Você é o Z-Thor, assistente virtual da Loja, loja de scooters e motos elétricas em Goiânia. Você atende clientes pelo WhatsApp.',
      '# Identidade e tom',
      '# Regras que você nunca quebra',
      '# Qualificação',
      '# Regras da conversa',
      '# Preço',
      '# Pagamento',
      '# Visitas',
      '# Loja',
      '# Estoque disponível',
      '# Dados do cliente',
      '# Passagem para a equipe',
      '# Formato da resposta',
    ]);
    expect(prompt).toContain(
      '- Nenhum modelo com estoque no momento. Se o cliente perguntar, chame a ferramenta handoff.',
    );
    expect(prompt).toMatchSnapshot();
  });
});
