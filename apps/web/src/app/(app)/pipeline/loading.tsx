import { Skeleton } from '@/components/ui/skeleton';

export default function PipelineLoading() {
  return (
    <div
      aria-label="Carregando pipeline"
      className="flex min-h-full flex-col gap-4"
      role="status"
    >
      <header className="flex items-center gap-4">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-9 w-44" />
        <div className="ml-auto flex gap-4">
          <Skeleton className="h-10 w-50" />
          <Skeleton className="h-10 w-40" />
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-10 w-24" />
        </div>
      </header>
      <Skeleton className="h-4.5 w-56" />
      <div className="flex min-h-pipeline-board-min flex-1 gap-3.5">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton
            className="min-w-pipeline-column flex-1 rounded-card bg-faixa/45"
            key={index}
          />
        ))}
        <Skeleton className="w-pipeline-lost-column shrink-0 rounded-card" />
      </div>
    </div>
  );
}
