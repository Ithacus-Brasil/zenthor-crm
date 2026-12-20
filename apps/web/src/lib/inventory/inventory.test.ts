import { describe, expect, it } from 'vitest';
import {
  buildInventoryCardMetadata,
  buildInventorySummary,
  canViewStockHistory,
  formatInventoryPrice,
  formatInventoryPhotoCount,
  movementReasonLabel,
  parseInventoryPrice,
  totalUnits,
  variantBadges,
} from './helpers';
import { validateInventoryPhotoFiles } from './media';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  loadedQuantitySchema,
  productPriceSchema,
  productSchema,
  productUpdateSchema,
  reorderMediaSchema,
  variantSchema,
} from './schemas';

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
        charge_time: '6 a 8 horas',
        battery_removable: 'true',
        suspension: 'Dianteiro e traseiro',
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
      charge_time: '6 a 8 horas',
      battery_removable: true,
      suspension: 'Dianteiro e traseiro',
      included_items: ['Capacete', 'Carregador'],
      price: 12990,
      active: true,
    });
  });

  it('parses the product spec fields', () => {
    expect(
      productSchema.parse({
        brand: 'Zenthor',
        model: 'ZTX',
        max_load_kg: '150',
        ip_rating: ' IP67 ',
        has_bluetooth: 'none',
        accepts_financing: 'on',
        features: ' ABS \n\n Cruise control ',
      }),
    ).toMatchObject({
      max_load_kg: 150,
      ip_rating: 'IP67',
      has_bluetooth: null,
      accepts_financing: true,
      features: ['ABS', 'Cruise control'],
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
      charge_time: null,
      suspension: null,
      included_items: [],
      price: null,
      active: false,
    });
  });

  it('omits price from product update payloads', () => {
    const result = productUpdateSchema.parse({
      brand: 'Zenthor',
      model: 'ZTX',
      price: '12990',
    });

    expect(result).not.toHaveProperty('price');
  });

  it('parses BRL prices for the price card', () => {
    for (const [input, expected] of [
      ['12990', 12990],
      ['12.990', 12990],
      ['12.990,00', 12990],
      ['12990,5', 12990.5],
      ['R$ 12.990,00', 12990],
      ['0', 0],
      ['0,00', 0],
      ['', null],
    ] as const) {
      expect(productPriceSchema.parse({ price: input })).toEqual({
        price: expected,
      });
    }
  });

  it('validates a unique, non-empty media reorder request', () => {
    const productId = '00000000-0000-4000-8000-000000000001';
    const variantId = '00000000-0000-4000-8000-000000000002';
    const mediaId = '00000000-0000-4000-8000-000000000003';

    expect(
      reorderMediaSchema.parse({ productId, variantId, mediaIds: [mediaId] }),
    ).toEqual({ productId, variantId, mediaIds: [mediaId] });
    expect(
      reorderMediaSchema.safeParse({
        productId,
        variantId,
        mediaIds: [mediaId, mediaId],
      }).success,
    ).toBe(false);
    expect(
      reorderMediaSchema.safeParse({
        productId,
        variantId,
        mediaIds: [],
      }).success,
    ).toBe(false);
  });

  it.each([
    { field: 'brand', value: '  ' },
    { field: 'model', value: '' },
    { field: 'year', value: '1999' },
    { field: 'year', value: '2101' },
    { field: 'power_w', value: '0' },
    { field: 'max_load_kg', value: '0' },
    { field: 'max_load_kg', value: 'not-a-number' },
    { field: 'ip_rating', value: '123456789012345678901' },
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
  it('requires inventory.edit to view stock history', () => {
    expect(canViewStockHistory(['inventory.edit'])).toBe(true);
    expect(canViewStockHistory(['prices.edit'])).toBe(false);
    expect(canViewStockHistory([])).toBe(false);
  });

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

  it('builds card metadata from range and battery values', () => {
    expect(
      buildInventoryCardMetadata({
        range_km: 75,
        battery_type: 'lítio',
        battery_removable: true,
      }),
    ).toBe('Autonomia média de 75 km · bateria de lítio removível');
    expect(
      buildInventoryCardMetadata({
        range_km: null,
        battery_type: 'chumbo',
        battery_removable: null,
      }),
    ).toBe('bateria de chumbo');
    expect(
      buildInventoryCardMetadata({
        range_km: 60,
        battery_type: null,
        battery_removable: null,
      }),
    ).toBe('Autonomia média de 60 km');
    expect(
      buildInventoryCardMetadata({
        range_km: null,
        battery_type: null,
        battery_removable: null,
      }),
    ).toBe('');
  });

  it('counts models, units, and zero-stock colors in the selected set', () => {
    expect(
      buildInventorySummary([
        {
          variants: [{ quantity: 3 }, { quantity: 0 }],
        },
        {
          variants: [{ quantity: 4 }],
        },
        {
          variants: [{ quantity: 0 }, { quantity: 2 }],
        },
      ]),
    ).toEqual({ models: 3, units: 9, emptyColors: 2 });
  });

  it('formats and parses BRL prices', () => {
    expect(formatInventoryPrice(12990)).toContain('12.990,00');
    expect(parseInventoryPrice('R$ 12.990,00')).toBe(12990);
    expect(parseInventoryPrice('')).toBeNull();
  });

  it('formats photo counts with pt-BR singular and plural forms', () => {
    expect(formatInventoryPhotoCount(0)).toBe('0 fotos');
    expect(formatInventoryPhotoCount(1)).toBe('1 foto');
    expect(formatInventoryPhotoCount(3)).toBe('3 fotos');
  });

  it('validates inventory photo upload type and size', () => {
    expect(
      validateInventoryPhotoFiles([
        { type: 'image/jpeg', size: 10 * 1024 * 1024 },
        { type: 'image/png', size: 128 },
      ]),
    ).toBeNull();
    expect(
      validateInventoryPhotoFiles([{ type: 'image/webp', size: 128 }]),
    ).toBe(ptBR.inventory.media.photoTypeRequired);
    expect(
      validateInventoryPhotoFiles([
        { type: 'image/png', size: 10 * 1024 * 1024 + 1 },
      ]),
    ).toBe(ptBR.inventory.media.imageTooLarge);
  });

  it('labels stock movement reasons in pt-BR', () => {
    expect(movementReasonLabel('initial')).toBe('Inicial');
    expect(movementReasonLabel('manual')).toBe('Ajuste manual');
    expect(movementReasonLabel('sale')).toBe('Venda');
    expect(movementReasonLabel('sale_reverted')).toBe('Venda revertida');
  });
});
