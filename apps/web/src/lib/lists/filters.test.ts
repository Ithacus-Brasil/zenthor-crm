import { describe, expect, it } from 'vitest';
import {
  contactFiltersToListFilters,
  listFiltersToChips,
  savedListFiltersSchema,
} from './filters';

const id = '550e8400-e29b-41d4-a716-446655440000';

describe('savedListFiltersSchema', () => {
  it('accepts valid optional filters and date ranges', () => {
    expect(
      savedListFiltersSchema.parse({
        lost_reason_ids: [id],
        product_ids: [id],
        cities: ['Goiânia'],
        source_types: ['nets'],
        source_detail_ids: [id],
        assignee_ids: [id, 'none', 'ai'],
        tag_ids: [id],
        stage_ids: [id, 'none'],
        date_field: 'lost_at',
        from: '2026-06-01',
        to: '2026-06-30',
      }),
    ).toMatchObject({ date_field: 'lost_at', from: '2026-06-01' });
  });

  it('rejects unknown keys, invalid ids, and unsupported source types', () => {
    expect(savedListFiltersSchema.safeParse({ unknown: true }).success).toBe(
      false,
    );
    expect(
      savedListFiltersSchema.safeParse({ tag_ids: ['invalid'] }).success,
    ).toBe(false);
    expect(
      savedListFiltersSchema.safeParse({ source_types: ['whatsapp'] }).success,
    ).toBe(false);
  });

  it('requires a date field with one valid relative or calendar range', () => {
    expect(
      savedListFiltersSchema.safeParse({
        date_field: 'lost_at',
        relative_days: 60,
      }).success,
    ).toBe(true);
    expect(
      savedListFiltersSchema.safeParse({
        date_field: 'lost_at',
        relative_days: 0,
      }).success,
    ).toBe(false);
    expect(
      savedListFiltersSchema.safeParse({
        date_field: 'created_at',
        from: '2026-02-30',
        to: '2026-03-01',
      }).success,
    ).toBe(false);
    expect(
      savedListFiltersSchema.safeParse({
        date_field: 'created_at',
        from: '2026-06-02',
        to: '2026-06-01',
      }).success,
    ).toBe(false);
  });
});

describe('contactFiltersToListFilters', () => {
  it('maps supported contact filters and drops q, status, and opt-out', () => {
    expect(
      contactFiltersToListFilters(
        {
          q: 'ZTX',
          etapa: id,
          responsavel: 'eu',
          origem: 'nets',
          detalhe: id,
          modelo: id,
          cidade: 'Goiânia',
          etiqueta: id,
          optout: true,
          status: 'lead',
        },
        '660e8400-e29b-41d4-a716-446655440000',
      ),
    ).toEqual({
      stage_ids: [id],
      assignee_ids: ['660e8400-e29b-41d4-a716-446655440000'],
      source_types: ['nets'],
      source_detail_ids: [id],
      product_ids: [id],
      cities: ['Goiânia'],
      tag_ids: [id],
    });
  });

  it.each([
    ['nenhum', ['none']],
    ['ia', ['ai']],
    [id, [id]],
  ] as const)('maps assignee %s', (responsavel, assigneeIds) => {
    expect(
      contactFiltersToListFilters(
        { responsavel },
        '660e8400-e29b-41d4-a716-446655440000',
      ),
    ).toEqual({ assignee_ids: assigneeIds });
  });

  it('maps outside-pipeline contacts to the stage sentinel', () => {
    expect(
      contactFiltersToListFilters(
        { etapa: 'fora' },
        '660e8400-e29b-41d4-a716-446655440000',
      ),
    ).toEqual({ stage_ids: ['none'] });
  });
});

describe('listFiltersToChips', () => {
  it('renders localized reason, relative date, model, and city chips', () => {
    expect(
      listFiltersToChips(
        {
          lost_reason_ids: [id],
          date_field: 'lost_at',
          relative_days: 60,
          product_ids: [id],
          cities: ['Goiânia'],
        },
        {
          lostReasons: { [id]: 'Preço' },
          products: { [id]: 'ZTX' },
        },
      ).map(({ label }) => label),
    ).toEqual([
      'Motivo: Preço',
      'Perdido há: até 60 dias',
      'Modelo: ZTX',
      'Cidade: Goiânia',
    ]);
  });

  it('formats inclusive dates using Brazilian date order', () => {
    expect(
      listFiltersToChips({
        date_field: 'created_at',
        from: '2026-06-01',
        to: '2026-06-30',
      }),
    ).toEqual([
      {
        key: 'date',
        label: 'Criado entre: 01/06/2026 e 30/06/2026',
      },
    ]);
  });

  it('labels the outside-pipeline stage', () => {
    expect(listFiltersToChips({ stage_ids: ['none'] })).toEqual([
      {
        key: 'stage_ids:none',
        label: 'Etapa: Fora do pipeline',
      },
    ]);
  });
});
