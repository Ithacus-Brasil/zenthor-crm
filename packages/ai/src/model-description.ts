import type { InventoryItem } from './config-snapshot.js';

function descriptionParts(item: InventoryItem): string[] {
  return [
    item.rangeKm != null ? `faz cerca de ${item.rangeKm} km por carga` : null,
    item.maxLoadKg != null ? `aguenta até ${item.maxLoadKg} kg` : null,
    item.ipRating?.trim() ? 'pode rodar na chuva' : null,
  ].filter((part): part is string => part !== null);
}

function naturalList(parts: string[]): string {
  if (parts.length < 2) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)!}`;
}

export function describeModelLine(item: InventoryItem): string {
  const parts = descriptionParts(item);
  return parts.length > 0
    ? `O ${item.label} ${naturalList(parts)}.`
    : `O ${item.label} está em estoque.`;
}

export function describeModels(items: InventoryItem[]): string {
  return items
    .filter((item) => descriptionParts(item).length > 0)
    .map(describeModelLine)
    .join('\n');
}
