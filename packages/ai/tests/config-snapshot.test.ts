import type { Tables } from '@zenthor/db';
import { describe, expect, it } from 'vitest';
import {
  toAgentConfig,
  toCatalogStatus,
  toInventoryItems,
  toSellerFirstNames,
  type AgentConfigRows,
} from '../src/config-snapshot.js';
import { makeConfig } from './fixtures.js';

function makeProduct(
  overrides: Partial<Tables<'products'>> = {},
): Tables<'products'> {
  return {
    id: 'product-1',
    brand: 'Zenthor',
    model: 'ZTX',
    version: null,
    year: null,
    power_w: null,
    top_speed_kmh: null,
    range_km: null,
    max_load_kg: null,
    ip_rating: null,
    has_bluetooth: null,
    accepts_financing: false,
    features: [],
    battery_voltage_v: null,
    battery_capacity_ah: null,
    battery_type: null,
    battery_removable: null,
    wheel_size: null,
    brakes: null,
    dashboard: null,
    included_items: [],
    description: null,
    video_url: null,
    price: null,
    charge_cost_brl: null,
    default_payment_condition: null,
    active: true,
    position: 0,
    created_at: '2026-12-14T12:00:00.000Z',
    updated_at: '2026-12-14T12:00:00.000Z',
    charge_time: null,
    suspension: null,
    ...overrides,
  };
}

function makeVariant(
  overrides: Partial<Tables<'product_variants'>> = {},
): Tables<'product_variants'> {
  return {
    id: 'variant-1',
    product_id: 'product-1',
    color: 'Vermelha',
    color_hex: null,
    quantity: 2,
    created_at: '2026-12-14T12:00:00.000Z',
    updated_at: '2026-12-14T12:00:00.000Z',
    ...overrides,
  };
}

describe('toAgentConfig', () => {
  it('maps generated rows and keeps holidays from today through 60 days in São Paulo', () => {
    const rows: AgentConfigRows = {
      settings: makeConfig().settings,
      paymentMethods: makeConfig().paymentMethods,
      faqs: [
        {
          id: 'faq-1',
          question: 'Tem garantia?',
          answer: 'Sim.',
          enabled: true,
          position: 1,
          created_at: '2026-12-14T12:00:00.000Z',
          updated_at: '2026-12-14T12:00:00.000Z',
        },
      ],
      store: {
        id: 1,
        store_name: 'Zenthor EV',
        legal_name: null,
        address: 'Rua 1',
        map_link: 'https://maps.example.test',
        phone: null,
        timezone: 'America/Sao_Paulo',
        updated_at: '2026-12-14T12:00:00.000Z',
        updated_by: null,
      },
      openingHours: [
        {
          weekday: 1,
          opens_at: '09:00:00',
          closes_at: '18:00:00',
          closed: false,
          updated_at: '2026-12-14T12:00:00.000Z',
        },
      ],
      holidays: [
        {
          id: 'holiday-before',
          date: '2026-12-13',
          label: 'Antes',
          created_at: '2026-12-14T12:00:00.000Z',
        },
        {
          id: 'holiday-today',
          date: '2026-12-14',
          label: 'Hoje',
          created_at: '2026-12-14T12:00:00.000Z',
        },
        {
          id: 'holiday-last-day',
          date: '2027-02-12',
          label: 'Último dia',
          created_at: '2026-12-14T12:00:00.000Z',
        },
        {
          id: 'holiday-after',
          date: '2027-02-13',
          label: 'Depois',
          created_at: '2026-12-14T12:00:00.000Z',
        },
      ],
      sellerNotes: [
        {
          product_id: 'product-1',
          notes: 'Autonomia ampliada',
        },
      ],
    };

    const config = toAgentConfig(rows, new Date('2026-12-15T02:00:00.000Z'));

    expect(config.faqs).toEqual([
      { question: 'Tem garantia?', answer: 'Sim.', enabled: true },
    ]);
    expect(config.store).toEqual({
      name: 'Zenthor EV',
      address: 'Rua 1',
      mapLink: 'https://maps.example.test',
      phone: null,
    });
    expect(config.paymentMethods).toEqual(makeConfig().paymentMethods);
    expect(config.settings.store_offering).toBe('motos elétricas');
    expect(config.openingHours).toEqual(rows.openingHours);
    expect(config.sellerNotes).toEqual([
      { productId: 'product-1', notes: 'Autonomia ampliada' },
    ]);
    expect(config.upcomingHolidays).toEqual([
      { date: '2026-12-14', label: 'Hoje' },
      { date: '2027-02-12', label: 'Último dia' },
    ]);
  });
});

