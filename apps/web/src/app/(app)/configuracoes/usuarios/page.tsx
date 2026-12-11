import { notFound } from 'next/navigation';
import { NewUserForm, UsersTable } from '@/components/settings/users-forms';
import { SettingsSubnav } from '@/components/settings/settings-subnav';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';
import { canAccessSettingsTab } from '@/lib/settings/navigation';

export default async function UsuariosPage() {
  const user = await requireAccess('/configuracoes');

  if (
    !canAccessSettingsTab('/configuracoes/usuarios', user.permissions)
  ) {
    notFound();
  }

  const supabase = await createClient();
  const { data: profiles, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, role_key, active')
    .order('full_name');

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <SettingsSubnav
        activeHref="/configuracoes/usuarios"
        permissions={user.permissions}
      />
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold text-neutral-950">
          {ptBR.settings.users.title}
        </h1>
        <p className="text-neutral-600">{ptBR.settings.users.description}</p>
      </header>
      {error ? (
        <p aria-live="polite" className="text-sm text-red-700">
          {ptBR.settings.users.loadError}
        </p>
      ) : null}
      <UsersTable currentUserId={user.id} profiles={profiles ?? []} />
      <NewUserForm />
    </div>
  );
}
