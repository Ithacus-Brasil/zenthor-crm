import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { NewUserAction, UsersTable } from '@/components/settings/users-forms';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';
import { sortRoleOptions } from '@/lib/settings/roles';
import { UsersSettingsTabs } from '@/components/settings/users-settings-tabs';

export default async function UsuariosPage() {
  const user = await requireAccess('/ajustes');

  if (!canAccessSettingsTab('/ajustes/usuarios', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const [{ data: profiles, error }, { data: roles, error: rolesError }] =
    await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, email, role_key, active')
        .order('full_name'),
      supabase.from('roles').select('key, name_pt, is_system'),
    ]);
  const orderedRoles = sortRoleOptions(
    (roles ?? []).map((role) => ({
      ...role,
      is_system: role.is_system ?? false,
    })),
  );

  return (
    <div className="w-full space-y-4">
      <PageHeader
        className="mb-4"
        actions={<NewUserAction roles={orderedRoles} />}
        subtitle={ptBR.settings.users.description}
        title={ptBR.settings.users.title}
      />
      <UsersSettingsTabs active="users" />
      {error || rolesError ? (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-size-label text-alerta"
        >
          {ptBR.settings.users.loadError}
        </p>
      ) : null}
      <UsersTable
        currentUserId={user.id}
        profiles={profiles ?? []}
        roles={orderedRoles}
      />
    </div>
  );
}
