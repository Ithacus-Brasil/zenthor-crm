// @vitest-environment jsdom

import type { ComponentProps } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  ContactsListTable,
  type ContactsListTableRow,
} from './contacts-list-table';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const rows: ContactsListTableRow[] = [
  {
    assignee: 'João',
    city: 'Goiânia',
    id: '550e8400-e29b-41d4-a716-446655440000',
    lastInteraction: 'Hoje',
    model: 'Urbana Z400',
    name: 'Ana',
    phone: '(62) 99999-9999',
    source: 'Site',
    stage: 'Novo lead',
    stageClass: 'bg-faixa text-marinho',
  },
  {
    assignee: 'João',
    city: 'Anápolis',
    id: '550e8400-e29b-41d4-a716-446655440001',
    lastInteraction: 'Ontem',
    model: 'Urbana Z400',
    name: 'Bia',
    phone: '(62) 98888-8888',
    source: 'Indicação',
    stage: 'Qualificação',
    stageClass: 'bg-faixa text-marinho',
  },
  {
    assignee: 'Sem responsável',
    city: 'Goiânia',
    id: '550e8400-e29b-41d4-a716-446655440002',
    lastInteraction: 'Há 2 dias',
    model: '—',
    name: 'Caio',
    phone: '(62) 97777-7777',
    source: 'Site',
    stage: 'Em negociação',
    stageClass: 'bg-faixa text-marinho',
  },
];

function renderTable({
  canExport = false,
  selectionKey = 'page-1',
  contacts = rows,
}: {
  canExport?: boolean;
  selectionKey?: string;
  contacts?: ContactsListTableRow[];
} = {}) {
  return render(
    <TooltipProvider>
      <ContactsListTable
        canExport={canExport}
        nextHref="/contatos?pagina=2"
        page={1}
        previousHref="/contatos"
        rows={contacts}
        selectionKey={selectionKey}
        showingLabel="Mostrando 1–3 de 3"
        totalPages={1}
      />
    </TooltipProvider>,
  );
}

describe('ContactsListTable selection', () => {
  it('shows false, indeterminate, selected, and cleared header checkbox states', () => {
    renderTable();
    const header = screen.getByRole('checkbox', {
      name: 'Selecionar todos os contatos desta página',
    });

    expect(header.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Ana' }));
    expect(header.getAttribute('aria-checked')).toBe('mixed');

    fireEvent.click(header);
    expect(header.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(header);
    expect(header.getAttribute('aria-checked')).toBe('false');
  });

  it('shows the selected count and exports selected UUIDs only when permitted', () => {
    const { rerender } = renderTable({ canExport: true });

    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Ana' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Bia' }));

    expect(screen.getByRole('status').textContent).toBe('2 selecionados');
    const exportLink = screen.getByRole('link', {
      name: 'Exportar selecionados',
    });
    const exportUrl = new URL(
      exportLink.getAttribute('href')!,
      'http://localhost',
    );
    expect(exportUrl.searchParams.get('ids')).toBe(
      '550e8400-e29b-41d4-a716-446655440000,550e8400-e29b-41d4-a716-446655440001',
    );

    rerender(
      <TooltipProvider>
        <ContactsListTable
          canExport={false}
          nextHref="/contatos?pagina=2"
          page={1}
          previousHref="/contatos"
          rows={rows}
          selectionKey="page-1"
          showingLabel="Mostrando 1–3 de 3"
          totalPages={1}
        />
      </TooltipProvider>,
    );
    expect(
      screen.queryByRole('link', { name: 'Exportar selecionados' }),
    ).toBeNull();
  });

  it('clears selection after the page or filter key changes', async () => {
    const view = renderTable();
    const nextPageRows = rows.filter((row) => row.name === 'Caio');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Ana' }));
    expect(screen.getByRole('status').textContent).toBe('1 selecionado');

    view.rerender(
      <TooltipProvider>
        <ContactsListTable
          canExport={false}
          nextHref="/contatos?pagina=3"
          page={2}
          previousHref="/contatos"
          rows={nextPageRows}
          selectionKey="cidade=Goiânia|2"
          showingLabel="Mostrando 26–26 de 26"
          totalPages={2}
        />
      </TooltipProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByRole('status')).toBeNull();
      expect(
        screen
          .getByRole('checkbox', { name: 'Selecionar Caio' })
          .getAttribute('aria-checked'),
      ).toBe('false');
    });
  });
});

describe('ContactsListTable phone list', () => {
  it('renders one compact row per contact linking to the record', () => {
    renderTable();
    const list = screen.getByRole('list', { name: 'Lista de contatos' });
    const links = list.querySelectorAll('a');

    expect(links).toHaveLength(rows.length);
    expect(links[0]?.getAttribute('href')).toBe(`/contatos/${rows[0]?.id}`);
    expect(links[0]?.textContent).toContain('Ana');
    expect(links[0]?.textContent).toContain('(62) 99999-9999 · João');
    expect(links[0]?.textContent).toContain('Novo lead');
  });
});
