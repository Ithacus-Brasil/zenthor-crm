import { notFound } from 'next/navigation';
import { SettingsPageHeader } from '@/components/settings/settings-page-header';
import { CrmCostsManager } from '@/components/settings/crm-costs-manager';
import { requireAccess } from '@/lib/auth/require-access';
import { ptBR } from '@/lib/i18n/pt-BR';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { createClient } from '@/lib/supabase/server';

export default async function CostsSettingsPage() {
  const user = await requireAccess('/ajustes');

  if (!canAccessSettingsTab('/ajustes/custos', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const [settingsResult, fixedCostsResult] = await Promise.all([
    supabase
      .from('cost_settings')
      .select('usd_brl_rate, ai_budget_usd')
      .eq('id', 1)
      .maybeSingle(),
    supabase
      .from('fixed_costs')
      .select('id, name, amount, currency, sort_order')
      .order('sort_order')
      .order('name'),
  ]);

  return (
    <div className="w-full space-y-6">
      <SettingsPageHeader
        description={ptBR.settings.costs.description}
        title={ptBR.settings.costs.title}
      />
      {settingsResult.error || fixedCostsResult.error ? (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-[13px] text-alerta"
        >
          {ptBR.settings.costs.loadError}
        </p>
      ) : null}
      <CrmCostsManager
        fixedCosts={fixedCostsResult.data ?? []}
        settings={
          settingsResult.data ?? {
            usd_brl_rate: 5.4,
            ai_budget_usd: 30,
          }
        }
      />
    </div>
  );
}
