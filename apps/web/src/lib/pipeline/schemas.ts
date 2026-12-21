import { parseBRL } from '@zenthor/core';
import { z } from 'zod';
import { saoPauloToday } from './board';
import type { PipelinePaymentMethod } from './payment-methods';

const invalidValue = 'Informe um valor válido.';
const invalidDate = 'Informe uma data válida.';

const uuidField = z.string().uuid('Selecione uma opção válida.');
const requiredCurrency = z
  .string()
  .trim()
  .refine((value) => parseBRL(value) !== null, invalidValue)
  .transform((value) => parseBRL(value) ?? 0);
const optionalCurrency = z
  .string()
  .trim()
  .refine((value) => value === '' || parseBRL(value) !== null, invalidValue)
  .transform((value) => (value === '' ? null : parseBRL(value)));
const optionalDate = z
  .string()
  .trim()
  .refine(
    (value) =>
      value === '' ||
      (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) &&
        new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) ===
          value),
    invalidDate,
  )
  .transform((value) => (value === '' ? null : value));
const optionalInstallments = z
  .string()
  .trim()
  .refine((value) => value === '' || /^\d{1,2}$/.test(value), invalidValue)
  .transform((value) => (value === '' ? null : Number(value)));
const paymentMethodKey = z
  .string()
  .min(1, 'Selecione a forma de pagamento.')
  .max(40, 'Selecione uma forma de pagamento válida.');

export const wonSaleSchema = z
  .object({
    product_id: uuidField,
    variant_id: uuidField,
    value: requiredCurrency,
    down_payment: optionalCurrency,
    payment_method: paymentMethodKey,
    installments: optionalInstallments,
    sale_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, invalidDate)
      .refine(
        (value) =>
          !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) &&
          new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) ===
            value,
        invalidDate,
      ),
    delivery_type: z
      .enum(['', 'store_pickup', 'home_delivery'])
      .transform((value) => (value === '' ? null : value)),
    delivery_date: optionalDate,
    note: z
      .string()
      .trim()
      .max(1000, 'A observação deve ter até 1.000 caracteres.'),
  })
  .superRefine((value, context) => {
    if (value.value <= 0) {
      context.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'O valor total deve ser maior que zero.',
      });
    }
    if (value.down_payment !== null && value.down_payment > value.value) {
      context.addIssue({
        code: 'custom',
        path: ['down_payment'],
        message: 'A entrada não pode ser maior que o valor total.',
      });
    }
    if (
      value.installments !== null &&
      (value.installments < 1 || value.installments > 24)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['installments'],
        message: 'Escolha de 1 a 24 parcelas.',
      });
    }
    if (value.sale_date > saoPauloToday()) {
      context.addIssue({
        code: 'custom',
        path: ['sale_date'],
        message: 'A data da venda não pode ser futura.',
      });
    }
    if (value.delivery_date && value.delivery_date < value.sale_date) {
      context.addIssue({
        code: 'custom',
        path: ['delivery_date'],
        message: 'A entrega não pode acontecer antes da venda.',
      });
    }
  });

export function createWonSaleSchema(
  paymentMethods: readonly PipelinePaymentMethod[],
) {
  return wonSaleSchema.superRefine((value, context) => {
    const method = paymentMethods.find(
      ({ key }) => key === value.payment_method,
    );
    if (!method) {
      context.addIssue({
        code: 'custom',
        path: ['payment_method'],
        message: 'Selecione uma forma de pagamento disponível.',
      });
      return;
    }

    if (
      method.requires_down_payment &&
      (value.down_payment === null || value.down_payment <= 0)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['down_payment'],
        message: `Informe a entrada para ${method.label}.`,
      });
    }
    if (method.allows_installments && value.installments === null) {
      context.addIssue({
        code: 'custom',
        path: ['installments'],
        message: 'Escolha de 1 a 24 parcelas.',
      });
    }
    if (!method.allows_installments && value.installments !== null) {
      context.addIssue({
        code: 'custom',
        path: ['installments'],
        message: 'Parcelas não estão disponíveis para esta forma de pagamento.',
      });
    }
  });
}

export const lostContactSchema = z
  .object({
    reason_id: uuidField,
    comment: z
      .string()
      .trim()
      .max(1000, 'O comentário deve ter até 1.000 caracteres.'),
    expected_price: optionalCurrency,
    where: z.string().trim().max(200, 'O local deve ter até 200 caracteres.'),
    variant_id: z
      .union([z.literal(''), z.string().uuid('Selecione uma cor válida.')])
      .transform((value) => (value === '' ? null : value)),
    back_in_stock_alert: z
      .enum(['', 'on', 'true', 'false'])
      .transform((value) => value === 'on' || value === 'true'),
    recovery_date: optionalDate,
  })
  .superRefine((value, context) => {
    if (value.expected_price !== null && value.expected_price < 0) {
      context.addIssue({
        code: 'custom',
        path: ['expected_price'],
        message: 'O valor esperado não pode ser negativo.',
      });
    }
    if (value.recovery_date && value.recovery_date < saoPauloToday()) {
      context.addIssue({
        code: 'custom',
        path: ['recovery_date'],
        message: 'A data de retomada não pode estar no passado.',
      });
    }
  });

export const moveContactStageSchema = z.object({
  contactId: uuidField,
  stageId: uuidField,
});

export type WonSaleInput = z.output<typeof wonSaleSchema>;
export type LostContactInput = z.output<typeof lostContactSchema>;
