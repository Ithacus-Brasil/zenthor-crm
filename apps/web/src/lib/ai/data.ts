import { AGENT_SETTINGS_COLUMNS } from '@zenthor/ai';
import type { Database, Tables } from '@zenthor/db';
import { createClient } from '@/lib/supabase/server';

export type AiSettingsRow = Omit<
  Database['public']['Tables']['ai_settings']['Row'],
  'payment_methods'
>;
export type AiFaqRow = Database['public']['Tables']['ai_faqs']['Row'];
export type AiPaymentMethodRow = Pick<
  Tables<'payment_methods'>,
  | 'key'
  | 'label'
  | 'enabled'
  | 'requires_down_payment'
  | 'allows_installments'
  | 'position'
>;

export type AiProfileRow = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'active' | 'full_name' | 'id' | 'role_key' | 'rr_enabled' | 'rr_order'
>;
export type AiWorkshopProfileRow = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'full_name'
>;

const timezone = 'America/Sao_Paulo';

function dateParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone: timezone,
    year: 'numeric',
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );

  return {
    day: Number(values.day),
    key: `${values.year}-${values.month}-${values.day}`,
    month: Number(values.month),
    year: Number(values.year),
  };
}

export function formatAiLastUpdated(
  updatedAt: string,
  author: string,
  now = new Date(),
) {
  const updated = new Date(updatedAt);
  const updatedParts = dateParts(updated);
  const nowParts = dateParts(now);
  const yesterday = new Date(
    Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day - 1, 12),
  );
  const yesterdayKey = dateParts(yesterday).key;
  const relativeDate =
    updatedParts.key === nowParts.key
      ? 'hoje'
      : updatedParts.key === yesterdayKey
        ? 'ontem'
        : `${String(updatedParts.day).padStart(2, '0')}/${String(
            updatedParts.month,
          ).padStart(2, '0')}`;
  const time = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    timeZone: timezone,
  }).format(updated);

  return `Última alteração: ${author}, ${relativeDate} às ${time}`;
}

export async function loadAiSettingsData() {
  const supabase = await createClient();
  const { data: settings, error } = await supabase
    .from('ai_settings')
    .select(AGENT_SETTINGS_COLUMNS)
    .eq('id', 1)
    .single();

  if (error || !settings) {
    throw new Error('Could not load AI settings');
  }

  let author = 'Sistema';
  if (settings.updated_by) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', settings.updated_by)
      .maybeSingle();
    author = profile?.full_name || author;
  }

  return {
    settings,
    updatedLabel: formatAiLastUpdated(settings.updated_at, author),
  };
}

export async function loadPaymentMethods(): Promise<AiPaymentMethodRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('payment_methods')
    .select(
      'key, label, enabled, requires_down_payment, allows_installments, position',
    )
    .order('position');

  if (error) throw new Error('Could not load payment methods');

  return data ?? [];
}

export async function loadAiFaqs() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('ai_faqs')
    .select('*')
    .order('position');
  if (error) throw new Error('Could not load AI FAQs');

  return data ?? [];
}

export async function loadProductSellerNotes() {
  const supabase = await createClient();
  const [productsResult, notesResult] = await Promise.all([
    supabase
      .from('products')
      .select('id, brand, model, version')
      .eq('active', true)
      .order('position')
      .order('brand')
      .order('model')
      .order('version'),
    supabase.from('product_seller_notes').select('product_id, notes'),
  ]);

  if (productsResult.error || notesResult.error) {
    throw new Error('Could not load product seller notes');
  }

  const notesByProductId = new Map(
    (notesResult.data ?? []).map(
      ({ product_id, notes }) => [product_id, notes] as const,
    ),
  );

  return (productsResult.data ?? []).map((product) => ({
    productId: product.id,
    label: [product.brand, product.model, product.version]
      .filter(Boolean)
      .join(' '),
    notes: notesByProductId.get(product.id) ?? '',
  }));
}

export async function loadAiRoundRobinProfiles() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role_key, active, rr_enabled, rr_order')
    .eq('active', true)
    .in('role_key', ['seller', 'manager', 'admin']);

  if (error) throw new Error('Could not load AI round-robin profiles');

  return (data ?? []).sort((left, right) => {
    if (left.rr_enabled !== right.rr_enabled) return left.rr_enabled ? -1 : 1;
    if (left.rr_order !== null && right.rr_order !== null) {
      return left.rr_order - right.rr_order;
    }
    if (left.rr_order !== null) return -1;
    if (right.rr_order !== null) return 1;
    return left.full_name.localeCompare(right.full_name, 'pt-BR');
  });
}

export async function loadAiWorkshopProfiles(): Promise<
  AiWorkshopProfileRow[]
> {
  const supabase = await createClient();
  const { data: permissionRows, error: permissionError } = await supabase
    .from('role_permissions')
    .select('role_key')
    .eq('permission_key', 'contacts.view_all');

  if (permissionError) {
    throw new Error('Could not load workshop responsibility permissions');
  }

  const roles = [
    ...new Set((permissionRows ?? []).map(({ role_key }) => role_key)),
  ];
  if (roles.length === 0) return [];

  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name')
    .eq('active', true)
    .in('role_key', roles)
    .order('full_name');

  if (error) throw new Error('Could not load workshop responsibility profiles');

  return data ?? [];
}
