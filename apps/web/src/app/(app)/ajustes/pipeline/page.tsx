import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { PipelineSettings } from '@/components/settings/pipeline-forms';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function PipelinePage() {
  const user = await requireAccess('/ajustes');

  if (!canAccessSettingsTab('/ajustes/pipeline', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const [
    { data: stages, error: stagesError },
    { data: appSettings, error: settingsError },
  ] = await Promise.all([
    supabase
      .from('pipeline_stages')
      .select('id, name, phase, position, system_kind, active')
      .order('phase')
      .order('position'),
    supabase
      .from('app_settings')
      .select(
        'auto_lost_days, qualified_alert_minutes, unanswered_alert_minutes',
      )
      .eq('id', 1)
      .maybeSingle(),
  ]);

  return (
    <div className="w-full space-y-4">
      <PageHeader
        className="mb-4"
        subtitle={ptBR.settings.pipeline.description}
        title={ptBR.settings.pipeline.title}
      />
      {stagesError || settingsError ? (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-size-label text-alerta"
        >
          {ptBR.settings.pipeline.loadError}
        </p>
      ) : null}
      <PipelineSettings
        autoLostDays={appSettings?.auto_lost_days ?? 7}
        canEditSettings={user.permissions.includes('settings.edit')}
        canEditStages={user.permissions.includes('stages.edit')}
        qualifiedAlertMinutes={appSettings?.qualified_alert_minutes ?? 30}
        stages={stages ?? []}
        unansweredAlertMinutes={appSettings?.unanswered_alert_minutes ?? 30}
      />
    </div>
  );
}
