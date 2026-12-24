'use client';

import { MessageSquare } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { completeTaskFromConversationAction } from '@/app/(app)/tarefas/actions';
import { ConversationFiltersToolbar } from '@/components/conversations/conversation-filters';
import { ConversationList } from '@/components/conversations/conversation-list';
import { ContactPanel } from '@/components/conversations/contact-panel';
import { NewConversationDialog } from '@/components/conversations/new-conversation-dialog';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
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
  fetchDeletedMessageOriginal,
  fetchUnreadConversationCount,
  searchVisibleConversationTargets,
  signConversationMessageDownloadUrl,
  signConversationMessageMedia,
} from '@/lib/conversations/query';
import {
  matchesConversationInbox,
  type ConversationCursor,
  type ConversationFilters,
} from '@/lib/conversations/filters';
import type {
  ConversationMessageRow,
  ConversationListRow,
  DeletedMessageOriginal,
} from '@/lib/conversations/query';
import type { Database } from '@zenthor/db';
import type {
  ConversationProfileOption,
  ConversationProductOption,
  ConversationStageOption,
  ConversationTagOption,
  ConversationWorkspaceData,
} from '@/lib/conversations/page-data';
import type { PipelineLostReasonOption } from '@/lib/pipeline/page-data';
import type { AgendaVisit, VisitDialogData } from '@/lib/agenda/page-data';
import { mergeRealtimeMessage } from '@/lib/conversations/message-reducer';
import {
  conversationMediaStoragePath,
  insertUploadedInOrder,
  maxConcurrentMediaUploads,
  updateMediaUploadProgress,
  uploadWithConcurrency,
  type MediaAttachment,
} from '@/lib/conversations/media';
import {
  MediaObjectConflictError,
  retryMediaAfterPendingCleanup,
  trackMediaCleanup,
  uploadConversationMedia,
} from '@/lib/conversations/media-upload';
import { shouldMarkConversationRead } from '@/lib/conversations/unread';
import type { ConversationReplyTarget } from '@/lib/conversations/quote';
import { wasRevokeRestoredForUser } from '@/lib/conversations/message-edit';
import type {
  ConversationPickerSendItem,
  GallerySendItem,
} from '@/lib/inventory/gallery';
import { createClient } from '@/lib/supabase/client';
import { ptBR } from '@/lib/i18n/pt-BR';
import { cn } from '@/lib/utils';
import { notify } from '@/lib/notify';
import type { TaskSendDraft } from '@/lib/tasks/types';
import {
  clear as clearAssistedRun,
  current as currentAssistedRun,
  markSent as markAssistedRunSent,
  next as nextAssistedRun,
  skip as skipAssistedRun,
  summary as assistedRunSummary,
} from '@/lib/lists/assisted-run';
import type {
  AssistedSendCompletion,
  AssistedSendRun,
} from '@/lib/lists/assisted-run';

type ConversationsWorkspaceProps = {
  filters: ConversationFilters;
  currentUserId: string;
  currentUserName: string;
  canClaim: boolean;
  canReassign: boolean;
  canManageWhatsApp: boolean;
  canViewDeletedMessages: boolean;
  canManageAllMessages: boolean;
  storeName: string | null;
  rows: ConversationListRow[];
  hasMoreRows: boolean;
  rowCursor: ConversationCursor | null;
  unreadCount: number;
  otherUnreadCount: number;
  stages: ConversationStageOption[];
  profiles: ConversationProfileOption[];
  products: ConversationProductOption[];
  lostReasons: PipelineLostReasonOption[];
  tags: ConversationTagOption[];
  selectedConversation: ConversationListRow | null;
  selectedVisit: AgendaVisit | null;
  selectedOpenTasks?: ConversationWorkspaceData['selectedOpenTasks'];
  taskDraft?: TaskSendDraft | null;
  visitDialogData: VisitDialogData;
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
  if (!matchesConversationInbox(conversation.inbox, filters.inbox ?? 'sales')) {
    return false;
  }

  if (filters.f === 'unread' && conversation.unread_count === 0) return false;
  if (filters.f === 'mine' && contact.assignee_user_id !== currentUserId) {
    return false;
  }
  if (
    filters.f === 'ai' &&
    (conversation.inbox !== 'sales' ||
      contact.assignee_kind !== 'ai' ||
      conversation.ai_paused)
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
  replyTarget: ConversationReplyTarget | null,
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
    ...optimisticQuote(replyTarget),
    sender: { id: currentUserId, full_name: currentUserName },
    optimistic: true,
  };
}

function optimisticQuote(
  replyTarget: ConversationReplyTarget | null,
  index = 0,
) {
  if (!replyTarget || index > 0) {
    return {
      quoted_message_id: null,
      quoted_provider_message_id: null,
      quoted: null,
    };
  }

  return {
    quoted_message_id: replyTarget.id,
    quoted_provider_message_id: null,
    quoted: {
      id: replyTarget.id,
      direction: replyTarget.direction,
      sender_kind: replyTarget.sender_kind,
      type: replyTarget.type,
      body: replyTarget.body,
      caption: replyTarget.caption,
    },
  };
}

function localMediaMessage(
  conversation: ConversationListRow,
  currentUserId: string,
  currentUserName: string,
  attachment: MediaAttachment,
  caption: string,
  clientId: string,
  index: number,
  replyTarget: ConversationReplyTarget | null,
): ConversationMessageView {
  return {
    id: clientId,
    conversation_id: conversation.id,
    direction: 'out',
    sender_kind: 'user',
    sender_user_id: currentUserId,
    type: attachment.type,
    status: 'sending',
    created_at: new Date(Date.now() + index).toISOString(),
    client_id: clientId,
    body: null,
    caption: index === 0 ? caption || null : null,
    ...optimisticQuote(replyTarget, index),
    sender: { id: currentUserId, full_name: currentUserName },
    media_file_name: attachment.file.name.trim().slice(0, 255) || null,
    media_path: conversationMediaStoragePath(
      conversation.id,
      clientId,
      attachment.file.name,
      attachment.file.type,
    ),
    media_mime: attachment.file.type || 'application/octet-stream',
    media_size: attachment.file.size,
    media_status: 'pending',
    media_duration_s: attachment.durationS ?? null,
    optimistic: true,
    localFile: attachment.file,
    uploadProgress: 0,
    uploadError: false,
  };
}

