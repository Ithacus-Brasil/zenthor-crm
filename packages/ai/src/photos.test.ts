import { describe, expect, it } from 'vitest';
import { buildPhotoCounts, photoCountKey } from './photos.js';

describe('product photo counts', () => {
  it('groups product and variant media counts', () => {
    expect(
      buildPhotoCounts([
        { product_id: 'product-1', variant_id: null },
        { product_id: 'product-1', variant_id: 'variant-1', count: '2' },
        { product_id: 'product-1', variant_id: 'variant-1', count: 3 },
      ]),
    ).toEqual(
      new Map([
        [photoCountKey('product-1', null), 1],
        [photoCountKey('product-1', 'variant-1'), 5],
      ]),
    );
  });
});
