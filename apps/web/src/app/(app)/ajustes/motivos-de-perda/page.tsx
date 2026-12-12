import { notFound } from 'next/navigation';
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
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold text-marinho">
          {ptBR.settings.lostReasons.title}
        </h1>
        <p className="text-texto2">{ptBR.settings.lostReasons.description}</p>
      </header>
      {error ? (
        <p aria-live="polite" className="text-sm text-alerta bg-alerta/8">
          {ptBR.settings.lostReasons.loadError}
        </p>
      ) : null}
      <LostReasonsForm reasons={reasons ?? []} />
    </div>
  );
}
