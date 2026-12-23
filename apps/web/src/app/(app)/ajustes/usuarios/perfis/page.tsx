import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { RoleProfiles } from '@/components/settings/role-profiles';
import type { ProfilePermission } from '@/components/settings/role-profiles';
import { UsersSettingsTabs } from '@/components/settings/users-settings-tabs';
import { requireAccess } from '@/lib/auth/require-access';
import { ptBR } from '@/lib/i18n/pt-BR';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { sortRoleOptions } from '@/lib/settings/roles';
import { createClient } from '@/lib/supabase/server';

export default async function ProfilesSettingsPage() {
  const user = await requireAccess('/ajustes');

  if (!canAccessSettingsTab('/ajustes/usuarios/perfis', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const [
    { data: roles, error: rolesError },
    { data: permissions, error: permissionsError },
    { data: rolePermissions, error: rolePermissionsError },
    { data: profiles, error: profilesError },
  ] = await Promise.all([
    supabase.from('roles').select('key, name_pt, is_system'),
    supabase
      .from('permissions')
      .select('key, area, label_pt, description_pt, position, requires')
      .order('position')
      .order('key'),
    supabase.from('role_permissions').select('role_key, permission_key'),
    supabase.from('profiles').select('role_key'),
  ]);

  const userCounts = (profiles ?? []).reduce<Record<string, number>>(
    (counts, { role_key }) => {
      counts[role_key] = (counts[role_key] ?? 0) + 1;
      return counts;
    },
    {},
  );
  const loadError =
    rolesError || permissionsError || rolePermissionsError || profilesError;

  return (
    <div className="w-full min-w-0 space-y-4">
      <PageHeader
        className="mb-4"
        subtitle={ptBR.settings.profiles.description}
        title={ptBR.settings.profiles.title}
      />
      <UsersSettingsTabs active="profiles" />
      {loadError ? (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-size-label text-alerta"
        >
          {ptBR.settings.profiles.loadingError}
        </p>
      ) : null}
      <RoleProfiles
        permissions={(permissions ?? []) as ProfilePermission[]}
        rolePermissions={rolePermissions ?? []}
        roles={sortRoleOptions(
          (roles ?? []).map((role) => ({
            ...role,
            is_system: role.is_system ?? false,
          })),
        )}
        userCounts={userCounts}
      />
    </div>
  );
}
