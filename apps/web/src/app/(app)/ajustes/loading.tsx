import { Skeleton } from '@/components/ui/skeleton';

export default function SettingsLoading() {
  return (
    <div aria-label="Carregando ajustes" className="w-full" role="status">
      <header className="mb-4 space-y-1">
        <Skeleton className="h-7.5 w-56" />
        <Skeleton className="h-5 w-96 max-w-full" />
      </header>
      <div className="space-y-4">
        <section className="rounded-card border border-fio bg-branco px-6 py-5">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="mt-2 h-4 w-72 max-w-full" />
          <div className="form-grid mt-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div className="space-y-2" key={index}>
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-card border border-fio bg-branco">
          <div className="px-6 pb-4 pt-5">
            <Skeleton className="h-5 w-56" />
          </div>
          <div className="h-10 border-y border-fio bg-fundo" />
          <div className="divide-y divide-fio">
            {Array.from({ length: 5 }, (_, index) => (
              <div className="flex h-13 items-center gap-4 px-6" key={index}>
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
