import { notFound } from 'next/navigation';
import { AutomationMessagesSettings } from '@/components/settings/automation-messages-settings';
import { requireAccess } from '@/lib/auth/require-access';
import { ptBR } from '@/lib/i18n/pt-BR';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { createClient } from '@/lib/supabase/server';

function timingObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

export default async function AutomatedMessagesPage() {
  const user = await requireAccess('/ajustes');
  const pagePath = '/ajustes/mensagens-automaticas';
  if (!canAccessSettingsTab(pagePath, user.permissions)) notFound();

  const supabase = await createClient();
  const [settingsResult, automationResult, storeResult] = await Promise.all([
    supabase
      .from('app_settings')
      .select('automations_enabled')
      .eq('id', 1)
      .maybeSingle(),
    supabase
      .from('automation_messages')
      .select('code, enabled, template, timing')
      .in('code', ['M5', 'M6']),
    supabase
      .from('store_settings')
      .select('store_name')
      .eq('id', 1)
      .maybeSingle(),
  ]);
  const m5 = automationResult.data?.find(({ code }) => code === 'M5');
  const m6 = automationResult.data?.find(({ code }) => code === 'M6');
  const m5Timing = timingObject(m5?.timing);
  const m6Timing = timingObject(m6?.timing);
  const hasError =
    settingsResult.error || automationResult.error || storeResult.error;

  return (
    <div className="w-full space-y-6">
      {hasError ? (
        <p
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-[13px] text-alerta"
          role="alert"
        >
          {ptBR.settings.automations.loadError}
        </p>
      ) : null}
      <AutomationMessagesSettings
        canEditGlobal={user.permissions.includes('settings.edit')}
        globalEnabled={settingsResult.data?.automations_enabled ?? true}
        m5={{
          enabled: m5?.enabled ?? false,
          template:
            m5?.template ??
            'Bom dia, {name}! Sua visita é hoje às {time} na {store_name}.',
          at: typeof m5Timing.at === 'string' ? m5Timing.at : '08:00',
        }}
        m6={{
          enabled: m6?.enabled ?? false,
          template:
            m6?.template ??
            'Oi, {name}! Sua visita é às {time} na {store_name}.',
          minutesBefore:
            typeof m6Timing.minutes_before === 'number'
              ? m6Timing.minutes_before
              : 30,
        }}
        storeName={storeResult.data?.store_name ?? 'Zenthor EV'}
      />
    </div>
  );
}