function localGalleryMessage(
  conversation: ConversationListRow,
  currentUserId: string,
  currentUserName: string,
  item: GallerySendItem,
  clientId: string,
  index: number,
  replyTarget: ConversationReplyTarget | null,
): ConversationMessageView {
  return {
    id: clientId,
    conversation_id: conversation.id,
    direction: 'out',
    sender_kind: 'user',
    sender_user_id: currentUserId,
    type: 'image',
    status: 'sending',
    created_at: new Date(Date.now() + index).toISOString(),
    client_id: clientId,
    body: null,
    caption: item.caption || null,
    ...optimisticQuote(replyTarget, index),
    sender: { id: currentUserId, full_name: currentUserName },
    source_media_id: item.id,
    source_media: { storage_path: item.storage_path, mime: item.mime },
    media_path: null,
    media_mime: item.mime,
    media_size: null,
    media_status: 'ready',
    media_duration_s: null,
    media_signed_url: item.signedUrl,
    media_signed_expires_at: Date.now() + 60 * 60 * 1000,
    optimistic: true,
  };
}

function localPickerMessage(
  conversation: ConversationListRow,
  currentUserId: string,
  currentUserName: string,
  item: ConversationPickerSendItem,
  clientId: string,
  index: number,
  replyTarget: ConversationReplyTarget | null,
): ConversationMessageView {
  if (item.selectionKind === 'photo') {
    return localGalleryMessage(
      conversation,
      currentUserId,
      currentUserName,
      item,
      clientId,
      index,
      replyTarget,
    );
  }

  return {
    id: clientId,
    conversation_id: conversation.id,
    direction: 'out',
    sender_kind: 'user',
    sender_user_id: currentUserId,
    type: item.type,
    status: 'sending',
    created_at: new Date(Date.now() + index).toISOString(),
    client_id: clientId,
    body: null,
    caption: null,
    ...optimisticQuote(replyTarget, index),
    sender: { id: currentUserId, full_name: currentUserName },
    saved_file_id: item.savedFileId,
    saved_file: item.storagePath
      ? {
          storage_path: item.storagePath,
          mime: item.mime,
          file_name: item.fileName,
        }
      : null,
    media_path: null,
    media_file_name: item.fileName,
    media_mime: item.mime,
    media_size: item.sizeBytes,
    media_status: item.type === 'location' ? 'none' : 'ready',
    location: item.location,
    media_signed_url: item.signedUrl,
    media_signed_expires_at: item.signedUrl
      ? Date.now() + 60 * 60 * 1000
      : undefined,
    optimistic: true,
  };
}

const WIDE_PANEL_QUERY = '(min-width: 1280px)';

