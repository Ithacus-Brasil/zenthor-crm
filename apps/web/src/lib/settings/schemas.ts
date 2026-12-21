import { z } from 'zod';
import { ptBR } from '@/lib/i18n/pt-BR';

const validation = ptBR.settings.validation;
const roles = ['admin', 'manager', 'seller'] as const;
const pipelinePhases = ['presales', 'sales'] as const;
const sourceTypes = ['seeds', 'nets', 'spears'] as const;
export type UserRole = (typeof roles)[number];
export type PipelinePhase = (typeof pipelinePhases)[number];
export type SourceType = (typeof sourceTypes)[number];
const objectInput = z.custom<Record<string, unknown>>(
  (value): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value),
  { message: validation.invalidForm },
);
const requiredText = (message: string) =>
  z
    .custom<string>((value): value is string => typeof value === 'string', {
      message,
    })
    .transform((value) => value.trim())
    .pipe(z.string().min(1, { message }));
const optionalText = z
  .custom<string>((value): value is string => typeof value === 'string', {
    message: validation.invalidText,
  })
  .optional()
  .transform((value) => value?.trim() || null);
const httpUrl = (value: string | null) => {
  if (value === null) {
    return true;
  }

  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};

export const storeInfoSchema = objectInput.pipe(
  z.object({
    store_name: requiredText(validation.storeNameRequired),
    legal_name: optionalText,
    address: optionalText,
    map_link: optionalText.refine(httpUrl, {
      message: validation.invalidMapLink,
    }),
    phone: optionalText,
  }),
);

export const userRoleSchema = z.custom<UserRole>(
  (value): value is UserRole =>
    typeof value === 'string' && (roles as readonly string[]).includes(value),
  { message: validation.invalidRole },
);

const weekdaySchema = z.custom<number>(
  (value): value is number =>
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 6,
  { message: validation.invalidWeekday },
);

const timeSchema = z
  .custom<string>((value): value is string => typeof value === 'string', {
    message: validation.invalidTime,
  })
  .transform((value) => value.trim())
  .refine((value) => value === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), {
    message: validation.invalidTime,
  })
  .transform((value) => value || null);

const openingHourSchema = objectInput.pipe(
  z.object({
    weekday: weekdaySchema,
    closed: z.custom<boolean>(
      (value): value is boolean => typeof value === 'boolean',
      { message: validation.invalidClosed },
    ),
    opens_at: timeSchema,
    closes_at: timeSchema,
  }),
);

export const openingHoursSchema = z
  .custom<unknown[]>(Array.isArray, {
    message: validation.invalidWeekdayList,
  })
  .pipe(
    z.array(openingHourSchema).length(7, {
      message: validation.invalidWeekdayList,
    }),
  )
  .superRefine((hours, context) => {
    const weekdays = new Set<number>();

    hours.forEach((hour, index) => {
      if (weekdays.has(hour.weekday)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'weekday'],
          message: validation.duplicateWeekday,
        });
      }
      weekdays.add(hour.weekday);

      if (hour.closed) {
        return;
      }

      if (!hour.opens_at || !hour.closes_at) {
        context.addIssue({
          code: 'custom',
          path: [index, !hour.opens_at ? 'opens_at' : 'closes_at'],
          message: validation.openTimesRequired,
        });
        return;
      }

      if (hour.opens_at >= hour.closes_at) {
        context.addIssue({
          code: 'custom',
          path: [index, 'closes_at'],
          message: validation.openingBeforeClosing,
        });
      }
    });
  });

export const holidaySchema = objectInput.pipe(
  z.object({
    date: requiredText(validation.invalidHolidayDate).refine(
      (value) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          return false;
        }

        const date = new Date(`${value}T00:00:00.000Z`);
        return (
          Number.isFinite(date.getTime()) &&
          date.toISOString().slice(0, 10) === value
        );
      },
      { message: validation.invalidHolidayDate },
    ),
    label: requiredText(validation.holidayLabelRequired),
  }),
);

export const holidayIdSchema = z.custom<string>(
  (value): value is string =>
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    ),
  { message: validation.invalidHolidayId },
);

export const createUserSchema = objectInput.pipe(
  z.object({
    email: requiredText(validation.invalidEmail).pipe(
      z.string().email({ message: validation.invalidEmail }),
    ),
    full_name: requiredText(validation.fullNameRequired),
    role: userRoleSchema,
  }),
);

