import { Card } from '@/components/ui/card';
import {
  HolidaysPanel,
  OpeningHoursForm,
  StoreInfoForm,
} from '@/components/settings/store-forms';
import { SettingsSubnav } from '@/components/settings/settings-subnav';
import { requireAccess } from '@/lib/auth/require-access';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function LojaPage() {
  const user = await requireAccess('/configuracoes');
  const supabase = await createClient();
  const [
    { data: store, error: storeError },
    { data: hours, error: hoursError },
    { data: holidays, error: holidaysError },
  ] = await Promise.all([
    supabase
      .from('store_settings')
      .select('store_name, legal_name, address, map_link, phone')
      .eq('id', 1)
      .maybeSingle(),
    supabase
      .from('opening_hours')
      .select('weekday, opens_at, closes_at, closed')
      .order('weekday'),
    supabase.from('holidays').select('id, date, label').order('date'),
  ]);
  const hoursByWeekday = new Map(
    (hours ?? []).map((hour) => [hour.weekday, hour] as const),
  );
  const openingHours = Array.from({ length: 7 }, (_, weekday) => {
    const hour = hoursByWeekday.get(weekday);

    return {
      weekday,
      closed: hour?.closed ?? false,
      opens_at: hour?.opens_at ?? null,
      closes_at: hour?.closes_at ?? null,
    };
  });
  const storeInfo = {
    store_name: store?.store_name ?? '',
    legal_name: store?.legal_name ?? null,
    address: store?.address ?? null,
    map_link: store?.map_link ?? null,
    phone: store?.phone ?? null,
  };
  const editable = user.permissions.includes('settings.edit');

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <SettingsSubnav
        activeHref="/configuracoes/loja"
        showUsers={user.permissions.includes('users.manage')}
      />
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold text-neutral-950">
          {ptBR.settings.store.title}
        </h1>
        <p className="text-neutral-600">{ptBR.settings.store.description}</p>
      </header>
      {storeError || hoursError || holidaysError ? (
        <Card className="border-red-200 p-4 text-sm text-red-700">
          {ptBR.settings.store.loadError}
        </Card>
      ) : null}
      <div className="space-y-5">
        <StoreInfoForm
          editable={editable}
          key={JSON.stringify(storeInfo)}
          store={storeInfo}
        />
        <OpeningHoursForm
          editable={editable}
          hours={openingHours}
          key={JSON.stringify(openingHours)}
        />
        <HolidaysPanel editable={editable} holidays={holidays ?? []} />
      </div>
    </div>
  );
}
