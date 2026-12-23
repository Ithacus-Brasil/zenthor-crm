'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/server';

type RoleActionResult =
  | {
      ok: true;
      roleKey?: string;
      rolePermissions?: { role_key: string; permission_key: string }[];
    }
  | { error: string };

function trimmedRoleName(value: unknown) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name.length > 0 && name.length <= 40 ? name : null;
}

function actionError(
  error: { code?: string; message?: string } | null,
  fallback: string,
) {
  if (error?.code === '23505') return ptBR.settings.profiles.duplicateName;
  if (error?.message?.includes('role_in_use')) {
    return ptBR.settings.profiles.roleInUse;
  }
  if (error?.code === '42501') {
    return ptBR.settings.profiles.permissionError;
  }
  return fallback;
}

async function checkRoleManagementPermission() {
  const user = await getCurrentUser();
  return user.permissions.includes('users.manage');
}

function revalidateRolePages() {
  revalidatePath('/ajustes/usuarios');
  revalidatePath('/ajustes/usuarios/perfis');
}

export async function createRoleAction(
  rawName: unknown,
): Promise<RoleActionResult> {
  if (!(await checkRoleManagementPermission())) {
    return { error: ptBR.settings.profiles.permissionError };
  }

  const name = trimmedRoleName(rawName);
  if (!name) return { error: ptBR.settings.profiles.invalidName };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('create_role', {
    p_name: name,
  });

  if (error || !data) {
    return {
      error: actionError(error, ptBR.settings.profiles.createError),
    };
  }

  revalidateRolePages();
  return { ok: true, roleKey: data };
}

export async function renameRoleAction(
  roleKey: string,
  rawName: unknown,
): Promise<RoleActionResult> {
  if (!(await checkRoleManagementPermission())) {
    return { error: ptBR.settings.profiles.permissionError };
  }

  const name = trimmedRoleName(rawName);
  if (!roleKey || !name) {
    return { error: ptBR.settings.profiles.invalidName };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('rename_role', {
    p_key: roleKey,
    p_name: name,
  });

  if (error) {
    return { error: actionError(error, ptBR.settings.profiles.renameError) };
  }

  revalidateRolePages();
  return { ok: true };
}

export async function deleteRoleAction(
  roleKey: string,
): Promise<RoleActionResult> {
  if (!(await checkRoleManagementPermission())) {
    return { error: ptBR.settings.profiles.permissionError };
  }
  if (!roleKey) return { error: ptBR.settings.profiles.deleteError };

  const supabase = await createClient();
  const { error } = await supabase.rpc('delete_role', {
    p_key: roleKey,
  });

  if (error) {
    return { error: actionError(error, ptBR.settings.profiles.deleteError) };
  }

  revalidateRolePages();
  return { ok: true };
}

export async function setRolePermissionAction(
  roleKey: string,
  permissionKey: string,
  enabled: boolean,
): Promise<RoleActionResult> {
  if (!(await checkRoleManagementPermission())) {
    return { error: ptBR.settings.profiles.permissionError };
  }
  if (!roleKey || !permissionKey || typeof enabled !== 'boolean') {
    return { error: ptBR.settings.profiles.permissionSaveError };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_role_permission', {
    p_role: roleKey,
    p_permission: permissionKey,
    p_enabled: enabled,
  });

  if (error) {
    return {
      error: actionError(error, ptBR.settings.profiles.permissionSaveError),
    };
  }

  const { data: rolePermissions, error: permissionsError } = await supabase
    .from('role_permissions')
    .select('role_key, permission_key')
    .eq('role_key', roleKey);

  if (permissionsError) {
    return {
      error: actionError(
        permissionsError,
        ptBR.settings.profiles.permissionSaveError,
      ),
    };
  }

  revalidateRolePages();
  return { ok: true, rolePermissions: rolePermissions ?? [] };
}
