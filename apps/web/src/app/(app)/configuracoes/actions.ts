'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  createUserSchema,
  holidayIdSchema,
  holidaySchema,
  openingHoursSchema,
  storeInfoSchema,
  userRoleSchema,
} from '@/lib/settings/schemas';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { FormActionState } from '@/lib/forms';

export type SettingsActionState = FormActionState;

async function checkPermission(permission: string, message: string) {
  const user = await getCurrentUser();

  if (!user.permissions.includes(permission)) {
    return { user, error: message };
  }

  return { user, error: null };
}

function getFormString(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

function getFirstIssue(
  error: { issues: { message: string }[] },
  fallback: string,
) {
  return error.issues[0]?.message ?? fallback;
}

export async function saveStoreInfoAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { user, error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.store.noEditPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const result = storeInfoSchema.safeParse(Object.fromEntries(formData));

  if (!result.success) {
    return {
      error: getFirstIssue(result.error, ptBR.settings.store.saveError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('store_settings')
    .update({ ...result.data, updated_by: user.id })
    .eq('id', 1);

  if (error) {
    return { error: ptBR.settings.store.saveError };
  }

  revalidatePath('/configuracoes/loja');
  return { ok: true };
}

export async function saveOpeningHoursAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.store.noEditPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const hours = Array.from({ length: 7 }, (_, weekday) => ({
    weekday: Number(getFormString(formData, `weekday_${weekday}`)),
    closed: getFormString(formData, `closed_${weekday}`) === 'true',
    opens_at: getFormString(formData, `opens_at_${weekday}`),
    closes_at: getFormString(formData, `closes_at_${weekday}`),
  }));
  const result = openingHoursSchema.safeParse(hours);

  if (!result.success) {
    return {
      error: getFirstIssue(result.error, ptBR.settings.store.saveError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('opening_hours').upsert(
    result.data.map((hour) => ({
      weekday: hour.weekday,
      closed: hour.closed,
      opens_at: hour.closed ? null : hour.opens_at,
      closes_at: hour.closed ? null : hour.closes_at,
    })),
    { onConflict: 'weekday' },
  );

  if (error) {
    return { error: ptBR.settings.store.saveError };
  }

  revalidatePath('/configuracoes/loja');
  return { ok: true };
}

export async function addHolidayAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.store.noEditPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const result = holidaySchema.safeParse(Object.fromEntries(formData));

  if (!result.success) {
    return {
      error: getFirstIssue(result.error, ptBR.settings.store.holidayError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('holidays').insert(result.data);

  if (error?.code === '23505') {
    return { error: ptBR.settings.store.duplicateHoliday };
  }

  if (error) {
    return { error: ptBR.settings.store.holidayError };
  }

  revalidatePath('/configuracoes/loja');
  return { ok: true };
}

export async function removeHolidayAction(
  holidayId: string,
  _previousState: SettingsActionState,
  _formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.store.noEditPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  void _previousState;
  void _formData;

  const idResult = holidayIdSchema.safeParse(holidayId);

  if (!idResult.success) {
    return {
      error: getFirstIssue(idResult.error, ptBR.settings.store.holidayError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('holidays')
    .delete()
    .eq('id', idResult.data);

  if (error) {
    return { error: ptBR.settings.store.holidayError };
  }

  revalidatePath('/configuracoes/loja');
  return { ok: true };
}

export async function createUserAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { user, error: permissionError } = await checkPermission(
    'users.manage',
    ptBR.settings.users.noManagePermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const result = createUserSchema.safeParse(Object.fromEntries(formData));

  if (!result.success) {
    return {
      error: getFirstIssue(result.error, ptBR.settings.users.createError),
    };
  }

  try {
    const adminClient = createAdminClient();
    const { data, error } = await adminClient.auth.admin.createUser({
      email: result.data.email,
      password: result.data.password,
      email_confirm: true,
      app_metadata: { role: result.data.role, created_by: user.id },
      user_metadata: { full_name: result.data.full_name },
    });

    if (error) {
      if (
        error.code === 'email_exists' ||
        error.code === 'user_already_exists' ||
        /already registered|email.*exists/i.test(error.message)
      ) {
        return { error: ptBR.settings.users.duplicateEmail };
      }

      return { error: ptBR.settings.users.createError };
    }

    if (!data.user) {
      return { error: ptBR.settings.users.createError };
    }

    try {
      const { error: auditError } = await adminClient.from('audit_log').insert({
        actor_id: user.id,
        action: 'user_created',
        table_name: 'profiles',
        record_id: data.user.id,
        old: null,
        new: {
          email: result.data.email,
          full_name: result.data.full_name,
          role: result.data.role,
        },
      });

      if (auditError) {
        console.error('Failed to audit admin-created user', auditError);
      }
    } catch (auditError) {
      console.error('Failed to audit admin-created user', auditError);
    }
  } catch {
    return { error: ptBR.settings.users.createError };
  }

  revalidatePath('/configuracoes/usuarios');
  return { ok: true };
}

export async function updateUserRoleAction(
  userId: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { user, error: permissionError } = await checkPermission(
    'users.manage',
    ptBR.settings.users.noManagePermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  if (user.id === userId) {
    return { error: ptBR.settings.users.ownRoleError };
  }

  const result = userRoleSchema.safeParse(formData.get('role'));

  if (!result.success) {
    return {
      error: getFirstIssue(result.error, ptBR.settings.users.roleError),
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .update({ role_key: result.data })
    .eq('id', userId)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { error: ptBR.settings.users.roleError };
  }

  revalidatePath('/configuracoes/usuarios');
  return { ok: true };
}

export async function updateUserActiveAction(
  userId: string,
  active: boolean,
  _previousState: SettingsActionState,
  _formData: FormData,
): Promise<SettingsActionState> {
  const { user, error: permissionError } = await checkPermission(
    'users.manage',
    ptBR.settings.users.noManagePermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  void _previousState;
  void _formData;

  if (typeof active !== 'boolean') {
    return { error: ptBR.settings.users.activeError };
  }

  if (user.id === userId && !active) {
    return { error: ptBR.settings.users.ownDeactivationError };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .update({ active })
    .eq('id', userId)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { error: ptBR.settings.users.activeError };
  }

  revalidatePath('/configuracoes/usuarios');
  return { ok: true };
}
