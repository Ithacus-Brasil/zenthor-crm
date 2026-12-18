// @vitest-environment jsdom

import type { ComponentProps } from 'react';
import { cleanup, render, screen } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExportCsvButton } from './export-csv-button';

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

afterEach(() => cleanup());

describe('ExportCsvButton', () => {
  it('is disabled and explains why when there are no rows', async () => {
    const user = userEvent.setup();
    render(
      <ExportCsvButton
        disabledDescription="Nenhum contato para exportar."
        href="/contatos/exportar"
        label="Exportar CSV"
        rowCount={0}
      />,
    );

    const button = screen.getByRole('button', { name: 'Exportar CSV' });
    expect(button).toHaveProperty('disabled', true);
    expect(screen.queryByRole('link', { name: 'Exportar CSV' })).toBeNull();

    await user.hover(button.parentElement!);

    expect(
      await screen.findByText('Nenhum contato para exportar.'),
    ).not.toBeNull();
  });

  it('renders a download link when rows are available', () => {
    render(
      <ExportCsvButton
        disabledDescription="Nenhum contato para exportar."
        href="/contatos/exportar?q=Ana"
        label="Exportar CSV"
        rowCount={1}
      />,
    );

    expect(
      screen.getByRole('link', { name: 'Exportar CSV' }).getAttribute('href'),
    ).toBe('/contatos/exportar?q=Ana');
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).toBeNull();
  });
});
