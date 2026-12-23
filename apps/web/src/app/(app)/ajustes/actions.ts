'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  createUserSchema,
  holidayIdSchema,
  holidaySchema,
  openingHoursSchema,
  roleKeySchema,
  storeInfoSchema,
} from '@/lib/settings/schemas';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { FormActionState } from '@/lib/forms';
import { generateTemporaryPassword } from '@/lib/auth/temporary-password';

export type SettingsActionState = FormActionState;
type StoreInfo = z.infer<typeof storeInfoSchema>;
type OpeningHours = z.infer<typeof openingHoursSchema>;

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

async function updateStoreInfo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  store: StoreInfo,
) {
  return supabase
    .from('store_settings')
    .update({ ...store, updated_by: userId })
    .eq('id', 1);
}

async function upsertOpeningHours(
  supabase: Awaited<ReturnType<typeof createClient>>,
  hours: OpeningHours,
) {
  return supabase.from('opening_hours').upsert(
    hours.map((hour) => ({
      weekday: hour.weekday,
      closed: hour.closed,
      opens_at: hour.closed ? null : hour.opens_at,
      closes_at: hour.closed ? null : hour.closes_at,
    })),
    { onConflict: 'weekday' },
  );
}

export async function saveStoreSettingsAction(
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

  const storeResult = storeInfoSchema.safeParse(Object.fromEntries(formData));
  const hours = Array.from({ length: 7 }, (_, weekday) => ({
    weekday: Number(getFormString(formData, `weekday_${weekday}`)),
    closed: getFormString(formData, `closed_${weekday}`) === 'on',
    opens_at: getFormString(formData, `opens_at_${weekday}`),
    closes_at: getFormString(formData, `closes_at_${weekday}`),
  }));
  const hoursResult = openingHoursSchema.safeParse(hours);
  const fieldErrors: Record<string, string[]> = {};
  let validationError: string | undefined;

  if (!storeResult.success) {
    for (const [field, messages] of Object.entries(
      storeResult.error.flatten().fieldErrors,
    )) {
      if (messages?.length) fieldErrors[field] = messages;
    }
    validationError = getFirstIssue(
      storeResult.error,
      ptBR.settings.store.saveError,
    );
  }

  if (!hoursResult.success) {
    for (const issue of hoursResult.error.issues) {
      const [rowIndex, field] = issue.path;
      if (typeof rowIndex !== 'number' || typeof field !== 'string') continue;

      const weekday = hours[rowIndex]?.weekday;
      const fieldName =
        field === 'weekday' || weekday === undefined
          ? `weekday_${rowIndex}`
          : `${field}_${weekday}`;
      fieldErrors[fieldName] = [
        ...(fieldErrors[fieldName] ?? []),
        issue.message,
      ];
    }
    validationError ??= getFirstIssue(
      hoursResult.error,
      ptBR.settings.store.saveError,
    );
  }

  if (validationError) {
    return { error: validationError, fieldErrors };
  }

  if (!storeResult.success || !hoursResult.success) {
    return { error: ptBR.settings.store.saveError, fieldErrors };
  }

  const supabase = await createClient();
  const { error: storeError } = await updateStoreInfo(
    supabase,
    user.id,
    storeResult.data,
  );
  if (storeError) {
    return { error: ptBR.settings.store.saveError };
  }

  const { error: hoursError } = await upsertOpeningHours(
    supabase,
    hoursResult.data,
  );
  if (hoursError) {
    return { error: ptBR.settings.store.saveError };
  }

  revalidatePath('/ajustes/loja');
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

  revalidatePath('/ajustes/loja');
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

  revalidatePath('/ajustes/loja');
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
      fieldErrors: result.error.flatten().fieldErrors,
    };
  }

  const supabase = await createClient();
  const { data: role, error: roleError } = await supabase
    .from('roles')
    .select('key')
    .eq('key', result.data.role)
    .maybeSingle();

  if (roleError) {
    return { error: ptBR.settings.users.createError };
  }

  if (!role) {
    return {
      error: ptBR.settings.users.profileNotFound,
      fieldErrors: { role: [ptBR.settings.users.profileNotFound] },
    };
  }

  const temporaryPassword = generateTemporaryPassword();

  try {
    const adminClient = createAdminClient();
    const { data, error } = await adminClient.auth.admin.createUser({
      email: result.data.email,
      password: temporaryPassword,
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
        return {
          error: ptBR.settings.users.duplicateEmail,
          fieldErrors: {
            email: [ptBR.settings.users.duplicateEmail],
          },
        };
      }

      if (/unknown role key/i.test(error.message)) {
        return {
          error: ptBR.settings.users.profileNotFound,
          fieldErrors: { role: [ptBR.settings.users.profileNotFound] },
        };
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

  revalidatePath('/ajustes/usuarios');
  return { ok: true, temporaryPassword };
}

export async function resetUserPasswordAction(
  userId: string,
): Promise<SettingsActionState> {
  const { user, error: permissionError } = await checkPermission(
    'users.manage',
    ptBR.settings.users.noManagePermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  if (user.id === userId) {
    return { error: ptBR.settings.users.ownPasswordResetError };
  }

  const temporaryPassword = generateTemporaryPassword();

  try {
    const adminClient = createAdminClient();
    const { data, error } = await adminClient.auth.admin.updateUserById(
      userId,
      { password: temporaryPassword },
    );

    if (error || !data.user) {
      return { error: ptBR.settings.users.passwordResetError };
    }

    try {
      const { error: auditError } = await adminClient.from('audit_log').insert({
        actor_id: user.id,
        action: 'user_password_reset',
        table_name: 'profiles',
        record_id: userId,
        old: null,
        new: null,
      });

      if (auditError) {
        console.error('Failed to audit user password reset', auditError);
      }
    } catch (auditError) {
      console.error('Failed to audit user password reset', auditError);
    }
  } catch {
    return { error: ptBR.settings.users.passwordResetError };
  }

  revalidatePath('/ajustes/usuarios');
  return { ok: true, temporaryPassword };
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

  const result = roleKeySchema.safeParse(formData.get('role'));

  if (!result.success) {
    return {
      error: getFirstIssue(result.error, ptBR.settings.users.roleError),
    };
  }

  const supabase = await createClient();
  const { data: role, error: roleError } = await supabase
    .from('roles')
    .select('key')
    .eq('key', result.data)
    .maybeSingle();

  if (roleError || !role) {
    return { error: ptBR.settings.users.roleError };
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({ role_key: result.data })
    .eq('id', userId)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { error: ptBR.settings.users.roleError };
  }

  revalidatePath('/ajustes/usuarios');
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

  revalidatePath('/ajustes/usuarios');
  return { ok: true };
}
