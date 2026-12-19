import { Skeleton, TableSkeleton } from '@/components/ui/skeleton';

export default function SavedFilesLoading() {
  return (
    <div className="w-full">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-10 w-36" />
      </header>
      <div className="mt-2 mb-4 flex gap-5 border-b border-fio pb-2 pt-2">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-5 w-16" />
      </div>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton className="h-8 w-24 rounded-full" key={index} />
          ))}
        </div>
        <div className="rounded-card border border-fio bg-branco p-4">
          <TableSkeleton columns={7} rows={5} />
        </div>
      </div>
    </div>
  );
}
