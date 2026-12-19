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
      .select('automations_enabled, auto_lost_days')
      .eq('id', 1)
      .maybeSingle(),
    supabase
      .from('automation_messages')
      .select('code, enabled, template, timing')
      .in('code', ['M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11']),
    supabase
      .from('store_settings')
      .select('store_name')
      .eq('id', 1)
      .maybeSingle(),
  ]);
  const m5 = automationResult.data?.find(({ code }) => code === 'M5');
  const m6 = automationResult.data?.find(({ code }) => code === 'M6');
  const m7 = automationResult.data?.find(({ code }) => code === 'M7');
  const m8 = automationResult.data?.find(({ code }) => code === 'M8');
  const m9 = automationResult.data?.find(({ code }) => code === 'M9');
  const m10 = automationResult.data?.find(({ code }) => code === 'M10');
  const m11 = automationResult.data?.find(({ code }) => code === 'M11');
  const m5Timing = timingObject(m5?.timing);
  const m6Timing = timingObject(m6?.timing);
  const m7Timing = timingObject(m7?.timing);
  const m9Timing = timingObject(m9?.timing);
  const m10Timing = timingObject(m10?.timing);
  const m9Days = Array.isArray(m9Timing.days)
    ? m9Timing.days.filter(
        (day): day is number =>
          typeof day === 'number' && Number.isInteger(day),
      )
    : [1, 3, 7];
  const hasError =
    settingsResult.error || automationResult.error || storeResult.error;

  return (
    <div className="w-full space-y-4">
      {hasError ? (
        <p
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-size-label text-alerta"
          role="alert"
        >
          {ptBR.settings.automations.loadError}
        </p>
      ) : null}
      <AutomationMessagesSettings
        canEditGlobal={user.permissions.includes('settings.edit')}
        canEditTemplates={user.permissions.includes('templates.edit')}
        globalEnabled={settingsResult.data?.automations_enabled ?? true}
        autoLostDays={settingsResult.data?.auto_lost_days ?? 7}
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
        m7={{
          enabled: m7?.enabled ?? false,
          template:
            m7?.template ??
            'Oi, {name}! Obrigado pela visita ontem na {store_name}. Ficou alguma dúvida sobre a {model}? Posso te ajudar com mais alguma informação.',
          at: typeof m7Timing.at === 'string' ? m7Timing.at : '10:00',
        }}
        m8={{
          enabled: m8?.enabled ?? false,
          template:
            m8?.template ??
            'Oi, {name}! Sentimos sua falta hoje na {store_name}. Quer remarcar a visita? É só me dizer o melhor dia e horário.',
        }}
        m9={{
          enabled: m9?.enabled ?? false,
          template:
            m9?.template ??
            'Oi, {name}! Passando para saber se ficou alguma dúvida sobre a {model}. Se quiser, separo uma para você testar na loja. A gente atende de segunda a sábado.',
          days: m9Days.length === 3 ? m9Days : [1, 3, 7],
        }}
        m10={{
          enabled: m10?.enabled ?? false,
          template: m10?.template ?? ptBR.settings.automations.m10Template,
          at: typeof m10Timing.at === 'string' ? m10Timing.at : '10:00',
        }}
        m11={{
          enabled: m11?.enabled ?? false,
          template: m11?.template ?? ptBR.settings.automations.m11Template,
        }}
        storeName={storeResult.data?.store_name ?? 'Zenthor EV'}
      />
    </div>
  );
}
