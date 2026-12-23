import type { Tables } from '@zenthor/db';
import { zonedDayKey } from '@zenthor/core';

export const AGENT_SETTINGS_COLUMNS =
  'id, enabled, handoff_alert_minutes, handoff_notes, handoff_on_qualified, handoff_on_visit_scheduled, payment_condition, max_installments, can_state_prices, updated_at, updated_by, visit_cities, workshop_user_id, store_offering';

export type AiSettingsRow = Omit<Tables<'ai_settings'>, 'payment_methods'>;
export type AgentPaymentMethod = Pick<
  Tables<'payment_methods'>,
  'key' | 'label' | 'requires_down_payment' | 'allows_installments'
>;
export type OpeningHoursRow = Tables<'opening_hours'>;
export type CatalogStatus = {
  outOfStock: {
    productId: string;
    label: string;
    specs: string;
    acceptsFinancing: boolean;
  }[];
  discontinued: { label: string }[];
};

export type AgentConfigRows = {
  settings: AiSettingsRow;
  paymentMethods: AgentPaymentMethod[];
  faqs: Tables<'ai_faqs'>[];
  store: Tables<'store_settings'>;
  openingHours: Tables<'opening_hours'>[];
  holidays: Tables<'holidays'>[];
  sellerFirstNames?: string[];
  sellerNotes?: { product_id: string; notes: string }[];
  catalog?: CatalogStatus;
};

export type ProductRow = Tables<'products'>;
export type ProductVariantRow = Tables<'product_variants'>;

export type PurchaseType = 'own_use' | 'resale' | 'wholesale' | 'rental';
export type PaymentInterest = 'pix' | 'credit_card' | 'financing' | 'other';
export type ContactUsage = 'work' | 'leisure' | 'both';

export type ReplySlots = {
  name: string | null;
  city: string | null;
  model_interest: string | null;
  color: string | null;
  in_goiania: boolean | null;
  purchase_type: PurchaseType | null;
  payment_interest: PaymentInterest[];
  usage: ContactUsage | null;
  daily_distance_km: number | null;
};

export type ContactUpdate = {
  name?: string;
  city?: string;
  modelInterestProductId?: string;
  inGoiania?: boolean;
  purchaseType?: PurchaseType;
  paymentInterest?: PaymentInterest[];
  colorInterest?: string;
  usage?: ContactUsage;
  dailyDistanceKm?: number;
};

export type AgentConfig = {
  settings: AiSettingsRow;
  paymentMethods: AgentPaymentMethod[];
  faqs: { question: string; answer: string; enabled: boolean }[];
  store: {
    name: string;
    address: string | null;
    mapLink: string | null;
    phone: string | null;
  };
  openingHours: OpeningHoursRow[];
  upcomingHolidays: { date: string; label: string }[];
  sellerFirstNames: string[];
  sellerNotes: { productId: string; notes: string }[];
  catalog: CatalogStatus;
};

export type InventoryItem = {
  brand: string;
  productId: string;
  label: string;
  price: number | null;
  acceptsFinancing: boolean;
  specs: string;
  rangeKm?: number | null;
  maxLoadKg?: number | null;
  ipRating?: string | null;
  chargeCostBrl: number | null;
  colors: { variantId: string; color: string; quantity: number }[];
};

export type ContactSnapshot = {
  status: 'lead' | 'customer';
  name: string | null;
  nameFromProfile: boolean;
  city: string | null;
  modelInterest: { productId: string; label: string } | null;
  inGoiania: boolean | null;
  purchaseType: PurchaseType | null;
  paymentInterest: PaymentInterest[];
  colorInterest: string | null;
  usage: ContactUsage | null;
  dailyDistanceKm: number | null;
};

export type HistoryMessage = {
  direction: 'in' | 'out';
  senderKind: 'contact' | 'user' | 'ai' | 'automation' | 'system';
  type: string;
  body: string | null;
  caption: string | null;
  transcript: string | null;
  imageUrl: string | null;
  createdAt: string;
  deletedAt?: string | null;
};

