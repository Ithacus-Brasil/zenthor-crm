import { describe, expect, it } from 'vitest';
import { buildTestAnnotations } from './test-chat-annotations';
import type { SimulationEvent } from './simulation-env';
import { makeAgentConfig, makeContact, makeTurnResult } from './tests/fixtures';

describe('buildTestAnnotations', () => {
  it('uses the v2 plan explanation instead of notes', () => {
    const result = makeTurnResult({
      notes: ['Nota v1'],
      plan: {
        customer_wants: 'saber sobre garantia',
        open_customer_questions: [],
        goal_now: 'answer',
        ask_slot: null,
        ask_style: null,
        faq_used: null,
        why: 'A pergunta foi respondida com a FAQ.',
      },
    });

    expect(buildTestAnnotations(result, [], makeAgentConfig(), null)).toEqual([
      'A pergunta foi respondida com a FAQ.',
    ]);
  });

  it('labels slot updates, lineups, tool errors, dropped messages, and handoff', () => {
    const config = makeAgentConfig({
      visit_cities: ['Goiânia', 'Anápolis'],
    });
    const result = makeTurnResult({
      notes: ['Regra: atender com gentileza'],
      toolCalls: [
        {
          name: 'send_product_photos',
          arguments: { model: 'Zenthor ZTX', color: 'Vermelha', max: 2 },
          result: { error: 'no_photos' },
        },
        {
          name: 'send_lineup',
          arguments: {},
          result: { error: 'no_models' },
        },
        {
          name: 'send_product_photos',
          arguments: { model: 'Zenthor ZTX', color: 'Azul', max: 2 },
          result: { error: 'out_of_stock' },
        },
        {
          name: 'schedule_visit',
          arguments: { starts_at: '2026-12-14T13:00:00.000Z', model: null },
          result: { error: 'in_past' },
        },
        {
          name: 'schedule_visit',
          arguments: { starts_at: '2026-12-14T13:00:00.000Z', model: null },
          result: { error: 'outside_opening_hours' },
        },
        {
          name: 'schedule_visit',
          arguments: { starts_at: '2026-12-14T13:00:00.000Z', model: null },
          result: { error: 'city_unknown' },
        },
        {
          name: 'schedule_visit',
          arguments: { starts_at: '2026-12-14T13:00:00.000Z', model: null },
          result: { error: 'other_city' },
        },
        {
          name: 'get_inventory',
          arguments: { model: 'inexistente' },
          result: { error: 'invalid_arguments' },
        },
      ],
      dropped: [
        { text: 'Temos financiamento.', reason: 'financing' },
        { text: 'Só um momento.', reason: 'waiting_phrase' },
        { text: 'Custa R$ 12.500.', reason: 'price' },
        { text: 'Vou te passar para um vendedor.', reason: 'transfer' },
        { text: 'Temos crédito pessoal.', reason: 'loan' },
        { text: 'A Marina vai ajudar.', reason: 'seller_name' },
        { text: '', reason: 'empty' },
      ],
      contact: makeContact(),
      handoff: {
        reason: 'human_request',
        qualificationComplete: false,
        question: null,
        source: 'tool',
      },
    });
    const events: SimulationEvent[] = [
      { kind: 'contact', field: 'name', value: 'Paulo' },
      { kind: 'contact', field: 'city', value: 'Brasília' },
      { kind: 'contact', field: 'modelInterest', value: 'Zenthor ZTX' },
      { kind: 'contact', field: 'inGoiania', value: true },
      { kind: 'contact', field: 'purchaseType', value: 'resale' },
      {
        kind: 'contact',
        field: 'paymentInterest',
        value: ['pix', 'credit_card'],
      },
      { kind: 'contact', field: 'colorInterest', value: 'Azul' },
      { kind: 'contact', field: 'usage', value: 'work' },
      { kind: 'contact', field: 'dailyDistanceKm', value: 24 },
      { kind: 'intro', text: 'Trabalhamos atualmente com 1 modelo.' },
      {
        kind: 'photos',
        label: 'Zenthor ZTX',
        color: 'Vermelha',
        caption: 'Esse é o Zenthor ZTX.',
        sent: 2,
      },
      { kind: 'lineup', sent: 2 },
      { kind: 'visit', startsAt: '2026-12-14T13:00:00.000Z' },
    ];

    expect(
      buildTestAnnotations(result, [...events], config, {
        id: 'seller-1',
        name: 'Marina',
      }),
    ).toEqual([
      'Regra: atender com gentileza',
      'Nome salvo: Paulo',
      'Cidade salva: Brasília · fora de Goiânia e Anápolis, não insistir em visita',
      'Modelo de interesse: Zenthor ZTX',
      'Está em Goiânia: sim',
      'Tipo de compra: revenda',
      'Pagamento: Pix, cartão de crédito',
      'Cor: Azul',
      'Uso: trabalho',
      'Km por dia: 24 km',
      'Vitrine enviada (simulado): 2 fotos',
      'Visita agendada (simulado): seg 14/12 às 10:00',
      'Ferramenta send_product_photos: sem fotos cadastradas',
      'Ferramenta send_lineup: nenhum modelo disponível',
      'Ferramenta send_product_photos: sem estoque',
      'Ferramenta schedule_visit: horário já passou',
      'Ferramenta schedule_visit: fora do horário da loja',
      'Visita não agendada · cidade não informada',
      'Visita não agendada · cliente de outra cidade',
      'Ferramenta get_inventory: dados inválidos',
      'Mensagem removida: oferecia financiamento',
      'Mensagem removida: frase de espera',
      'Mensagem removida: informava preço',
      'Mensagem removida: prometia passar para vendedor',
      'Mensagem removida: falava de empréstimo ou crédito pessoal',
      'Mensagem removida: dizia o nome de um vendedor',
      'Mensagem removida: estava vazia',
      'Passaria para Marina · cliente pediu uma pessoa',
    ]);
  });

  it('does not add the outside-city note when the contact can be in Goiânia', () => {
    const result = makeTurnResult({
      contact: makeContact({ inGoiania: true }),
    });
    expect(
      buildTestAnnotations(
        result,
        [{ kind: 'contact', field: 'city', value: 'Brasília' }],
        makeAgentConfig(),
        null,
      ),
    ).toEqual(['Cidade salva: Brasília']);
  });

  it('uses the empty-pool handoff label and all handoff reasons', () => {
    const reasons = [
      ['qualified', 'qualificação completa'],
      ['human_request', 'cliente pediu uma pessoa'],
      ['visit_scheduled', 'visita agendada'],
      ['negotiation', 'negociação'],
      ['financing', 'insistiu em financiamento'],
      ['resale', 'revenda, atacado ou aluguel'],
      ['cannot_answer', 'não soube responder'],
      ['price_question', 'pergunta de preço'],
      ['other_city', 'outra cidade'],
      ['other', 'outro motivo'],
      ['workshop', 'oficina'],
    ] as const;

    for (const [reason, label] of reasons) {
      const result = makeTurnResult({
        handoff: {
          reason,
          qualificationComplete: false,
          question: null,
          source: 'tool',
        },
      });
      expect(buildTestAnnotations(result, [], makeAgentConfig(), null)).toEqual(
        [`Passaria para ninguém (rodízio vazio) · ${label}`],
      );
    }
  });

  it('uses the visit-scheduled annotation for visit handoff sources', () => {
    const result = makeTurnResult({
      handoff: {
        reason: 'qualified',
        qualificationComplete: true,
        question: null,
        source: 'visit_scheduled',
      },
    });

    expect(
      buildTestAnnotations(result, [], makeAgentConfig(), {
        id: 'seller-1',
        name: 'Eduardo',
      }),
    ).toEqual(['Passaria para Eduardo · visita agendada']);
  });
});
