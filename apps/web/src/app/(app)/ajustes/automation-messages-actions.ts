'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { unknownQuickReplyVariables } from '@/lib/conversations/quick-replies';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/server';
import type { SettingsActionState } from './actions';

const settingsPath = '/ajustes/mensagens-automaticas';
function hasTemplateContent(template: string) {
  return (
    template.replace(/\{(name|model|store_name|time)\}/g, '').trim().length > 0
  );
}

const templateSchema = z.string().max(1000).refine(hasTemplateContent, {
  message: ptBR.settings.automations.templateRequired,
});
const m5TimingSchema = z.string().regex(/^((0[6-9]|1[01]):(00|30)|12:00)$/);
const m7TimingSchema = z.string().regex(/^((08|09|1[0-7]):(00|30)|18:00)$/);
const cadenceDaySchema = z.coerce.number().int().min(1).max(30);

const automationMessageSchema = z.discriminatedUnion('code', [
  z.object({
    code: z.literal('M5'),
    enabled: z.enum(['true', 'false']).transform((value) => value === 'true'),
    template: templateSchema,
    at: m5TimingSchema,
  }),
  z.object({
    code: z.literal('M7'),
    enabled: z.enum(['true', 'false']).transform((value) => value === 'true'),
    template: templateSchema,
    at: m7TimingSchema,
  }),
  z.object({
    code: z.literal('M10'),
    enabled: z.enum(['true', 'false']).transform((value) => value === 'true'),
    template: templateSchema,
    at: m7TimingSchema,
  }),
  z.object({
    code: z.literal('M8'),
    enabled: z.enum(['true', 'false']).transform((value) => value === 'true'),
    template: templateSchema,
  }),
  z.object({
    code: z.literal('M11'),
    enabled: z.enum(['true', 'false']).transform((value) => value === 'true'),
    template: templateSchema,
  }),
  z
    .object({
      code: z.literal('M9'),
      enabled: z.enum(['true', 'false']).transform((value) => value === 'true'),
      template: templateSchema,
      day1: cadenceDaySchema,
      day2: cadenceDaySchema,
      day3: cadenceDaySchema,
      aiWritten: z
        .enum(['true', 'false'])
        .transform((value) => value === 'true'),
    })
    .refine(({ day1, day2, day3 }) => day1 < day2 && day2 < day3, {
      message: ptBR.settings.automations.invalidCadenceDays,
    }),
]);