function addDays(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function toSellerFirstNames(names: string[]): string[] {
  const firstNames = new Map<string, string>();

  for (const name of names) {
    const firstName = name.trim().split(/\s+/u, 1)[0] ?? '';
    if ([...firstName].length < 3) continue;

    const key = firstName
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLocaleLowerCase('pt-BR');
    if (!firstNames.has(key)) firstNames.set(key, firstName);
  }

  return [...firstNames.values()];
}

export function toAgentConfig(
  rows: AgentConfigRows,
  now = new Date(),
): AgentConfig {
  const today = zonedDayKey(now);
  const lastDay = addDays(today, 60);

  return {
    settings: rows.settings,
    paymentMethods: rows.paymentMethods,
    faqs: rows.faqs.map(({ question, answer, enabled }) => ({
      question,
      answer,
      enabled,
    })),
    store: {
      name: rows.store.store_name,
      address: rows.store.address,
      mapLink: rows.store.map_link,
      phone: rows.store.phone,
    },
    openingHours: rows.openingHours,
    sellerFirstNames: toSellerFirstNames(rows.sellerFirstNames ?? []),
    sellerNotes: (rows.sellerNotes ?? []).map(({ product_id, notes }) => ({
      productId: product_id,
      notes,
    })),
    catalog: rows.catalog ?? { outOfStock: [], discontinued: [] },
    upcomingHolidays: rows.holidays
      .filter(({ date }) => date >= today && date <= lastDay)
      .sort((left, right) => left.date.localeCompare(right.date))
      .map(({ date, label }) => ({ date, label })),
  };
}

export function toInventoryItems(
  products: ProductRow[],
  variants: ProductVariantRow[],
): InventoryItem[] {
  return products
    .filter((product) => product.active)
    .sort(
      (left, right) =>
        left.position - right.position ||
        [left.brand, left.model, left.version]
          .filter(Boolean)
          .join(' ')
          .localeCompare(
            [right.brand, right.model, right.version].filter(Boolean).join(' '),
            'pt-BR',
          ),
    )
    .map((product) => {
      const label = [product.brand, product.model, product.version]
        .filter(Boolean)
        .join(' ');
      const battery = [
        product.battery_voltage_v === null
          ? null
          : `${Number(product.battery_voltage_v)}V`,
        product.battery_capacity_ah === null
          ? null
          : `${Number(product.battery_capacity_ah)}Ah`,
        product.battery_type?.trim() || null,
      ].filter((value): value is string => value !== null);
      const features = product.features
        .map((feature) => feature.trim())
        .filter(Boolean);
      const specs = [
        battery.length === 0 ? null : battery.join(' '),
        product.range_km === null ? null : `autonomia ~${product.range_km} km`,
        product.max_load_kg === null
          ? null
          : `carga máx. ${product.max_load_kg} kg`,
        product.ip_rating?.trim() || null,
        product.charge_time?.trim()
          ? `recarga ${product.charge_time.trim()}`
          : null,
        product.has_bluetooth === null
          ? null
          : `Bluetooth: ${product.has_bluetooth ? 'sim' : 'não'}`,
        product.wheel_size?.trim() || null,
        product.dashboard?.trim() || null,
        product.power_w === null ? null : `${product.power_w} W`,
        product.top_speed_kmh === null ? null : `${product.top_speed_kmh} km/h`,
        features.length === 0 ? null : `itens: ${features.join(', ')}`,
      ]
        .filter((value): value is string => value !== null)
        .join(' · ');

      return {
        brand: product.brand,
        productId: product.id,
        label,
        price: product.price,
        acceptsFinancing: product.accepts_financing,
        specs,
        rangeKm: product.range_km,
        chargeCostBrl: product.charge_cost_brl,
        maxLoadKg: product.max_load_kg,
        ipRating: product.ip_rating?.trim() || null,
        colors: variants
          .filter((variant) => variant.product_id === product.id)
          .sort((left, right) => left.color.localeCompare(right.color, 'pt-BR'))
          .map(({ id, color, quantity }) => ({
            variantId: id,
            color,
            quantity,
          })),
      };
    });
}

export function toCatalogStatus(
  products: ProductRow[],
  variants: ProductVariantRow[],
): CatalogStatus {
  const activeItems = toInventoryItems(
    products.filter((product) => product.active),
    variants,
  );

  return {
    outOfStock: activeItems
      .filter((item) => item.colors.every(({ quantity }) => quantity === 0))
      .map(({ productId, label, specs, acceptsFinancing }) => ({
        productId,
        label,
        specs,
        acceptsFinancing,
      })),
    discontinued: products
      .filter((product) => !product.active)
      .sort(
        (left, right) =>
          left.position - right.position ||
          [left.brand, left.model, left.version]
            .filter(Boolean)
            .join(' ')
            .localeCompare(
              [right.brand, right.model, right.version]
                .filter(Boolean)
                .join(' '),
              'pt-BR',
            ),
      )
      .map((product) => ({
        label: [product.brand, product.model, product.version]
          .filter(Boolean)
          .join(' '),
      })),
  };
}
