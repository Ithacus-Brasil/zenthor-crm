import { ptBR } from '@/lib/i18n/pt-BR';

export type BackInStockWaitingVariant = {
  model: string;
  version?: string | null;
  color: string;
  count: number;
};

function variantLabel({ model, version, color }: BackInStockWaitingVariant) {
  return `${[model, version].filter(Boolean).join(' ')} ${color.toLocaleLowerCase('pt-BR')}`;
}

export function buildBackInStockWaitingText(
  variants: readonly BackInStockWaitingVariant[],
): string | null {
  const sorted = variants
    .filter(({ count }) => count > 0)
    .sort(
      (first, second) =>
        second.count - first.count ||
        first.model.localeCompare(second.model, 'pt-BR') ||
        first.color.localeCompare(second.color, 'pt-BR'),
    );
  if (sorted.length === 0) return null;

  const shown = sorted.slice(0, 3);
  const first = ptBR.inventory.backInStockNotice.waitingFirst
    .replace('{count}', String(shown[0]!.count))
    .replace(
      '{clients}',
      shown[0]!.count === 1
        ? ptBR.inventory.backInStockNotice.clientSingular
        : ptBR.inventory.backInStockNotice.clientPlural,
    )
    .replace('{label}', variantLabel(shown[0]!));
  const next = shown
    .slice(1)
    .map(({ count, ...variant }) =>
      ptBR.inventory.backInStockNotice.waitingNext
        .replace('{count}', String(count))
        .replace('{label}', variantLabel({ ...variant, count })),
    );
  const more = sorted.length - shown.length;
  const items =
    more > 0
      ? `${[first, ...next].join(', ')} ${ptBR.inventory.backInStockNotice.waitingMore.replace(
          '{count}',
          String(more),
        )}`
      : next.length === 2
        ? `${first}, ${next[0]} e ${next[1]}`
        : next.length === 1
          ? `${first} e ${next[0]}`
          : first;

  return `${ptBR.inventory.backInStockNotice.waitingPrefix.replace('{items}', items)}${ptBR.inventory.backInStockNotice.period}`;
}
