import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { TagsForm } from '@/components/settings/tags-forms';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function TagsPage() {
  const user = await requireAccess('/ajustes');

  if (!canAccessSettingsTab('/ajustes/etiquetas', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const { data: tags, error } = await supabase
    .from('tags')
    .select('id, name, color')
    .order('name');

  return (
    <div className="w-full space-y-4">
      <PageHeader
        className="mb-4"
        subtitle={ptBR.settings.tags.description}
        title={ptBR.settings.tags.title}
      />
      {error ? (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-size-label text-alerta"
        >
          {ptBR.settings.tags.loadError}
        </p>
      ) : null}
      <TagsForm
        editable={user.permissions.includes('templates.edit')}
        tags={tags ?? []}
      />
    </div>
  );
}
