import { Skeleton, TableSkeleton } from '@/components/ui/skeleton';

export function ContactsLoadingSkeleton() {
  return (
    <div className="w-full min-w-0 space-y-4">
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-10 w-28" />
          <Skeleton className="h-10 w-36" />
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-10 w-70" />
        <Skeleton className="h-8 w-24 rounded-full" />
        <Skeleton className="h-8 w-24 rounded-full" />
      </div>
      <div className="overflow-hidden rounded-card border border-fio bg-branco">
        <div className="h-9 border-b border-fio bg-fundo" />
        <TableSkeleton className="px-4 py-4" columns={8} rows={5} />
      </div>
    </div>
  );
}
