import { Skeleton, TableSkeleton } from '@/components/ui/skeleton';

export default function InventoryLoading() {
  return (
    <div className="w-full space-y-4">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-8 w-36" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-9 w-32" />
        </div>
      </header>
      <div className="flex gap-6 border-b border-fio">
        <Skeleton className="h-11 w-24" />
        <Skeleton className="h-11 w-24" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-8 w-32" />
      </div>
      <div className="rounded-card border border-fio bg-branco p-4">
        <TableSkeleton columns={5} rows={5} />
      </div>
    </div>
  );
}
