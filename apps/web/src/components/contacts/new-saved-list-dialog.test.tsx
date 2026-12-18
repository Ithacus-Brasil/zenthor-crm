// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewSavedListDialog } from './new-saved-list-dialog';
import { createSavedListAction } from '@/app/(app)/contatos/listas/actions';

const mocks = vi.hoisted(() => ({
  createSavedListAction: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  push: vi.fn(),
  searchParams: new URLSearchParams({
    q: 'ZTX',
    etapa: '550e8400-e29b-41d4-a716-446655440000',
    responsavel: 'eu',
    origem: 'nets',
    optout: 'sim',
    status: 'lead',
  }),
}));

vi.mock('next/navigation', () => ({
  usePathname: vi.fn(() => '/contatos'),
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
  useSearchParams: () => mocks.searchParams,
}));

vi.mock('@/app/(app)/contatos/listas/actions', () => ({
  createSavedListAction: mocks.createSavedListAction,
}));

vi.mock('@/lib/notify', () => ({
  notify: {
    error: mocks.notifyError,
    success: mocks.notifySuccess,
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

describe('NewSavedListDialog', () => {
  it('hides the sharing switch from users without contacts.view_all', async () => {
    render(
      <NewSavedListDialog
        canShare={false}
        currentUserId="660e8400-e29b-41d4-a716-446655440000"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '+ Nova lista' }));

    expect(
      screen.queryByRole('switch', { name: 'Compartilhar com a equipe' }),
    ).toBeNull();
  });

  it('opens with the current contacts filters and creates a list', async () => {
    vi.mocked(createSavedListAction).mockResolvedValue({
      id: '770e8400-e29b-41d4-a716-446655440000',
    });
    render(
      <NewSavedListDialog
        canShare
        currentUserId="660e8400-e29b-41d4-a716-446655440000"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '+ Nova lista' }));

    expect(
      screen.getByRole('switch', { name: 'Compartilhar com a equipe' }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nome da lista'), {
      target: { value: 'Perdidos por preço' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }));

    await waitFor(() => {
      expect(createSavedListAction).toHaveBeenCalledWith({
        name: 'Perdidos por preço',
        shared: false,
        filters: {
          stage_ids: ['550e8400-e29b-41d4-a716-446655440000'],
          assignee_ids: ['660e8400-e29b-41d4-a716-446655440000'],
          source_types: ['nets'],
        },
      });
    });
    expect(mocks.push).toHaveBeenCalledWith(
      '/contatos/listas/770e8400-e29b-41d4-a716-446655440000',
    );
  });

  it('reopens empty, unshared, and without the previous error', async () => {
    vi.mocked(createSavedListAction).mockResolvedValue({ error: 'Falha' });
    render(
      <NewSavedListDialog
        canShare
        currentUserId="660e8400-e29b-41d4-a716-446655440000"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '+ Nova lista' }));
    fireEvent.change(screen.getByLabelText('Nome da lista'), {
      target: { value: 'Rascunho' },
    });
    const sharedSwitch = screen.getByRole('switch', {
      name: 'Compartilhar com a equipe',
    });
    fireEvent.click(sharedSwitch);
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }));

    await waitFor(() => {
      expect(mocks.notifyError).toHaveBeenCalledWith('Falha');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(screen.getByRole('button', { name: '+ Nova lista' }));

    expect(
      (screen.getByLabelText('Nome da lista') as HTMLInputElement).value,
    ).toBe('');
    expect(
      screen
        .getByRole('switch', { name: 'Compartilhar com a equipe' })
        .getAttribute('aria-checked'),
    ).toBe('false');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.notifyError).toHaveBeenCalledOnce();
  });
});
