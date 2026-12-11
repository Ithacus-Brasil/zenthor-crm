import { describe, expect, it } from 'vitest';
import { movementReasonLabel, totalUnits, variantBadges } from './helpers';
import { loadedQuantitySchema, productSchema, variantSchema } from './schemas';

describe('inventory schemas', () => {
  it('trims product text and parses specifications, price, and included items', () => {
    expect(
      productSchema.parse({
        brand: ' Zenthor ',
        model: ' ZTX ',
        year: '2025',
        power_w: '1000',
        top_speed_kmh: '55',
        range_km: '80',
        battery_voltage_v: '72.0',
        battery_capacity_ah: '30,5',
        battery_removable: 'true',
        included_items: ' Capacete \n\n Carregador ',
        video_url: 'https://video.example.test/ztx',
        price: '12.990,00',
        active: 'on',
      }),
    ).toMatchObject({
      brand: 'Zenthor',
      model: 'ZTX',
      year: 2025,
      power_w: 1000,
      top_speed_kmh: 55,
      range_km: 80,
      battery_voltage_v: 72,
      battery_capacity_ah: 30.5,
      battery_removable: true,
      included_items: ['Capacete', 'Carregador'],
      price: 12990,
      active: true,
    });
  });

  it('converts blank optional values to null and an unchecked active box to false', () => {
    expect(
      productSchema.parse({ brand: 'Zenthor', model: 'ZTX', version: '' }),
    ).toMatchObject({
      version: null,
      year: null,
      battery_type: null,
      battery_removable: null,
      included_items: [],
      price: null,
      active: false,
    });
  });

  it.each([
    { field: 'brand', value: '  ' },
    { field: 'model', value: '' },
    { field: 'year', value: '1999' },
    { field: 'year', value: '2101' },
    { field: 'power_w', value: '0' },
    { field: 'battery_voltage_v', value: '-1' },
    { field: 'video_url', value: 'ftp://video.example.test/file' },
    { field: 'price', value: '12.990,001' },
    { field: 'price', value: '-1,00' },
  ])('rejects invalid product $field values', ({ field, value }) => {
    expect(
      productSchema.safeParse({
        brand: 'Zenthor',
        model: 'ZTX',
        [field]: value,
      }).success,
    ).toBe(false);
  });

  it('parses the quantity loaded by an inline stock form', () => {
    expect(loadedQuantitySchema.parse('5')).toBe(5);
    expect(loadedQuantitySchema.safeParse('-1').success).toBe(false);
    expect(loadedQuantitySchema.safeParse('5.5').success).toBe(false);
  });

  it('normalizes variant colors and accepts empty hex and zero quantity', () => {
    expect(
      variantSchema.parse({
        color: ' Branco ',
        color_hex: '',
        quantity: '0',
      }),
    ).toEqual({ color: 'Branco', color_hex: null, quantity: 0 });
  });

  it.each([
    { color_hex: 'red', quantity: '1' },
    { color_hex: '#fff', quantity: '1' },
    { color_hex: '#ffffff', quantity: '-1' },
    { color_hex: '#ffffff', quantity: '1.5' },
  ])('rejects invalid variant values %#', ({ color_hex, quantity }) => {
    expect(
      variantSchema.safeParse({
        color: 'Branco',
        color_hex,
        quantity,
      }).success,
    ).toBe(false);
  });
});

describe('inventory helpers', () => {
  const variants = [
    { color: 'Cinza', quantity: 3 },
    { color: 'Branco', quantity: 5 },
    { color: 'Preto', quantity: 0 },
  ];

  it('sorts color badges and marks empty stock', () => {
    expect(variantBadges(variants)).toEqual([
      { label: 'Branco 5', tone: 'ok' },
      { label: 'Cinza 3', tone: 'ok' },
      { label: 'Preto 0', tone: 'empty' },
    ]);
  });

  it('sums stock across variants', () => {
    expect(totalUnits(variants)).toBe(8);
    expect(totalUnits([])).toBe(0);
  });

  it('labels stock movement reasons in pt-BR', () => {
    expect(movementReasonLabel('initial')).toBe('Inicial');
    expect(movementReasonLabel('manual')).toBe('Ajuste manual');
    expect(movementReasonLabel('sale')).toBe('Venda');
    expect(movementReasonLabel('sale_reverted')).toBe('Venda revertida');
  });
});
