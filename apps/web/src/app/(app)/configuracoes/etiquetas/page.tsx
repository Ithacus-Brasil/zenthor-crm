import { notFound } from 'next/navigation';
import { TagsForm } from '@/components/settings/tags-forms';
import { SettingsSubnav } from '@/components/settings/settings-subnav';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function TagsPage() {
  const user = await requireAccess('/configuracoes');

  if (!canAccessSettingsTab('/configuracoes/etiquetas', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const { data: tags, error } = await supabase
    .from('tags')
    .select('id, name, color')
    .order('name');

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <SettingsSubnav
        activeHref="/configuracoes/etiquetas"
        permissions={user.permissions}
      />
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold text-marinho">
          {ptBR.settings.tags.title}
        </h1>
        <p className="text-texto2">{ptBR.settings.tags.description}</p>
      </header>
      {error ? (
        <p aria-live="polite" className="text-sm text-alerta bg-alerta/8">
          {ptBR.settings.tags.loadError}
        </p>
      ) : null}
      <TagsForm tags={tags ?? []} />
    </div>
  );
}
