'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  aiFaqsSchema,
  aiSettingsSectionSchemas,
  productSellerNotesSchema,
  roundRobinPoolSchema,
  type AiSettingsSection,
} from '@/lib/ai/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';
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
