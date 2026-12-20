import type { Tables } from '@zenthor/db';
import { describe, expect, it } from 'vitest';
import {
  toAgentConfig,
  toInventoryItems,
  toSellerFirstNames,
  type AgentConfigRows,
} from '../src/config-snapshot.js';
import { makeConfig } from './fixtures.js';

function makeRule(
  overrides: Partial<Tables<'ai_rules'>> = {},
): Tables<'ai_rules'> {
  return {
    id: 'rule-1',
    kind: 'never',
    text: 'Não fale em financiamento.',
    enabled: true,
    position: 1,
    system_key: null,
    created_at: '2026-12-14T12:00:00.000Z',
    updated_at: '2026-12-14T12:00:00.000Z',
    ...overrides,
  };
}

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
      rules: [makeRule({ system_key: 'stock_only' })],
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
    };

    const config = toAgentConfig(rows, new Date('2026-12-15T02:00:00.000Z'));

    expect(config.rules).toEqual([
      {
        kind: 'never',
        text: 'Não fale em financiamento.',
        enabled: true,
        systemKey: 'stock_only',
      },
    ]);
    expect(config.faqs).toEqual([
      { question: 'Tem garantia?', answer: 'Sim.', enabled: true },
    ]);
    expect(config.store).toEqual({
      name: 'Zenthor EV',
      address: 'Rua 1',
      mapLink: 'https://maps.example.test',
      phone: null,
    });
    expect(config.openingHours).toEqual(rows.openingHours);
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
      specs: '500 W · 40 km',
      colors: [
        { variantId: 'variant-blue', color: 'Azul', quantity: 0 },
        { variantId: 'variant-red', color: 'Vermelha', quantity: 2 },
      ],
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
