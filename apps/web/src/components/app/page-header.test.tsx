// @vitest-environment jsdom

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeader } from './page-header';

describe('PageHeader', () => {
  it('renders linked breadcrumbs and marks the current page', () => {
    render(
      <PageHeader
        breadcrumbs={[
          { href: '/estoque', label: 'Estoque' },
          { label: 'Novo modelo' },
        ]}
        title="Novo modelo"
      />,
    );

    const breadcrumbs = screen.getByRole('navigation', { name: 'Trilha' });

    expect(
      within(breadcrumbs)
        .getByRole('link', { name: 'Estoque' })
        .getAttribute('href'),
    ).toBe('/estoque');
    expect(
      within(breadcrumbs).getByText('Novo modelo').getAttribute('aria-current'),
    ).toBe('page');
    expect(breadcrumbs.querySelector('[aria-hidden="true"]')?.textContent).toBe(
      '/',
    );
  });

  it('preserves the order of caller-provided actions', () => {
    render(
      <PageHeader
        actions={
          <>
            <button type="button">Secundária</button>
            <button type="button">Primária</button>
          </>
        }
        title="Configurações"
      />,
    );

    const actions = screen.getByRole('heading', { name: 'Configurações' })
      .parentElement?.nextElementSibling;

    expect(actions?.textContent).toBe('SecundáriaPrimária');
  });

  it('keeps the default header spacing unless a caller opts in', () => {
    const { container, rerender } = render(<PageHeader title="Padrão" />);

    expect(container.querySelector('header')?.className).toBe(
      'mb-6 max-sm:mb-4',
    );

    rerender(<PageHeader className="mb-4" title="Padrão" />);

    expect(container.querySelector('header')?.className).toBe('mb-4');
  });
});
