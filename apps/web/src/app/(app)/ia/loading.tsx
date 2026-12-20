import { Skeleton } from '@/components/ui/skeleton';

function CardSkeleton() {
  return (
    <div className="space-y-3 rounded-card border border-fio bg-branco px-5 py-4.5">
      <Skeleton className="h-5 w-2/5" />
      <Skeleton className="h-4 w-3/5" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

export default function AiLoading() {
  return (
    <div
      aria-label="Carregando configurações de IA"
      className="w-full max-w-form-ai space-y-4"
      role="status"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-52" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-10 w-28" />
      </div>
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}
