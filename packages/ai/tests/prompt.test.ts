import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../src/prompt.js';
import { makeConfig, makeContact, PRODUCT, TEST_NOW } from './fixtures.js';

describe('buildSystemPrompt', () => {
  it('matches the full prompt snapshot', () => {
    const config = makeConfig({
      can_state_prices: true,
      emojis_enabled: true,
      handoff_notes: 'Atenda com atenção.',
      instructions: 'Priorize scooters urbanas.',
      qualification_notes: 'Pergunte o que é mais importante para o cliente.',
      tone_formality: 'formal',
      tone_notes: 'Use frases simples.',
      qualification_fields: [
        { key: 'name', enabled: true, required: true },
        { key: 'city', enabled: true, required: true },
        { key: 'model_interest', enabled: true, required: true },
        { key: 'payment_method', enabled: true, required: false },
        { key: 'purchase_timeframe', enabled: true, required: false },
        { key: 'usage', enabled: true, required: false },
      ],
    });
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
      }),
      TEST_NOW,
    );

    expect(
      prompt.split('\n\n').map((section) => section.split('\n')[0]),
    ).toEqual([
      'Você é o assistente virtual da Zenthor EV, loja de scooters e motos elétricas. Você atende clientes pelo WhatsApp em nome da loja.',
      '# Como conduzir a conversa',
      '# Instruções da loja',
      '# Tom de voz',
      '# Regras que você nunca quebra',
      '# Como conversar',
      '# Pagamento e preços',
      '# Cidades',
      '# Visitas',
      '# Loja',
      '# Perguntas frequentes',
      '# Estoque disponível',
      '# Dados do cliente',
      '# Passagem para um vendedor',
      '# Formato da resposta',
    ]);
    expect(prompt).toContain(
      'Pergunte o que é mais importante para o cliente.',
    );
    expect(prompt).toContain(
      'Nas ferramentas, escreva o modelo e a cor exatamente como aparecem aqui.',
    );
    expect(prompt).toContain(
      '# Visitas\n- Endereço da loja: Rua das Scooters, 10\n- Mapa da loja: https://maps.example.test/loja\n- Agende visitas somente para clientes que moram em: Goiânia.',
    );
    expect(prompt).toContain(
      '3. Pergunte qual modelo interessou, citando os modelos de "Estoque disponível". Não escolha o modelo pelo cliente.\n4. Quando o cliente escolher um modelo ou pedir fotos, mande fotos e informações aos poucos, em mensagens curtas.\n5. Pergunte também, com naturalidade, uma coisa por vez: forma de pagamento, quando pretende comprar, uso (trabalho ou lazer).',
    );
    expect(prompt).toContain(
      'Quando o cliente informar nome, cidade ou modelo de interesse, chame update_contact. Só salve o que o próprio cliente disse. Não guarde esses dados em outro lugar.',
    );
    expect(prompt).toContain(
      'Responda em JSON: {"messages": ["primeira mensagem", "segunda mensagem"], "notes": ["Regra: nunca falar em financiamento"]}. Cada item de "messages" vira uma mensagem separada no WhatsApp. Se a resposta for só uma chamada de ferramenta, use "messages": [].\nEm "notes", liste em poucas palavras (no máximo 3) as regras, perguntas frequentes ou dados que guiaram esta resposta. O cliente nunca vê "notes".',
    );
    expect(prompt).not.toContain('ESTOQUE SYSTEM RULE');
    expect(prompt).toMatchSnapshot();
  });

  it('matches the minimal prompt snapshot while keeping inventory present', () => {
    const config = makeConfig({
      can_state_prices: false,
      handoff_notes: '',
      handoff_on_discount_request: false,
      handoff_on_human_request: false,
      handoff_on_price_question: false,
      handoff_on_qualified: false,
      handoff_on_visit_scheduled: false,
      instructions: '',
      max_installments: null,
      tone_notes: '',
      qualification_fields: [
        { key: 'name', enabled: true, required: true },
        { key: 'city', enabled: true, required: true },
        { key: 'model_interest', enabled: true, required: true },
        { key: 'payment_method', enabled: false, required: false },
        { key: 'purchase_timeframe', enabled: false, required: false },
        { key: 'usage', enabled: false, required: false },
      ],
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
      'Você é o assistente virtual da Loja, loja de scooters e motos elétricas. Você atende clientes pelo WhatsApp em nome da loja.',
      '# Como conduzir a conversa',
      '# Tom de voz',
      '# Regras que você nunca quebra',
      '# Pagamento e preços',
      '# Cidades',
      '# Visitas',
      '# Loja',
      '# Estoque disponível',
      '# Dados do cliente',
      '# Passagem para um vendedor',
      '# Formato da resposta',
    ]);
    expect(prompt).toMatchSnapshot();
    expect(prompt).toContain(
      '- Nenhum modelo com estoque no momento. Se o cliente perguntar, chame a ferramenta handoff.',
    );
  });
});
