'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConversationFiltersToolbar } from '@/components/conversations/conversation-filters';
import { ConversationList } from '@/components/conversations/conversation-list';
import { ContactPanel } from '@/components/conversations/contact-panel';
import {
  ConversationThread,
  type ConversationMessageView,
} from '@/components/conversations/conversation-thread';
import { escapeLikePattern } from '@/lib/contacts/filters';
import {
  fetchConversationById,
  fetchConversationMessageById,
  fetchConversationMessages,
  fetchConversationPage,
  fetchUnreadConversationCount,
} from '@/lib/conversations/query';
import type {
  ConversationCursor,
  ConversationFilters,
} from '@/lib/conversations/filters';
import type {
  ConversationMessageRow,
  ConversationListRow,
} from '@/lib/conversations/query';
import type { Database } from '@zenthor/db';
import type {
  ConversationProfileOption,
  ConversationStageOption,
} from '@/lib/conversations/page-data';
import { mergeRealtimeMessage } from '@/lib/conversations/message-reducer';
import { shouldMarkConversationRead } from '@/lib/conversations/unread';
import { createClient } from '@/lib/supabase/client';
import { ptBR } from '@/lib/i18n/pt-BR';

type ConversationsWorkspaceProps = {
  filters: ConversationFilters;
  currentUserId: string;
  currentUserName: string;
  rows: ConversationListRow[];
  hasMoreRows: boolean;
  rowCursor: ConversationCursor | null;
  unreadCount: number;
  stages: ConversationStageOption[];
  profiles: ConversationProfileOption[];
  selectedConversation: ConversationListRow | null;
  initialMessages: ConversationMessageRow[];
  initialMessageCursor: { createdAt: string; seq: number } | null;
  hasMoreMessages: boolean;
  loadError: boolean;
  messageLoadError: boolean;
};

type OutboundMessageInsert = Omit<
  Database['public']['Tables']['messages']['Insert'],
  'channel_id'
>;

function compareConversationRows(
  first: ConversationListRow,
  second: ConversationListRow,
) {
  if (first.last_message_at === null && second.last_message_at !== null) {
    return 1;
  }
  if (first.last_message_at !== null && second.last_message_at === null) {
    return -1;
  }
  if (first.last_message_at !== second.last_message_at) {
    return second.last_message_at!.localeCompare(first.last_message_at!);
  }
  return first.id.localeCompare(second.id);
}

function upsertConversation(
  rows: ConversationListRow[],
  conversation: ConversationListRow,
) {
  return [
    ...rows.filter(({ id }) => id !== conversation.id),
    conversation,
  ].sort(compareConversationRows);
}

function matchesContactFilters(
  conversation: ConversationListRow,
  filters: ConversationFilters,
  currentUserId: string,
) {
  const contact = conversation.contact;
  if (!contact) return false;

  if (filters.f === 'unread' && conversation.unread_count === 0) return false;
  if (filters.f === 'mine' && contact.assignee_user_id !== currentUserId) {
    return false;
  }
  if (
    filters.f === 'ai' &&
    (contact.assignee_kind !== 'ai' || conversation.ai_paused)
  ) {
    return false;
  }

  if (filters.etapa === 'fora' && contact.stage_id !== null) return false;
  if (
    filters.etapa &&
    filters.etapa !== 'fora' &&
    contact.stage_id !== filters.etapa
  ) {
    return false;
  }

  if (
    filters.responsavel === 'eu' &&
    contact.assignee_user_id !== currentUserId
  ) {
    return false;
  }
  if (filters.responsavel === 'nenhum' && contact.assignee_kind !== 'none') {
    return false;
  }
  if (filters.responsavel === 'ia' && contact.assignee_kind !== 'ai') {
    return false;
  }
  if (
    filters.responsavel &&
    filters.responsavel !== 'eu' &&
    filters.responsavel !== 'nenhum' &&
    filters.responsavel !== 'ia' &&
    contact.assignee_user_id !== filters.responsavel
  ) {
    return false;
  }
  if (filters.origem && contact.source_type !== filters.origem) return false;

  return true;
}

function localMessage(
  conversation: ConversationListRow,
  currentUserId: string,
  currentUserName: string,
  body: string,
  clientId: string,
): ConversationMessageView {
  return {
    id: clientId,
    conversation_id: conversation.id,
    direction: 'out',
    sender_kind: 'user',
    sender_user_id: currentUserId,
    type: 'text',
    status: 'sending',
    created_at: new Date().toISOString(),
    client_id: clientId,
    body,
    caption: null,
    sender: { id: currentUserId, full_name: currentUserName },
    optimistic: true,
  };
}

