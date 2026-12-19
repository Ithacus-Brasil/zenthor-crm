import { Skeleton } from '@/components/ui/skeleton';

export default function InventoryLoading() {
  return (
    <div className="w-full">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-8 w-36" />
        <div className="flex gap-2">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-10 w-32" />
        </div>
      </header>
      <div className="mt-2 mb-4 flex gap-5 border-b border-fio pb-2 pt-2">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-5 w-16" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-9 w-52" />
      </div>
      <div
        aria-label="Carregando modelos"
        className="mt-4 grid-cards"
        role="status"
      >
        {Array.from({ length: 3 }, (_, index) => (
          <div
            className="overflow-hidden rounded-card border border-fio bg-branco"
            key={index}
          >
            <Skeleton className="h-card-media w-full rounded-none" />
            <div className="space-y-3 px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-6 w-20" />
                <Skeleton className="h-4 w-20" />
              </div>
              <Skeleton className="h-4 w-3/4" />
              <div className="space-y-3 border-t border-fio pt-3">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
