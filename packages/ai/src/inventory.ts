import type { InventoryItem } from './config-snapshot.js';

export function offerableInventory(items: InventoryItem[]): InventoryItem[] {
  return items
    .map((item) => ({
      ...item,
      colors: item.colors.filter((color) => color.quantity > 0),
    }))
    .filter((item) => item.colors.length > 0);
}
