import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ptBR } from '@/lib/i18n/pt-BR';

function CardTitleSkeleton({ className }: { className: string }) {
  return <Skeleton className={`h-5 ${className}`} />;
}

export default function DashboardLoading() {
  return (
    <div
      aria-label={ptBR.dashboard.loading}
      className="w-full space-y-4"
      role="status"
    >
      <header className="flex flex-wrap items-center gap-3">
        <Skeleton className="h-8 w-28" />
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-10 w-dashboard-month-select" />
        </div>
      </header>

      <section className="grid grid-cols-3 gap-2 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            className="flex min-h-dashboard-kpi-card flex-col gap-1.5 rounded-card border border-fio bg-branco px-kpi-card-inline py-5"
            key={index}
          >
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-9 w-16" />
            <Skeleton className="h-3 w-40" />
          </div>
        ))}
      </section>

      <section className="grid gap-4 xl:grid-cols-dashboard-main">
        <Card className="flex min-h-dashboard-card-tall flex-col gap-3.5 px-6 py-5">
          <CardTitleSkeleton className="w-52" />
          <Skeleton className="h-4 w-full max-w-140" />
          <div className="space-y-3.5">
            {Array.from({ length: 4 }, (_, index) => (
              <div
                className="grid grid-cols-dashboard-funnel-row-compact items-center gap-x-3.5 sm:grid-cols-dashboard-funnel-row"
                key={index}
              >
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-2 rounded-full" />
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
          <Skeleton className="h-14 w-full" />
        </Card>
        <Card className="flex min-h-dashboard-card-tall flex-col gap-3 px-6 py-5">
          <CardTitleSkeleton className="w-36" />
          {Array.from({ length: 5 }, (_, index) => (
            <div className="space-y-1.5" key={index}>
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-2 rounded-full" />
            </div>
          ))}
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-dashboard-forecast">
        <Card className="flex min-h-dashboard-card-short flex-col gap-2.5 px-6 py-5">
          <CardTitleSkeleton className="w-36" />
          {Array.from({ length: 5 }, (_, index) => (
            <div
              className="grid grid-cols-dashboard-loss-row items-center gap-2"
              key={index}
            >
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-2 rounded-full" />
              <Skeleton className="ml-auto h-4 w-4" />
            </div>
          ))}
        </Card>
        <Card className="flex min-h-dashboard-card-short flex-col gap-2.5 px-6 py-5">
          <CardTitleSkeleton className="w-28" />
          <Skeleton className="mt-2.5 h-4 w-full" />
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton className="h-6 w-full" key={index} />
          ))}
        </Card>
        <Card className="flex min-h-dashboard-card-short flex-col gap-2 px-6 py-5">
          <CardTitleSkeleton className="w-32" />
          <Skeleton className="h-8 w-28" />
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton className="h-4 w-full" key={index} />
          ))}
        </Card>
      </section>
    </div>
  );
}
