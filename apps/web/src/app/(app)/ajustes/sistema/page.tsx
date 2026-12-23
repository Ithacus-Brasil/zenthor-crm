import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { DemoDataCard } from '@/components/settings/demo-data-card';
import { SystemMonitorPanel } from '@/components/settings/system-monitor-panel';
import { requireAccess } from '@/lib/auth/require-access';
import { parseDemoDataCounts } from '@/lib/demo-data';
import { ptBR } from '@/lib/i18n/pt-BR';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { parseSystemStatus } from '@/lib/settings/system-status';
import { createClient } from '@/lib/supabase/server';

export default async function SystemSettingsPage() {
  const user = await requireAccess('/ajustes');

  if (!canAccessSettingsTab('/ajustes/sistema', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const canManageSystem = user.permissions.includes('system.manage');
  const [statusResult, demoCountsResult] = await Promise.all([
    supabase.rpc('system_status'),
    canManageSystem ? supabase.rpc('demo_data_counts') : Promise.resolve(null),
  ]);
  const status = statusResult.error
    ? null
    : parseSystemStatus(statusResult.data);
  const demoCounts =
    demoCountsResult && !demoCountsResult.error
      ? parseDemoDataCounts(demoCountsResult.data)
      : null;

  return (
    <div className="w-full space-y-4">
      <PageHeader
        className="mb-4"
        subtitle={ptBR.settings.system.description}
        title={ptBR.settings.system.title}
      />
      {canManageSystem ? (
        <DemoDataCard counts={demoCounts} loadError={demoCounts === null} />
      ) : null}
      {status ? (
        <SystemMonitorPanel status={status} />
      ) : (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-size-label text-alerta"
        >
          {ptBR.settings.system.loadError}
        </p>
      )}
    </div>
  );
}
