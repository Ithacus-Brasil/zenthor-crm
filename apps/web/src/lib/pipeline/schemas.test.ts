import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createWonSaleSchema,
  lostContactSchema,
  wonSaleSchema,
} from './schemas';

const uuid = '550e8400-e29b-41d4-a716-446655440000';

const validWon = {
  product_id: uuid,
  variant_id: uuid,
  value: 'R$ 1.234,56',
  down_payment: '',
  payment_method: 'pix',
  installments: '',
  sale_date: '2026-06-10',
  delivery_type: '',
  delivery_date: '',
  note: '',
};

const validLost = {
  reason_id: uuid,
  comment: '',
  expected_price: '',
  where: '',
  variant_id: '',
  back_in_stock_alert: 'true',
  recovery_date: '',
};

const paymentMethods = [
  {
    key: 'credit_card',
    label: 'Cartão de crédito',
    requires_down_payment: false,
    allows_installments: true,
  },
  {
    key: 'pix',
    label: 'Pix',
    requires_down_payment: false,
    allows_installments: false,
  },
  {
    key: 'cash',
    label: 'Dinheiro',
    requires_down_payment: false,
    allows_installments: false,
  },
  {
    key: 'down_payment_card',
    label: 'Entrada + cartão',
    requires_down_payment: true,
    allows_installments: true,
  },
];

afterEach(() => {
  vi.useRealTimers();
});

describe('wonSaleSchema', () => {
  it('parses Brazilian currency and valid sale details', () => {
    const result = wonSaleSchema.safeParse(validWon);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.value).toBe(1234.56);
      expect(result.data.down_payment).toBeNull();
      expect(result.data.delivery_type).toBeNull();
    }
  });

  it('requires a positive value and a payment method', () => {
    expect(wonSaleSchema.safeParse({ ...validWon, value: '0' }).success).toBe(
      false,
    );
    expect(
      wonSaleSchema.safeParse({ ...validWon, payment_method: '' }).success,
    ).toBe(false);
    expect(
      wonSaleSchema.safeParse({
        ...validWon,
        payment_method: 'custom_bank_transfer',
      }).success,
    ).toBe(true);
    expect(
      wonSaleSchema.safeParse({
        ...validWon,
        payment_method: 'x'.repeat(41),
      }).success,
    ).toBe(false);
  });

  it('requires a positive entry for entry plus card', () => {
    expect(
      createWonSaleSchema(paymentMethods).safeParse({
        ...validWon,
        payment_method: 'down_payment_card',
      }).success,
    ).toBe(false);
    expect(
      createWonSaleSchema(paymentMethods).safeParse({
        ...validWon,
        payment_method: 'down_payment_card',
        down_payment: 'R$ 100,00',
        installments: '1',
      }).success,
    ).toBe(true);
    expect(
      createWonSaleSchema(paymentMethods).safeParse({
        ...validWon,
        down_payment: 'R$ 2.000,00',
      }).success,
    ).toBe(false);
  });

  it('limits installments to card payment and 1–24', () => {
    expect(
      createWonSaleSchema(paymentMethods).safeParse({
        ...validWon,
        payment_method: 'cash',
        installments: '2',
      }).success,
    ).toBe(false);
    expect(
      createWonSaleSchema(paymentMethods).safeParse({
        ...validWon,
        payment_method: 'credit_card',
        installments: '24',
      }).success,
    ).toBe(true);
    expect(
      createWonSaleSchema(paymentMethods).safeParse({
        ...validWon,
        payment_method: 'credit_card',
        installments: '',
      }).success,
    ).toBe(false);
    expect(
      createWonSaleSchema(paymentMethods).safeParse({
        ...validWon,
        payment_method: 'credit_card',
        installments: '25',
      }).success,
    ).toBe(false);
  });

  it('uses custom payment method flags for entry and installments', () => {
    const customMethods = [
      {
        key: 'bank_transfer',
        label: 'Transferência personalizada',
        requires_down_payment: true,
        allows_installments: false,
      },
      {
        key: 'custom_card',
        label: 'Cartão personalizado',
        requires_down_payment: false,
        allows_installments: true,
      },
    ];
    const schema = createWonSaleSchema(customMethods);

    expect(
      schema.safeParse({
        ...validWon,
        payment_method: 'bank_transfer',
        down_payment: 'R$ 100,00',
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        ...validWon,
        payment_method: 'bank_transfer',
        installments: '2',
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        ...validWon,
        payment_method: 'custom_card',
        installments: '3',
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        ...validWon,
        payment_method: 'unknown',
      }).success,
    ).toBe(false);
  });

  it('rejects future sale dates and deliveries before the sale', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-10T15:00:00.000Z'));

    expect(
      wonSaleSchema.safeParse({ ...validWon, sale_date: '2026-06-11' }).success,
    ).toBe(false);
    expect(
      wonSaleSchema.safeParse({
        ...validWon,
        sale_date: '2026-06-10',
        delivery_date: '2026-06-09',
      }).success,
    ).toBe(false);
    expect(
      wonSaleSchema.safeParse({
        ...validWon,
        sale_date: '2026-02-30',
      }).success,
    ).toBe(false);
  });
});

describe('lostContactSchema', () => {
  it('accepts optional reason fields and recovery dates', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-10T15:00:00.000Z'));

    expect(
      lostContactSchema.safeParse({
        ...validLost,
        expected_price: 'R$ 999,00',
        where: 'Outra loja',
        recovery_date: '2026-07-01',
      }).success,
    ).toBe(true);
  });

  it('enforces comment, place, currency, and date constraints', () => {
    expect(
      lostContactSchema.safeParse({
        ...validLost,
        comment: 'x'.repeat(1001),
      }).success,
    ).toBe(false);
    expect(
      lostContactSchema.safeParse({
        ...validLost,
        where: 'x'.repeat(201),
      }).success,
    ).toBe(false);
    expect(
      lostContactSchema.safeParse({
        ...validLost,
        expected_price: '-10',
      }).success,
    ).toBe(false);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-10T15:00:00.000Z'));
    expect(
      lostContactSchema.safeParse({
        ...validLost,
        recovery_date: '2026-06-09',
      }).success,
    ).toBe(false);
  });
});
