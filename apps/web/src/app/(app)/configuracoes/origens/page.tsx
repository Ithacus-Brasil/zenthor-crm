import { notFound } from 'next/navigation';
import { SourcesForm } from '@/components/settings/sources-forms';
import { SettingsSubnav } from '@/components/settings/settings-subnav';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function SourcesPage() {
  const user = await requireAccess('/configuracoes');

  if (!canAccessSettingsTab('/configuracoes/origens', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const { data: sources, error } = await supabase
    .from('source_details')
    .select('id, source_type, label, active')
    .order('source_type')
    .order('label');

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <SettingsSubnav
        activeHref="/configuracoes/origens"
        permissions={user.permissions}
      />
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold text-neutral-950">
          {ptBR.settings.sources.title}
        </h1>
        <p className="text-neutral-600">
          {ptBR.settings.sources.description}
        </p>
      </header>
      {error ? (
        <p aria-live="polite" className="text-sm text-red-700">
          {ptBR.settings.sources.loadError}
        </p>
      ) : null}
      <SourcesForm sources={sources ?? []} />
    </div>
  );
}
