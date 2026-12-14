'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  costSettingsFormSchema,
  fixedCostFormSchema,
  fixedCostIdSchema,
} from '@/lib/settings/costs-schemas';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { SettingsActionState } from './actions';

function revalidateCosts() {
  revalidatePath('/ajustes/custos');
  revalidatePath('/painel');
}

async function hasPermission() {
  const user = await getCurrentUser();
  return user.permissions.includes('costs.manage');
}

function firstIssue(error: { issues: { message: string }[] }, fallback: string) {
  return error.issues[0]?.message ?? fallback;
}

export async function saveCostSettingsAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const user = await getCurrentUser();
  if (!user.permissions.includes('costs.manage')) {
    return { error: ptBR.settings.costs.noPermission };
  }

  const parsed = costSettingsFormSchema.safeParse(
    Object.fromEntries(formData),
  );
  if (!parsed.success) {
    return {
      error: firstIssue(parsed.error, ptBR.settings.costs.settingsError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('cost_settings').upsert(
    {
      id: 1,
      ...parsed.data,
      updated_by: user.id,
    },
    { onConflict: 'id' },
  );
  if (error) return { error: ptBR.settings.costs.settingsError };

  revalidateCosts();
  return { ok: true };
}

export async function createFixedCostAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  if (!(await hasPermission())) {
    return { error: ptBR.settings.costs.noPermission };
  }

  const parsed = fixedCostFormSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return {
      error: firstIssue(parsed.error, ptBR.settings.costs.fixedCostError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('fixed_costs').insert(parsed.data);
  if (error) return { error: ptBR.settings.costs.fixedCostError };

  revalidateCosts();
  return { ok: true };
}

export async function updateFixedCostAction(
  costId: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  if (!(await hasPermission())) {
    return { error: ptBR.settings.costs.noPermission };
  }

  const id = fixedCostIdSchema.safeParse(costId);
  const parsed = fixedCostFormSchema.safeParse(Object.fromEntries(formData));
  if (!id.success || !parsed.success) {
    return {
      error: !id.success
        ? firstIssue(id.error, ptBR.settings.costs.invalidId)
        : firstIssue(parsed.error, ptBR.settings.costs.fixedCostError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('fixed_costs')
    .update(parsed.data)
    .eq('id', id.data);
  if (error) return { error: ptBR.settings.costs.fixedCostError };

  revalidateCosts();
  return { ok: true };
}

export async function deleteFixedCostAction(
  costId: string,
): Promise<SettingsActionState> {
  if (!(await hasPermission())) {
    return { error: ptBR.settings.costs.noPermission };
  }

  const id = fixedCostIdSchema.safeParse(costId);
  if (!id.success) {
    return {
      error: firstIssue(id.error, ptBR.settings.costs.invalidId),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('fixed_costs')
    .delete()
    .eq('id', id.data);
  if (error) return { error: ptBR.settings.costs.fixedCostDeleteError };

  revalidateCosts();
  return { ok: true };
}
