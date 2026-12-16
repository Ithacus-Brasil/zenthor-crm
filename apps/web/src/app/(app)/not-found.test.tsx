// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import AppNotFound from './not-found';

afterEach(cleanup);

describe('AppNotFound', () => {
  it('renders the search empty state and a link to conversations', () => {
    render(<AppNotFound />);

    expect(
      screen.getByRole('heading', { name: 'Página não encontrada' }),
    ).toBeTruthy();
    expect(
      screen.getByText('Não encontramos a página solicitada.'),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'Ir para Conversas' })
        .getAttribute('href'),
    ).toBe('/conversas');
  });
});
