import { NotFoundContent } from '@/components/app/not-found-content';

export default function AppNotFound() {
  return (
    <main className="flex min-h-full w-full items-center justify-center">
      <div className="w-full rounded-card border border-fio bg-branco">
        <NotFoundContent />
      </div>
    </main>
  );
}
