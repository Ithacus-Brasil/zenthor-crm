import type { Database } from '@zenthor/db';
import { ptBR } from '@/lib/i18n/pt-BR';

export type InventoryVariant = {
  color: string;
  quantity: number;
};

export type StockMovementReason =
  Database['public']['Enums']['stock_movement_reason'];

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
