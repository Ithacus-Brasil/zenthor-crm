import type { Tables } from '@zenthor/db';
import { zonedDayKey } from '@zenthor/core';

export type AiSettingsRow = Tables<'ai_settings'>;
export type OpeningHoursRow = Tables<'opening_hours'>;
export type AgentConfigRows = {
  settings: Tables<'ai_settings'>;
  rules: Tables<'ai_rules'>[];
  faqs: Tables<'ai_faqs'>[];
  store: Tables<'store_settings'>;
  openingHours: Tables<'opening_hours'>[];
  holidays: Tables<'holidays'>[];
  sellerFirstNames?: string[];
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
  rules: {
    kind: 'never' | 'conduct';
    text: string;
    enabled: boolean;
    systemKey: string | null;
  }[];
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
};

export type InventoryItem = {
  brand: string;
  productId: string;
  label: string;
  price: number | null;
  specs: string;
  colors: { variantId: string; color: string; quantity: number }[];
};

export type ContactSnapshot = {
  name: string | null;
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
    rules: rows.rules.map(({ kind, text, enabled, system_key }) => ({
      kind,
      text,
      enabled,
      systemKey: system_key,
    })),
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
      const specs = [
        product.power_w === null ? null : `${product.power_w} W`,
        product.top_speed_kmh === null ? null : `${product.top_speed_kmh} km/h`,
        product.range_km === null ? null : `${product.range_km} km`,
      ]
        .filter((value): value is string => value !== null)
        .join(' · ');

      return {
        brand: product.brand,
        productId: product.id,
        label,
        price: product.price,
        specs,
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
