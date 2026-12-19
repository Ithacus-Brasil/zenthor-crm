import { Skeleton } from '@/components/ui/skeleton';

const counterWidths = ['w-24', 'w-24', 'w-40'] as const;

export default function TasksLoading() {
  return (
    <div className="flex w-full flex-col gap-3.5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-10 w-28" />
        </div>
      </header>
      <div className="flex flex-wrap gap-2.5">
        {counterWidths.map((width, index) => (
          <Skeleton className={`h-9.5 ${width}`} key={index} />
        ))}
      </div>
      <div
        aria-label="Carregando tarefas"
        className="overflow-hidden rounded-card border border-fio bg-branco"
        role="status"
      >
        <div className="border-b border-fio px-4 py-2.5">
          <Skeleton className="h-4.5 w-24" />
        </div>
        {Array.from({ length: 5 }, (_, index) => (
          <div
            className="flex h-16 items-center gap-3 border-b border-fio px-4 last:border-b-0"
            key={index}
          >
            <Skeleton className="size-4 shrink-0 rounded-sm" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-4.5 w-3/5" />
            </div>
            <Skeleton className="h-4 w-12 shrink-0" />
            <Skeleton className="h-10 w-36 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}
