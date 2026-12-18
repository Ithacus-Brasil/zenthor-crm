import { CardSkeleton, Skeleton } from '@/components/ui/skeleton';

export default function DashboardLoading() {
  return (
    <div className="w-full space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-8 w-40" />
        <div className="flex gap-3">
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-9 w-44" />
        </div>
      </header>
      <section
        aria-label="Carregando indicadores"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {Array.from({ length: 4 }, (_, index) => (
          <CardSkeleton className="min-h-32" key={index} />
        ))}
      </section>
      <section className="grid gap-4 xl:grid-cols-2">
        <CardSkeleton className="min-h-72" />
        <CardSkeleton className="min-h-72" />
      </section>
    </div>
  );
}
