import { AiStoreSummary } from '@/components/ai/ai-basic-forms';
import { loadAiSettingsData } from '@/lib/ai/data';
import { createClient } from '@/lib/supabase/server';

function todayInSaoPaulo() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

export default async function AiStorePage() {
  const [{ settings, updatedLabel }, supabase] = await Promise.all([
    loadAiSettingsData(),
    createClient(),
  ]);
  const [{ data: store }, { data: openingHours }, { data: holidays }] =
    await Promise.all([
      supabase
        .from('store_settings')
        .select('store_name, address, map_link, phone')
        .eq('id', 1)
        .maybeSingle(),
      supabase
        .from('opening_hours')
        .select('weekday, opens_at, closes_at, closed')
        .order('weekday'),
      supabase
        .from('holidays')
        .select('id, date, label')
        .gte('date', todayInSaoPaulo())
        .order('date'),
    ]);

  return (
    <AiStoreSummary
      holidays={holidays ?? []}
      openingHours={openingHours ?? []}
      settings={settings}
      store={{
        store_name: store?.store_name ?? '',
        address: store?.address ?? null,
        map_link: store?.map_link ?? null,
        phone: store?.phone ?? null,
      }}
      updatedLabel={updatedLabel}
    />
  );
}
