import { formatCurrencyBRL, parseBRL } from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { ptBR } from '@/lib/i18n/pt-BR';

export type InventoryVariant = {
  color: string;
  quantity: number;
};

export type InventorySummary = {
  emptyColors: number;
  models: number;
  units: number;
};

type InventoryMetadataInput = {
  battery_removable: boolean | null;
  battery_type: string | null;
  range_km: number | null;
};

export type StockMovementReason =
  Database['public']['Enums']['stock_movement_reason'];

export function formatInventoryPrice(value: number | null) {
  return value === null ? '' : formatCurrencyBRL(value);
}

export function formatInventoryPhotoCount(count: number) {
  const template =
    count === 1
      ? ptBR.inventory.photosCount.singular
      : ptBR.inventory.photosCount.plural;

  return template.replace('{count}', String(count));
}

export function parseInventoryPrice(value: string) {
  return parseBRL(value);
}

export function canViewStockHistory(permissions: readonly string[]) {
  return permissions.includes('inventory.edit');
}

export function buildInventoryCardMetadata({
  battery_removable,
  battery_type,
  range_km,
}: InventoryMetadataInput) {
  const parts: string[] = [];

  if (range_km !== null) {
    parts.push(
      ptBR.inventory.cardMetadata.range.replace('{range}', String(range_km)),
    );
  }

  const batteryDetails = [
    battery_type ? `de ${battery_type}` : null,
    battery_removable === true
      ? ptBR.inventory.cardMetadata.removable
      : battery_removable === false
        ? ptBR.inventory.cardMetadata.notRemovable
        : null,
  ].filter((detail): detail is string => detail !== null);

  if (batteryDetails.length > 0) {
    parts.push(
      `${ptBR.inventory.cardMetadata.battery} ${batteryDetails.join(' ')}`,
    );
  }

  return parts.join(' · ');
}

export function buildInventorySummary(
  products: readonly {
    active: boolean;
    variants: readonly Pick<InventoryVariant, 'quantity'>[];
  }[],
): InventorySummary {
  const activeProducts = products.filter((product) => product.active);

  return {
    models: activeProducts.length,
    units: activeProducts.reduce(
      (total, product) =>
        total +
        product.variants.reduce(
          (variantTotal, variant) => variantTotal + variant.quantity,
          0,
        ),
      0,
    ),
    emptyColors: activeProducts.reduce(
      (total, product) =>
        total +
        product.variants.filter((variant) => variant.quantity === 0).length,
      0,
    ),
  };
}

export function variantBadges(variants: readonly InventoryVariant[]) {
  return [...variants]
    .sort((left, right) => left.color.localeCompare(right.color, 'pt-BR'))
    .map((variant) => ({
      label: `${variant.color} ${variant.quantity}`,
      tone: variant.quantity > 0 ? ('ok' as const) : ('empty' as const),
    }));
}

export function totalUnits(variants: readonly InventoryVariant[]) {
  return variants.reduce((total, variant) => total + variant.quantity, 0);
}

export function movementReasonLabel(reason: StockMovementReason) {
  return ptBR.inventory.movementReasons[reason];
}
