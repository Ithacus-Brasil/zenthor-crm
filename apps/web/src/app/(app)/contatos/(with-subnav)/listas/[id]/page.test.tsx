// @vitest-environment jsdom

import type { ComponentProps } from 'react';
import { cleanup, render, screen } from '@/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SavedListPage from './page';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/contatos/listas/770e8400-e29b-41d4-a716-446655440000',
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
  notFound: vi.fn(),
}));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));
vi.mock('@/app/(app)/contatos/listas/actions', () => ({
  deleteSavedListAction: vi.fn(),
  prepareAssistedSendAction: vi.fn(),
  renameSavedListAction: vi.fn(),
  setSavedListSharedAction: vi.fn(),
  updateSavedListFiltersAction: vi.fn(),
}));

function query(result: { data: unknown; error: null }) {
  const request = {
    eq: vi.fn(() => request),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    order: vi.fn(() => request),
    select: vi.fn(() => request),
    then: (resolve: (value: typeof result) => unknown) =>
      Promise.resolve(result).then(resolve),
  };
  return request;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({
    id: '660e8400-e29b-41d4-a716-446655440000',
    permissions: [],
  });
});

afterEach(() => cleanup());

describe('saved list detail page', () => {
  it('renders read-only chips, the list columns, and recovery status', async () => {
    const contactId = '550e8400-e29b-41d4-a716-446655440000';
    const reasonId = '880e8400-e29b-41d4-a716-446655440000';
    const listId = '770e8400-e29b-41d4-a716-446655440000';
    const contacts = [
      {
        id: contactId,
        name: 'Ana',
        phone_e164: '+5511999999999',
        city: 'Goiânia',
        model_interest_id: null,
        lost_at: '2026-06-02T12:00:00.000Z',
        assignee_kind: 'user',
        assignee_user_id: 'user-1',
        recovery_date: '2020-01-01',
      },
    ];
    const metadata: Record<string, unknown[]> = {
      lost_reasons: [{ id: reasonId, label: 'Preço' }],
      pipeline_stages: [],
      profiles: [{ id: 'user-1', full_name: 'Maria Silva' }],
      source_details: [],
      products: [],
      tags: [],
    };
    const range = vi.fn().mockResolvedValue({
      data: contacts,
      count: 1,
      error: null,
    });
    mocks.createClient.mockResolvedValue({
      from: (table: string) => {
        if (table === 'saved_lists') {
          return query({
            data: {
              id: listId,
              name: 'Perdidos por preço · últimos 60 dias',
              owner_id: '990e8400-e29b-41d4-a716-446655440000',
              shared: true,
              filters: {
                lost_reason_ids: [reasonId],
                date_field: 'lost_at',
                relative_days: 60,
              },
            },
            error: null,
          });
        }
        return query({ data: metadata[table] ?? [], error: null });
      },
      rpc: vi.fn(() => ({ range })),
    });

    const result = await SavedListPage({
      params: Promise.resolve({ id: listId }),
      searchParams: Promise.resolve({}),
    });
    render(result);

    expect(
      screen.getByRole('heading', {
        name: 'Perdidos por preço · últimos 60 dias',
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Lista dinâmica: se atualiza sozinha conforme os filtros. 1 contato.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Motivo: Preço')).toBeTruthy();
    expect(screen.getByText('Perdido há: até 60 dias')).toBeTruthy();
    expect(
      screen.getByText(
        'Você pode visualizar esta lista, mas somente o dono pode editá-la.',
      ),
    ).toBeTruthy();
    for (const column of [
      'Nome',
      'Telefone',
      'Cidade',
      'Modelo',
      'Perdido em',
      'Responsável',
      'Retomada',
    ]) {
      expect(screen.getByRole('columnheader', { name: column })).toBeTruthy();
    }
    expect(screen.getByText('Atrasada', { exact: false })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '+ Filtro' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Exportar CSV' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Enviar mensagem assistida' }),
    ).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(
      screen.getByText(
        'Mensagem assistida: o CRM abre a conversa de cada contato com a mensagem de retomada pronta. Você revisa e envia uma por uma. Nada é enviado em massa.',
      ),
    ).toBeTruthy();
  });
});
