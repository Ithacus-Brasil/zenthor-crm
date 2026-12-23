import { notFound } from 'next/navigation';
import { ConversationsWorkspace } from '@/components/conversations/conversations-workspace';
import { PaymentMethodsProvider } from '@/components/pipeline/payment-methods-provider';
import { getCurrentUser } from '@/lib/auth/current-user';
import { parseConversationFilters } from '@/lib/conversations/filters';
import { fetchConversationMessages } from '@/lib/conversations/query';
import { loadConversationWorkspaceData } from '@/lib/conversations/page-data';
import {
  loadNextScheduledVisit,
  loadVisitDialogData,
} from '@/lib/agenda/page-data';
import { loadPipelinePaymentMethods } from '@/lib/pipeline/page-data';
import { createClient } from '@/lib/supabase/server';
import { productLabel } from '@/lib/inventory/product-label';
import { taskIdSchema } from '@/lib/tasks/schemas';
import { loadTaskAutomationImages } from '@/lib/tasks/automation-images-server';
import {
  futureTaskVisitAt,
  resolveTaskMessage,
  taskAutomationImageCode,
  taskConversationMatches,
} from '@/lib/tasks/tasks';
import type { TaskSendDraft } from '@/lib/tasks/types';

type ConversationPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ConversationPage({
  params,
  searchParams,
}: ConversationPageProps) {
  const [routeParams, rawParams, user] = await Promise.all([
    params,
    searchParams,
    getCurrentUser(),
  ]);
  const filters = parseConversationFilters(rawParams);
  const supabase = await createClient();
  const data = await loadConversationWorkspaceData(
    supabase,
    filters,
    user.id,
    routeParams.id,
  );
  if (!data.selected) notFound();

  const [
    messagePage,
    storeSettings,
    visitDialogData,
    selectedVisit,
    paymentMethods,
  ] = await Promise.all([
    fetchConversationMessages(supabase, data.selected.id).catch(() => null),
    supabase
      .from('store_settings')
      .select('store_name')
      .eq('id', 1)
      .maybeSingle(),
    loadVisitDialogData(supabase, user.id, user.permissions),
    data.selected.contact
      ? loadNextScheduledVisit(supabase, data.selected.contact.id)
      : Promise.resolve(null),
    loadPipelinePaymentMethods(supabase),
  ]);
  const requestedTaskId = Array.isArray(rawParams.tarefa)
    ? rawParams.tarefa[0]
    : rawParams.tarefa;
  const validTaskId = taskIdSchema.safeParse(requestedTaskId);
  const taskResult =
    validTaskId.success && data.selected.contact
      ? await supabase
          .from('tasks')
          .select('id, title, status, contact_id, suggested_message, origin')
          .eq('id', validTaskId.data)
          .maybeSingle()
      : { data: null, error: null };
  let taskDraft: TaskSendDraft | null = null;
  const task = taskResult.data;
  const contact = data.selected.contact;
  const taskConversations =
    task && contact && task.contact_id === contact.id
      ? await supabase
          .from('conversations')
          .select('id, inbox, created_at')
          .eq('contact_id', contact.id)
          .order('created_at', { ascending: false })
      : { data: [], error: null };
  if (taskConversations.error) throw taskConversations.error;
  if (
    task &&
    contact &&
    task.status === 'open' &&
    taskConversationMatches(
      task.contact_id,
      contact.id,
      data.selected.id,
      taskConversations.data ?? [],
    )
  ) {
    const code = taskAutomationImageCode(task.origin);
    const attachments = code
      ? await loadTaskAutomationImages(supabase, code)
      : [];
    const model = contact.model ? productLabel(contact.model) : null;
    const suggestedMessage = task.suggested_message?.trim();
    const body = suggestedMessage
      ? resolveTaskMessage(suggestedMessage, {
          contactName: contact.name,
          model,
          storeName: storeSettings.data?.store_name ?? null,
          nextVisitAt: futureTaskVisitAt(selectedVisit?.starts_at),
        }).text
      : '';
    if (body.trim() || attachments.length > 0) {
      taskDraft = {
        id: task.id,
        title: task.title,
        contactId: contact.id,
        body,
        attachments,
        optedOut: contact.opt_out,
      };
    }
  }

  return (
    <PaymentMethodsProvider methods={paymentMethods}>
      <ConversationsWorkspace
        key={data.selected.id}
        currentUserId={user.id}
        currentUserName={user.fullName}
        canClaim={user.permissions.includes('contacts.claim')}
        canManageWhatsApp={user.permissions.includes('whatsapp.manage')}
        canViewDeletedMessages={user.permissions.includes(
          'messages.view_deleted',
        )}
        canManageAllMessages={user.permissions.includes('messages.manage_all')}
        filters={filters}
        hasMoreMessages={messagePage?.hasMore ?? false}
        hasMoreRows={data.hasMore}
        initialMessageCursor={messagePage?.cursor ?? null}
        initialMessages={messagePage?.rows ?? []}
        loadError={data.loadError}
        messageLoadError={messagePage === null}
        lostReasons={data.lostReasons}
        profiles={data.profiles}
        products={data.products}
        rowCursor={data.cursor}
        rows={data.rows}
        selectedConversation={data.selected}
        selectedOpenTasks={data.selectedOpenTasks}
        selectedVisit={selectedVisit}
        taskDraft={taskDraft}
        stages={data.stages}
        storeName={storeSettings.data?.store_name ?? null}
        tags={data.tags}
        unreadCount={data.unreadCount}
        otherUnreadCount={data.otherUnreadCount}
        canReassign={user.permissions.includes('contacts.reassign')}
        visitDialogData={visitDialogData}
      />
    </PaymentMethodsProvider>
  );
}