describe('toInventoryItems', () => {
  it('filters inactive products and orders active inventory by position and label', () => {
    const inventory = toInventoryItems(
      [
        makeProduct({
          id: 'product-z',
          brand: 'Zenthor',
          model: 'ZTX',
          position: 1,
          price: 12500,
          power_w: 500,
          range_km: 40,
        }),
        makeProduct({
          id: 'product-b',
          brand: 'A',
          model: 'A',
          version: 'Plus',
          position: 0,
        }),
        makeProduct({
          id: 'product-a',
          brand: 'A',
          model: 'A',
          version: 'Eco',
          position: 0,
        }),
        makeProduct({
          id: 'product-inactive',
          active: false,
          position: 0,
        }),
      ],
      [
        makeVariant({
          id: 'variant-red',
          product_id: 'product-z',
          color: 'Vermelha',
        }),
        makeVariant({
          id: 'variant-blue',
          product_id: 'product-z',
          color: 'Azul',
          quantity: 0,
        }),
        makeVariant({
          id: 'variant-other',
          product_id: 'product-b',
          color: 'Preta',
        }),
      ],
    );

    expect(inventory.map(({ productId, label }) => [productId, label])).toEqual(
      [
        ['product-a', 'A A Eco'],
        ['product-b', 'A A Plus'],
        ['product-z', 'Zenthor ZTX'],
      ],
    );
    expect(inventory[2]).toMatchObject({
      brand: 'Zenthor',
      price: 12500,
      acceptsFinancing: false,
      specs: 'autonomia ~40 km · 500 W',
      colors: [
        { variantId: 'variant-blue', color: 'Azul', quantity: 0 },
        { variantId: 'variant-red', color: 'Vermelha', quantity: 2 },
      ],
    });
  });

  it('formats the structured specifications and financing flag', () => {
    const [product] = toInventoryItems(
      [
        makeProduct({
          battery_voltage_v: 72,
          battery_capacity_ah: 40,
          battery_type: 'Lítio',
          range_km: 80,
          charge_cost_brl: 2,
          max_load_kg: 200,
          ip_rating: 'IP67',
          charge_time: 'Cerca de 6 h',
          has_bluetooth: true,
          wheel_size: '12" liga leve',
          dashboard: 'LED',
          power_w: 1500,
          top_speed_kmh: 60,
          features: ['Alarme', 'Marcha à ré'],
          accepts_financing: true,
        }),
      ],
      [],
    );

    expect(product).toMatchObject({
      acceptsFinancing: true,
      rangeKm: 80,
      chargeCostBrl: 2,
      maxLoadKg: 200,
      ipRating: 'IP67',
      specs:
        '72V 40Ah Lítio · autonomia ~80 km · carga máx. 200 kg · IP67 · recarga Cerca de 6 h · Bluetooth: sim · 12" liga leve · LED · 1500 W · 60 km/h · itens: Alarme, Marcha à ré',
    });
  });

  it('omits null and empty specification fields', () => {
    const [product] = toInventoryItems(
      [
        makeProduct({
          battery_voltage_v: 72.5,
          battery_capacity_ah: null,
          battery_type: ' ',
          range_km: null,
          max_load_kg: null,
          ip_rating: '  ',
          charge_time: '',
          has_bluetooth: null,
          wheel_size: null,
          dashboard: 'LED',
          power_w: null,
          top_speed_kmh: null,
          features: [' ', 'Alarme'],
        }),
      ],
      [],
    );

    expect(product).toMatchObject({
      rangeKm: null,
      maxLoadKg: null,
      ipRating: null,
      specs: '72.5V · LED · itens: Alarme',
    });
  });
});

describe('toCatalogStatus', () => {
  it('separates active out-of-stock products from discontinued labels', () => {
    expect(
      toCatalogStatus(
        [
          makeProduct({
            id: 'in-stock',
            model: 'Em estoque',
            position: 0,
          }),
          makeProduct({
            id: 'out-of-stock',
            model: 'Sem estoque',
            accepts_financing: true,
            range_km: 40,
            position: 1,
          }),
          makeProduct({
            id: 'discontinued',
            model: 'Descontinuado',
            active: false,
            position: 2,
          }),
        ],
        [
          makeVariant({
            id: 'variant-stock',
            product_id: 'in-stock',
            quantity: 3,
          }),
          makeVariant({
            id: 'variant-empty',
            product_id: 'out-of-stock',
            quantity: 0,
          }),
        ],
      ),
    ).toEqual({
      outOfStock: [
        {
          productId: 'out-of-stock',
          label: 'Zenthor Sem estoque',
          specs: 'autonomia ~40 km',
          acceptsFinancing: true,
        },
      ],
      discontinued: [{ label: 'Zenthor Descontinuado' }],
    });
  });
});

describe('toSellerFirstNames', () => {
  it('uses first words of at least three characters and deduplicates names', () => {
    expect(
      toSellerFirstNames([
        'Ana Silva',
        'ANA Pereira',
        'João Souza',
        'Érica Ramos',
        'Erica Costa',
        'Li Wang',
        '  Marina Costa  ',
      ]),
    ).toEqual(['Ana', 'João', 'Érica', 'Marina']);
  });
});
