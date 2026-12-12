'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { formatPhoneBR } from '@zenthor/core';
import {
  Bot,
  Check,
  CheckCheck,
  CircleAlert,
  Clock,
  FileText,
  Image,
  MapPin,
  Mic,
  Smile,
  Video,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Tag } from '@/components/ui/tag';
import { formatMessageDay, formatMessageTime } from '@/lib/conversations/time';
import { conversationReadBottomThresholdPx } from '@/lib/conversations/unread';
import { isContactTyping } from '@/lib/conversations/typing';
import type {
  ConversationListRow,
  ConversationMessageRow,
} from '@/lib/conversations/query';
import { ptBR } from '@/lib/i18n/pt-BR';
import { MessageComposer } from './message-composer';

export type ConversationMessageView = Pick<
  ConversationMessageRow,
  | 'id'
  | 'conversation_id'
  | 'direction'
  | 'sender_kind'
  | 'sender_user_id'
  | 'type'
  | 'status'
  | 'created_at'
  | 'client_id'
> &
  Partial<
    Omit<
      ConversationMessageRow,
      | 'id'
      | 'conversation_id'
      | 'direction'
      | 'sender_kind'
      | 'sender_user_id'
      | 'type'
      | 'status'
      | 'created_at'
      | 'client_id'
    >
  > & {
    optimistic?: boolean;
  };

type ConversationThreadProps = {
  conversation: ConversationListRow;
  messages: ConversationMessageView[];
  hasMoreMessages: boolean;
  isReconnecting: boolean;
  currentUserName: string;
  newMessagesCount: number;
  now: number;
  onLoadOlder: () => Promise<boolean>;
  onReachedBottom: (distanceFromBottom: number) => void;
  onScrollDistanceChange: (distanceFromBottom: number) => void;
  onSend: (body: string) => Promise<void>;
  onRetry: (message: ConversationMessageView) => Promise<void>;
};

function originLabel(sourceType: string | null | undefined) {
  if (
    sourceType === 'seeds' ||
    sourceType === 'nets' ||
    sourceType === 'spears'
  ) {
    return ptBR.settings.sources.groups[sourceType];
  }
  return ptBR.contacts.unknown;
}

function messageKind(message: ConversationMessageView) {
  switch (message.type) {
    case 'image':
      return { icon: Image, label: ptBR.conversations.message.image };
    case 'video':
      return { icon: Video, label: ptBR.conversations.message.video };
    case 'audio': {
      const duration =
        message.media_duration_s === null ||
        message.media_duration_s === undefined
          ? ''
          : ` (${Math.floor(message.media_duration_s / 60)}:${String(
              Math.floor(message.media_duration_s % 60),
            ).padStart(2, '0')})`;
      return {
        icon: Mic,
        label: `${ptBR.conversations.message.audio}${duration}`,
      };
    }
    case 'document':
      return { icon: FileText, label: ptBR.conversations.message.document };
    case 'location':
      return { icon: MapPin, label: ptBR.conversations.message.location };
    case 'sticker':
      return { icon: Smile, label: ptBR.conversations.message.sticker };
    case 'unsupported':
      return { icon: FileText, label: ptBR.conversations.message.unsupported };
    case 'reaction':
    case 'text':
      return null;
  }
}

function senderLabel(
  message: ConversationMessageView,
  currentUserName: string,
) {
  switch (message.sender_kind) {
    case 'ai':
      return (
        <span className="inline-flex items-center gap-1">
          <Bot aria-hidden="true" size={13} />
          {ptBR.conversations.message.ai}
        </span>
      );
    case 'user':
      return message.sender?.full_name ?? currentUserName;
    case 'automation':
      return ptBR.conversations.message.automation;
    case 'contact':
    case 'system':
      return null;
  }
}

