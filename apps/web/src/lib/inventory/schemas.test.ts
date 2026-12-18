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
});
