import { parseBRL } from '@zenthor/core';
import { z } from 'zod';
import { ptBR } from '@/lib/i18n/pt-BR';

const validation = ptBR.inventory.validation;
export const PRODUCT_SPEC_FIELDS_MARKER = 'spec_fields';
const objectInput = z.custom<Record<string, unknown>>(
  (value): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value),
  { message: validation.invalidForm },
);
const textInput = (message: string) =>
  z.custom<string>((value): value is string => typeof value === 'string', {
    message,
  });
const requiredText = (message: string) =>
  textInput(message)
    .transform((value) => value.trim())
    .pipe(z.string().min(1, { message }));
const optionalText = (message: string) =>
  textInput(message)
    .optional()
    .transform((value) => value?.trim() || null);
const optionalIpRating = textInput(validation.invalidIpRating)
  .optional()
  .transform((value) => value?.trim() || null)
  .pipe(
    z.union([
      z.null(),
      z.string().max(20, { message: validation.invalidIpRating }),
    ]),
  );
const optionalInteger = (min: number, max: number, message: string) =>
  textInput(message)
    .optional()
    .transform((value) => value?.trim() ?? '')
    .refine((value) => value === '' || /^\d+$/.test(value), { message })
    .transform((value) => (value === '' ? null : Number(value)))
    .pipe(
      z.union([
        z.null(),
        z.number().int({ message }).min(min, { message }).max(max, { message }),
      ]),
    );
const optionalDecimal = (message: string) =>
  textInput(message)
    .optional()
    .transform((value) => value?.trim() ?? '')
    .refine((value) => value === '' || /^\d+(?:[.,]\d)?$/.test(value), {
      message,
    })
    .transform((value) =>
      value === '' ? null : Number(value.replace(',', '.')),
    )
    .pipe(
      z.union([
        z.null(),
        z.number().positive({ message }).max(99999.9, { message }),
      ]),
    );
const optionalPrice = textInput(validation.invalidPrice)
  .optional()
  .transform((value) => value?.trim() ?? '')
  .refine((value) => value === '' || parseBRL(value) !== null, {
    message: validation.invalidPrice,
  })
  .transform((value) => (value === '' ? null : parseBRL(value)))
  .pipe(
    z.union([
      z.null(),
      z.number().min(0, { message: validation.invalidPrice }),
    ]),
  );
const optionalChargeCost = textInput(validation.invalidChargeCost)
  .optional()
  .transform((value) => value?.trim() ?? '')
  .refine((value) => value === '' || /^\d+(?:[.,]\d{1,2})?$/.test(value), {
    message: validation.invalidChargeCost,
  })
  .transform((value) =>
    value === '' ? null : Number(value.replace(',', '.')),
  )
  .pipe(
    z.union([
      z.null(),
      z
        .number()
        .min(0, { message: validation.invalidChargeCost })
        .max(999999.99, { message: validation.invalidChargeCost }),
    ]),
  );
const optionalCheckbox = z
  .custom<string | boolean | undefined>(
    (value): value is string | boolean | undefined =>
      value === undefined ||
      typeof value === 'boolean' ||
      value === '' ||
      value === 'true' ||
      value === 'false' ||
      value === 'on',
    { message: validation.invalidBoolean },
  )
  .optional()
  .transform((value) => value === true || value === 'true' || value === 'on');
const optionalNullableBoolean = z
  .custom<string | boolean | undefined>(
    (value): value is string | boolean | undefined =>
      value === undefined ||
      typeof value === 'boolean' ||
      value === '' ||
      value === 'none' ||
      value === 'true' ||
      value === 'false' ||
      value === 'on',
    { message: validation.invalidBoolean },
  )
  .optional()
  .transform((value) => {
    if (value === true || value === 'true' || value === 'on') {
      return true;
    }
    if (value === false || value === 'false') {
      return false;
    }
    return null;
  });
const includedItems = textInput(validation.invalidText)
  .optional()
  .transform((value) =>
    (value ?? '')
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean),
  );
