'use client';

import Link from 'next/link';
import { formatPhoneBR } from '@zenthor/core';
import { Bot } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Avatar } from '@/components/ui/avatar';
import { Tag } from '@/components/ui/tag';
import { formatConversationTime } from '@/lib/conversations/time';
import { isContactTyping } from '@/lib/conversations/typing';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { ConversationListRow } from '@/lib/conversations/query';

type ConversationListProps = {
  rows: ConversationListRow[];
  selectedId: string | null;
  now: number;
};

function contactName(conversation: ConversationListRow) {
  const contact = conversation.contact;
  return (
    contact?.name ??
    (contact?.phone_e164 ? formatPhoneBR(contact.phone_e164) : 'Contato')
  );
}

export function ConversationList({
  rows,
  selectedId,
  now,
}: ConversationListProps) {
  const searchParams = useSearchParams();

  function conversationHref(id: string) {
    const query = searchParams.toString();
    return query ? `/conversas/${id}?${query}` : `/conversas/${id}`;
  }

  if (rows.length === 0) {
    return (
      <div className="flex min-h-40 items-center justify-center px-5 py-8 text-center text-[13px] text-texto2">
        {ptBR.conversations.noConversations}
      </div>
    );
  }

  return (
    <ul aria-label="Lista de conversas" className="divide-y divide-fio">
      {rows.map((conversation) => {
        const name = contactName(conversation);
        const selected = conversation.id === selectedId;
        const typing = isContactTyping(conversation.contact_typing_at, now);
        const aiAttending =
          conversation.contact?.assignee_kind === 'ai' &&
          !conversation.ai_paused;
        const unreadCount = conversation.unread_count;

        return (
          <li key={conversation.id}>
            <Link
              aria-current={selected ? 'page' : undefined}
              className={`flex min-w-0 gap-3 border-l-2 px-3 py-3 transition-colors ${
                selected
                  ? 'border-l-marinho bg-faixa'
                  : 'border-l-transparent bg-branco hover:bg-fundo'
              }`}
              href={conversationHref(conversation.id)}
            >
              <Avatar
                aria-hidden="true"
                className="mt-0.5 text-[13px]"
                name={name}
                size={40}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-[14px] font-semibold text-marinho">
                    {name}
                  </span>
                  <time className="shrink-0 text-meta">
                    {formatConversationTime(conversation.last_message_at)}
                  </time>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  {typing ? (
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-verde">
                      {ptBR.conversations.typing}
                    </span>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-[13px] text-texto2">
                      {conversation.last_message_preview ?? ''}
                    </span>
                  )}
                  {unreadCount > 0 ? (
                    <span
                      aria-label={`${unreadCount} mensagens não lidas`}
                      className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-verde text-[11px] font-bold leading-none text-branco"
                      role="status"
                    >
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  ) : null}
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <Tag className="max-w-[130px] truncate">
                    {conversation.contact?.stage?.name ?? ptBR.contacts.unknown}
                  </Tag>
                  {aiAttending ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-meta">
                      <Bot aria-hidden="true" size={14} strokeWidth={2} />
                      {ptBR.conversations.aiAttending}
                    </span>
                  ) : null}
                </div>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
