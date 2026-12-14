import { BellRing } from 'lucide-react';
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
      className="flex gap-3 rounded-card bg-faixa p-4"
      data-slot="back-in-stock-waiting-strip"
    >
      <BellRing
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-marinho"
        size={20}
      />
      <div className="min-w-0">
        <h2 className="text-[14px] font-semibold text-marinho">
          {ptBR.inventory.backInStockNotice.title}
        </h2>
        <p className="mt-1 text-[13px] leading-5 text-texto2">
          {ptBR.inventory.backInStockNotice.description}
          {waitingText ? ` ${waitingText}` : ''}
        </p>
      </div>
    </aside>
  );
}
