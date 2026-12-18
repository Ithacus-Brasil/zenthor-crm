import { CardSkeleton, Skeleton } from '@/components/ui/skeleton';

export default function TasksLoading() {
  return (
    <div className="w-full space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-9 w-36" />
      </header>
      <section className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <CardSkeleton className="min-h-24" key={index} />
        ))}
      </section>
      <div className="flex gap-2">
        <Skeleton className="h-9 w-24" />
        <Skeleton className="h-9 w-24" />
        <Skeleton className="h-9 w-24" />
      </div>
      <div className="space-y-2 rounded-card border border-fio bg-branco p-4">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton className="h-14 w-full" key={index} />
        ))}
      </div>
    </div>
  );
}
