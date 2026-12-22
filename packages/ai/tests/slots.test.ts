import { describe, expect, it } from 'vitest';
import { applySlots } from '../src/slots.js';
import type { ReplySlots } from '../src/config-snapshot.js';
import {
  EMPTY_CONTACT,
  EMPTY_SLOTS,
  PRODUCT,
  makeContact,
} from './fixtures.js';

function slots(overrides: Partial<ReplySlots> = {}): ReplySlots {
  return { ...EMPTY_SLOTS, ...overrides };
}

describe('applySlots', () => {
  it('leaves every value unchanged when the customer did not provide it', () => {
    expect(
      applySlots(EMPTY_SLOTS, {
        contact: EMPTY_CONTACT,
        inventory: [PRODUCT],
        customerTexts: [],
      }),
    ).toEqual({});
  });

  it('rejects a model that the customer did not mention', () => {
    expect(
      applySlots(slots({ model_interest: PRODUCT.label }), {
        contact: EMPTY_CONTACT,
        inventory: [PRODUCT],
        customerTexts: ['Quero conhecer as opções.'],
      }),
    ).toEqual({});
  });

  it('stores a customer-selected model when it is out of stock', () => {
    const outOfStock = {
      ...PRODUCT,
      productId: 'product-ztx',
      label: 'Zenthor ZTX',
      colors: PRODUCT.colors.map((color) => ({ ...color, quantity: 0 })),
    };

    expect(
      applySlots(
        slots({ model_interest: 'Zenthor ZTX' }),
        {
          contact: EMPTY_CONTACT,
          inventory: [outOfStock],
          customerTexts: ['Gostei do ZTX'],
        },
      ),
    ).toEqual({ modelInterestProductId: 'product-ztx' });
  });

  it('unions and deduplicates valid payment interests, dropping invalid values', () => {
    const raw = slots({
      payment_interest: [
        'pix',
        'credit_card',
        'cash',
      ] as unknown as ReplySlots['payment_interest'],
    });

    expect(
      applySlots(raw, {
        contact: makeContact({ paymentInterest: ['pix'] }),
        inventory: [PRODUCT],
        customerTexts: [],
      }),
    ).toEqual({ paymentInterest: ['pix', 'credit_card'] });
  });

  it('rounds daily distance and keeps only values from zero through 1000', () => {
    const context = {
      contact: EMPTY_CONTACT,
      inventory: [PRODUCT],
      customerTexts: [],
    };

    expect(applySlots(slots({ daily_distance_km: 12.6 }), context)).toEqual({
      dailyDistanceKm: 13,
    });
    expect(applySlots(slots({ daily_distance_km: 1001 }), context)).toEqual({});
    expect(applySlots(slots({ daily_distance_km: -1 }), context)).toEqual({});
  });

  it('stores trimmed free-text colors without checking inventory', () => {
    expect(
      applySlots(slots({ color: '  Azul petróleo especial  ' }), {
        contact: EMPTY_CONTACT,
        inventory: [PRODUCT],
        customerTexts: [],
      }),
    ).toEqual({ colorInterest: 'Azul petróleo especial' });
  });

  it('trims and caps contact text fields', () => {
    const result = applySlots(
      slots({
        name: `  ${'N'.repeat(90)}  `,
        city: `  ${'C'.repeat(70)}  `,
        color: `  ${'A'.repeat(70)}  `,
      }),
      {
        contact: EMPTY_CONTACT,
        inventory: [PRODUCT],
        customerTexts: [],
      },
    );

    expect(result).toEqual({
      name: 'N'.repeat(80),
      city: 'C'.repeat(60),
      colorInterest: 'A'.repeat(60),
    });
  });

  it('drops invalid purchase and usage enum values', () => {
    const invalid = slots({
      purchase_type: 'leasing' as ReplySlots['purchase_type'],
      usage: 'commute' as ReplySlots['usage'],
    });

    expect(
      applySlots(invalid, {
        contact: EMPTY_CONTACT,
        inventory: [PRODUCT],
        customerTexts: [],
      }),
    ).toEqual({});
  });

  it('omits values equal to the current contact snapshot', () => {
    const contact = makeContact({
      name: 'Ana',
      city: 'Goiânia',
      inGoiania: true,
      purchaseType: 'own_use',
      paymentInterest: ['pix'],
      colorInterest: 'Azul',
      usage: 'work',
      dailyDistanceKm: 20,
      modelInterest: {
        productId: PRODUCT.productId,
        label: PRODUCT.label,
      },
    });

    expect(
      applySlots(
        slots({
          name: ' Ana ',
          city: 'Goiânia',
          model_interest: PRODUCT.label,
          color: 'Azul',
          in_goiania: true,
          purchase_type: 'own_use',
          payment_interest: ['pix'],
          usage: 'work',
          daily_distance_km: 20,
        }),
        {
          contact,
          inventory: [PRODUCT],
          customerTexts: ['Quero a ZTX Pro.'],
        },
      ),
    ).toEqual({});
  });

  it('does not produce updates when all extracted slots are unchanged', () => {
    expect(
      applySlots(EMPTY_SLOTS, {
        contact: EMPTY_CONTACT,
        inventory: [PRODUCT],
        customerTexts: ['Quero a ZTX Pro.'],
      }),
    ).toEqual({});
  });
});
