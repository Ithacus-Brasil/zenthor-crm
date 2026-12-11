import { notFound } from 'next/navigation';
import { PipelineSettings } from '@/components/settings/pipeline-forms';
import { SettingsSubnav } from '@/components/settings/settings-subnav';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function PipelinePage() {
  const user = await requireAccess('/configuracoes');

  if (!canAccessSettingsTab('/configuracoes/pipeline', user.permissions)) {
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
      .select('auto_lost_days')
      .eq('id', 1)
      .maybeSingle(),
  ]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <SettingsSubnav
        activeHref="/configuracoes/pipeline"
        permissions={user.permissions}
      />
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold text-neutral-950">
          {ptBR.settings.pipeline.title}
        </h1>
        <p className="text-neutral-600">
          {ptBR.settings.pipeline.description}
        </p>
      </header>
      {stagesError || settingsError ? (
        <p aria-live="polite" className="text-sm text-red-700">
          {ptBR.settings.pipeline.loadError}
        </p>
      ) : null}
      <PipelineSettings
        autoLostDays={appSettings?.auto_lost_days ?? 7}
        canEditSettings={user.permissions.includes('settings.edit')}
        canEditStages={user.permissions.includes('stages.edit')}
        stages={stages ?? []}
      />
    </div>
  );
}
