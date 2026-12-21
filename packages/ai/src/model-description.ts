import type { InventoryItem } from './config-snapshot.js';

function isRainResistant(ip: string | null | undefined): boolean {
  const match = ip?.match(/ip\s?[\dx](\d)/i);
  return match !== undefined && match !== null && Number(match[1]) >= 4;
}

export function hasDescription(item: InventoryItem): boolean {
  return (
    item.rangeKm != null ||
    item.maxLoadKg != null ||
    isRainResistant(item.ipRating)
  );
}

function descriptionParts(item: InventoryItem): string[] {
  return [
    item.rangeKm != null ? `faz cerca de ${item.rangeKm} km por carga` : null,
    item.maxLoadKg != null ? `aguenta até ${item.maxLoadKg} kg` : null,
    isRainResistant(item.ipRating) ? 'pode rodar na chuva' : null,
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
  return items.filter(hasDescription).map(describeModelLine).join('\n');
}
