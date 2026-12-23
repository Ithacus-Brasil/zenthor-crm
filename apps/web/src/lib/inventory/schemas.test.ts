import { describe, expect, it } from 'vitest';
import { productSchema } from './schemas';

describe('productSchema', () => {
  it('treats the external inactive value and unselected battery value as empty', () => {
    const result = productSchema.parse({
      active: '',
      battery_removable: 'none',
      brand: 'Zenthor',
      model: 'ZTX',
    });

    expect(result.active).toBe(false);
    expect(result.battery_removable).toBeNull();
  });

  it('accepts an optional nonnegative charge cost with up to two decimals', () => {
    expect(
      productSchema.parse({
        brand: 'Zenthor',
        model: 'ZTX',
        charge_cost_brl: '2,50',
      }).charge_cost_brl,
    ).toBe(2.5);
    expect(
      productSchema.parse({
        brand: 'Zenthor',
        model: 'ZTX',
        charge_cost_brl: '',
      }).charge_cost_brl,
    ).toBeNull();
  });

  it('rejects a negative charge cost or more than two decimal places', () => {
    for (const charge_cost_brl of ['-0.01', '2.001']) {
      expect(() =>
        productSchema.parse({
          brand: 'Zenthor',
          model: 'ZTX',
          charge_cost_brl,
        }),
      ).toThrow();
    }
  });
});
