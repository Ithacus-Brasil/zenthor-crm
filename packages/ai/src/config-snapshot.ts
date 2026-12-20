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
};

export type ProductRow = Tables<'products'>;
export type ProductVariantRow = Tables<'product_variants'>;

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
};

export type InventoryItem = {
  brand: string;
  productId: string;
  label: string;
  price: number | null;
  acceptsFinancing: boolean;
  specs: string;
  colors: { variantId: string; color: string; quantity: number }[];
};

export type ContactSnapshot = {
  name: string | null;
  city: string | null;
  modelInterest: { productId: string; label: string } | null;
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