export function ConversationsWorkspace({
  filters,
  currentUserId,
  currentUserName,
  rows: initialRows,
  hasMoreRows: initialHasMoreRows,
  rowCursor: initialRowCursor,
  unreadCount: initialUnreadCount,
  stages,
  profiles,
  selectedConversation,
  initialMessages,
  initialMessageCursor,
  hasMoreMessages: initialHasMoreMessages,
  loadError: initialLoadError,
  messageLoadError: initialMessageLoadError,
}: ConversationsWorkspaceProps) {
  const supabase = useMemo(() => createClient(), []);
  const [rows, setRows] = useState(initialRows);
  const [activeConversationState, setActiveConversationState] =
    useState(selectedConversation);
  const [rowCursor, setRowCursor] = useState(initialRowCursor);
  const [hasMoreRows, setHasMoreRows] = useState(initialHasMoreRows);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [messages, setMessages] =
    useState<ConversationMessageView[]>(initialMessages);
  const [messageCursor, setMessageCursor] = useState(initialMessageCursor);
  const [hasMoreMessages, setHasMoreMessages] = useState(
    initialHasMoreMessages,
  );
  const [loadError, setLoadError] = useState(initialLoadError);
  const [messageLoadError, setMessageLoadError] = useState(
    initialMessageLoadError,
  );
  const [loadingRows, setLoadingRows] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [newMessagesCount, setNewMessagesCount] = useState(0);
  const [now, setNow] = useState(0);
  const scrollDistanceFromBottomRef = useRef(0);
  const selectedId = selectedConversation?.id ?? null;
  const activeConversation =
    activeConversationState?.id === selectedId
      ? activeConversationState
      : (rows.find(({ id }) => id === selectedId) ?? selectedConversation);

  useEffect(() => {
    setRows(initialRows);
    setRowCursor(initialRowCursor);
    setHasMoreRows(initialHasMoreRows);
    setUnreadCount(initialUnreadCount);
    setLoadError(initialLoadError);
  }, [
    initialHasMoreRows,
    initialLoadError,
    initialRowCursor,
    initialRows,
    initialUnreadCount,
  ]);

  useEffect(() => {
    setActiveConversationState(selectedConversation);
  }, [selectedConversation, selectedId]);

  useEffect(() => {
    setMessages(initialMessages);
    setMessageCursor(initialMessageCursor);
    setHasMoreMessages(initialHasMoreMessages);
    setMessageLoadError(initialMessageLoadError);
    setIsReconnecting(false);
  }, [
    initialHasMoreMessages,
    initialMessageCursor,
    initialMessageLoadError,
    initialMessages,
    selectedId,
  ]);

  useEffect(() => {
    scrollDistanceFromBottomRef.current = 0;
    setNewMessagesCount(0);
  }, [selectedId]);

  useEffect(() => {
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const markConversationRead = useCallback(
    async (conversationId: string) => {
      await supabase
        .from('conversations')
        .update({ unread_count: 0 })
        .eq('id', conversationId);
    },
    [supabase],
  );

  useEffect(() => {
    if (!selectedId) return;
    void markConversationRead(selectedId);
  }, [markConversationRead, selectedId]);

  const handleThreadScrollDistanceChange = useCallback(
    (distanceFromBottom: number) => {
      scrollDistanceFromBottomRef.current = distanceFromBottom;
    },
    [],
  );

  const handleThreadReachedBottom = useCallback(
    (distanceFromBottom: number) => {
      if (
        !selectedId ||
        !shouldMarkConversationRead(
          distanceFromBottom,
          document.visibilityState,
        )
      ) {
        return;
      }

      setNewMessagesCount(0);
      void markConversationRead(selectedId);
    },
    [markConversationRead, selectedId],
  );

  useEffect(() => {
    async function syncConversation(conversationId: string) {
      void fetchUnreadConversationCount(supabase)
        .then(setUnreadCount)
        .catch(() => setLoadError(true));

      try {
        const conversation = await fetchConversationById(
          supabase,
          conversationId,
        );
        if (conversationId === selectedId) {
          setActiveConversationState(conversation);
        }

        if (
          !conversation ||
          !matchesContactFilters(conversation, filters, currentUserId)
        ) {
          setRows((current) =>
            current.filter(({ id }) => id !== conversationId),
          );
          return;
        }

        const query = filters.q?.trim();
        if (query) {
          const lowerQuery = query.toLocaleLowerCase('pt-BR');
          const digits = query.replace(/\D/g, '');
          const nameMatches =
            conversation.contact?.name
              ?.toLocaleLowerCase('pt-BR')
              .includes(lowerQuery) ?? false;
          const phoneMatches =
            Boolean(digits) &&
            (conversation.contact?.phone_e164
              ?.replace(/\D/g, '')
              .includes(digits) ??
              false);
          if (!nameMatches && !phoneMatches) {
            const { data, error } = await supabase
              .from('messages')
              .select('id')
              .eq('conversation_id', conversationId)
              .ilike('body', `%${escapeLikePattern(query)}%`)
              .limit(1);
            if (error) throw error;
            if (!data?.length) {
              setRows((current) =>
                current.filter(({ id }) => id !== conversationId),
              );
              return;
            }
          }
        }

        setRows((current) => upsertConversation(current, conversation));
      } catch {
        setLoadError(true);
      }
    }

    function syncFromPayload(payload: { new: Record<string, unknown> }) {
      const conversationId = payload.new.id;
      if (typeof conversationId === 'string') {
        void syncConversation(conversationId);
      }
    }

    const channel = supabase
      .channel('conversations-list')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'conversations',
        },
        syncFromPayload,
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversations',
        },
        syncFromPayload,
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [currentUserId, filters, selectedId, supabase]);

  useEffect(() => {
    if (!selectedId) return;

    function handleMessage(payload: { new: Record<string, unknown> }) {
      const messageId = payload.new.id;
      if (typeof messageId !== 'string') return;

      void fetchConversationMessageById(supabase, messageId)
        .then((message) => {
          if (!message || message.conversation_id !== selectedId) return;
          setMessages((current) =>
            mergeRealtimeMessage(current, message as ConversationMessageView),
          );

          if (message.direction === 'in') {
            if (
              shouldMarkConversationRead(
                scrollDistanceFromBottomRef.current,
                document.visibilityState,
              )
            ) {
              setNewMessagesCount(0);
              void markConversationRead(message.conversation_id);
            } else {
              setNewMessagesCount((count) => count + 1);
            }
          }
        })
        .catch(() => setMessageLoadError(true));
    }

    const channel = supabase
      .channel(`conversation-messages-${selectedId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${selectedId}`,
        },
        handleMessage,
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${selectedId}`,
        },
        handleMessage,
      )
      .subscribe((status) => {
        setIsReconnecting(status === 'CHANNEL_ERROR' || status === 'TIMED_OUT');
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [markConversationRead, selectedId, supabase]);

  const loadMoreRows = useCallback(async () => {
    if (loadingRows || !hasMoreRows || !rowCursor) return;

    setLoadingRows(true);
    try {
      const page = await fetchConversationPage(supabase, filters, rowCursor);
      setRows((current) => {
        const byId = new Map(current.map((row) => [row.id, row]));
        page.rows.forEach((row) => byId.set(row.id, row));
        return [...byId.values()].sort(compareConversationRows);
      });
      setRowCursor(page.cursor);
      setHasMoreRows(page.hasMore);
    } catch {
      setLoadError(true);
    } finally {
      setLoadingRows(false);
    }
  }, [filters, hasMoreRows, loadingRows, rowCursor, supabase]);

  const loadOlderMessages = useCallback(async () => {
    if (!selectedId || !messageCursor) return false;

    try {
      const page = await fetchConversationMessages(
        supabase,
        selectedId,
        messageCursor,
      );
      setMessages((current) => {
        let next = current;
        for (const message of page.rows) {
          next = mergeRealtimeMessage(next, message as ConversationMessageView);
        }
        return next;
      });
      setMessageCursor(page.cursor);
      setHasMoreMessages(page.hasMore);
      return page.rows.length > 0;
    } catch {
      setMessageLoadError(true);
      return false;
    }
  }, [messageCursor, selectedId, supabase]);

  const persistOutboundMessage = useCallback(
    async (message: ConversationMessageView) => {
      if (activeConversation?.id !== message.conversation_id) {
        throw new Error('Conversation is unavailable');
      }

      const insert: OutboundMessageInsert = {
        conversation_id: message.conversation_id,
        direction: 'out',
        sender_kind: 'user',
        sender_user_id: currentUserId,
        type: 'text',
        body: message.body ?? '',
        client_id: message.client_id,
        status: 'queued',
      };
      const { data, error } = await supabase
        .from('messages')
        .insert(insert as Database['public']['Tables']['messages']['Insert'])
        .select('id')
        .single();

      if (error) {
        if (!message.client_id) throw error;
        const { data: existing } = await supabase
          .from('messages')
          .select('id')
          .eq('conversation_id', message.conversation_id)
          .eq('client_id', message.client_id)
          .maybeSingle();
        if (!existing) throw error;
        const existingMessage = await fetchConversationMessageById(
          supabase,
          existing.id,
        );
        if (!existingMessage) throw error;
        return existingMessage as ConversationMessageView;
      }

      const savedMessage = await fetchConversationMessageById(
        supabase,
        data.id,
      );
      return savedMessage as ConversationMessageView | null;
    },
    [activeConversation, currentUserId, supabase],
  );

  const sendMessage = useCallback(
    async (body: string) => {
      if (
        !activeConversation ||
        activeConversation.contact?.opt_out ||
        !body.trim()
      ) {
        return;
      }

      const clientId = crypto.randomUUID();
      const optimistic = localMessage(
        activeConversation,
        currentUserId,
        currentUserName,
        body,
        clientId,
      );
      setMessages((current) => mergeRealtimeMessage(current, optimistic));

      try {
        const saved = await persistOutboundMessage(optimistic);
        if (saved) {
          setMessages((current) => mergeRealtimeMessage(current, saved));
        }
      } catch {
        setMessages((current) =>
          mergeRealtimeMessage(current, {
            ...optimistic,
            status: 'failed',
          }),
        );
      }
    },
    [
      activeConversation,
      currentUserId,
      currentUserName,
      persistOutboundMessage,
    ],
  );

  const retryMessage = useCallback(
    async (message: ConversationMessageView) => {
      setMessages((current) =>
        mergeRealtimeMessage(current, {
          ...message,
          status: 'queued',
        }),
      );

      try {
        if (message.optimistic) {
          const saved = await persistOutboundMessage(message);
          if (saved) {
            setMessages((current) => mergeRealtimeMessage(current, saved));
          }
          return;
        }

        const { error } = await supabase.rpc('retry_outbound_message', {
          p_message_id: message.id,
        });
        if (error) throw error;
      } catch {
        setMessages((current) =>
          mergeRealtimeMessage(current, {
            ...message,
            status: 'failed',
          }),
        );
      }
    },
    [persistOutboundMessage, supabase],
  );

  return (
    <div className="grid h-full min-h-0 min-w-0 grid-cols-[360px_minmax(0,1fr)_300px] overflow-hidden bg-fundo">
      <aside
        aria-label={ptBR.conversations.title}
        className="flex h-full min-h-0 min-w-0 flex-col border-r border-fio bg-branco"
      >
        <header className="shrink-0 px-4 pb-2 pt-5">
          <h1 className="text-page-title">{ptBR.conversations.title}</h1>
        </header>
        <ConversationFiltersToolbar
          filters={filters}
          profiles={profiles}
          stages={stages}
          unreadCount={unreadCount}
        />
        {loadError ? (
          <p
            className="shrink-0 px-4 py-2 text-[12px] text-alerta"
            role="alert"
          >
            {ptBR.conversations.loadError}
          </p>
        ) : null}
        <div
          className="min-h-0 flex-1 overflow-y-auto"
          onScroll={(event) => {
            const element = event.currentTarget;
            if (
              element.scrollHeight - element.scrollTop - element.clientHeight <
              120
            ) {
              void loadMoreRows();
            }
          }}
        >
          <ConversationList now={now} rows={rows} selectedId={selectedId} />
          {loadingRows ? (
            <p className="px-4 py-3 text-center text-[11px] text-texto2">
              Carregando conversas…
            </p>
          ) : null}
        </div>
      </aside>

      <div className="min-h-0 min-w-0 overflow-hidden">
        {activeConversation ? (
          <ConversationThread
            currentUserName={currentUserName}
            conversation={activeConversation}
            hasMoreMessages={hasMoreMessages}
            isReconnecting={isReconnecting}
            key={activeConversation.id}
            messages={messages}
            newMessagesCount={newMessagesCount}
            now={now}
            onLoadOlder={loadOlderMessages}
            onReachedBottom={handleThreadReachedBottom}
            onRetry={retryMessage}
            onScrollDistanceChange={handleThreadScrollDistanceChange}
            onSend={sendMessage}
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-fundo text-[13px] text-texto2">
            {ptBR.conversations.selectConversation}
          </div>
        )}
        {messageLoadError ? (
          <p className="sr-only" role="alert">
            {ptBR.conversations.loadError}
          </p>
        ) : null}
      </div>

      <ContactPanel conversation={activeConversation ?? null} />
    </div>
  );
}
