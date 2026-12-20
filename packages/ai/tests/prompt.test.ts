import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/prompt.js';
import { makeConfig, makeContact, PRODUCT, TEST_NOW } from './fixtures.js';

describe('buildSystemPrompt', () => {
  it('matches the fixed prompt snapshot with dynamic settings and customer slots', () => {
    const config = makeConfig({
      can_state_prices: true,
      handoff_notes: 'Atenda com atenção.',
      instructions: 'Priorize scooters urbanas.',
      max_installments: 12,
      other_city_instructions: 'Atenda apenas por mensagem.',
      payment_condition: 'Entrada e o restante parcelado no cartão de crédito.',
      payment_methods: ['credit_card', 'pix', 'cash'],
      visit_cities: ['Goiânia', 'Anápolis'],
      tone_formality: 'formal',
      tone_notes: 'Use frases simples.',
      qualification_notes: 'Pergunte o que é mais importante.',
    });
    config.rules = [
      {
        kind: 'never',
        text: 'Não invente condições comerciais.',
        enabled: true,
        systemKey: null,
      },
      {
        kind: 'conduct',
        text: 'Pergunte uma coisa de cada vez.',
        enabled: true,
        systemKey: null,
      },
    ];
    config.faqs = [
      {
        question: 'Tem garantia?',
        answer: 'A garantia é de 12 meses.',
        enabled: true,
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

    expect(prompt).toContain('Não invente condições comerciais.');
    expect(prompt).not.toContain('Nunca fale em financiamento.');
    expect(
      prompt.split('\n\n').map((section) => section.split('\n')[0]),
    ).toEqual([
      'Você é o Z-Thor, assistente virtual da Zenthor EV, loja de scooters e motos elétricas em Goiânia. Você atende clientes pelo WhatsApp.',
      '# Identidade e tom',
      '# Instruções da loja',
      '# Regras que você nunca quebra',
      '# Regras de conduta',
      '# Qualificação',
      '# Regras da conversa',
      '# Preço',
      '# Pagamento',
      '# Visitas',
      '# Loja',
      '# Perguntas frequentes',
      '# Estoque disponível',
      '# Dados do cliente',
      '# Passagem para a equipe',
      '# Formato da resposta',
    ]);
    expect(prompt).toContain('Pergunte uma coisa de cada vez.');
    expect(prompt).toContain('Cartão de crédito, Pix, Dinheiro');
    expect(prompt).toContain('até 12x');
    expect(prompt).toContain('- Está ou pode vir a Goiânia: sim');
    expect(prompt).toContain('- Tipo de compra: uso próprio');
    expect(prompt).toContain(
      '- Pagamento de interesse: Pix, cartão de crédito',
    );
    expect(prompt).toContain('- Km por dia: 24');
    expect(prompt).not.toContain('formal');
    expect(prompt).not.toContain('Use frases simples.');
    expect(prompt).not.toContain('Pergunte o que é mais importante.');
    expect(prompt).not.toContain('Atenda apenas por mensagem.');
    expect(prompt).toMatchSnapshot();
  });

  it('uses the introduction only before the first AI message', () => {
    const config = makeConfig();
    const firstPrompt = buildSystemPrompt(
      config,
      [],
      makeContact(),
      TEST_NOW,
      false,
    );
    const introducedPrompt = buildSystemPrompt(
      config,
      [],
      makeContact(),
      TEST_NOW,
      true,
    );

    expect(firstPrompt).toContain('Esta é sua primeira resposta');
    expect(introducedPrompt).toContain('Você já se apresentou nesta conversa');
    expect(introducedPrompt).not.toContain('Esta é sua primeira resposta');
  });

  it('omits enabled system-keyed rules from the prompt', () => {
    const config = makeConfig();
    const neverRule = 'Never system-keyed behavior text';
    const conductRule =
      'Esperar alguns segundos e mostrar "digitando..." antes de responder';
    config.rules = [
      {
        kind: 'never',
        text: neverRule,
        enabled: true,
        systemKey: 'stock_only',
      },
      {
        kind: 'conduct',
        text: conductRule,
        enabled: true,
        systemKey: 'typing_delay',
      },
    ];

    const prompt = buildSystemPrompt(config, [], makeContact(), TEST_NOW);

    expect(prompt).not.toContain(neverRule);
    expect(prompt).not.toContain(conductRule);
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
    expect(leadPrompt).toContain('- Cliente existente: não');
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
      '- Se perguntar o preço e o modelo já for conhecido: mande as fotos do modelo com send_product_photos; numa mensagem, diga bateria, autonomia, carga máxima e resistência à chuva do "Estoque disponível" e a frase de qualidade; depois diga que o valor depende da cor e da forma de pagamento. Chame handoff com reason price_question.',
    );
  });

  it('uses configured payment methods without inventing cards', () => {
    const prompt = buildSystemPrompt(
      makeConfig({
        can_state_prices: false,
        payment_methods: ['pix'],
      }),
      [],
      makeContact(),
      TEST_NOW,
    );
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

  it('matches a minimal prompt snapshot while keeping stock and response format', () => {
    const config = makeConfig({
      can_state_prices: false,
      handoff_notes: '',
      handoff_on_qualified: false,
      handoff_on_visit_scheduled: false,
      instructions: '',
      max_installments: null,
    });
    config.rules = [];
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
