import { normalizePhoneBR } from '@zenthor/core';
import { z } from 'zod';
import { ptBR } from '@/lib/i18n/pt-BR';

const validation = ptBR.contacts.validation;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sourceTypes = ['seeds', 'nets', 'spears'] as const;

const optionalText = (maxLength: number, message: string) =>
  z
    .string()
    .optional()
    .transform((value) => value?.trim() || null)
    .refine((value) => value === null || value.length <= maxLength, {
      message,
    });

const nullableUuid = z
  .union([
    z.literal(''),
    z.literal('none'),
    z.string().regex(uuidPattern, { message: validation.invalidId }),
  ])
  .optional()
  .transform((value) => (value && value !== 'none' ? value : null));

const nullableSourceType = z
  .union([z.literal(''), z.literal('none'), z.enum(sourceTypes)])
  .optional()
  .transform((value) => (value && value !== 'none' ? value : null));

const normalizedPhone = z
  .string()
  .optional()
  .transform((value) => value?.trim() ?? '')
  .transform((value, context) => {
    if (!value) return null;

    const phone = normalizePhoneBR(value);

    if (!phone) {
      context.addIssue({
        code: 'custom',
        message: validation.invalidPhone,
      });
      return z.NEVER;
    }

    return phone;
  });

const assigneeId = z
  .string()
  .optional()
  .transform((value) => value?.trim() || 'none')
  .refine((value) => value === 'none' || uuidPattern.test(value), {
    message: validation.invalidAssignee,
  });

const contactFields = {
  name: optionalText(160, validation.nameTooLong),
  phone: normalizedPhone,
  city: optionalText(120, validation.cityTooLong),
  model_interest_id: nullableUuid,
  source_type: nullableSourceType,
  source_detail_id: nullableUuid,
  notes: optionalText(4000, validation.notesTooLong),
  opt_out: z.boolean().optional().default(false),
};

function validateSourceDetail(
  value: { source_type: string | null; source_detail_id: string | null },
  context: z.RefinementCtx,
) {
  if (value.source_detail_id && !value.source_type) {
    context.addIssue({
      code: 'custom',
      path: ['source_detail_id'],
      message: validation.sourceDetailRequiresType,
    });
  }
}

function validateNameOrPhone(
  value: { name: string | null; phone: string | null },
  context: z.RefinementCtx,
) {
  if (value.name || value.phone) return;

  for (const field of ['name', 'phone'] as const) {
    context.addIssue({
      code: 'custom',
      path: [field],
      message: validation.nameOrPhoneRequired,
    });
  }
}

const contactFieldsSchema = z.object(contactFields);

export const contactEditSchema = contactFieldsSchema
  .superRefine(validateSourceDetail)
  .superRefine(validateNameOrPhone);

export const contactOriginalSchema = z
  .object({
    name: z.string().nullable(),
    phone_e164: z
      .string()
      .regex(/^\+[1-9]\d{7,14}$/)
      .nullable(),
    city: z.string().nullable(),
    model_interest_id: z
      .string()
      .regex(uuidPattern, { message: validation.invalidId })
      .nullable(),
    source_type: z.enum(sourceTypes).nullable(),
    source_detail_id: z
      .string()
      .regex(uuidPattern, { message: validation.invalidId })
      .nullable(),
    notes: z.string().nullable(),
    opt_out: z.boolean(),
  })
  .strict();

export const createContactSchema = z
  .object({
    ...contactFields,
    stage_id: nullableUuid,
    assignee_id: assigneeId,
    tags: z
      .array(z.string().regex(uuidPattern, { message: validation.invalidId }))
      .optional()
      .default([]),
  })
  .superRefine(validateSourceDetail)
  .superRefine(validateNameOrPhone);

export const contactStageSchema = z.object({ stage_id: nullableUuid });
export const contactModelInterestSchema = z.object({
  model_interest_id: nullableUuid,
});
export const contactAssigneeSchema = z.object({ assignee_id: assigneeId });
export const contactTagSchema = z.object({
  tag_id: z.string().regex(uuidPattern, { message: validation.invalidId }),
});
export const contactNoteSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, { message: validation.invalidNote })
    .max(4000, { message: validation.invalidNote }),
});
export const contactRecordIdSchema = z.string().regex(uuidPattern, {
  message: validation.invalidId,
});

export type ContactEditInput = z.infer<typeof contactEditSchema>;
export type ContactOriginalValues = z.infer<typeof contactOriginalSchema>;
export type CreateContactInput = z.infer<typeof createContactSchema>;
