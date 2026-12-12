import { notFound } from 'next/navigation';
import { SettingsPageHeader } from '@/components/settings/settings-page-header';
import { NewUserForm, UsersTable } from '@/components/settings/users-forms';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function UsuariosPage() {
  const user = await requireAccess('/ajustes');

  if (!canAccessSettingsTab('/ajustes/usuarios', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const { data: profiles, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, role_key, active')
    .order('full_name');

  return (
    <div className="w-full space-y-6">
      <SettingsPageHeader
        description={ptBR.settings.users.description}
        title={ptBR.settings.users.title}
      />
      {error ? (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-[13px] text-alerta"
        >
          {ptBR.settings.users.loadError}
        </p>
      ) : null}
      <UsersTable currentUserId={user.id} profiles={profiles ?? []} />
      <NewUserForm />
    </div>
  );
}
