import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  range: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

function query(result: unknown) {
  const resolved = result as { data?: unknown; error?: null };
  const request = {
    eq: vi.fn(() => request),
    in: vi.fn(() => Promise.resolve(resolved)),
    maybeSingle: vi.fn(() => Promise.resolve(resolved)),
    order: vi.fn(() => request),
    select: vi.fn(() => request),
    then: (resolve: (value: typeof resolved) => unknown) =>
      Promise.resolve(resolved).then(resolve),
  };
  return request;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({
    id: '660e8400-e29b-41d4-a716-446655440000',
    permissions: ['contacts.export'],
  });
});

describe('saved-list CSV route', () => {
  it('exports all list contacts with list-specific columns', async () => {
    const contactId = '550e8400-e29b-41d4-a716-446655440000';
    const contact = {
      id: contactId,
      contact_tags: [{ tag_id: 'tag-1' }],
      name: 'Ana',
      phone_e164: null,
      city: 'Goiânia',
      status: 'lead',
      stage_id: null,
      assignee_kind: 'none',
      assignee_user_id: null,
      source_type: null,
      source_detail_id: null,
      model_interest_id: null,
      opt_out: false,
      notes: null,
      lost_at: '2026-06-02T12:00:00.000Z',
      lost_reason_id: 'reason-1',
      recovery_date: '2026-06-12',
      created_at: '2026-06-01T12:00:00.000Z',
      updated_at: '2026-06-02T12:00:00.000Z',
    };
    mocks.range.mockResolvedValue({ data: [contact], error: null });
    const select = vi.fn(() => ({ range: mocks.range }));
    mocks.rpc.mockReturnValue({ select });
    const metadata: Record<string, unknown[]> = {
      pipeline_stages: [],
      profiles: [],
      source_details: [],
      products: [],
      tags: [{ id: 'tag-1', name: 'Interessado' }],
      lost_reasons: [{ id: 'reason-1', label: 'Preço' }],
    };
    const from = vi.fn((table: string) => {
      if (table === 'saved_lists') {
        return query({
          data: {
            id: '770e8400-e29b-41d4-a716-446655440000',
            name: 'Perdidos por preço · 60 dias',
            filters: { cities: ['Goiânia'] },
          },
          error: null,
        });
      }
      return query({ data: metadata[table] ?? [], error: null });
    });
    mocks.createClient.mockResolvedValue({
      from,
      rpc: mocks.rpc,
    });

    const response = await GET(
      new Request('http://localhost/contatos/listas/id/exportar'),
      {
        params: Promise.resolve({
          id: '770e8400-e29b-41d4-a716-446655440000',
        }),
      },
    );
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toMatch(
      /^attachment; filename="lista-perdidos-por-preco-60-dias-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(body).toContain('Motivo de perda');
    expect(body).toContain('Retomada');
    expect(body).toContain('Preço');
    expect(body).toContain('Interessado');
    expect(body).toContain('12/06/2026');
    expect(mocks.rpc).toHaveBeenCalledWith('list_contacts', {
      p_filters: { cities: ['Goiânia'] },
    });
    expect(select).toHaveBeenCalledWith('*, contact_tags(tag_id)');
    expect(mocks.range).toHaveBeenCalledWith(0, 999);
    expect(from).not.toHaveBeenCalledWith('contact_tags');
  });

  it('requires contacts.export', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: '660e8400-e29b-41d4-a716-446655440000',
      permissions: [],
    });

    const response = await GET(
      new Request('http://localhost/contatos/listas/id/exportar'),
      {
        params: Promise.resolve({
          id: '770e8400-e29b-41d4-a716-446655440000',
        }),
      },
    );

    expect(response.status).toBe(403);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
});
