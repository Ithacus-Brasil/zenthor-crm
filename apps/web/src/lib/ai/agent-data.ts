import 'server-only';

import { toAgentConfig, toInventoryItems } from '@zenthor/ai';
import type { Database, Tables } from '@zenthor/db';
import type { SupabaseClient } from '@supabase/supabase-js';
import { photoCountKey } from './simulation-env';

export async function loadAgentInputs(supabase: SupabaseClient<Database>) {
  const [
    settingsResult,
    rulesResult,
    faqsResult,
    storeResult,
    openingHoursResult,
    holidaysResult,
    productsResult,
    savedFilesResult,
  ] = await Promise.all([
    supabase.from('ai_settings').select('*').eq('id', 1).single(),
    supabase.from('ai_rules').select('*').order('position'),
    supabase.from('ai_faqs').select('*').order('position'),
    supabase.from('store_settings').select('*').single(),
    supabase.from('opening_hours').select('*').order('weekday'),
    supabase.from('holidays').select('*').order('date'),
    supabase
      .from('products')
      .select('*')
      .eq('active', true)
      .order('position')
      .order('brand')
      .order('model')
      .order('version'),
    supabase
      .from('saved_files')
      .select('id')
      .eq('category', 'catalog')
      .eq('ai_can_send', true),
  ]);

  if (
    settingsResult.error ||
    !settingsResult.data ||
    rulesResult.error ||
    faqsResult.error ||
    storeResult.error ||
    !storeResult.data ||
    openingHoursResult.error ||
    holidaysResult.error ||
    productsResult.error ||
    savedFilesResult.error
  ) {
    throw new Error('Could not load AI test chat data.');
  }

  const products = productsResult.data;
  const productIds = products.map(({ id }) => id);
  let variants: Tables<'product_variants'>[] = [];
  let media: Pick<Tables<'product_media'>, 'product_id' | 'variant_id'>[] = [];

  if (productIds.length > 0) {
    const [variantsResult, mediaResult] = await Promise.all([
      supabase
        .from('product_variants')
        .select('*')
        .in('product_id', productIds)
        .order('color'),
      supabase
        .from('product_media')
        .select('product_id, variant_id')
        .in('product_id', productIds),
    ]);

    if (variantsResult.error || mediaResult.error) {
      throw new Error('Could not load AI test chat inventory.');
    }

    variants = variantsResult.data;
    media = mediaResult.data;
  }

  const rules = [...rulesResult.data].sort((left, right) => {
    const kindOrder = { never: 0, conduct: 1 };
    return (
      kindOrder[left.kind] - kindOrder[right.kind] ||
      left.position - right.position
    );
  });
  const config = toAgentConfig({
    settings: settingsResult.data,
    rules,
    faqs: faqsResult.data,
    store: storeResult.data,
    openingHours: openingHoursResult.data,
    holidays: holidaysResult.data,
  });
  const photoCounts = new Map<string, number>();
  for (const row of media) {
    const key = photoCountKey(row.product_id, row.variant_id);
    photoCounts.set(key, (photoCounts.get(key) ?? 0) + 1);
  }

  return {
    config,
    inventory: toInventoryItems(products, variants),
    photoCounts,
    catalogFileIds: savedFilesResult.data.map(({ id }) => id),
  };
}
