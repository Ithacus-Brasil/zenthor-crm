'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  aiFaqsSchema,
  aiSettingsSectionSchemas,
  createPaymentMethodSchema,
  paymentMethodLabelSchema,
  paymentMethodSettingsSchema,
  productSellerNotesSchema,
  roundRobinPoolSchema,
  type AiSettingsSection,
} from '@/lib/ai/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';
import { paymentMethodKey } from '@/lib/ai/payment-methods';
import { createClient } from '@/lib/supabase/server';

type AiActionResult = { ok: true } | { error: string };

function validationMessage(
  issues: { message: string }[],
  fallback = ptBR.aiSettings.common.validationError,
) {
  return (
    issues.find(
      ({ message }) =>
        message === ptBR.aiSettings.pages.faqs.emptyAnswer ||
        message === ptBR.aiSettings.pages.handoff.emptyPool,
    )?.message ?? fallback
  );
}

function errorMessage(
  code: string | undefined,
  fallback: string = ptBR.aiSettings.common.saveError,
) {
  if (code === '42501') return ptBR.aiSettings.common.permissionError;
  if (code === '23514') return ptBR.aiSettings.common.validationError;
  if (code === '22023') return ptBR.aiSettings.common.validationError;
  if (code === '23505')
    return ptBR.aiSettings.pages.payment.duplicateLabelError;
  return fallback;
}

async function canConfigureAi(allowUserManagement = false) {
  const user = await getCurrentUser();
  return (
    user.permissions.includes('ai.configure') ||
    (allowUserManagement && user.permissions.includes('users.manage'))
  );
}

async function canSaveProductSellerNotes() {
  const user = await getCurrentUser();
  return ['seller', 'manager', 'admin'].includes(user.roleKey);
}

function revalidateAi() {
  revalidatePath('/ia', 'layout');
}

function revalidatePaymentMethods() {
  revalidateAi();
  revalidatePath('/pipeline');
  revalidatePath('/contatos/[id]', 'page');
}

export async function updatePaymentMethodLabelAction(
  values: unknown,
): Promise<AiActionResult> {
  if (!(await canConfigureAi())) {
    return { error: ptBR.aiSettings.common.permissionError };
  }

  const parsed = paymentMethodLabelSchema.safeParse(values);
  if (!parsed.success) {
    return { error: ptBR.aiSettings.common.validationError };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('payment_methods')
    .update({ label: parsed.data.label })
    .eq('key', parsed.data.key)
    .select('key')
    .maybeSingle();

  if (error) return { error: errorMessage(error.code) };
  if (!data) return { error: ptBR.aiSettings.common.validationError };

  revalidatePaymentMethods();
  return { ok: true };
}

export async function updatePaymentMethodSettingsAction(
  values: unknown,
): Promise<AiActionResult> {
  if (!(await canConfigureAi())) {
    return { error: ptBR.aiSettings.common.permissionError };
  }

  const parsed = paymentMethodSettingsSchema.safeParse(values);
  if (!parsed.success) {
    return { error: ptBR.aiSettings.common.validationError };
  }

  const { key, field, value } = parsed.data;
  const settings =
    field === 'enabled'
      ? { enabled: value }
      : field === 'requires_down_payment'
        ? { requires_down_payment: value }
        : { allows_installments: value };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('payment_methods')
    .update(settings)
    .eq('key', key)
    .select('key')
    .maybeSingle();

  if (error) return { error: errorMessage(error.code) };
  if (!data) return { error: ptBR.aiSettings.common.validationError };

  revalidatePaymentMethods();
  return { ok: true };
}

export async function createPaymentMethodAction(
  values: unknown,
): Promise<AiActionResult> {
  if (!(await canConfigureAi())) {
    return { error: ptBR.aiSettings.common.permissionError };
  }

  const parsed = createPaymentMethodSchema.safeParse(values);
  if (!parsed.success) {
    return { error: ptBR.aiSettings.common.validationError };
  }

  const supabase = await createClient();
  const { data: methods, error: methodsError } = await supabase
    .from('payment_methods')
    .select('key, position')
    .order('position');

  if (methodsError) return { error: errorMessage(methodsError.code) };

  const position =
    Math.max(0, ...(methods ?? []).map(({ position: value }) => value)) + 1;
  const key = paymentMethodKey(
    parsed.data.label,
    (methods ?? []).map(({ key: value }) => value),
  );
  const { error } = await supabase.from('payment_methods').insert({
    key,
    label: parsed.data.label,
    enabled: true,
    position,
  });

  if (error) return { error: errorMessage(error.code) };

  revalidatePaymentMethods();
  return { ok: true };
}

export async function setAiEnabledAction(
  enabled: unknown,
): Promise<AiActionResult> {
  if (typeof enabled !== 'boolean') {
    return { error: ptBR.aiSettings.common.validationError };
  }
  if (!(await canConfigureAi())) {
    return { error: ptBR.aiSettings.common.permissionError };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('ai_settings')
    .update({ enabled })
    .eq('id', 1);

  if (error) {
    return {
      error: errorMessage(error.code, ptBR.aiSettings.common.enableError),
    };
  }

  revalidateAi();
  return { ok: true };
}

export async function updateAiSettingsAction(
  section: AiSettingsSection,
  values: unknown,
): Promise<AiActionResult> {
  if (!(await canConfigureAi())) {
    return { error: ptBR.aiSettings.common.permissionError };
  }

  if (!Object.hasOwn(aiSettingsSectionSchemas, section)) {
    return { error: ptBR.aiSettings.common.validationError };
  }

  const parsed = aiSettingsSectionSchemas[section].safeParse(values);
  if (!parsed.success) {
    return {
      error: validationMessage(parsed.error.issues),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('ai_settings')
    .update(parsed.data)
    .eq('id', 1);

  if (error) {
    return { error: errorMessage(error.code) };
  }

  revalidateAi();
  return { ok: true };
}

export async function saveAiFaqsAction(
  values: unknown,
): Promise<AiActionResult> {
  if (!(await canConfigureAi())) {
    return { error: ptBR.aiSettings.common.permissionError };
  }

  const parsed = aiFaqsSchema.safeParse(values);
  if (!parsed.success) {
    return {
      error: validationMessage(parsed.error.issues),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('save_ai_faqs', {
    p_faqs: parsed.data,
  });

  if (error) {
    return { error: errorMessage(error.code) };
  }

  revalidateAi();
  return { ok: true };
}

export async function saveProductSellerNotesAction(
  values: unknown,
): Promise<AiActionResult> {
  if (!(await canSaveProductSellerNotes())) {
    return { error: ptBR.aiSettings.common.permissionError };
  }

  const parsed = productSellerNotesSchema.safeParse(values);
  if (!parsed.success) {
    return {
      error: validationMessage(parsed.error.issues),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('save_product_seller_notes', {
    p_notes: parsed.data,
  });

  if (error) {
    return { error: errorMessage(error.code) };
  }

  for (const { product_id } of parsed.data) {
    revalidatePath(`/estoque/${product_id}`);
  }
  revalidateAi();
  return { ok: true };
}

export async function setRoundRobinPoolAction(
  values: unknown,
): Promise<AiActionResult> {
  if (!(await canConfigureAi(true))) {
    return { error: ptBR.aiSettings.common.permissionError };
  }

  const parsed = roundRobinPoolSchema.safeParse(values);
  if (!parsed.success) {
    return {
      error: validationMessage(parsed.error.issues),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_round_robin_pool', {
    p_user_ids: parsed.data,
  });

  if (error) {
    return { error: errorMessage(error.code) };
  }

  revalidateAi();
  return { ok: true };
}