export const pipelinePhaseSchema = z.custom<PipelinePhase>(
  (value): value is PipelinePhase =>
    typeof value === 'string' &&
    (pipelinePhases as readonly string[]).includes(value),
  { message: validation.invalidPipelinePhase },
);

export const settingsRecordIdSchema = z.custom<string>(
  (value): value is string =>
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    ),
  { message: validation.invalidSettingsId },
);

export const stageMoveRuleInputSchema = z.object({
  rule_key: z.enum([
    'new_contact',
    'ai_start',
    'ai_handoff',
    'visit_scheduled',
    'visit_attended',
    'visit_cancelled',
  ]),
  stage_id: z.union([settingsRecordIdSchema, z.null()]),
});

const integerField = (min: number, max: number, message: string) =>
  z
    .custom<string>((value): value is string => typeof value === 'string', {
      message,
    })
    .transform((value) => value.trim())
    .refine((value) => /^\d+$/.test(value), { message })
    .transform(Number)
    .pipe(
      z.number().int({ message }).min(min, { message }).max(max, { message }),
    );

const optionalIntegerField = (min: number, max: number, message: string) =>
  z
    .custom<string>((value): value is string => typeof value === 'string', {
      message,
    })
    .transform((value) => value.trim())
    .refine((value) => value === '' || /^\d+$/.test(value), { message })
    .transform((value) => (value === '' ? null : Number(value)))
    .pipe(
      z.union([
        z.null(),
        z.number().int({ message }).min(min, { message }).max(max, { message }),
      ]),
    );

export const pipelineStageNameSchema = objectInput.pipe(
  z.object({
    name: requiredText(validation.stageNameRequired),
  }),
);

export const activeStatusSchema = objectInput.pipe(
  z.object({
    active: z
      .custom<string>(
        (value): value is string => value === 'true' || value === 'false',
        { message: validation.invalidActive },
      )
      .optional()
      .transform((value) => value === 'true'),
  }),
);

export const autoLostDaysSchema = objectInput.pipe(
  z.object({
    auto_lost_days: integerField(1, 90, validation.autoLostDaysInvalid),
  }),
);

export const pipelineAlertFieldSchema = z.enum([
  'qualified_alert_minutes',
  'unanswered_alert_minutes',
]);

export const pipelineAlertMinutesSchema = objectInput.pipe(
  z.object({
    minutes: integerField(1, 10080, validation.pipelineAlertMinutesInvalid),
  }),
);

export const lostReasonSchema = objectInput.pipe(
  z.object({
    label: requiredText(validation.lostReasonRequired),
    recovery_delay_days: optionalIntegerField(
      1,
      365,
      validation.recoveryDelayInvalid,
    ),
  }),
);

export const tagSchema = objectInput.pipe(
  z.object({
    name: requiredText(validation.tagNameRequired),
    color: z
      .custom<string>((value): value is string => typeof value === 'string', {
        message: validation.invalidTagColor,
      })
      .refine((value) => /^#[0-9a-fA-F]{6}$/.test(value), {
        message: validation.invalidTagColor,
      }),
  }),
);

export const sourceTypeSchema = z.custom<SourceType>(
  (value): value is SourceType =>
    typeof value === 'string' &&
    (sourceTypes as readonly string[]).includes(value),
  { message: validation.invalidSourceType },
);

export const sourceDetailSchema = objectInput.pipe(
  z.object({
    label: requiredText(validation.sourceLabelRequired),
  }),
);

export type StoreInfoInput = z.infer<typeof storeInfoSchema>;
export type OpeningHoursInput = z.infer<typeof openingHoursSchema>;
export type HolidayInput = z.infer<typeof holidaySchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type PipelineStageNameInput = z.infer<typeof pipelineStageNameSchema>;
export type AutoLostDaysInput = z.infer<typeof autoLostDaysSchema>;
export type PipelineAlertMinutesInput = z.infer<
  typeof pipelineAlertMinutesSchema
>;
export type LostReasonInput = z.infer<typeof lostReasonSchema>;
export type TagInput = z.infer<typeof tagSchema>;
export type SourceDetailInput = z.infer<typeof sourceDetailSchema>;
