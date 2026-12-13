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
const m6TimingSchema = z.coerce
  .number()
  .refine((value) => [15, 30, 45, 60, 90, 120].includes(value));

const automationMessageSchema = z.discriminatedUnion('code', [
  z.object({
    code: z.literal('M5'),
    enabled: z.enum(['true', 'false']).transform((value) => value === 'true'),
    template: templateSchema,
    at: m5TimingSchema,
  }),
  z.object({
    code: z.literal('M6'),
    enabled: z.enum(['true', 'false']).transform((value) => value === 'true'),
    template: templateSchema,
    minutesBefore: m6TimingSchema,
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
    ...(code === 'M5'
      ? { at: getFormString(formData, 'at') }
      : { minutesBefore: getFormString(formData, 'minutesBefore') }),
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
    return {
      error:
        code === 'M5'
          ? ptBR.settings.automations.invalidTime
          : ptBR.settings.automations.invalidLeadTime,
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
    parsed.data.code === 'M5'
      ? { at: parsed.data.at }
      : { minutes_before: parsed.data.minutesBefore };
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
