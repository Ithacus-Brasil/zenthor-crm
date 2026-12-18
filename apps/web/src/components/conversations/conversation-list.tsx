'use client';

import Link from 'next/link';
import { formatPhoneBR } from '@zenthor/core';
import {
  Bot,
  Camera,
  FileText,
  MapPin,
  MessagesSquare,
  Mic,
  Video,
} from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DemoBadge } from '@/components/ui/demo-badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Tag } from '@/components/ui/tag';
import {
  conversationFilterHref,
  type ConversationFilters,
} from '@/lib/conversations/filters';
import { formatConversationTime } from '@/lib/conversations/time';
import { isContactTyping } from '@/lib/conversations/typing';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  mapConversationPreview,
  type ConversationPreviewIcon,
} from '@/lib/conversations/preview';
import type { ConversationListRow } from '@/lib/conversations/query';

type ConversationListProps = {
  canManageWhatsApp: boolean;
  filters: ConversationFilters;
  lastMessageAudioDurationS?: number | null;
  rows: ConversationListRow[];
  selectedId: string | null;
  now: number;
};

const previewIcons = {
  camera: Camera,
  video: Video,
  mic: Mic,
  fileText: FileText,
  mapPin: MapPin,
} satisfies Record<ConversationPreviewIcon, typeof Camera>;

function contactName(conversation: ConversationListRow) {
  const contact = conversation.contact;
  return (
    contact?.name ??
    (contact?.phone_e164 ? formatPhoneBR(contact.phone_e164) : 'Contato')
  );
}

export function ConversationList({
  canManageWhatsApp,
  filters,
  lastMessageAudioDurationS,
  rows,
  selectedId,
  now,
}: ConversationListProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function conversationHref(id: string) {
    const query = searchParams.toString();
    return query ? `/conversas/${id}?${query}` : `/conversas/${id}`;
  }

  function clearFilters() {
    const params = new URLSearchParams(searchParams.toString());
    for (const key of ['q', 'etapa', 'responsavel', 'origem', 'f', 'inbox']) {
      params.delete(key);
    }
    router.push(conversationFilterHref(pathname, params), { scroll: false });
  }

  if (rows.length === 0) {
    const hasActiveFilters = Boolean(
      filters.q ||
      filters.etapa ||
      filters.responsavel ||
      filters.origem ||
      filters.f !== 'all' ||
      filters.inbox === 'other',
    );

    return (
      <EmptyState
        action={
          hasActiveFilters ? (
            <Button onClick={clearFilters} variant="secondary">
              {ptBR.conversations.clearFilters}
            </Button>
          ) : canManageWhatsApp ? (
            <Button asChild>
              <Link href="/ajustes/whatsapp">
                {ptBR.conversations.emptyStates.whatsappConnection}
              </Link>
            </Button>
          ) : undefined
        }
        className="min-h-40 px-4"
        description={
          hasActiveFilters
            ? ptBR.conversations.emptyStates.noResultsDescription
            : ptBR.conversations.emptyStates.noConversationsDescription
        }
        icon={MessagesSquare}
        title={
          hasActiveFilters
            ? ptBR.conversations.emptyStates.noResultsTitle
            : ptBR.conversations.emptyStates.noConversationsTitle
        }
      />
    );
  }

  return (
    <ul aria-label="Lista de conversas" className="divide-y divide-fio">
      {rows.map((conversation) => {
        const name = contactName(conversation);
        const selected = conversation.id === selectedId;
        const typing = isContactTyping(conversation.contact_typing_at, now);
        const aiAttending =
          conversation.inbox === 'sales' &&
          conversation.contact?.assignee_kind === 'ai' &&
          !conversation.ai_paused;
        const unreadCount = conversation.unread_count;
        const preview = mapConversationPreview(
          conversation.last_message_preview,
          selected ? lastMessageAudioDurationS : null,
        );
        const PreviewIcon = preview.icon ? previewIcons[preview.icon] : null;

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
                className="mt-0.5 text-size-label"
                name={name}
                size={40}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-size-body font-semibold text-marinho">
                    <span className="truncate">{name}</span>
                    {conversation.contact?.is_demo ? <DemoBadge /> : null}
                  </span>
                  <time className="shrink-0 text-meta">
                    {formatConversationTime(conversation.last_message_at)}
                  </time>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  {typing ? (
                    <span className="min-w-0 flex-1 truncate text-size-label font-medium text-marinho">
                      {ptBR.conversations.typing}
                    </span>
                  ) : (
                    <span className="flex min-w-0 flex-1 items-center gap-1.5 text-size-label text-texto2">
                      {PreviewIcon ? (
                        <PreviewIcon
                          aria-hidden="true"
                          className="shrink-0 text-texto2"
                          size={14}
                          strokeWidth={2}
                        />
                      ) : null}
                      <span className="truncate">{preview.text}</span>
                    </span>
                  )}
                  {unreadCount > 0 ? (
                    <span
                      aria-label={`${unreadCount} mensagens não lidas`}
                      className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-verde text-size-caption font-bold leading-none text-branco"
                      role="status"
                    >
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  ) : null}
                </div>
                {conversation.contact?.stage?.name || aiAttending ? (
                  <div className="flex min-w-0 items-center gap-2">
                    {conversation.contact?.stage?.name ? (
                      <Tag className="max-w-tag-max-width truncate">
                        {conversation.contact.stage.name}
                      </Tag>
                    ) : null}
                    {aiAttending ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-meta">
                        <Bot aria-hidden="true" size={14} strokeWidth={2} />
                        {ptBR.conversations.aiAttending}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
