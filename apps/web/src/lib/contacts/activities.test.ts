import { describe, expect, it } from 'vitest';
import { actorLabel, describeActivity } from './activities';
import type { Database } from '@zenthor/db';

type ActivityType = Database['public']['Enums']['activity_type'];

describe('describeActivity', () => {
  it.each([
    ['created', 'Contato criado'],
    ['stage_changed', 'Etapa alterada: — → —'],
    ['assigned', 'Responsável alterado'],
    ['visit_scheduled', 'Visita agendada'],
    ['visit_confirmed', 'Visita confirmada'],
    ['visit_attended', 'Visita realizada'],
    ['visit_no_show', 'Visita sem comparecimento'],
    ['visit_cancelled', 'Visita cancelada'],
    ['task_created', 'Tarefa criada'],
    ['task_done', 'Tarefa concluída'],
    ['cadence_started', 'Follow-up iniciado'],
    ['auto_lost', 'Movido para Perdido: parou de responder'],
    ['won', 'Venda registrada'],
    ['lost', 'Marcado como perdido: —'],
    ['note', 'Nota'],
    ['opt_out', 'Opt-out registrado'],
    ['ai_handoff', 'Atendimento transferido para a equipe'],
    ['field_changed', 'Dados alterados'],
    ['ai_paused', 'IA pausada'],
    ['ai_resumed', 'IA retomada'],
    ['inbox_changed', 'Caixa de entrada alterada'],
  ] as const satisfies readonly [ActivityType, string][])(
    'provides a localized title for %s',
    (type, title) => {
      expect(describeActivity({ type, payload: {} }).title).toBe(title);
    },
  );

  it.each([
    ['task_created', 'Tarefa criada'],
    ['task_done', 'Tarefa concluída'],
  ] as const)(
    'includes the task title in %s activity details',
    (type, title) => {
      expect(
        describeActivity({
          type,
          payload: { title: 'Separar ZTX Pro para a cliente' },
        }),
      ).toEqual({
        title,
        detail: 'Separar ZTX Pro para a cliente',
      });
    },
  );

  it('describes why a follow-up cadence stopped', () => {
    expect(
      describeActivity({
        type: 'cadence_stopped',
        payload: { reason: 'reply' },
      }),
    ).toEqual({
      title: 'Follow-up encerrado: cliente respondeu',
    });
  });

  it('describes scheduled and rescheduled visits with date, model, and seller', () => {
    const payload = {
      starts_at: '2026-12-16T13:00:00.000Z',
      seller_id: 'seller-1',
      product_id: 'product-1',
    };
    const lookups = {
      profiles: { 'seller-1': 'Ana Costa' },
      products: { 'product-1': 'ZTX Pro' },
    };

    expect(
      describeActivity({ type: 'visit_scheduled', payload }, lookups),
    ).toEqual({
      title: 'Visita agendada',
      detail: '16/12 às 10:00 · ZTX Pro · com Ana Costa',
    });
    expect(
      describeActivity(
        {
          type: 'visit_scheduled',
          payload: { ...payload, rescheduled_from: 'visit-old' },
        },
        lookups,
      ),
    ).toEqual({
      title: 'Visita remarcada',
      detail: '16/12 às 10:00 · ZTX Pro · com Ana Costa',
    });
  });

  it('describes visit confirmation, outcomes, and cancellation reason', () => {
    const lookups = {
      visits: {
        'visit-1': { startsAt: '2026-12-16T13:00:00.000Z' },
      },
    };

    expect(
      describeActivity(
        { type: 'visit_confirmed', payload: { visit_id: 'visit-1' } },
        lookups,
      ),
    ).toEqual({
      title: 'Visita confirmada',
      detail: '16/12 às 10:00',
    });
    expect(
      describeActivity(
        { type: 'visit_attended', payload: { visit_id: 'visit-1' } },
        lookups,
      ),
    ).toEqual({
      title: 'Visita realizada',
      detail: '16/12 às 10:00',
    });
    expect(
      describeActivity({
        type: 'visit_no_show',
        payload: { visit_id: 'visit-1', task_id: 'task-1' },
      }),
    ).toEqual({
      title: 'Visita sem comparecimento',
      detail: 'Não veio · tarefa de reagendamento criada',
    });
    expect(
      describeActivity({
        type: 'visit_cancelled',
        payload: { visit_id: 'visit-1', reason: 'Cliente pediu outra data' },
      }),
    ).toEqual({
      title: 'Visita cancelada',
      detail: 'Motivo: Cliente pediu outra data',
    });
  });

  it('describes stage and assignment changes using friendly names', () => {
    expect(
      describeActivity(
        {
          type: 'stage_changed',
          payload: {
            from_stage_id: 'stage-1',
            to_stage_id: 'stage-2',
          },
        },
        {
          stages: { 'stage-1': 'Novo lead', 'stage-2': 'Qualificado' },
        },
      ),
    ).toEqual({ title: 'Etapa alterada: Novo lead → Qualificado' });
    expect(
      describeActivity(
        {
          type: 'assigned',
          payload: {
            from_kind: 'none',
            from_user_id: null,
            to_kind: 'user',
            to_user_id: 'seller-id',
          },
        },
        {
          profiles: { 'seller-id': 'Bruno Vendedor' },
        },
      ),
    ).toEqual({
      title: 'Responsável alterado',
      detail: 'Sem responsável → Bruno Vendedor',
    });
  });

  it('describes field changes in a stable order and resolves lookup values', () => {
    expect(
      describeActivity(
        {
          type: 'field_changed',
          payload: {
            fields: {
              name: { from: null, to: 'Maria' },
              city: { from: 'Goiânia', to: 'Anápolis' },
              model_interest_id: { from: 'model-1', to: 'model-2' },
              source_detail_id: { from: 'detail-1', to: 'detail-2' },
            },
          },
        },
        {
          products: { 'model-1': 'Zenthor ZTX', 'model-2': 'Zenthor ZWS' },
          sourceDetails: { 'detail-1': 'Site', 'detail-2': 'Instagram' },
        },
      ),
    ).toEqual({
      title: 'Dados alterados',
      detail:
        'Cidade: Goiânia → Anápolis; Nome: — → Maria; Modelo: Zenthor ZTX → Zenthor ZWS; Detalhe da origem: Site → Instagram',
    });
  });

  it('describes a sale with product, color, and formatted value', () => {
    const description = describeActivity(
      {
        type: 'won',
        payload: {
          product_id: 'product-id',
          variant_id: 'variant-id',
          value: 12990,
        },
      },
      {
        paymentMethods: { credit_card: 'Cartão de crédito' },
        products: { 'product-id': 'Zenthor ZTX' },
        variants: { 'variant-id': 'Branco' },
      },
    );

    expect(description.title).toBe('Venda registrada');
    expect(description.detail?.replace(/\u00a0/g, ' ')).toBe(
      'Zenthor ZTX · Branco · R$ 12.990,00',
    );
  });

  it('describes lost events from their payload with the reason-specific details', () => {
    const description = describeActivity({
      type: 'lost',
      payload: {
        reason_id: 'reason-price',
        reason_label: 'Preço',
        reason_kind: 'price',
        comment: 'Ficou caro',
        expected_price: 12500,
        recovery_date: '2026-12-23',
        back_in_stock_alert: false,
      },
    });

    expect(description.title).toBe('Marcado como perdido: Preço');
    expect(description.detail?.replace(/\u00a0/g, ' ')).toBe(
      'Ficou caro · esperava R$ 12.500,00 · retomar em 23/12/2026',
    );
  });

  it('includes where for contacts lost because they bought elsewhere', () => {
    const description = describeActivity({
      type: 'lost',
      payload: {
        reason_label: 'Comprou em outro lugar',
        reason_kind: 'bought_elsewhere',
        comment: 'Fechou ontem',
        where: 'Loja concorrente',
        recovery_date: '2026-12-23',
      },
    });

    expect(description.title).toBe(
      'Marcado como perdido: Comprou em outro lugar',
    );
    expect(description.detail).toBe(
      'Fechou ontem · comprou em Loja concorrente · retomar em 23/12/2026',
    );
  });

  it('includes model, color and alert preference for unavailable products', () => {
    const description = describeActivity({
      type: 'lost',
      payload: {
        reason_label: 'Sem disponibilidade',
        reason_kind: 'unavailable',
        product_label: 'Zenthor ZTX Pro',
        variant_color: 'Preto',
        back_in_stock_alert: true,
      },
    });

    expect(description.detail).toBe(
      'Zenthor ZTX Pro Preto · avisar quando voltar',
    );
  });

  it('falls back to current lost fields only when supplied for the latest event', () => {
    expect(
      describeActivity(
        {
          type: 'lost',
          payload: {
            reason_id: 'reason-unavailable',
            reason_kind: 'unavailable',
          },
        },
        {
          lostReasons: {
            'reason-unavailable': {
              label: 'Sem disponibilidade',
              systemKind: 'unavailable',
            },
          },
          lostFallback: {
            comment: 'Aguardando reposição',
            productLabel: 'Zenthor ZTX Pro',
            variantColor: 'Preto',
            backInStockAlert: true,
            recoveryDate: '2026-12-21',
          },
        },
      ),
    ).toEqual({
      title: 'Marcado como perdido: Sem disponibilidade',
      detail:
        'Aguardando reposição · Zenthor ZTX Pro Preto · avisar quando voltar · retomar em 21/12/2026',
    });
  });

  it('includes payment, installments, and delivery in sale activity details', () => {
    const description = describeActivity(
      {
        type: 'won',
        payload: {
          product_label: 'Zenthor ZTX Pro',
          variant_color: 'Preto',
          value: 18990,
          payment_method: 'credit_card',
          installments: 12,
          delivery_date: '2026-12-20',
        },
      },
      { paymentMethods: { credit_card: 'Cartão de crédito' } },
    );

    expect(description.detail?.replace(/\u00a0/g, ' ')).toBe(
      'Zenthor ZTX Pro · Preto · R$ 18.990,00 · Cartão de crédito · 12x · entrega 20/12/2026',
    );
  });

  it('uses the linked sale row for fields missing from older sale payloads', () => {
    const description = describeActivity(
      {
        type: 'won',
        payload: {
          sale_id: 'sale-1',
          product_id: 'product-1',
          variant_id: 'variant-1',
          value: 1000,
        },
      },
      {
        paymentMethods: { pix: 'Pix' },
        products: { 'product-1': 'Zenthor ZTX' },
        variants: { 'variant-1': 'Branco' },
        sales: {
          'sale-1': {
            paymentMethod: 'pix',
            deliveryDate: '2026-12-22',
          },
        },
      },
    );

    expect(description.detail?.replace(/\u00a0/g, ' ')).toBe(
      'Zenthor ZTX · Branco · R$ 1.000,00 · Pix · entrega 22/12/2026',
    );
  });

  it('uses renamed method labels and falls back to an unknown key', () => {
    const custom = describeActivity(
      {
        type: 'won',
        payload: {
          product_label: 'Zenthor ZTX',
          variant_color: 'Branco',
          value: 1000,
          payment_method: 'bank_transfer',
        },
      },
      { paymentMethods: { bank_transfer: 'Transferência personalizada' } },
    );
    const unknown = describeActivity({
      type: 'won',
      payload: {
        product_label: 'Zenthor ZTX',
        variant_color: 'Branco',
        value: 1000,
        payment_method: 'legacy_method',
      },
    });

    expect(custom.detail).toContain('Transferência personalizada');
    expect(unknown.detail).toContain('legacy_method');
  });

  it('describes notes and falls back when a lookup is missing', () => {
    expect(
      describeActivity({
        type: 'note',
        payload: { text: 'Retornar amanhã.' },
      }),
    ).toEqual({ title: 'Nota', detail: 'Retornar amanhã.' });
    expect(
      describeActivity({
        type: 'stage_changed',
        payload: { from_stage_id: 'missing', to_stage_id: 'missing' },
      }),
    ).toEqual({ title: 'Etapa alterada: — → —' });
  });

  it('describes inbox moves', () => {
    expect(
      describeActivity({
        type: 'inbox_changed',
        payload: { from: 'sales', to: 'other' },
      }),
    ).toEqual({
      title: 'Caixa de entrada alterada',
      detail: 'Vendas → Outros',
    });
  });
});

describe('actorLabel', () => {
  it('uses the profile name or the localized actor kind', () => {
    expect(
      actorLabel(
        { actor_kind: 'user', actor_id: 'user-1' },
        { profiles: { 'user-1': 'Carla Gerente' } },
      ),
    ).toBe('Carla Gerente');
    expect(actorLabel({ actor_kind: 'user', actor_id: null })).toBe('—');
    expect(actorLabel({ actor_kind: 'ai', actor_id: null })).toBe('IA');
    expect(actorLabel({ actor_kind: 'system', actor_id: null })).toBe(
      'Sistema',
    );
  });
});