const videoUrl = optionalText(validation.invalidText).refine(
  (value) => {
    if (value === null) {
      return true;
    }

    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  },
  { message: validation.invalidVideoUrl },
);
const colorHex = optionalText(validation.invalidText).refine(
  (value) => value === null || /^#[0-9a-fA-F]{6}$/.test(value),
  { message: validation.invalidColorHex },
);

const productFieldsSchema = z.object({
  brand: requiredText(validation.brandRequired),
  model: requiredText(validation.modelRequired),
  version: optionalText(validation.invalidText),
  year: optionalInteger(2000, 2100, validation.invalidYear),
  power_w: optionalInteger(1, 2147483647, validation.invalidPositiveInteger),
  top_speed_kmh: optionalInteger(
    1,
    2147483647,
    validation.invalidPositiveInteger,
  ),
  range_km: optionalInteger(1, 2147483647, validation.invalidPositiveInteger),
  charge_cost_brl: optionalChargeCost,
  max_load_kg: optionalInteger(
    1,
    2147483647,
    validation.invalidPositiveInteger,
  ),
  ip_rating: optionalIpRating,
  battery_voltage_v: optionalDecimal(validation.invalidPositiveNumber),
  battery_capacity_ah: optionalDecimal(validation.invalidPositiveNumber),
  battery_type: optionalText(validation.invalidText),
  battery_removable: optionalNullableBoolean,
  has_bluetooth: optionalNullableBoolean,
  accepts_financing: optionalCheckbox,
  charge_time: optionalText(validation.invalidText),
  wheel_size: optionalText(validation.invalidText),
  brakes: optionalText(validation.invalidText),
  suspension: optionalText(validation.invalidText),
  dashboard: optionalText(validation.invalidText),
  included_items: includedItems,
  features: includedItems,
  description: optionalText(validation.invalidText),
  video_url: videoUrl,
  price: optionalPrice,
  default_payment_condition: optionalText(validation.invalidText),
  active: optionalCheckbox,
});

export const productSchema = objectInput.pipe(productFieldsSchema);
export const productUpdateSchema = objectInput.pipe(
  productFieldsSchema.omit({ price: true }),
);

export const productPriceSchema = objectInput.pipe(
  z.object({ price: optionalPrice }),
);

const requiredQuantity = textInput(validation.invalidQuantity)
  .transform((value) => value.trim())
  .refine((value) => /^\d+$/.test(value), {
    message: validation.invalidQuantity,
  })
  .transform(Number)
  .pipe(
    z
      .number()
      .int({ message: validation.invalidQuantity })
      .min(0, { message: validation.invalidQuantity })
      .max(2147483647, { message: validation.invalidQuantity }),
  );

export const loadedQuantitySchema = textInput(validation.invalidQuantity)
  .transform((value) =>
    /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN,
  )
  .refine((value) => Number.isSafeInteger(value), {
    message: validation.invalidQuantity,
  })
  .pipe(
    z
      .number()
      .int({ message: validation.invalidQuantity })
      .min(0, { message: validation.invalidQuantity })
      .max(2147483647, { message: validation.invalidQuantity }),
  );

export const variantSchema = objectInput.pipe(
  z.object({
    color: requiredText(validation.colorRequired),
    color_hex: colorHex,
    quantity: requiredQuantity,
  }),
);

export const reorderMediaSchema = objectInput.pipe(
  z
    .object({
      productId: z.string().uuid(validation.invalidId),
      variantId: z.string().uuid(validation.invalidId).nullable(),
      mediaIds: z.array(z.string().uuid(validation.invalidId)).min(1).max(100),
    })
    .superRefine((value, context) => {
      if (new Set(value.mediaIds).size !== value.mediaIds.length) {
        context.addIssue({
          code: 'custom',
          message: validation.invalidMediaOrder,
          path: ['mediaIds'],
        });
      }
    }),
);

export const inventoryRecordIdSchema = z.custom<string>(
  (value): value is string =>
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    ),
  { message: validation.invalidId },
);

export type ProductInput = z.infer<typeof productSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;
export type VariantInput = z.infer<typeof variantSchema>;
