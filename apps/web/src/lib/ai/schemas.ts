import { z } from 'zod';
import { ptBR } from '@/lib/i18n/pt-BR';

export const qualificationKeys = [
  'name',
  'city',
  'model_interest',
  'payment_method',
  'purchase_timeframe',
  'usage',
] as const;

export const qualificationFieldSchema = z
  .object({
    key: z.enum(qualificationKeys),
    enabled: z.boolean(),
    required: z.boolean(),
  })
  .strict();

const qualificationFieldsSchema = z
  .array(qualificationFieldSchema)
  .length(qualificationKeys.length)
  .superRefine((fields, context) => {
    fields.forEach((field, index) => {
      if (field.key !== qualificationKeys[index]) {
        context.addIssue({
          code: 'custom',
          path: [index, 'key'],
          message: ptBR.aiSettings.common.validationError,
        });
      }
      if (field.required && !field.enabled) {
        context.addIssue({
          code: 'custom',
          path: [index, 'required'],
          message: ptBR.aiSettings.common.validationError,
        });
      }
      if (index < 3 && (!field.enabled || !field.required)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'required'],
          message: ptBR.aiSettings.common.validationError,
        });
      }
    });
  });

const paymentMethodSchema = z.enum([
  'credit_card',
  'pix',
  'cash',
  'down_payment_card',
]);

const trimmedCitySchema = z
  .string()
  .trim()
  .min(1, ptBR.aiSettings.common.validationError)
  .max(60, ptBR.aiSettings.common.validationError);

const visitCitiesSchema = z
  .array(trimmedCitySchema)
  .max(30, ptBR.aiSettings.common.validationError)
  .transform((cities) => {
    const unique = new Map<string, string>();
    for (const city of cities) {
      const key = city
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase('pt-BR');
      if (!unique.has(key)) unique.set(key, city);
    }
    return [...unique.values()];
  });

export const aiSettingsSectionSchemas = {
  instructions: z.object({
    instructions: z.string().max(4000, ptBR.aiSettings.common.validationError),
  }),
  tone: z.object({
    tone_formality: z.enum(['casual', 'formal']),
    emojis_enabled: z.boolean(),
    max_message_chars: z.number().int().min(80).max(1000),
    tone_notes: z.string().max(1000, ptBR.aiSettings.common.validationError),
  }),
  qualification: z.object({
    qualification_fields: qualificationFieldsSchema,
    qualification_notes: z
      .string()
      .max(1000, ptBR.aiSettings.common.validationError),
  }),
  handoff: z.object({
    handoff_on_qualified: z.boolean(),
    handoff_on_human_request: z.boolean(),
    handoff_on_visit_scheduled: z.boolean(),
    handoff_on_discount_request: z.boolean(),
    handoff_on_price_question: z.boolean(),
    handoff_message: z
      .string()
      .trim()
      .min(1, ptBR.aiSettings.common.validationError)
      .max(500, ptBR.aiSettings.common.validationError),
    handoff_notes: z.string().max(1000, ptBR.aiSettings.common.validationError),
  }),
  payment: z.object({
    payment_methods: z
      .array(paymentMethodSchema)
      .min(1, ptBR.aiSettings.common.validationError)
      .refine(
        (values) => new Set(values).size === values.length,
        ptBR.aiSettings.common.validationError,
      ),
    payment_condition: z
      .string()
      .max(500, ptBR.aiSettings.common.validationError),
    max_installments: z.number().int().min(1).max(36).nullable(),
    can_state_prices: z.boolean(),
  }),
  cities: z.object({
    visit_cities: visitCitiesSchema,
    other_city_instructions: z
      .string()
      .max(1000, ptBR.aiSettings.common.validationError),
  }),
} as const;

export type AiSettingsSection = keyof typeof aiSettingsSectionSchemas;
export type QualificationField = z.infer<typeof qualificationFieldSchema>;

export const aiRuleSchema = z.object({
  id: z.string().uuid().nullable(),
  kind: z.enum(['never', 'conduct']),
  text: z
    .string()
    .trim()
    .min(1, ptBR.aiSettings.common.validationError)
    .max(200, ptBR.aiSettings.common.validationError),
  enabled: z.boolean(),
});

export type AiRuleInput = z.infer<typeof aiRuleSchema>;
export const aiRulesSchema = z.array(aiRuleSchema);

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

export const roundRobinPoolSchema = z
  .array(z.string().uuid())
  .min(1, ptBR.aiSettings.pages.handoff.emptyPool)
  .refine(
    (users) => new Set(users).size === users.length,
    ptBR.aiSettings.common.validationError,
  );