function subscribeWidePanel(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(WIDE_PANEL_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** True when the contact panel fits beside the thread (xl and up). */
function useWidePanel() {
  return useSyncExternalStore(
    subscribeWidePanel,
    () =>
      typeof window.matchMedia !== 'function' ||
      window.matchMedia(WIDE_PANEL_QUERY).matches,
    () => true,
  );
}

export function ConversationsWorkspace({
  filters,
  currentUserId,
  currentUserName,
  canClaim,
  canReassign,
  canManageWhatsApp,
  canViewDeletedMessages,
  canManageAllMessages,
  storeName,
  rows: initialRows,
  hasMoreRows: initialHasMoreRows,
  rowCursor: initialRowCursor,
  unreadCount: initialUnreadCount,
  otherUnreadCount: initialOtherUnreadCount,
  stages,
  profiles,
  products,
  lostReasons,
  tags,
  selectedConversation,
  selectedVisit,
  selectedOpenTasks = [],
  taskDraft = null,
  visitDialogData,
  initialMessages,
  initialMessageCursor,
  hasMoreMessages: initialHasMoreMessages,
  loadError: initialLoadError,
  messageLoadError: initialMessageLoadError,
}: ConversationsWorkspaceProps) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [rows, setRows] = useState(initialRows);
  const [activeConversationState, setActiveConversationState] =
    useState(selectedConversation);
  const [rowCursor, setRowCursor] = useState(initialRowCursor);
  const [hasMoreRows, setHasMoreRows] = useState(initialHasMoreRows);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [otherUnreadCount, setOtherUnreadCount] = useState(
    initialOtherUnreadCount,
  );
  const [messages, setMessages] =
    useState<ConversationMessageView[]>(initialMessages);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const [replyTarget, setReplyTarget] =
    useState<ConversationReplyTarget | null>(null);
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
  const [assistedTask, setAssistedTask] = useState(taskDraft);
  const [assistedRunState, setAssistedRun] = useState<AssistedSendRun | null>(
    null,
  );
  const assistedRun =
    assistedRunState?.ownerId === currentUserId ? assistedRunState : null;
  const [assistedCompletion, setAssistedCompletion] =
    useState<AssistedSendCompletion | null>(null);
  const [assistedSendPending, setAssistedSendPending] = useState(false);
  const [taskActionPending, setTaskActionPending] = useState(false);
  const [newConversationOpen, setNewConversationOpen] = useState(false);
  const scrollDistanceFromBottomRef = useRef(0);
  const mediaRefreshAttemptsRef = useRef(new Set<string>());
  const pendingMediaCleanupByPathRef = useRef(new Map<string, Promise<void>>());
  const selectedId = selectedConversation?.id ?? null;
  const assistedRunId = searchParams.get('envio');
  const hasTaskDraftParam = searchParams.has('tarefa');
  const searchParamsString = searchParams.toString();
  const routeReplace = router.replace;
  const activeConversation =
    activeConversationState?.id === selectedId
      ? activeConversationState
      : (rows.find(({ id }) => id === selectedId) ?? selectedConversation);
  const activeReplyTarget =
    activeConversation?.id === replyTarget?.conversation_id
      ? replyTarget
      : null;

  const selectReplyTarget = useCallback((target: ConversationReplyTarget) => {
    setReplyTarget(target);
  }, []);
  const clearReplyTarget = useCallback((messageId: string) => {
    setReplyTarget((current) => (current?.id === messageId ? null : current));
  }, []);

  useEffect(() => {
    setRows(initialRows);
    setRowCursor(initialRowCursor);
    setHasMoreRows(initialHasMoreRows);
    setUnreadCount(initialUnreadCount);
    setOtherUnreadCount(initialOtherUnreadCount);
    setLoadError(initialLoadError);
  }, [
    initialHasMoreRows,
    initialLoadError,
    initialRowCursor,
    initialRows,
    initialUnreadCount,
    initialOtherUnreadCount,
  ]);

  useEffect(() => {
    setActiveConversationState(selectedConversation);
  }, [selectedConversation, selectedId]);

  useEffect(() => {
    setReplyTarget(null);
  }, [selectedId]);

  useEffect(() => {
    setAssistedTask(taskDraft);
  }, [selectedId, taskDraft]);

  const removeAssistedRunQuery = useCallback(() => {
    const params = new URLSearchParams(searchParamsString);
    if (!params.has('envio')) return;
    params.delete('envio');
    const query = params.toString();
    routeReplace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [pathname, routeReplace, searchParamsString]);

  useEffect(() => {
    if (!assistedRunId) {
      setAssistedRun(null);
      setAssistedCompletion(null);
      return;
    }

    const storedRun = currentAssistedRun(assistedRunId);
    if (!storedRun || storedRun.ownerId !== currentUserId) {
      clearAssistedRun(assistedRunId);
      setAssistedRun(null);
      setAssistedCompletion(null);
      removeAssistedRunQuery();
      return;
    }

    if (hasTaskDraftParam || assistedTask) {
      setAssistedRun(null);
      setAssistedCompletion(null);
      return;
    }

    setAssistedRun(storedRun);
    setAssistedCompletion(null);
  }, [
    assistedRunId,
    assistedTask,
    currentUserId,
    hasTaskDraftParam,
    removeAssistedRunQuery,
    selectedId,
  ]);

  const clearTaskQuery = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (!params.has('tarefa')) return;
    params.delete('tarefa');
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }, [pathname, router, searchParams]);

  const discardAssistedTask = useCallback(() => {
    setAssistedTask(null);
    clearTaskQuery();
  }, [clearTaskQuery]);

  const completeAssistedTask = useCallback(async () => {
    if (!assistedTask || !activeConversation) return;
    setTaskActionPending(true);
    try {
      const result = await completeTaskFromConversationAction(
        assistedTask.id,
        activeConversation.id,
      );
      if ('error' in result) {
        notify.error(result.error);
        return;
      }
      setAssistedTask(null);
      notify.success(ptBR.tasks.completed);
      clearTaskQuery();
    } catch {
      notify.error(ptBR.tasks.completeError);
    } finally {
      setTaskActionPending(false);
    }
  }, [activeConversation, assistedTask, clearTaskQuery]);

  const finishAssistedRun = useCallback(
    (run: AssistedSendRun, conversationId: string) => {
      const totals = assistedRunSummary(run);
      clearAssistedRun(run.runId);
      setAssistedRun(null);
      setAssistedCompletion({
        conversationId,
        listId: run.listId,
        listName: run.listName,
        ...totals,
      });
    },
    [],
  );

  const skipAssistedContact = useCallback(() => {
    if (!assistedRun || assistedSendPending) return;
    const currentItem = assistedRun.items[assistedRun.index];
    if (!currentItem) return;

    const updated = skipAssistedRun(assistedRun.runId);
    if (!updated) return;
    if (updated.index >= updated.items.length) {
      finishAssistedRun(updated, currentItem.conversationId);
      return;
    }

    setAssistedRun(updated);
    setAssistedCompletion(null);
    router.push(
      `/conversas/${updated.items[updated.index]!.conversationId}?envio=${updated.runId}`,
    );
  }, [assistedRun, assistedSendPending, finishAssistedRun, router]);

  const nextAssistedContact = useCallback(() => {
    if (!assistedRun || assistedSendPending) return;
    const currentItem = assistedRun.items[assistedRun.index];
    if (!currentItem) return;

    const updated = nextAssistedRun(assistedRun.runId);
    if (!updated) return;
    if (updated.index >= updated.items.length) {
      finishAssistedRun(updated, currentItem.conversationId);
      return;
    }

    setAssistedRun(updated);
    setAssistedCompletion(null);
    router.push(
      `/conversas/${updated.items[updated.index]!.conversationId}?envio=${updated.runId}`,
    );
  }, [assistedRun, assistedSendPending, finishAssistedRun, router]);

  const endAssistedRun = useCallback(() => {
    if (assistedSendPending) return;
    if (assistedRun) clearAssistedRun(assistedRun.runId);
    setAssistedRun(null);
    setAssistedCompletion(null);
    removeAssistedRunQuery();
  }, [assistedRun, assistedSendPending, removeAssistedRunQuery]);

  useEffect(() => {
    let active = true;
    setMessages(initialMessages);
    setMessageCursor(initialMessageCursor);
    setHasMoreMessages(initialHasMoreMessages);
    setMessageLoadError(initialMessageLoadError);
    setIsReconnecting(false);
    void signConversationMessageMedia(supabase, initialMessages).then(
      (signedMessages) => {
        if (!active) return;
        setMessages((current) =>
          signedMessages.reduce(
            (next, message) =>
              mergeRealtimeMessage(next, message as ConversationMessageView),
            current,
          ),
        );
      },
    );
    return () => {
      active = false;
    };
  }, [
    initialHasMoreMessages,
    initialMessageCursor,
    initialMessageLoadError,
    initialMessages,
    selectedId,
    supabase,
  ]);

  useEffect(() => {
    scrollDistanceFromBottomRef.current = 0;
    setNewMessagesCount(0);
    mediaRefreshAttemptsRef.current.clear();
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

  const refreshConversation = useCallback(
    async (conversationId: string) => {
      const conversation = await fetchConversationById(
        supabase,
        conversationId,
        true,
      );
      if (conversationId === selectedId) {
        setActiveConversationState(conversation);
      }
      if (
        !conversation ||
        !matchesContactFilters(conversation, filters, currentUserId)
      ) {
        setRows((current) => current.filter(({ id }) => id !== conversationId));
        return;
      }
      setRows((current) => upsertConversation(current, conversation));
    },
    [currentUserId, filters, selectedId, supabase],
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
      void Promise.all([
        fetchUnreadConversationCount(supabase, filters.inbox ?? 'sales'),
        fetchUnreadConversationCount(supabase, 'other'),
      ])
        .then(([selectedInboxCount, otherInboxCount]) => {
          setUnreadCount(selectedInboxCount);
          setOtherUnreadCount(otherInboxCount);
        })
        .catch(() => setLoadError(true));

      try {
        const conversation = await fetchConversationById(
          supabase,
          conversationId,
          conversationId === selectedId,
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
              .is('deleted_at', null)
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
        .then(async (message) => {
          if (!message || message.conversation_id !== selectedId) return;
          const [signedMessage] = await signConversationMessageMedia(supabase, [
            message,
          ]);
          if (!signedMessage) return;
          const nextMessage = signedMessage as ConversationMessageView;
          const previousMessage = messagesRef.current.find(
            (current) => current.id === nextMessage.id,
          );
          if (
            wasRevokeRestoredForUser(
              previousMessage,
              nextMessage,
              currentUserId,
            )
          ) {
            notify.error(ptBR.conversations.message.revokeFailed);
          }
          setMessages((current) => mergeRealtimeMessage(current, nextMessage));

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
  }, [currentUserId, markConversationRead, selectedId, supabase]);

  useEffect(() => {
    if (!selectedId) return;

    function syncReaction(payload: {
      new: Record<string, unknown>;
      old: Record<string, unknown>;
    }) {
      const messageId = payload.new.message_id ?? payload.old.message_id;
      if (typeof messageId !== 'string') return;
      void fetchConversationMessageById(supabase, messageId)
        .then((message) => {
          if (!message || message.conversation_id !== selectedId) return;
          setMessages((current) =>
            mergeRealtimeMessage(current, message as ConversationMessageView),
          );
        })
        .catch(() => setMessageLoadError(true));
    }

    const channel = supabase
      .channel(`conversation-reactions-${selectedId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'message_reactions',
        },
        syncReaction,
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [selectedId, supabase]);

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
      const signedRows = await signConversationMessageMedia(
        supabase,
        page.rows,
      );
      setMessages((current) => {
        let next = current;
        for (const message of signedRows) {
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

  const refreshMediaUrl = useCallback(
    async (message: ConversationMessageView) => {
      const attemptKey = `${message.id}:${message.media_signed_url ?? 'initial'}`;
      if (
        (!message.media_path &&
          !message.source_media?.storage_path &&
          !message.saved_file?.storage_path) ||
        message.conversation_id !== selectedId ||
        mediaRefreshAttemptsRef.current.has(attemptKey)
      ) {
        return;
      }
      mediaRefreshAttemptsRef.current.add(attemptKey);

      const [signedMessage] = await signConversationMessageMedia(supabase, [
        message as ConversationMessageRow,
      ]);
      if (!signedMessage) return;
      setMessages((current) =>
        mergeRealtimeMessage(current, signedMessage as ConversationMessageView),
      );
    },
    [selectedId, supabase],
  );

  const downloadDocument = useCallback(
    (message: ConversationMessageView) => {
      const downloadWindow = window.open('about:blank', '_blank');
      if (downloadWindow) downloadWindow.opener = null;
      void signConversationMessageDownloadUrl(supabase, message)
        .then((signedUrl) => {
          if (!signedUrl) {
            downloadWindow?.close();
            return;
          }
          if (downloadWindow) {
            downloadWindow.location.href = signedUrl;
          } else {
            window.location.assign(signedUrl);
          }
        })
        .catch(() => downloadWindow?.close());
    },
    [supabase],
  );

  const editOutboundMessage = useCallback(
    async (message: ConversationMessageView, body: string) => {
      const isText = message.type === 'text';
      const previousBody = message.body;
      const previousCaption = message.caption;
      const previousEditedAt = message.edited_at;
      const previousError = message.error;
      setMessages((current) =>
        current.map((item) =>
          item.id === message.id
            ? {
                ...item,
                ...(isText ? { body } : { caption: body }),
                edited_at: new Date().toISOString(),
                error: null,
              }
            : item,
        ),
      );
      const { error } = isText
        ? await supabase.rpc('edit_outbound_message', {
            p_message_id: message.id,
            p_body: body,
          })
        : await supabase.rpc('edit_outbound_message', {
            p_message_id: message.id,
            p_body: null as unknown as string,
            p_caption: body,
          });
      if (error) {
        setMessages((current) =>
          current.map((item) =>
            item.id === message.id
              ? {
                  ...item,
                  body: previousBody,
                  caption: previousCaption,
                  edited_at: previousEditedAt,
                  error: previousError,
                }
              : item,
          ),
        );
        throw error;
      }
      const savedMessage = await fetchConversationMessageById(
        supabase,
        message.id,
      );
      if (savedMessage) {
        setMessages((current) =>
          mergeRealtimeMessage(
            current,
            savedMessage as ConversationMessageView,
          ),
        );
      }
    },
    [supabase],
  );

  const deleteMessageForEveryone = useCallback(
    async (message: ConversationMessageView) => {
      const { error } = await supabase.rpc('delete_message_for_everyone', {
        p_message_id: message.id,
      });
      if (error) throw error;
      const deletedMessage = await fetchConversationMessageById(
        supabase,
        message.id,
      );
      if (deletedMessage) {
        setMessages((current) =>
          mergeRealtimeMessage(
            current,
            deletedMessage as ConversationMessageView,
          ),
        );
      }
    },
    [supabase],
  );

  const reactToMessage = useCallback(
    async (message: ConversationMessageView, emoji: string) => {
      const { error } = await supabase.rpc('react_to_message', {
        p_message_id: message.id,
        p_emoji: emoji,
      });
      if (error) throw error;
      const updatedMessage = await fetchConversationMessageById(
        supabase,
        message.id,
      );
      if (updatedMessage) {
        setMessages((current) =>
          mergeRealtimeMessage(
            current,
            updatedMessage as ConversationMessageView,
          ),
        );
      }
    },
    [supabase],
  );

  const forwardMessage = useCallback(
    async (message: ConversationMessageView, targetConversationId: string) => {
      const { error } = await supabase.rpc('forward_message', {
        p_message_id: message.id,
        p_conversation_id: targetConversationId,
      });
      if (error) throw error;
    },
    [supabase],
  );

  const searchForwardTargets = useCallback(
    (search: string) =>
      selectedId
        ? searchVisibleConversationTargets(supabase, search, selectedId)
        : Promise.resolve([]),
    [selectedId, supabase],
  );

  const loadDeletedOriginal = useCallback(
    (messageId: string): Promise<DeletedMessageOriginal | null> =>
      fetchDeletedMessageOriginal(supabase, messageId),
    [supabase],
  );

  const setConversationAiPaused = useCallback(
    async (paused: boolean) => {
      if (!selectedId) return;
      const { error } = await supabase.rpc('set_conversation_ai_paused', {
        p_conversation_id: selectedId,
        p_paused: paused,
      });
      if (error) throw error;
      await refreshConversation(selectedId);
    },
    [refreshConversation, selectedId, supabase],
  );

  const setConversationInbox = useCallback(
    async (inbox: ConversationListRow['inbox']) => {
      if (!selectedId) return;
      const { error } = await supabase.rpc('set_conversation_inbox', {
        p_conversation_id: selectedId,
        p_inbox: inbox,
      });
      if (error) throw error;
      await refreshConversation(selectedId);
    },
    [refreshConversation, selectedId, supabase],
  );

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
        quoted_message_id: message.quoted_message_id ?? null,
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

  const persistOutboundMediaMessage = useCallback(
    async (message: ConversationMessageView, attachment: MediaAttachment) => {
      const clientId = message.client_id;
      const mediaPath = message.media_path;
      if (!clientId || !mediaPath) {
        throw new Error('Media message is missing its upload metadata');
      }

      const insert: OutboundMessageInsert = {
        conversation_id: message.conversation_id,
        direction: 'out',
        sender_kind: 'user',
        sender_user_id: currentUserId,
        type: attachment.type,
        client_id: clientId,
        caption: message.caption ?? null,
        media_path: mediaPath,
        media_file_name: attachment.file.name.trim().slice(0, 255) || null,
        media_mime: attachment.file.type || 'application/octet-stream',
        media_size: attachment.file.size,
        media_status: 'ready',
        media_duration_s: attachment.durationS ?? null,
        quoted_message_id: message.quoted_message_id ?? null,
        status: 'queued',
      };
      const { data, error } = await supabase
        .from('messages')
        .insert(insert as Database['public']['Tables']['messages']['Insert'])
        .select('id')
        .single();
      let messageId = data?.id;
      const inserted = Boolean(data?.id);

      if (error) {
        const { data: existing, error: lookupError } = await supabase
          .from('messages')
          .select('id')
          .eq('conversation_id', message.conversation_id)
          .eq('client_id', clientId)
          .maybeSingle();
        if (lookupError || !existing) throw error;
        messageId = existing.id;
      }

      if (!messageId) throw new Error('Media message was not saved');
      const savedMessage = await fetchConversationMessageById(
        supabase,
        messageId,
      );
      if (!savedMessage) throw new Error('Media message was not found');
      return {
        message: savedMessage as ConversationMessageView,
        inserted,
      };
    },
    [currentUserId, supabase],
  );

  const uploadOrReuseMedia = useCallback(
    async (
      file: File,
      path: string,
      accessToken: string,
      signal: AbortSignal,
      onProgress: (progress: number) => void,
    ) => {
      try {
        await uploadConversationMedia(
          file,
          path,
          accessToken,
          signal,
          onProgress,
        );
      } catch (error) {
        if (!(error instanceof MediaObjectConflictError) || signal.aborted) {
          throw error;
        }
        const { data, error: signedUrlError } = await supabase.storage
          .from('media')
          .createSignedUrl(path, 60);
        if (signedUrlError || !data?.signedUrl) {
          throw signedUrlError ?? error;
        }
        onProgress(100);
      }
    },
    [supabase],
  );

  const sendMessage = useCallback(
    async (
      body: string,
      replyTarget?: ConversationReplyTarget | null,
    ): Promise<boolean> => {
      if (
        !activeConversation ||
        !activeConversation.contact ||
        activeConversation.contact?.opt_out ||
        activeConversation.contact?.anonymized_at ||
        !body.trim()
      ) {
        return false;
      }

      const messageReplyTarget =
        replyTarget?.conversation_id === activeConversation.id
          ? replyTarget
          : null;
      const assistedItem = assistedRun?.items[assistedRun.index];
      const isAssistedSend = Boolean(
        assistedRun &&
        !assistedTask &&
        assistedRunId === assistedRun.runId &&
        assistedItem &&
        assistedItem.conversationId === activeConversation.id &&
        assistedItem.contactId === activeConversation.contact?.id,
      );
      if (isAssistedSend) setAssistedSendPending(true);

      const clientId = crypto.randomUUID();
      const optimistic = localMessage(
        activeConversation,
        currentUserId,
        currentUserName,
        body,
        clientId,
        messageReplyTarget,
      );
      setMessages((current) => mergeRealtimeMessage(current, optimistic));

      try {
        const saved = await persistOutboundMessage(optimistic);
        if (!saved) throw new Error('Message was not saved');
        setMessages((current) => mergeRealtimeMessage(current, saved));
        if (
          assistedTask &&
          assistedTask.contactId === activeConversation.contact?.id
        ) {
          await completeAssistedTask();
        }
        if (isAssistedSend && assistedRun) {
          const updated = markAssistedRunSent(assistedRun.runId);
          if (updated) {
            if (updated.index >= updated.items.length - 1) {
              finishAssistedRun(updated, activeConversation.id);
            } else {
              setAssistedRun(updated);
            }
          }
        }
        return true;
      } catch {
        setMessages((current) =>
          mergeRealtimeMessage(current, {
            ...optimistic,
            status: 'failed',
          }),
        );
        return false;
      } finally {
        if (isAssistedSend) setAssistedSendPending(false);
      }
    },
    [
      activeConversation,
      assistedRun,
      assistedRunId,
      assistedTask,
      completeAssistedTask,
      currentUserId,
      currentUserName,
      finishAssistedRun,
      persistOutboundMessage,
    ],
  );

  const sendMedia = useCallback(
    async (
      attachments: readonly MediaAttachment[],
      caption: string,
      signal: AbortSignal,
      replyTarget?: ConversationReplyTarget | null,
    ) => {
      if (
        !activeConversation ||
        !activeConversation.contact ||
        activeConversation.contact?.opt_out ||
        activeConversation.contact?.anonymized_at ||
        attachments.length === 0
      ) {
        return false;
      }

      const messageReplyTarget =
        replyTarget?.conversation_id === activeConversation.id
          ? replyTarget
          : null;
      let hasSentMessage = false;
      let quotedMessageSent = false;
      const clientIds = attachments.map(() => crypto.randomUUID());
      const optimisticMessages = attachments.map((attachment, index) =>
        localMediaMessage(
          activeConversation,
          currentUserId,
          currentUserName,
          attachment,
          caption,
          clientIds[index]!,
          index,
          messageReplyTarget,
        ),
      );
      const candidateMediaPaths = new Set(
        optimisticMessages.flatMap((message) =>
          message.media_path ? [message.media_path] : [],
        ),
      );
      const persistedMediaPaths = new Set<string>();
      const removeUnsentMedia = async () => {
        const paths = Array.from(candidateMediaPaths).filter(
          (path) => !persistedMediaPaths.has(path),
        );
        if (paths.length === 0) return;
        await trackMediaCleanup(
          paths,
          pendingMediaCleanupByPathRef.current,
          async () => {
            const { error } = await supabase.storage
              .from('media')
              .remove(paths);
            if (error) throw new Error('media_cleanup_failed');
          },
        );
      };
      setMessages((current) =>
        optimisticMessages.reduce(
          (next, message) => mergeRealtimeMessage(next, message),
          current,
        ),
      );

      const removeOptimisticMessages = () => {
        setMessages((current) =>
          current.filter(
            (message) =>
              !message.optimistic ||
              !clientIds.includes(message.client_id ?? ''),
          ),
        );
      };
      const failOptimisticMessages = () => {
        setMessages((current) =>
          optimisticMessages.reduce(
            (next, message) =>
              mergeRealtimeMessage(next, {
                ...message,
                status: 'failed',
                uploadError: true,
              }),
            current,
          ),
        );
      };

      try {
        const { data, error } = await supabase.auth.getSession();
        const accessToken = data.session?.access_token;
        if (error || !accessToken) throw new Error('Session unavailable');

        const uploaded = await uploadWithConcurrency(
          attachments,
          maxConcurrentMediaUploads,
          async (attachment, index) => {
            if (signal.aborted) {
              throw new DOMException('Upload cancelled', 'AbortError');
            }
            const message = optimisticMessages[index]!;
            const mediaPath = message.media_path!;
            await uploadOrReuseMedia(
              attachment.file,
              mediaPath,
              accessToken,
              signal,
              (progress) => {
                setMessages((current) =>
                  updateMediaUploadProgress(
                    current,
                    message.client_id!,
                    progress,
                  ),
                );
              },
            );
            return { message, attachment };
          },
        );

        if (signal.aborted) {
          removeOptimisticMessages();
          return false;
        }

        const inserted = await insertUploadedInOrder(
          uploaded,
          async ({ message, attachment }, index) => {
            if (signal.aborted) {
              throw new DOMException('Upload cancelled', 'AbortError');
            }
            const { message: savedMessage } = await persistOutboundMediaMessage(
              message,
              attachment,
            );
            hasSentMessage = true;
            if (index === 0) quotedMessageSent = true;
            if (savedMessage.media_path) {
              persistedMediaPaths.add(savedMessage.media_path);
            }
            setMessages((current) =>
              mergeRealtimeMessage(current, {
                ...savedMessage,
                localFile: undefined,
                uploadProgress: undefined,
                uploadError: false,
              }),
            );
            return index;
          },
        );

        if (signal.aborted) {
          removeOptimisticMessages();
          return messageReplyTarget ? quotedMessageSent : hasSentMessage;
        }

        setMessages((current) =>
          optimisticMessages.reduce((next, message, index) => {
            if (inserted[index]?.status !== 'rejected') return next;
            return mergeRealtimeMessage(next, {
              ...message,
              status: 'failed',
              uploadError: true,
            });
          }, current),
        );
      } catch {
        if (signal.aborted) {
          removeOptimisticMessages();
        } else {
          failOptimisticMessages();
        }
      } finally {
        await removeUnsentMedia();
      }
      return messageReplyTarget ? quotedMessageSent : hasSentMessage;
    },
    [
      activeConversation,
      currentUserId,
      currentUserName,
      persistOutboundMediaMessage,
      uploadOrReuseMedia,
      supabase,
    ],
  );

  const sendGallery = useCallback(
    async (
      items: readonly ConversationPickerSendItem[],
      replyTarget?: ConversationReplyTarget | null,
    ) => {
      if (
        !activeConversation ||
        !activeConversation.contact ||
        activeConversation.contact?.opt_out ||
        activeConversation.contact?.anonymized_at ||
        items.length === 0
      ) {
        return false;
      }

      const messageReplyTarget =
        replyTarget?.conversation_id === activeConversation.id
          ? replyTarget
          : null;
      let savedAny = false;
      let firstMessageSaved = false;
      const optimisticMessages = items.map((item, index) =>
        localPickerMessage(
          activeConversation,
          currentUserId,
          currentUserName,
          item,
          crypto.randomUUID(),
          index,
          messageReplyTarget,
        ),
      );
      setMessages((current) =>
        optimisticMessages.reduce(
          (next, message) => mergeRealtimeMessage(next, message),
          current,
        ),
      );

      for (const [index, message] of optimisticMessages.entries()) {
        try {
          const item = items[index]!;
          const insert: OutboundMessageInsert = {
            conversation_id: message.conversation_id,
            client_id: message.client_id!,
            direction: 'out',
            sender_kind: 'user',
            sender_user_id: currentUserId,
            status: 'queued',
            type: item.selectionKind === 'photo' ? 'image' : item.type,
            caption:
              item.selectionKind === 'photo' ? item.caption || null : null,
            source_media_id: item.selectionKind === 'photo' ? item.id : null,
            saved_file_id:
              item.selectionKind === 'photo' ? null : item.savedFileId,
            media_path: null,
            quoted_message_id:
              index === 0 ? (messageReplyTarget?.id ?? null) : null,
          };
          const { data, error } = await supabase
            .from('messages')
            .insert(
              insert as Database['public']['Tables']['messages']['Insert'],
            )
            .select('id')
            .single();
          let messageId = data?.id ?? null;

          if (error || !messageId) {
            const { data: existing, error: lookupError } = await supabase
              .from('messages')
              .select('id')
              .eq('conversation_id', message.conversation_id)
              .eq('client_id', message.client_id!)
              .maybeSingle();
            if (lookupError || !existing) throw error ?? lookupError;
            messageId = existing.id;
          }

          savedAny = true;
          if (index === 0) firstMessageSaved = true;
          const savedMessage = await fetchConversationMessageById(
            supabase,
            messageId,
          );
          if (!savedMessage) throw new Error('Gallery message was not saved');
          const [signedMessage] = await signConversationMessageMedia(supabase, [
            savedMessage,
          ]);
          if (!signedMessage) throw new Error('Gallery media URL unavailable');
          setMessages((current) =>
            mergeRealtimeMessage(
              current,
              signedMessage as ConversationMessageView,
            ),
          );
        } catch {
          setMessages((current) =>
            mergeRealtimeMessage(current, {
              ...message,
              status: 'failed',
              optimistic: false,
            }),
          );
        }
      }
      return messageReplyTarget ? firstMessageSaved : savedAny;
    },
    [activeConversation, currentUserId, currentUserName, supabase],
  );

  const retryMediaMessage = useCallback(
    async (message: ConversationMessageView) => {
      const file = message.localFile;
      if (!file) return;
      const clientId = message.client_id ?? message.id;
      const attachment: MediaAttachment = {
        file,
        type: message.type as MediaAttachment['type'],
        ...(message.media_duration_s == null
          ? {}
          : { durationS: message.media_duration_s }),
      };
      const mediaPath =
        message.media_path ??
        conversationMediaStoragePath(
          message.conversation_id,
          clientId,
          file.name,
          file.type,
        );
      const retrying = {
        ...message,
        media_path: mediaPath,
        status: 'queued' as const,
        uploadProgress: 0,
        uploadError: false,
      };
      setMessages((current) => mergeRealtimeMessage(current, retrying));

      try {
        const { data, error } = await supabase.auth.getSession();
        const accessToken = data.session?.access_token;
        if (error || !accessToken) throw new Error('Session unavailable');
        const controller = new AbortController();
        const savedMessage = await retryMediaAfterPendingCleanup(
          mediaPath,
          pendingMediaCleanupByPathRef.current,
          () =>
            uploadConversationMedia(
              file,
              mediaPath,
              accessToken,
              controller.signal,
              (progress) => {
                setMessages((current) =>
                  updateMediaUploadProgress(current, clientId, progress),
                );
              },
              { upsert: true },
            ),
          async () => {
            const persisted = await persistOutboundMediaMessage(
              retrying,
              attachment,
            );
            if (!persisted.inserted && persisted.message.status === 'failed') {
              const { error: retryError } = await supabase.rpc(
                'retry_outbound_message',
                {
                  p_message_id: persisted.message.id,
                },
              );
              if (retryError) throw retryError;
              const requeuedMessage = await fetchConversationMessageById(
                supabase,
                persisted.message.id,
              );
              if (!requeuedMessage) {
                throw new Error('Media message was not found');
              }
              return requeuedMessage as ConversationMessageView;
            }
            return persisted.message;
          },
        );
        setMessages((current) =>
          mergeRealtimeMessage(current, {
            ...savedMessage,
            localFile: undefined,
            uploadProgress: undefined,
            uploadError: false,
          }),
        );
      } catch {
        setMessages((current) =>
          mergeRealtimeMessage(current, {
            ...message,
            status: 'failed',
            uploadError: true,
          }),
        );
      }
    },
    [persistOutboundMediaMessage, supabase],
  );

  const retryMessage = useCallback(
    async (message: ConversationMessageView) => {
      if (message.localFile) {
        await retryMediaMessage(message);
        return;
      }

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
    [persistOutboundMessage, retryMediaMessage, supabase],
  );

  const latestMessage = messages.at(-1);
  const lastMessageAudioDurationS =
    latestMessage?.conversation_id === selectedId &&
    latestMessage.type === 'audio' &&
    latestMessage.media_duration_s != null
      ? Number(latestMessage.media_duration_s)
      : null;

  const [detailsOpen, setDetailsOpen] = useState(false);
  const widePanel = useWidePanel();
  const listQuery = searchParams.toString();
  const backHref = listQuery ? `/conversas?${listQuery}` : '/conversas';

  useEffect(() => {
    setDetailsOpen(false);
  }, [selectedId]);

  useEffect(() => {
    // Phones show one pane at a time; an open conversation hides the tab bar.
    const root = document.documentElement;
    root.toggleAttribute('data-conversation-open', Boolean(activeConversation));
    return () => root.removeAttribute('data-conversation-open');
  }, [activeConversation]);

  const contactPanel = activeConversation ? (
    <ContactPanel
      canClaim={canClaim}
      canReassign={canReassign}
      conversation={activeConversation}
      currentUserId={visitDialogData.currentUserId}
      openTasks={
        activeConversation.contact &&
        selectedConversation?.contact?.id === activeConversation.contact.id
          ? selectedOpenTasks
          : null
      }
      scheduledVisit={selectedVisit}
      visitDialogData={visitDialogData}
      onContactUpdated={() =>
        void refreshConversation(activeConversation.id).catch(() =>
          setLoadError(true),
        )
      }
      profiles={profiles}
      products={products}
      lostReasons={lostReasons}
      stages={stages}
      tags={tags}
    />
  ) : null;

  return (
    <div
      className={`grid h-full min-h-0 min-w-0 overflow-hidden bg-fundo ${
        activeConversation
          ? 'grid-cols-conversation-thread'
          : 'grid-cols-conversation-list'
      }`}
    >
      <aside
        aria-label={ptBR.conversations.title}
        className={cn(
          'flex h-full min-h-0 min-w-0 flex-col border-r border-fio bg-branco',
          activeConversation && 'max-md:hidden',
        )}
      >
        <ConversationFiltersToolbar
          action={
            <Button onClick={() => setNewConversationOpen(true)} type="button">
              {ptBR.conversations.newConversation.open}
            </Button>
          }
          filters={filters}
          otherUnreadCount={otherUnreadCount}
          profiles={profiles}
          stages={stages}
          title={ptBR.conversations.title}
          unreadCount={unreadCount}
        />
        {loadError ? (
          <p
            className="shrink-0 px-4 py-2 text-size-caption text-alerta"
            role="alert"
          >
            {ptBR.conversations.loadError}
          </p>
        ) : null}
        <div
          className="min-h-0 flex-1 overflow-y-auto"
          data-layout-scroll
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
          <ConversationList
            canManageWhatsApp={canManageWhatsApp}
            filters={filters}
            lastMessageAudioDurationS={lastMessageAudioDurationS}
            now={now}
            rows={rows}
            selectedId={selectedId}
          />
          {loadingRows ? (
            <p className="px-4 py-3 text-center text-meta text-texto2">
              Carregando conversas…
            </p>
          ) : null}
        </div>
      </aside>

      <div
        className={cn(
          'min-h-0 min-w-0 overflow-hidden',
          !activeConversation && 'max-md:hidden',
        )}
      >
        {activeConversation ? (
          <ConversationThread
            backHref={backHref}
            onOpenDetails={() => setDetailsOpen(true)}
            currentUserName={currentUserName}
            currentUserId={currentUserId}
            canViewDeletedMessages={canViewDeletedMessages}
            canManageAllMessages={canManageAllMessages}
            conversation={activeConversation}
            quickReplyContext={{
              contactName: activeConversation.contact?.name ?? null,
              model: activeConversation.contact?.model
                ? `${activeConversation.contact.model.model}${
                    activeConversation.contact.model.version
                      ? ` ${activeConversation.contact.model.version}`
                      : ''
                  }`
                : null,
              storeName,
            }}
            hasMoreMessages={hasMoreMessages}
            isReconnecting={isReconnecting}
            key={activeConversation.id}
            messages={messages}
            newMessagesCount={newMessagesCount}
            now={now}
            onDownloadDocument={downloadDocument}
            onEditMessage={editOutboundMessage}
            onDeleteMessage={deleteMessageForEveryone}
            onReactToMessage={reactToMessage}
            onForwardMessage={forwardMessage}
            onSearchForwardTargets={searchForwardTargets}
            onLoadDeletedOriginal={loadDeletedOriginal}
            onLoadOlder={loadOlderMessages}
            onClearReply={clearReplyTarget}
            onReply={selectReplyTarget}
            onReachedBottom={handleThreadReachedBottom}
            onRefreshMedia={refreshMediaUrl}
            onRetry={retryMessage}
            onScrollDistanceChange={handleThreadScrollDistanceChange}
            onSend={sendMessage}
            onSendMedia={sendMedia}
            onSendGallery={sendGallery}
            onSetAiPaused={setConversationAiPaused}
            onSetInbox={setConversationInbox}
            replyTarget={activeReplyTarget}
            onCompleteTask={completeAssistedTask}
            onDiscardTask={discardAssistedTask}
            onAssistedNext={nextAssistedContact}
            onAssistedSkip={skipAssistedContact}
            onEndAssistedRun={endAssistedRun}
            assistedCompletion={assistedCompletion}
            assistedRun={assistedRun}
            assistedSendPending={assistedSendPending}
            taskActionPending={taskActionPending}
            taskDraft={assistedTask}
          />
        ) : (
          <div className="relative h-full bg-fundo">
            <div
              aria-hidden="true"
              className="conversation-doodles pointer-events-none absolute inset-0 bg-marinho/7"
              data-slot="conversation-pattern"
            />
            <EmptyState
              className="relative h-full"
              description={ptBR.conversations.selectConversationDescription}
              icon={MessageSquare}
              title={ptBR.conversations.selectConversation}
            />
          </div>
        )}
        {messageLoadError ? (
          <p className="sr-only" role="alert">
            {ptBR.conversations.loadError}
          </p>
        ) : null}
      </div>

      {activeConversation && widePanel ? (
        <div className="hidden min-h-0 min-w-0 overflow-hidden xl:block">
          {contactPanel}
        </div>
      ) : null}
      {activeConversation && !widePanel ? (
        <Sheet onOpenChange={setDetailsOpen} open={detailsOpen}>
          <SheetContent
            className="w-conversation-panel p-0 max-md:w-full xl:hidden"
            closeLabel={ptBR.conversations.closeDetails}
            side="right"
          >
            <SheetTitle className="sr-only">
              {ptBR.conversations.contactDetails}
            </SheetTitle>
            {contactPanel}
          </SheetContent>
        </Sheet>
      ) : null}
      {newConversationOpen ? (
        <NewConversationDialog onOpenChange={setNewConversationOpen} open />
      ) : null}
    </div>
  );
}
