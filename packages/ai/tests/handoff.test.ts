import { describe, expect, it } from 'vitest';
import { renderHandoffMessage } from '../src/handoff.js';

describe('renderHandoffMessage', () => {
  it('renders the seller name with the existing template variables', () => {
    expect(
      renderHandoffMessage(
        'Vou te passar para {seller_name}, da nossa equipe de vendas. Já já falam com você por aqui!',
        {
          name: 'Mariana de Souza',
          sellerName: 'Eduardo',
          storeName: 'Zenthor EV',
        },
      ),
    ).toBe(
      'Vou te passar para Eduardo, da nossa equipe de vendas. Já já falam com você por aqui!',
    );
  });
});
