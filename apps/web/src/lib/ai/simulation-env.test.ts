import { describe, expect, it } from 'vitest';
import { photoCountKey } from '@zenthor/ai';
import { createSimulationEnvironment } from './simulation-env';
import {
  makeAgentConfig,
  makeContact,
  makeInventory,
  PRODUCT_ID,
  TEST_NOW,
  VARIANT_RED_ID,
} from './tests/fixtures';

function environment(
  overrides: Partial<Parameters<typeof createSimulationEnvironment>[0]> = {},
) {
  return createSimulationEnvironment({
    inventory: makeInventory(),
    photoCounts: new Map(),
    contact: makeContact(),
    config: makeAgentConfig(),
    products: makeInventory(),
    now: TEST_NOW,
    ...overrides,
  });
}

describe('createSimulationEnvironment', () => {
  it('sends up to the requested photos for a selected variant', async () => {
    const simulation = environment({
      photoCounts: new Map([[photoCountKey(PRODUCT_ID, VARIANT_RED_ID), 4]]),
    });
    await expect(simulation.getInventory()).resolves.toMatchObject([
      { brand: 'Zenthor', label: 'Zenthor ZTX' },
    ]);

    await expect(
      simulation.sendProductPhotos({
        productId: PRODUCT_ID,
        variantId: VARIANT_RED_ID,
        max: 2,
        caption: 'Legenda da foto',
      }),
    ).resolves.toEqual({ sent: 2 });
    expect(simulation.events).toEqual([
      {
        kind: 'photos',
        label: 'Zenthor ZTX',
        color: 'Vermelha',
        caption: 'Legenda da foto',
        sent: 2,
      },
    ]);
  });

  it('returns no_photos when the selected variant has no media', async () => {
    const simulation = environment();

    await expect(
      simulation.sendProductPhotos({
        productId: PRODUCT_ID,
        variantId: VARIANT_RED_ID,
        max: 2,
        caption: null,
      }),
    ).resolves.toEqual({ error: 'no_photos' });
    expect(simulation.events).toEqual([]);
  });

  it('counts product-level and variant photos when no variant is selected', async () => {
    const simulation = environment({
      photoCounts: new Map([
        [photoCountKey(PRODUCT_ID, null), 2],
        [photoCountKey(PRODUCT_ID, VARIANT_RED_ID), 3],
        [photoCountKey(PRODUCT_ID, '00000000-0000-4000-8000-000000000004'), 1],
      ]),
    });

    await expect(
      simulation.sendProductPhotos({
        productId: PRODUCT_ID,
        variantId: null,
        max: 5,
        caption: null,
      }),
    ).resolves.toEqual({ sent: 5 });
    expect(simulation.events).toEqual([
      {
        kind: 'photos',
        label: 'Zenthor ZTX',
        color: null,
        caption: null,
        sent: 5,
      },
    ]);
  });

  it('records a successful lineup event', async () => {
    const simulation = environment();
    simulation.recordLineup(2);
    expect(simulation.events).toEqual([{ kind: 'lineup', sent: 2 }]);
  });

  it('updates only changed contact slots and rejects unknown products', async () => {
    const initialContact = makeContact({ name: 'Ana' });
    const simulation = environment({ contact: initialContact });

    await expect(
      simulation.updateContact({
        modelInterestProductId: '00000000-0000-4000-8000-000000000099',
      }),
    ).resolves.toEqual({ error: 'unknown_product' });
    expect(simulation.getContact()).toEqual(initialContact);

    await expect(
      simulation.updateContact({
        name: 'Ana',
        city: 'Anápolis',
        modelInterestProductId: PRODUCT_ID,
        inGoiania: true,
        purchaseType: 'resale',
        paymentInterest: ['pix', 'credit_card'],
        colorInterest: 'Azul petróleo',
        usage: 'work',
        dailyDistanceKm: 24,
      }),
    ).resolves.toEqual({
      status: 'lead',
      name: 'Ana',
      city: 'Anápolis',
      modelInterest: { productId: PRODUCT_ID, label: 'Zenthor ZTX' },
      inGoiania: true,
      purchaseType: 'resale',
      paymentInterest: ['pix', 'credit_card'],
      colorInterest: 'Azul petróleo',
      usage: 'work',
      dailyDistanceKm: 24,
    });
    await simulation.updateContact({
      name: 'Ana',
      city: 'Anápolis',
      modelInterestProductId: PRODUCT_ID,
    });
    expect(simulation.events).toEqual([
      { kind: 'contact', field: 'city', value: 'Anápolis' },
      { kind: 'contact', field: 'modelInterest', value: 'Zenthor ZTX' },
      { kind: 'contact', field: 'inGoiania', value: true },
      { kind: 'contact', field: 'purchaseType', value: 'resale' },
      {
        kind: 'contact',
        field: 'paymentInterest',
        value: ['pix', 'credit_card'],
      },
      { kind: 'contact', field: 'colorInterest', value: 'Azul petróleo' },
      { kind: 'contact', field: 'usage', value: 'work' },
      { kind: 'contact', field: 'dailyDistanceKm', value: 24 },
    ]);
  });

  it('rejects past and out-of-hours visits and records a valid visit', async () => {
    const simulation = environment();
    await expect(
      simulation.scheduleVisit({
        startsAt: '2026-12-14T08:00:00-03:00',
        productId: null,
      }),
    ).resolves.toEqual({ error: 'in_past' });
    await expect(
      simulation.scheduleVisit({
        startsAt: '2026-12-14T18:30:00-03:00',
        productId: null,
      }),
    ).resolves.toEqual({ error: 'outside_opening_hours' });
    await expect(
      simulation.scheduleVisit({
        startsAt: '2026-12-14T10:00:00-03:00',
        productId: null,
      }),
    ).resolves.toEqual({
      visitId: 'simulado',
      startsAt: '2026-12-14T10:00:00-03:00',
    });
    expect(simulation.events).toEqual([
      {
        kind: 'visit',
        startsAt: '2026-12-14T10:00:00-03:00',
      },
    ]);
  });

  it('rejects a visit on a configured holiday', async () => {
    const simulation = environment({
      config: {
        ...makeAgentConfig(),
        upcomingHolidays: [{ date: '2026-12-14', label: 'Feriado' }],
      },
    });
    await expect(
      simulation.scheduleVisit({
        startsAt: '2026-12-14T10:00:00-03:00',
        productId: null,
      }),
    ).resolves.toEqual({ error: 'outside_opening_hours' });
  });
});
