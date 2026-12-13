import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  buildContactsQuery: vi.fn(),
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
}));

vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));
vi.mock('@/lib/contacts/query', () => ({
  buildContactsQuery: mocks.buildContactsQuery,
}));

function metadataQuery(data: unknown) {
  const result = { data, error: null };
  const query = {
    select: vi.fn(() => query),
    order: vi.fn(() => query),
    then: (resolve: (value: typeof result) => unknown) =>
      Promise.resolve(result).then(resolve),
  };
  return query;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({
    id: '660e8400-e29b-41d4-a716-446655440000',
    permissions: ['contacts.export'],
  });
});

describe('contacts CSV route', () => {
  it('exports contacts through the shared row builder', async () => {
    const contact = {
      id: '550e8400-e29b-41d4-a716-446655440000',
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
      lost_at: null,
      created_at: '2026-06-01T12:00:00.000Z',
      updated_at: '2026-06-02T12:00:00.000Z',
      contact_tags: [],
    };
    const range = vi.fn().mockResolvedValue({ data: [contact], error: null });
    mocks.buildContactsQuery.mockReturnValue({ range });
    const metadata = {
      pipeline_stages: [{ id: 'stage-1', name: 'Qualificado' }],
      profiles: [],
      source_details: [],
      products: [],
      tags: [],
    };
    mocks.createClient.mockResolvedValue({
      from: (table: keyof typeof metadata) =>
        metadataQuery(metadata[table] ?? []),
    });

    const response = await GET(
      new Request('http://localhost/contatos/exportar'),
    );
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(
      'text/csv; charset=utf-8',
    );
    expect(response.headers.get('content-disposition')).toMatch(
      /^attachment; filename="contatos-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(body).toContain('Ana');
    expect(mocks.buildContactsQuery).toHaveBeenCalled();
    expect(range).toHaveBeenCalledWith(0, 999);
  });

  it('requires contacts.export', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: '660e8400-e29b-41d4-a716-446655440000',
      permissions: [],
    });

    const response = await GET(
      new Request('http://localhost/contatos/exportar'),
    );

    expect(response.status).toBe(403);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
});
