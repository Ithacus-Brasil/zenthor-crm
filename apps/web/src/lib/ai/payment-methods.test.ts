import { describe, expect, it } from 'vitest';
import { paymentMethodKey } from './payment-methods';

describe('paymentMethodKey', () => {
  it('strips accents and uses underscore separators', () => {
    expect(paymentMethodKey('Cartão de débito', [])).toBe('cartao_de_debito');
  });

  it('uses an incremented suffix for collisions', () => {
    expect(
      paymentMethodKey('Cartão de débito', [
        'cartao_de_debito',
        'cartao_de_debito_2',
      ]),
    ).toBe('cartao_de_debito_3');
  });

  it('uses a fallback slug and truncates before collision suffixes', () => {
    expect(paymentMethodKey('💳', [])).toBe('forma_pagamento');
    expect(paymentMethodKey('a'.repeat(40), ['a'.repeat(40)])).toBe(
      `${'a'.repeat(38)}_2`,
    );
  });
});
