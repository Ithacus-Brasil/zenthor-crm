import type { InventoryItem } from './config-snapshot.js';

export function hasStock(item: InventoryItem): boolean {
  return item.colors.some(({ quantity }) => quantity > 0);
}

export function offerableInventory(items: InventoryItem[]): InventoryItem[] {
  return items
    .map((item) => ({
      ...item,
      colors: item.colors.filter((color) => color.quantity > 0),
    }))
    .filter(hasStock);
}
