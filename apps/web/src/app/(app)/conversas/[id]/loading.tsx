import { Skeleton } from '@/components/ui/skeleton';

export default function ConversationLoading() {
  return (
    <div
      aria-label="Carregando conversa"
      className="grid h-full min-h-0 overflow-hidden bg-fundo grid-cols-conversation-thread"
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
        <div className="flex h-16 items-center gap-2.5 border-b border-fio bg-branco pl-5 pr-4">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="flex-1 space-y-3 px-10 py-4">
          <Skeleton className="h-12 w-1/2 bg-branco" />
          <Skeleton className="ml-auto h-12 w-2/5 bg-branco" />
          <Skeleton className="h-12 w-1/3 bg-branco" />
        </div>
        <div className="flex h-16 items-center gap-3 bg-branco px-5">
          <Skeleton className="h-10 flex-1 rounded-3xl" />
          <Skeleton className="size-10 shrink-0 rounded-full" />
        </div>
      </div>
      <div className="space-y-4 border-l border-fio bg-branco p-5">
        <div className="flex items-center gap-3">
          <Skeleton className="size-avatar-lg shrink-0 rounded-full" />
          <Skeleton className="h-5 w-2/3" />
        </div>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    </div>
  );
}
