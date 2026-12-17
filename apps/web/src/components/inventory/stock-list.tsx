'use client';

import { useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ptBR } from '@/lib/i18n/pt-BR';

export type StockStatus = 'ativos' | 'inativos' | 'todos';

const statusOptions: { value: StockStatus; label: string }[] = [
  { value: 'ativos', label: ptBR.inventory.statusFilter.active },
  { value: 'inativos', label: ptBR.inventory.statusFilter.inactive },
  { value: 'todos', label: ptBR.inventory.statusFilter.all },
];

type StockListProps = {
  children: ReactNode;
  emptyState?: ReactNode;
  error?: ReactNode;
  hasResults: boolean;
  status: StockStatus;
  summary: ReactNode;
};

export function StockList({
  children,
  emptyState,
  error,
  hasResults,
  status,
  summary,
}: StockListProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  function changeStatus(nextStatus: StockStatus) {
    const params = new URLSearchParams(searchParams?.toString() ?? '');
    params.delete('inativos');
    params.set('status', nextStatus);
    const query = params.toString();
    const href = query ? `${pathname}?${query}` : pathname;

    startTransition(() => router.replace(href, { scroll: false }));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {summary}
        <SegmentedControl
          aria-label={ptBR.inventory.statusFilter.label}
          onValueChange={changeStatus}
          options={statusOptions}
          value={status}
        />
      </div>
      {error}
      {hasResults ? (
        <div aria-busy={pending} className="grid-cards">
          {children}
        </div>
      ) : (
        emptyState
      )}
    </div>
  );
}
