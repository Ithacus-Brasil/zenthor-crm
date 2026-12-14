import { notFound } from 'next/navigation';
import { SettingsPageHeader } from '@/components/settings/settings-page-header';
import { SystemMonitorPanel } from '@/components/settings/system-monitor-panel';
import { requireAccess } from '@/lib/auth/require-access';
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
  const { data, error } = await supabase.rpc('system_status');
  const status = error ? null : parseSystemStatus(data);

  return (
    <div className="w-full space-y-6">
      <SettingsPageHeader
        description={ptBR.settings.system.description}
        title={ptBR.settings.system.title}
      />
      {status ? (
        <SystemMonitorPanel status={status} />
      ) : (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-[13px] text-alerta"
        >
          {ptBR.settings.system.loadError}
        </p>
      )}
    </div>
  );
}
