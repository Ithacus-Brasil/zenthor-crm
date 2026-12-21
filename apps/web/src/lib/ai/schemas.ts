import { z } from 'zod';
import { ptBR } from '@/lib/i18n/pt-BR';

const paymentMethodKeySchema = z
  .string()
  .min(1, ptBR.aiSettings.common.validationError)
  .max(40, ptBR.aiSettings.common.validationError)
  .regex(/^[a-z0-9_]{1,40}$/, ptBR.aiSettings.common.validationError);
const paymentMethodLabelValueSchema = z
  .string()
  .trim()
  .min(1, ptBR.aiSettings.common.validationError)
  .max(60, ptBR.aiSettings.common.validationError);

export const aiSettingsSectionSchemas = {
  handoff: z.object({
    handoff_on_qualified: z.boolean(),
    handoff_on_visit_scheduled: z.boolean(),
    workshop_user_id: z.string().uuid().nullable(),
    handoff_alert_minutes: z.number().int().min(1).max(240),
    handoff_notes: z.string().max(1000, ptBR.aiSettings.common.validationError),
  }),
  payment: z.object({
    payment_condition: z
      .string()
      .max(500, ptBR.aiSettings.common.validationError),
    max_installments: z.number().int().min(1).max(36).nullable(),
    can_state_prices: z.boolean(),
  }),
} as const;

export const paymentMethodLabelSchema = z.object({
  key: paymentMethodKeySchema,
  label: paymentMethodLabelValueSchema,
});

export const paymentMethodSettingsSchema = z.object({
  key: paymentMethodKeySchema,
  field: z.enum(['enabled', 'requires_down_payment', 'allows_installments']),
  value: z.boolean(),
});

export const createPaymentMethodSchema = z.object({
  label: paymentMethodLabelValueSchema,
});

export type AiSettingsSection = keyof typeof aiSettingsSectionSchemas;

export const aiFaqSchema = z.object({
  id: z.string().uuid().nullable(),
  question: z
    .string()
    .trim()
    .min(1, ptBR.aiSettings.common.validationError)
    .max(200, ptBR.aiSettings.common.validationError),
  answer: z.string().max(1000, ptBR.aiSettings.common.validationError),
  enabled: z.boolean(),
});

export const aiFaqsSchema = z
  .array(aiFaqSchema)
  .max(40, ptBR.aiSettings.common.validationError)
  .superRefine((faqs, context) => {
    faqs.forEach((faq, index) => {
      if (faq.enabled && faq.answer.trim() === '') {
        context.addIssue({
          code: 'custom',
          path: [index, 'answer'],
          message: ptBR.aiSettings.pages.faqs.emptyAnswer,
        });
      }
    });
  });

export type AiFaqInput = z.infer<typeof aiFaqSchema>;

export const productSellerNotesSchema = z.array(
  z.object({
    product_id: z.string().uuid(),
    notes: z.string().max(1500, ptBR.aiSettings.common.validationError),
  }),
);

export const roundRobinPoolSchema = z
  .array(z.string().uuid())
  .min(1, ptBR.aiSettings.pages.handoff.emptyPool)
  .refine(
    (users) => new Set(users).size === users.length,
    ptBR.aiSettings.common.validationError,
  );
