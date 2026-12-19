import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { LostReasonsForm } from '@/components/settings/lost-reasons-forms';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function LostReasonsPage() {
  const user = await requireAccess('/ajustes');

  if (!canAccessSettingsTab('/ajustes/motivos-de-perda', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const { data: reasons, error } = await supabase
    .from('lost_reasons')
    .select('id, label, system_kind, recovery_delay_days, active, position')
    .order('position');

  return (
    <div className="w-full space-y-4">
      <PageHeader
        className="mb-4"
        subtitle={ptBR.settings.lostReasons.description}
        title={ptBR.settings.lostReasons.title}
      />
      {error ? (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-size-label text-alerta"
        >
          {ptBR.settings.lostReasons.loadError}
        </p>
      ) : null}
      <LostReasonsForm
        editable={user.permissions.includes('settings.edit')}
        reasons={reasons ?? []}
      />
    </div>
  );
}
