// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContactsLayout from './layout';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/contatos',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));
vi.mock('@/components/app/whatsapp-disconnected-banner', () => ({
  WhatsappDisconnectedBanner: () => null,
}));

function query(result: { data: unknown; count?: number | null; error: null }) {
  const request = {
    eq: vi.fn(() => request),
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
    permissions: ['contacts.view_all'],
  });
});

afterEach(() => cleanup());

describe('contacts saved-list navigation', () => {
  it('shows owner lists first with live counts and list icons', async () => {
    const userId = '660e8400-e29b-41d4-a716-446655440000';
    const lists = [
      {
        id: '770e8400-e29b-41d4-a716-446655440001',
        name: 'Zeta compartilhada',
        owner_id: '990e8400-e29b-41d4-a716-446655440000',
        shared: true,
        filters: { cities: ['Zeta'] },
      },
      {
        id: '770e8400-e29b-41d4-a716-446655440002',
        name: 'Beta própria',
        owner_id: userId,
        shared: false,
        filters: { cities: ['Beta'] },
      },
      {
        id: '770e8400-e29b-41d4-a716-446655440003',
        name: 'Alpha própria',
        owner_id: userId,
        shared: false,
        filters: { cities: ['Alpha'] },
      },
    ];
    const counts: Record<string, number> = {
      Alpha: 2,
      Beta: 3,
      Zeta: 5,
    };
    mocks.rpc.mockImplementation(
      (_functionName: string, args: { p_filters: { cities?: string[] } }) =>
        Promise.resolve({
          count: counts[args.p_filters.cities?.[0] ?? ''] ?? 0,
        }),
    );
    mocks.createClient.mockResolvedValue({
      from: (table: string) =>
        table === 'saved_lists'
          ? query({ data: lists, error: null })
          : query({ data: null, count: 4, error: null }),
      rpc: mocks.rpc,
    });

    const result = await ContactsLayout({ children: <div>Conteúdo</div> });
    render(result);

    const listLinks = [
      screen.getByRole('link', { name: 'Alpha própria 2' }),
      screen.getByRole('link', { name: 'Beta própria 3' }),
      screen.getByRole('link', { name: 'Zeta compartilhada 5' }),
    ];
    expect(
      screen
        .getByRole('link', { name: 'Todos os contatos 4' })
        .querySelector('svg'),
    ).not.toBeNull();
    expect(
      screen
        .getByRole('link', { name: 'Meus contatos 4' })
        .querySelector('svg'),
    ).not.toBeNull();
    expect(
      screen
        .getByRole('link', { name: 'Todos os contatos 4' })
        .querySelector('svg')
        ?.getAttribute('class'),
    ).toContain('h-4 w-4 shrink-0');
    expect(
      screen
        .getByRole('link', { name: 'Meus contatos 4' })
        .querySelector('svg')
        ?.getAttribute('class'),
    ).toContain('h-4 w-4 shrink-0');
    expect(listLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/contatos/listas/770e8400-e29b-41d4-a716-446655440003',
      '/contatos/listas/770e8400-e29b-41d4-a716-446655440002',
      '/contatos/listas/770e8400-e29b-41d4-a716-446655440001',
    ]);
    expect(listLinks.every((link) => link.querySelector('svg'))).toBe(true);
    expect(screen.queryByText('As listas salvas aparecem aqui.')).toBeNull();
    expect(mocks.rpc).toHaveBeenCalledTimes(3);
    expect(mocks.rpc).toHaveBeenCalledWith(
      'list_contacts',
      { p_filters: { cities: ['Alpha'] } },
      { count: 'exact', head: true },
    );
  });

  it('shows the saved-list placeholder only when no lists are visible', async () => {
    mocks.rpc.mockResolvedValue({ count: 0 });
    mocks.createClient.mockResolvedValue({
      from: (table: string) =>
        table === 'saved_lists'
          ? query({ data: [], error: null })
          : query({ data: null, count: 0, error: null }),
      rpc: mocks.rpc,
    });

    const result = await ContactsLayout({ children: <div>Conteúdo</div> });
    render(result);

    expect(screen.getByText('As listas salvas aparecem aqui.')).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ Nova lista' })).toBeTruthy();
  });
});