function MessageStatus({
  message,
  onRetry,
}: {
  message: ConversationMessageView;
  onRetry: () => void;
}) {
  if (message.status === 'failed') {
    return (
      <button
        aria-label={`${ptBR.conversations.message.failed} · ${ptBR.conversations.message.retry}`}
        className="inline-flex items-center gap-1 text-[11px] text-alerta hover:underline"
        onClick={onRetry}
        type="button"
      >
        <CircleAlert aria-hidden="true" size={14} />
        {ptBR.conversations.message.failed} · {ptBR.conversations.message.retry}
      </button>
    );
  }

  let Icon = Clock;
  let color = 'text-texto2';
  if (message.status === 'sent') Icon = Check;
  if (message.status === 'delivered' || message.status === 'read') {
    Icon = CheckCheck;
  }
  if (message.status === 'read') color = 'text-verde';

  return (
    <span
      aria-label={`Status: ${message.status}`}
      className={color}
      title={message.status}
    >
      <Icon aria-hidden="true" size={14} />
    </span>
  );
}

function DaySeparator({ label }: { label: string }) {
  return (
    <div className="flex justify-center py-3">
      <span className="rounded-full bg-faixa px-3 py-1 text-[11px] font-medium text-texto2">
        {label}
      </span>
    </div>
  );
}

