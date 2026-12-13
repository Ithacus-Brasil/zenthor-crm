import { describe, expect, it } from 'vitest';
import { actorLabel, describeActivity } from './activities';
import type { Database } from '@zenthor/db';

type ActivityType = Database['public']['Enums']['activity_type'];

describe('describeActivity', () => {
  it.each([
    ['created', 'Contato criado'],
    ['stage_changed', 'Etapa alterada'],
    ['assigned', 'Responsável alterado'],
    ['visit_scheduled', 'Visita agendada'],
    ['visit_attended', 'Visita realizada'],
    ['visit_no_show', 'Visita sem comparecimento'],
    ['visit_cancelled', 'Visita cancelada'],
    ['task_created', 'Tarefa criada'],
    ['task_done', 'Tarefa concluída'],
    ['won', 'Venda registrada'],
    ['lost', 'Contato marcado como perdido'],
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
    ).toEqual({
      title: 'Etapa alterada',
      detail: 'Novo lead → Qualificado',
    });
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
        products: { 'product-id': 'Zenthor ZTX' },
        variants: { 'variant-id': 'Branco' },
      },
    );

    expect(description.title).toBe('Venda registrada');
    expect(description.detail?.replace(/\u00a0/g, ' ')).toBe(
      'Zenthor ZTX · Branco · R$ 12.990,00',
    );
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
    ).toEqual({ title: 'Etapa alterada', detail: '— → —' });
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
