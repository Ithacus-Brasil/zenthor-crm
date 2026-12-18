// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { buildBackInStockWaitingText } from './back-in-stock-waiting';
import { BackInStockWaitingStrip } from '@/components/inventory/back-in-stock-waiting-strip';

describe('back-in-stock waiting notice', () => {
  it('lists variants by waiting count and reports additional colors', () => {
    expect(
      buildBackInStockWaitingText([
        { model: 'ZTX', color: 'Cinza', count: 2 },
        { model: 'ZWS', color: 'Azul', count: 8 },
        { model: 'ZTR', color: 'Preta', count: 1 },
        { model: 'ZXY', color: 'Branca', count: 3 },
      ]),
    ).toBe(
      'Hoje há 8 clientes esperando a ZWS azul, 3 a ZXY branca, 2 a ZTX cinza e mais 1 cores.',
    );
  });

  it('does not show a waiting summary when no contacts are waiting', () => {
    expect(
      buildBackInStockWaitingText([{ model: 'ZTX', color: 'Cinza', count: 0 }]),
    ).toBeNull();
  });

  it('renders the inventory notice and its optional waiting summary', () => {
    render(
      <BackInStockWaitingStrip
        variants={[{ model: 'ZWS', color: 'Azul', count: 8 }]}
      />,
    );

    expect(
      screen.getByRole('heading', { name: 'Aviso de volta ao estoque' }),
    ).not.toBeNull();
    expect(
      screen.getByText(/Hoje há 8 clientes esperando a ZWS azul\./),
    ).not.toBeNull();
  });
});