export function ConversationThread({
  conversation,
  messages,
  hasMoreMessages,
  isReconnecting,
  currentUserName,
  newMessagesCount,
  now,
  onLoadOlder,
  onReachedBottom,
  onScrollDistanceChange,
  onSend,
  onRetry,
}: ConversationThreadProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingAnchorRef = useRef<{ top: number; height: number } | null>(null);
  const stickToBottomRef = useRef(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const contact = conversation.contact;
  const name =
    contact?.name ??
    (contact?.phone_e164 ? formatPhoneBR(contact.phone_e164) : 'Contato');
  const typing = isContactTyping(conversation.contact_typing_at, now);

  useLayoutEffect(() => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;

    if (pendingAnchorRef.current) {
      const anchor = pendingAnchorRef.current;
      scrollElement.scrollTop =
        anchor.top + scrollElement.scrollHeight - anchor.height;
      pendingAnchorRef.current = null;
      return;
    }

    if (stickToBottomRef.current) {
      scrollElement.scrollTop = scrollElement.scrollHeight;
    }
  }, [messages.length]);

  async function loadOlder() {
    const scrollElement = scrollRef.current;
    if (!scrollElement || loadingOlder || !hasMoreMessages) return;

    pendingAnchorRef.current = {
      top: scrollElement.scrollTop,
      height: scrollElement.scrollHeight,
    };
    setLoadingOlder(true);
    const loaded = await onLoadOlder();
    if (!loaded) pendingAnchorRef.current = null;
    setLoadingOlder(false);
  }

  function jumpToLatest() {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;

    stickToBottomRef.current = true;
    onScrollDistanceChange(0);
    scrollElement.scrollTop = scrollElement.scrollHeight;
    onReachedBottom(0);
  }

  const stage = contact?.stage?.name;
  const phoneAndOrigin = [
    contact?.phone_e164 ? formatPhoneBR(contact.phone_e164) : null,
    originLabel(contact?.source_type),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section
      aria-label="Conversa"
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-fundo"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-fio bg-branco px-5 py-3">
        <Avatar name={name} size={40} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold text-marinho">
            {name}
          </h2>
          <p
            className={`truncate text-[12px] ${
              typing ? 'font-medium text-verde' : 'text-texto2'
            }`}
          >
            {typing ? ptBR.conversations.typing : phoneAndOrigin}
          </p>
        </div>
        <Tag className="shrink-0">{stage ?? ptBR.contacts.unknown}</Tag>
      </header>

      {isReconnecting ? (
        <p className="shrink-0 border-b border-fio bg-branco px-5 py-1 text-[11px] text-texto2">
          {ptBR.conversations.reconnecting}
        </p>
      ) : null}

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          aria-label="Mensagens"
          className="relative min-h-0 flex-1 overflow-y-auto px-5 py-3"
          onScroll={(event) => {
            const element = event.currentTarget;
            const distanceFromBottom = Math.max(
              0,
              element.scrollHeight - element.scrollTop - element.clientHeight,
            );
            const wasAtBottom = stickToBottomRef.current;
            const isAtBottom =
              distanceFromBottom <= conversationReadBottomThresholdPx;
            stickToBottomRef.current = isAtBottom;
            onScrollDistanceChange(distanceFromBottom);
            if (isAtBottom && !wasAtBottom) {
              onReachedBottom(distanceFromBottom);
            }
            if (element.scrollTop < 60 && hasMoreMessages) {
              void loadOlder();
            }
          }}
          ref={scrollRef}
          role="log"
        >
          {loadingOlder ? (
            <p className="absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded-full bg-branco px-3 py-1 text-[11px] text-texto2 shadow-sm">
              {ptBR.conversations.message.loadingOlder}
            </p>
          ) : null}
          {messages.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[13px] text-texto2">
              {ptBR.conversations.noMessages}
            </div>
          ) : (
            messages.map((message, index) => {
              if (message.type === 'reaction') return null;

              const day = formatMessageDay(message.created_at, new Date(now));
              const previousDay =
                index > 0
                  ? formatMessageDay(
                      messages[index - 1]?.created_at,
                      new Date(now),
                    )
                  : null;
              const showDay = day !== previousDay;

              if (message.sender_kind === 'system') {
                return (
                  <div key={message.id}>
                    {showDay ? <DaySeparator label={day} /> : null}
                    <div className="flex justify-center py-1">
                      <p className="max-w-[80%] rounded-full bg-faixa px-3 py-1.5 text-center text-[12px] text-texto2">
                        {message.body}
                      </p>
                    </div>
                  </div>
                );
              }

              const outgoing = message.direction === 'out';
              const kind = messageKind(message);
              const KindIcon = kind?.icon;
              const label = senderLabel(message, currentUserName);

              return (
                <div key={message.id}>
                  {showDay ? <DaySeparator label={day} /> : null}
                  <div
                    className={`flex py-1 ${
                      outgoing ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <article
                      className={`max-w-[65%] rounded-xl px-3 py-2.5 ${
                        outgoing
                          ? 'bg-faixa text-marinho'
                          : 'border border-fio bg-branco text-marinho'
                      }`}
                    >
                      {label ? (
                        <p className="mb-1 text-[11px] font-medium text-texto2">
                          {label}
                        </p>
                      ) : null}
                      {kind && KindIcon ? (
                        <div className="flex items-center gap-2 text-[14px]">
                          <KindIcon
                            aria-hidden="true"
                            className="shrink-0 text-texto2"
                            size={17}
                          />
                          <span>{kind.label}</span>
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap break-words text-[14px]">
                          {message.body}
                        </p>
                      )}
                      {kind && message.caption ? (
                        <p className="mt-1 whitespace-pre-wrap break-words text-[14px]">
                          {message.caption}
                        </p>
                      ) : null}
                      <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] text-texto2">
                        <time>{formatMessageTime(message.created_at)}</time>
                        {outgoing ? (
                          <MessageStatus
                            message={message}
                            onRetry={() => void onRetry(message)}
                          />
                        ) : null}
                      </div>
                    </article>
                  </div>
                </div>
              );
            })
          )}
        </div>
        {newMessagesCount > 0 ? (
          <button
            className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-marinho px-4 py-2 text-[12px] font-medium text-branco shadow-md"
            onClick={jumpToLatest}
            type="button"
          >
            {newMessagesCount} novas mensagens ↓
          </button>
        ) : null}
      </div>

      {contact?.opt_out ? (
        <p
          className="shrink-0 bg-branco px-5 pb-2 pt-3 text-center text-[13px] text-texto2"
          role="note"
        >
          {ptBR.conversations.message.optOutNotice}
        </p>
      ) : null}
      <MessageComposer
        conversationId={conversation.id}
        disabled={Boolean(contact?.opt_out)}
        onSend={onSend}
      />
    </section>
  );
}
