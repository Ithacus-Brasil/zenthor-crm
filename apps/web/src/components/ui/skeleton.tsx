import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type TableSkeletonProps = {
  className?: string;
  columns: number;
  rows?: number;
};

function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      {...props}
      aria-hidden="true"
      className={cn('animate-pulse rounded-control bg-faixa', className)}
      data-slot="skeleton"
    />
  );
}

function TableSkeleton({ className, columns, rows = 5 }: TableSkeletonProps) {
  return (
    <div
      aria-label="Carregando tabela"
      className={cn('space-y-3', className)}
      data-slot="table-skeleton"
      role="status"
    >
      {Array.from({ length: rows }, (_, row) => (
        <div
          className="grid items-center gap-3"
          key={row}
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: columns }, (_, column) => (
            <Skeleton
              className={cn('h-4', column === 0 ? 'w-3/4' : 'w-full')}
              key={column}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function CardSkeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      {...props}
      aria-label="Carregando cartão"
      className={cn(
        'space-y-3 rounded-card border border-fio bg-branco p-5',
        className,
      )}
      data-slot="card-skeleton"
      role="status"
    >
      <Skeleton className="h-5 w-2/5" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
    </div>
  );
}

export { CardSkeleton, Skeleton, TableSkeleton };
