// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ptBR } from '@/lib/i18n/pt-BR';
import { TablePagination } from './table-pagination';

afterEach(() => cleanup());

function renderPagination(page: number, totalPages: number) {
  return render(
    <TooltipProvider>
      <TablePagination
        nextHref="/contatos/listas/list-1?pagina=3"
        page={page}
        previousHref="/contatos/listas/list-1?pagina=1"
        showingLabel="Mostrando 26–26 de 26"
        totalPages={totalPages}
      />
    </TooltipProvider>,
  );
}

describe('TablePagination', () => {
  it('keeps the previous-page link when the current page exceeds the new page count', () => {
    renderPagination(2, 1);

    expect(
      screen
        .getByRole('link', {
          name: ptBR.contacts.pagination.previousPage,
        })
        .getAttribute('href'),
    ).toBe('/contatos/listas/list-1?pagina=1');
    expect(
      screen
        .getByRole('button', { name: ptBR.contacts.pagination.nextPage })
        .hasAttribute('disabled'),
    ).toBe(true);
  });

  it('hides pagination controls on the only first page', () => {
    renderPagination(1, 1);

    expect(
      screen.queryByRole('navigation', {
        name: ptBR.contacts.pagination.page,
      }),
    ).toBeNull();
  });
});
