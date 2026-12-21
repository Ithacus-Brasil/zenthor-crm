import 'server-only';

import {
  AGENT_SETTINGS_COLUMNS,
  buildPhotoCounts,
  toCatalogStatus,
  toAgentConfig,
  toInventoryItems,
} from '@zenthor/ai';
import type { Database, Tables } from '@zenthor/db';
import type { SupabaseClient } from '@supabase/supabase-js';
import { queryInBatches } from '@/lib/utils';

export async function loadAgentInputs(supabase: SupabaseClient<Database>) {
  const [
    settingsResult,
    paymentMethodsResult,
    faqsResult,
    storeResult,
    openingHoursResult,
    holidaysResult,
    profilesResult,
    sellerNotesResult,
    productsResult,
  ] = await Promise.all([
    supabase
      .from('ai_settings')
      .select(AGENT_SETTINGS_COLUMNS)
      .eq('id', 1)
      .single(),
    supabase
      .from('payment_methods')
      .select('key, label, requires_down_payment, allows_installments')
      .eq('enabled', true)
      .order('position'),
    supabase.from('ai_faqs').select('*').order('position'),
    supabase.from('store_settings').select('*').single(),
    supabase.from('opening_hours').select('*').order('weekday'),
    supabase.from('holidays').select('*').order('date'),
    supabase.from('profiles').select('full_name').eq('active', true),
    supabase.from('product_seller_notes').select('product_id, notes'),
    supabase
      .from('products')
      .select('*')
      .order('position')
      .order('brand')
      .order('model')
      .order('version'),
  ]);

  if (
    settingsResult.error ||
    !settingsResult.data ||
    paymentMethodsResult.error ||
    faqsResult.error ||
    storeResult.error ||
    !storeResult.data ||
    openingHoursResult.error ||
    holidaysResult.error ||
    profilesResult.error ||
    sellerNotesResult.error ||
    productsResult.error
  ) {
    throw new Error('Could not load AI test chat data.');
  }

  const products = productsResult.data;
  const productIds = products.map(({ id }) => id);
  let variants: Tables<'product_variants'>[] = [];
  let media: Pick<Tables<'product_media'>, 'product_id' | 'variant_id'>[] = [];

  if (productIds.length > 0) {
    try {
      const [variantRows, mediaRows] = await Promise.all([
        queryInBatches(productIds, (ids) =>
          supabase
            .from('product_variants')
            .select('*')
            .in('product_id', ids)
            .order('color'),
        ),
        queryInBatches(productIds, (ids) =>
          supabase
            .from('product_media')
            .select('product_id, variant_id')
            .eq('kind', 'image')
            .in('product_id', ids),
        ),
      ]);
      variants = variantRows;
      media = mediaRows;
    } catch {
      throw new Error('Could not load AI test chat inventory.');
    }
  }

  const config = toAgentConfig({
    settings: settingsResult.data,
    paymentMethods: paymentMethodsResult.data,
    faqs: faqsResult.data,
    store: storeResult.data,
    openingHours: openingHoursResult.data,
    holidays: holidaysResult.data,
    sellerFirstNames: profilesResult.data.map(({ full_name }) => full_name),
    sellerNotes: sellerNotesResult.data,
    catalog: toCatalogStatus(products, variants),
  });
  const photoCounts = buildPhotoCounts(media);

  return {
    config,
    inventory: toInventoryItems(
      products.filter((product) => product.active),
      variants,
    ),
    photoCounts,
  };
}
