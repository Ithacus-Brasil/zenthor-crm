// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SavedListFilterEditor } from './saved-list-filter-editor';
import { updateSavedListFiltersAction } from '@/app/(app)/contatos/listas/actions';

const mocks = vi.hoisted(() => ({
  pathname: '/contatos/listas/770e8400-e29b-41d4-a716-446655440000',
  refresh: vi.fn(),
  replace: vi.fn(),
  searchParams: 'pagina=2&origem=campanha',
  updateSavedListFiltersAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ refresh: mocks.refresh, replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams(mocks.searchParams),
}));

vi.mock('@/app/(app)/contatos/listas/actions', () => ({
  updateSavedListFiltersAction: mocks.updateSavedListFiltersAction,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('SavedListFilterEditor', () => {
  it('shows read-only chips without edit controls to non-owners', () => {
    render(
      <SavedListFilterEditor
        canEdit={false}
        filters={{
          date_field: 'lost_at',
          relative_days: 60,
          cities: ['Goiânia'],
        }}
        labels={{}}
        listId="770e8400-e29b-41d4-a716-446655440000"
        options={{
          lostReasons: [],
          products: [],
          sourceDetails: [],
          assignees: [],
          tags: [],
          stages: [],
        }}
      />,
    );

    expect(screen.getByText('Perdido há: até 60 dias')).toBeTruthy();
    expect(screen.getByText('Cidade: Goiânia')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '+ Filtro' })).toBeNull();
    expect(
      screen.getByText(
        'Você pode visualizar esta lista, mas somente o dono pode editá-la.',
      ),
    ).toBeTruthy();
  });

  it('adds a city filter through the owner editor', async () => {
    vi.mocked(updateSavedListFiltersAction).mockResolvedValue({ ok: true });
    render(
      <SavedListFilterEditor
        canEdit
        filters={{}}
        labels={{}}
        listId="770e8400-e29b-41d4-a716-446655440000"
        options={{
          lostReasons: [],
          products: [],
          sourceDetails: [],
          assignees: [],
          tags: [],
          stages: [],
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '+ Filtro' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cidade' }));
    fireEvent.change(screen.getByLabelText('Cidade'), {
      target: { value: 'Goiânia' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));

    await waitFor(() => {
      expect(updateSavedListFiltersAction).toHaveBeenCalledWith(
        '770e8400-e29b-41d4-a716-446655440000',
        { cities: ['Goiânia'] },
      );
      expect(mocks.replace).toHaveBeenCalledWith(
        '/contatos/listas/770e8400-e29b-41d4-a716-446655440000?origem=campanha',
      );
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('offers outside-pipeline contacts as a stage filter option', async () => {
    vi.mocked(updateSavedListFiltersAction).mockResolvedValue({ ok: true });
    render(
      <SavedListFilterEditor
        canEdit
        filters={{}}
        labels={{}}
        listId="770e8400-e29b-41d4-a716-446655440000"
        options={{
          lostReasons: [],
          products: [],
          sourceDetails: [],
          assignees: [],
          tags: [],
          stages: [{ value: 'none', label: 'Fora do pipeline' }],
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '+ Filtro' }));
    fireEvent.click(screen.getByRole('button', { name: 'Etapa' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Valores selecionados: Valores selecionados',
      }),
    );

    const option = screen.getByRole('option', { name: 'Fora do pipeline' });
    expect(option).toBeTruthy();
    fireEvent.click(option);
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));

    await waitFor(() => {
      expect(updateSavedListFiltersAction).toHaveBeenCalledWith(
        '770e8400-e29b-41d4-a716-446655440000',
        { stage_ids: ['none'] },
      );
    });
  });
});
