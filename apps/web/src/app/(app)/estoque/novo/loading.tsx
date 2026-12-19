import { PageContainer } from '@/components/app/page-container';
import { CardSkeleton, Skeleton } from '@/components/ui/skeleton';

export default function NewProductLoading() {
  return (
    <PageContainer className="space-y-6" width="form">
      <header className="space-y-2">
        <Skeleton className="h-4 w-40" />
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
          <Skeleton className="h-8 w-36" />
        </div>
      </header>
      <CardSkeleton className="min-h-96" />
      <CardSkeleton />
    </PageContainer>
  );
}
