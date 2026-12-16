// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ContactFilterToolbar,
  type ActiveContactFilter,
  type ContactFilterDefinition,
} from './contact-filter-toolbar';

const mocks = vi.hoisted(() => ({
  searchParams: '',
  router: {
    replace: vi.fn(),
    push: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
  useSearchParams: () => new URLSearchParams(mocks.searchParams),
}));

const definitions: ContactFilterDefinition[] = [
  {
    key: 'etapa',
    label: 'Etapa',
    options: [{ value: 'stage-1', label: 'Novo lead' }],
  },
  { key: 'cidade', label: 'Cidade' },
];

function renderToolbar({
  activeFilters = [],
  filterValues = {},
  query = '',
}: {
  activeFilters?: ActiveContactFilter[];
  filterValues?: Partial<Record<'etapa' | 'cidade', string>>;
  query?: string;
} = {}) {
  return render(
    <ContactFilterToolbar
      activeFilters={activeFilters}
      definitions={definitions}
      filterValues={filterValues}
      query={query}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.searchParams = '';
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('ContactFilterToolbar', () => {
  it('debounces search with replace and removes the current page', () => {
    vi.useFakeTimers();
    mocks.searchParams = 'status=lead&pagina=3';
    renderToolbar();

    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: '  Ana  ' },
    });

    act(() => vi.advanceTimersByTime(299));
    expect(mocks.router.replace).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(mocks.router.replace).toHaveBeenCalledTimes(1);
    expect(mocks.router.replace).toHaveBeenCalledWith(
      '/contatos?status=lead&q=Ana',
    );
  });

  it('applies search immediately on Enter and cancels the debounce', () => {
    vi.useFakeTimers();
    mocks.searchParams = 'pagina=2';
    renderToolbar();

    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: 'Bia' } });
    fireEvent.submit(search.closest('form') as HTMLFormElement);

    expect(mocks.router.replace).toHaveBeenCalledTimes(1);
    expect(mocks.router.replace).toHaveBeenCalledWith('/contatos?q=Bia');

    act(() => vi.advanceTimersByTime(300));
    expect(mocks.router.replace).toHaveBeenCalledTimes(1);
  });

  it('does not navigate when the trimmed search matches the current query', () => {
    vi.useFakeTimers();
    mocks.searchParams = 'q=Ana&pagina=2';
    renderToolbar({ query: 'Ana' });

    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: ' Ana ' },
    });
    act(() => vi.advanceTimersByTime(300));

    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it('removes a filter and the page parameter from its chip', () => {
    mocks.searchParams = 'etapa=stage-1&pagina=2&cidade=Goi%C3%A2nia';
    renderToolbar({
      activeFilters: [
        {
          key: 'etapa',
          label: 'Etapa: Novo lead',
          removeLabel: 'Etapa',
        },
      ],
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Remover filtro Etapa' }),
    );

    expect(mocks.router.replace).toHaveBeenCalledWith(
      '/contatos?cidade=Goi%C3%A2nia',
    );
  });

  it('focuses the first filter on open, applies a select immediately, and restores focus', async () => {
    const user = userEvent.setup();
    renderToolbar();

    const addFilter = screen.getByRole('button', { name: '+ Filtro' });
    await user.click(addFilter);
    const firstFilter = screen.getByRole('button', { name: 'Etapa' });
    expect(document.activeElement).toBe(firstFilter);

    await user.click(firstFilter);
    const select = screen.getByRole('combobox', { name: 'Etapa' });
    expect(document.activeElement).toBe(select);
    expect(screen.queryByRole('button', { name: 'Aplicar' })).toBeNull();
    await user.click(select);
    await user.click(await screen.findByRole('option', { name: 'Novo lead' }));

    expect(mocks.router.replace).toHaveBeenCalledWith(
      '/contatos?etapa=stage-1',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(addFilter);
  });

  it('closes the filter popover on Escape and restores trigger focus', async () => {
    const user = userEvent.setup();
    renderToolbar();

    const addFilter = screen.getByRole('button', { name: '+ Filtro' });
    await user.click(addFilter);
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(addFilter);
  });
});
