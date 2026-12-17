import { Skeleton } from '@/components/ui/skeleton';

export default function ConversationLoading() {
  return (
    <div
      aria-label="Carregando conversa"
      className="grid min-h-0 grid-cols-conversation-thread gap-4"
      role="status"
    >
      <div className="space-y-3 rounded-card border border-fio bg-branco p-4">
        <Skeleton className="h-10 w-full" />
        {Array.from({ length: 6 }, (_, index) => (
          <div className="flex items-center gap-3 p-3" key={index}>
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-full" />
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-4 rounded-card border border-fio bg-branco p-4">
        <Skeleton className="h-8 w-1/3" />
        <div className="space-y-3 pt-8">
          <Skeleton className="h-12 w-3/4" />
          <Skeleton className="ml-auto h-12 w-2/3" />
          <Skeleton className="h-12 w-1/2" />
        </div>
        <Skeleton className="mt-8 h-10 w-full" />
      </div>
      <div className="space-y-3 rounded-card border border-fio bg-branco p-4">
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-5 w-3/4" />
      </div>
    </div>
  );
}
