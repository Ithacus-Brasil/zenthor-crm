import { describe, expect, it } from 'vitest';
import type { InventoryItem } from '../src/config-snapshot.js';
import {
  describeModelLine,
  describeModels,
  hasDescription,
} from '../src/model-description.js';

const baseItem: InventoryItem = {
  brand: 'Zenthor',
  productId: 'product-ztr',
  label: 'Zenthor ZTR',
  price: null,
  acceptsFinancing: false,
  specs: '',
  colors: [{ variantId: 'ztr-preto', color: 'Preto', quantity: 1 }],
};

describe('describeModelLine', () => {
  const rainRatings: [string, boolean][] = [
    ['IP67', true],
    ['IPX4', true],
    ['IPX0', false],
    ['IP20', false],
  ];

  it('describes range, load, and rain rating in order', () => {
    expect(
      describeModelLine({
        ...baseItem,
        rangeKm: 70,
        maxLoadKg: 200,
        ipRating: 'IP67',
      }),
    ).toBe(
      'O Zenthor ZTR faz cerca de 70 km por carga, aguenta até 200 kg e pode rodar na chuva.',
    );
  });

  it('describes only available structured fields', () => {
    expect(
      describeModelLine({
        ...baseItem,
        rangeKm: 70,
        maxLoadKg: null,
        ipRating: null,
      }),
    ).toBe('O Zenthor ZTR faz cerca de 70 km por carga.');
  });

  it.each(rainRatings)(
    'uses IP rating %s to decide whether to mention rain',
    (ipRating, rain) => {
      const item = { ...baseItem, rangeKm: 70, ipRating };
      const line = describeModelLine(item);

      expect(line.includes('pode rodar na chuva')).toBe(rain);
      expect(hasDescription({ ...baseItem, ipRating })).toBe(rain);
    },
  );

  it('uses an in-stock line when no structured field is present', () => {
    expect(describeModelLine(baseItem)).toBe('O Zenthor ZTR está em estoque.');
  });

  it('marks an out-of-stock model without specs', () => {
    const item = {
      ...baseItem,
      colors: baseItem.colors.map((color) => ({ ...color, quantity: 0 })),
    };

    expect(describeModelLine(item)).toBe(
      'O Zenthor ZTR está esgotado no momento.',
    );
  });

  it('marks an out-of-stock model after its available specs', () => {
    const item = {
      ...baseItem,
      rangeKm: 70,
      colors: baseItem.colors.map((color) => ({ ...color, quantity: 0 })),
    };

    expect(describeModelLine(item)).toBe(
      'O Zenthor ZTR faz cerca de 70 km por carga, mas está esgotado no momento.',
    );
  });
});

describe('describeModels', () => {
  it('joins described models in the supplied order and omits models without specs', () => {
    const ztx = {
      ...baseItem,
      productId: 'product-ztx',
      label: 'Zenthor ZTX',
      maxLoadKg: 200,
    };
    const zws = {
      ...baseItem,
      productId: 'product-zws',
      label: 'Zenthor ZWS',
      rangeKm: 80,
      ipRating: 'IP67',
    };
    const invalidIpOnly = {
      ...baseItem,
      productId: 'product-ip20',
      label: 'Zenthor IP20',
      ipRating: 'IP20',
    };

    expect(describeModels([ztx, baseItem, invalidIpOnly, zws])).toBe(
      'O Zenthor ZTX aguenta até 200 kg.\nO Zenthor ZWS faz cerca de 80 km por carga e pode rodar na chuva.',
    );
  });
});
