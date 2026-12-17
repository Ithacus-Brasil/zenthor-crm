import { Skeleton } from '@/components/ui/skeleton';

export default function AiLoading() {
  return (
    <div
      aria-label="Carregando configurações de IA"
      className="w-full space-y-6"
      role="status"
    >
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-9 w-28" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4 rounded-card border border-fio bg-branco p-5">
          <Skeleton className="h-6 w-2/5" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-9 w-36" />
        </div>
        <div className="space-y-4 rounded-card border border-fio bg-branco p-5">
          <Skeleton className="h-6 w-2/5" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-9 w-36" />
        </div>
      </div>
    </div>
  );
}
