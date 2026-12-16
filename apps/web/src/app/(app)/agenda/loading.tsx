import { Skeleton } from '@/components/ui/skeleton';

export default function AgendaLoading() {
  return (
    <section className="mx-auto flex h-full min-h-0 max-w-full flex-col gap-4 px-6 py-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="size-8" />
          <Skeleton className="size-8" />
          <Skeleton className="h-5 w-48" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-44" />
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-9 w-40" />
        </div>
      </header>
      <div className="flex flex-wrap gap-5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-36" />
      </div>
      <Skeleton className="min-h-96 w-full flex-1 rounded-card" />
    </section>
  );
}
