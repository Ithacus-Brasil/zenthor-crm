import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { SourcesForm } from '@/components/settings/sources-forms';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function SourcesPage() {
  const user = await requireAccess('/ajustes');

  if (!canAccessSettingsTab('/ajustes/origens', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const { data: sources, error } = await supabase
    .from('source_details')
    .select('id, source_type, label, active')
    .order('source_type')
    .order('label');

  return (
    <div className="w-full space-y-4">
      <PageHeader
        className="mb-4"
        subtitle={ptBR.settings.sources.description}
        title={ptBR.settings.sources.title}
      />
      {error ? (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-size-label text-alerta"
        >
          {ptBR.settings.sources.loadError}
        </p>
      ) : null}
      <SourcesForm
        editable={user.permissions.includes('settings.edit')}
        sources={sources ?? []}
      />
    </div>
  );
}
