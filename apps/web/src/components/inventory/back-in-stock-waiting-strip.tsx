import { Bell } from 'lucide-react';
import { ptBR } from '@/lib/i18n/pt-BR';
import { buildBackInStockWaitingText } from '@/lib/inventory/back-in-stock-waiting';
import type { BackInStockWaitingVariant } from '@/lib/inventory/back-in-stock-waiting';

export function BackInStockWaitingStrip({
  variants,
}: {
  variants: readonly BackInStockWaitingVariant[];
}) {
  const waitingText = buildBackInStockWaitingText(variants);

  return (
    <aside
      className="flex gap-3 rounded-card bg-faixa px-4 py-3"
      data-slot="back-in-stock-waiting-strip"
    >
      <Bell
        aria-hidden="true"
        className="mt-px shrink-0 text-marinho"
        size={16}
        strokeWidth={2}
      />
      <div className="min-w-0 max-w-4xl">
        <h2 className="text-card-label text-marinho">
          {ptBR.inventory.backInStockNotice.title}
        </h2>
        <p className="mt-0.5 text-card-body text-marinho">
          {ptBR.inventory.backInStockNotice.description}
          {waitingText ? ` ${waitingText}` : ''}
        </p>
      </div>
    </aside>
  );
}
