import { Skeleton } from '@/components/ui/skeleton';

export default function ConversationsLoading() {
  return (
    <div
      aria-label="Carregando conversas"
      className="grid h-full min-h-0 overflow-hidden bg-fundo grid-cols-conversation-list"
      role="status"
    >
      <div className="flex min-h-0 flex-col border-r border-fio bg-branco">
        <div className="space-y-3 border-b border-fio p-4">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-8 w-36" />
            <Skeleton className="h-9 w-36" />
          </div>
          <Skeleton className="h-10 w-full" />
          <div className="flex gap-1.5">
            <Skeleton className="h-7 w-16 rounded-full" />
            <Skeleton className="h-7 w-20 rounded-full" />
            <Skeleton className="h-7 w-16 rounded-full" />
          </div>
        </div>
        {Array.from({ length: 6 }, (_, index) => (
          <div
            className="flex items-start gap-3 border-b border-fio px-4 py-3"
            key={index}
          >
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-full" />
            </div>
          </div>
        ))}
      </div>
      <div className="flex min-h-0 flex-col">
        <div className="m-auto flex flex-col items-center gap-3">
          <Skeleton className="size-12 rounded-full bg-branco" />
          <Skeleton className="h-4 w-48 bg-branco" />
        </div>
      </div>
    </div>
  );
}