function getFormString(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

export async function updateAutomationMessageAction(
  formData: FormData,
): Promise<SettingsActionState> {
  const user = await getCurrentUser();
  if (!user.permissions.includes('templates.edit')) {
    return { error: ptBR.settings.automations.noTemplatePermission };
  }

  const code = getFormString(formData, 'code');
  const input = {
    code,
    enabled: getFormString(formData, 'enabled'),
    template: getFormString(formData, 'template'),
    ...(code === 'M5' || code === 'M7' || code === 'M10'
      ? { at: getFormString(formData, 'at') }
      : code === 'M9'
        ? {
            day1: getFormString(formData, 'day1'),
            day2: getFormString(formData, 'day2'),
            day3: getFormString(formData, 'day3'),
            aiWritten: getFormString(formData, 'aiWritten'),
          }
        : {}),
  };
  const parsed = automationMessageSchema.safeParse(input);
  if (!parsed.success) {
    const template = getFormString(formData, 'template');
    if (!hasTemplateContent(template)) {
      return { error: ptBR.settings.automations.templateRequired };
    }
    if (template.length > 1000) {
      return { error: ptBR.settings.automations.templateTooLong };
    }
    if (!['true', 'false'].includes(getFormString(formData, 'enabled'))) {
      return { error: ptBR.settings.automations.saveError };
    }
    if (code === 'M9') {
      if (!['true', 'false'].includes(getFormString(formData, 'aiWritten'))) {
        return { error: ptBR.settings.automations.saveError };
      }
      return { error: ptBR.settings.automations.invalidCadenceDays };
    }
    return {
      error:
        code === 'M7' || code === 'M10'
          ? ptBR.settings.automations.invalidM7Time
          : code === 'M5'
            ? ptBR.settings.automations.invalidTime
            : ptBR.settings.automations.saveError,
    };
  }

  const unknownVariables = unknownQuickReplyVariables(parsed.data.template);
  if (unknownVariables.length > 0) {
    return {
      error: ptBR.settings.automations.unknownVariable.replace(
        '{variable}',
        unknownVariables[0]!,
      ),
    };
  }

  const timing =
    parsed.data.code === 'M7'
      ? { days_after: 1, at: parsed.data.at }
      : parsed.data.code === 'M10'
        ? { at: parsed.data.at }
        : parsed.data.code === 'M5'
          ? { at: parsed.data.at }
          : parsed.data.code === 'M9'
            ? {
                days: [parsed.data.day1, parsed.data.day2, parsed.data.day3],
              }
            : {};
  const supabase = await createClient();
  const { error } = await supabase.rpc('update_automation_message', {
    p_code: parsed.data.code,
    p_enabled: parsed.data.enabled,
    p_template: parsed.data.template,
    p_timing: timing,
  });

  if (error) {
    return {
      error:
        error.code === '42501'
          ? ptBR.settings.automations.noTemplatePermission
          : ptBR.settings.automations.saveError,
    };
  }

  if (parsed.data.code === 'M9') {
    const { error: aiWrittenError } = await supabase.rpc(
      'set_automation_ai_written',
      {
        p_code: 'M9',
        p_enabled: parsed.data.aiWritten,
      },
    );
    if (aiWrittenError) {
      return {
        error:
          aiWrittenError.code === '42501'
            ? ptBR.settings.automations.noTemplatePermission
            : ptBR.settings.automations.saveError,
      };
    }
  }

  revalidatePath(settingsPath);
  return { ok: true };
}

export async function updateFollowUpSettingsAction(
  formData: FormData,
): Promise<SettingsActionState> {
  const user = await getCurrentUser();
  if (!user.permissions.includes('templates.edit')) {
    return { error: ptBR.settings.automations.noTemplatePermission };
  }

  const parsed = z.coerce
    .number()
    .int()
    .min(1)
    .max(60)
    .safeParse(getFormString(formData, 'autoLostDays'));
  if (!parsed.success) {
    return { error: ptBR.settings.automations.invalidAutoLostDays };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('update_follow_up_settings', {
    p_auto_lost_days: parsed.data,
  });
  if (error) {
    return {
      error:
        error.code === '42501'
          ? ptBR.settings.automations.noTemplatePermission
          : ptBR.settings.automations.invalidAutoLostDays,
    };
  }

  revalidatePath(settingsPath);
  return { ok: true };
}

export async function updateAutomationsEnabledAction(
  formData: FormData,
): Promise<SettingsActionState> {
  const user = await getCurrentUser();
  if (!user.permissions.includes('settings.edit')) {
    return { error: ptBR.settings.automations.noSettingsPermission };
  }

  const enabled = z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .safeParse(getFormString(formData, 'enabled'));
  if (!enabled.success) {
    return { error: ptBR.settings.automations.saveError };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('app_settings')
    .update({ automations_enabled: enabled.data, updated_by: user.id })
    .eq('id', 1);
  if (error) return { error: ptBR.settings.automations.saveError };

  revalidatePath(settingsPath);
  return { ok: true };
}

const automationMessageImageSchema = z
  .object({
    code: z.enum(['M5', 'M7', 'M8', 'M9', 'M10', 'M11']),
    items: z
      .array(
        z.discriminatedUnion('kind', [
          z
            .object({
              kind: z.literal('product_media'),
              id: z.string().uuid(),
            })
            .strict(),
          z
            .object({
              kind: z.literal('saved_file'),
              id: z.string().uuid(),
            })
            .strict(),
        ]),
      )
      .max(5),
  })
  .strict();

export async function setAutomationMessageImagesAction(
  code: unknown,
  items: unknown,
): Promise<SettingsActionState> {
  const user = await getCurrentUser();
  if (!user.permissions.includes('templates.edit')) {
    return { error: ptBR.settings.automations.noTemplatePermission };
  }

  const parsed = automationMessageImageSchema.safeParse({ code, items });
  if (!parsed.success) {
    return { error: ptBR.settings.automations.images.invalid };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_automation_message_media', {
    p_code: parsed.data.code,
    p_items: parsed.data.items.map((item) =>
      item.kind === 'product_media'
        ? { source_media_id: item.id }
        : { saved_file_id: item.id },
    ),
  });

  if (error) {
    return {
      error:
        error.code === '42501'
          ? ptBR.settings.automations.noTemplatePermission
          : error.code === '22023'
            ? ptBR.settings.automations.images.invalid
            : ptBR.settings.automations.images.saveError,
    };
  }

  revalidatePath(settingsPath);
  return { ok: true };
}
