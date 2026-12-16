import { CardSkeleton, Skeleton } from '@/components/ui/skeleton';

export default function SettingsLoading() {
  return (
    <div className="w-full space-y-5">
      <header className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72" />
      </header>
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}
