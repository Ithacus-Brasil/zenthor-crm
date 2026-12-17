import { Bot } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Tag } from '@/components/ui/tag';
import { cn } from '@/lib/utils';

type ConversationRowProps = {
  aiAttending?: boolean;
  avatarName?: string;
  className?: string;
  name: string;
  preview: string;
  stage: string;
  time: string;
  unreadCount?: number;
};

function ConversationRow({
  aiAttending = false,
  avatarName,
  className,
  name,
  preview,
  stage,
  time,
  unreadCount = 0,
}: ConversationRowProps) {
  return (
    <article
      className={cn(
        'flex min-w-0 items-start gap-3 bg-branco px-4 py-3',
        className,
      )}
      data-slot="conversation-row"
    >
      <Avatar name={avatarName ?? name} size={40} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <p className="truncate text-label">{name}</p>
          <time className="shrink-0 text-meta">{time}</time>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-size-label text-texto2">
            {preview}
          </p>
          {unreadCount > 0 ? (
            <span
              aria-label={`${unreadCount} mensagens não lidas`}
              className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-verde text-size-caption font-bold leading-none text-branco"
              role="status"
            >
              {unreadCount}
            </span>
          ) : null}
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <Tag>{stage}</Tag>
          {aiAttending ? (
            <span className="inline-flex items-center gap-1 text-meta">
              <Bot aria-hidden="true" size={14} strokeWidth={2} />
              IA atendendo
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export { ConversationRow };
