import { describe, expect, it } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  buildContactExportRows,
  contactExportHeaders,
  savedListSlug,
  type ContactExportContact,
} from './export-rows';

const contact: ContactExportContact = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  name: 'Ana',
  phone_e164: null,
  city: 'Goiânia',
  status: 'lead',
  stage_id: 'stage-1',
  assignee_kind: 'user',
  assignee_user_id: 'user-1',
  source_type: 'nets',
  source_detail_id: 'detail-1',
  model_interest_id: 'product-1',
  opt_out: false,
  notes: null,
  lost_at: '2026-06-02T12:00:00.000Z',
  lost_reason_id: 'reason-1',
  recovery_date: '2026-06-12',
  created_at: '2026-06-01T12:00:00.000Z',
  updated_at: '2026-06-02T12:00:00.000Z',
  anonymized_at: null,
  contact_tags: [{ tag_id: 'tag-1' }],
};

const lookups = {
  stages: new Map([['stage-1', 'Qualificado']]),
  profiles: new Map([['user-1', 'Bruna Costa']]),
  details: new Map([['detail-1', 'Meta Ads']]),
  products: new Map([['product-1', 'Zenthor ZTX']]),
  tags: new Map([['tag-1', 'Interessado']]),
  lostReasons: new Map([['reason-1', 'Preço']]),
};

describe('contact export rows', () => {
  it('preserves the existing contact export columns', () => {
    expect(contactExportHeaders()).toEqual([
      ptBR.contacts.fields.name,
      ptBR.contacts.fields.phone,
      ptBR.contacts.fields.city,
      ptBR.contacts.filters.status,
      ptBR.contacts.fields.stage,
      ptBR.contacts.fields.assignee,
      ptBR.contacts.fields.source,
      ptBR.contacts.fields.sourceDetail,
      ptBR.contacts.fields.model,
      ptBR.contacts.fields.tags,
      ptBR.contacts.optOutBadge,
      ptBR.contacts.fields.notes,
      ptBR.contacts.fields.createdAt,
      ptBR.contacts.fields.updatedAt,
    ]);
    expect(buildContactExportRows([contact], lookups)[0]?.slice(0, 11)).toEqual(
      [
        'Ana',
        '',
        'Goiânia',
        'Lead',
        'Qualificado',
        'Bruna Costa',
        ptBR.settings.sources.groups.nets,
        'Meta Ads',
        'Zenthor ZTX',
        'Interessado',
        'Não',
      ],
    );
  });

  it('adds the saved-list loss and recovery columns only when requested', () => {
    expect(contactExportHeaders({ includeLostFields: true }).slice(-3)).toEqual(
      ['Perdido em', 'Motivo de perda', 'Retomada'],
    );
    expect(
      buildContactExportRows([contact], lookups, {
        includeLostFields: true,
      })[0]?.slice(-2),
    ).toEqual(['Preço', '12/06/2026']);
  });

  it('exports anonymized contacts with a stable label and no personal fields', () => {
    const [row] = buildContactExportRows(
      [
        {
          ...contact,
          name: null,
          phone_e164: null,
          city: null,
          notes: null,
          anonymized_at: '2026-06-02T12:00:00.000Z',
        },
      ],
      lookups,
    );

    expect(row?.[0]).toBe(ptBR.contacts.anonymize.label);
    expect(row?.slice(1, 3)).toEqual(['', '']);
    expect(row?.[11]).toBe('');
  });

  it('creates an ASCII filename slug from a Portuguese list name', () => {
    expect(savedListSlug('Perdidos por preço · últimos 60 dias')).toBe(
      'perdidos-por-preco-ultimos-60-dias',
    );
    expect(savedListSlug('!!!')).toBe('lista');
  });
});
