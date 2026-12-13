import { describe, expect, it } from 'vitest';
import { productLabel } from './product-label';

describe('productLabel', () => {
  it('includes the brand and model with an optional version', () => {
    expect(productLabel({ brand: 'ZTX', model: 'Pro', version: null })).toBe(
      'ZTX Pro',
    );
    expect(
      productLabel({ brand: 'Zenthor', model: 'ZTX', version: 'Pro' }),
    ).toBe('Zenthor ZTX Pro');
  });
});
