import { ConversationsWorkspace } from '@/components/conversations/conversations-workspace';
import { PaymentMethodsProvider } from '@/components/pipeline/payment-methods-provider';
import { getCurrentUser } from '@/lib/auth/current-user';
import { parseConversationFilters } from '@/lib/conversations/filters';
import { loadConversationWorkspaceData } from '@/lib/conversations/page-data';
import { fetchConversationMessages } from '@/lib/conversations/query';
import { createClient } from '@/lib/supabase/server';
import {
  loadNextScheduledVisit,
  loadVisitDialogData,
} from '@/lib/agenda/page-data';
import { loadPipelinePaymentMethods } from '@/lib/pipeline/page-data';

type ConversasPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ConversasPage({
  searchParams,
}: ConversasPageProps) {
  const [rawParams, user] = await Promise.all([searchParams, getCurrentUser()]);
  const filters = parseConversationFilters(rawParams);
  const requestedConversationId = Array.isArray(rawParams.c)
    ? rawParams.c[0]
    : rawParams.c;
  const supabase = await createClient();
  const data = await loadConversationWorkspaceData(
    supabase,
    filters,
    user.id,
    requestedConversationId,
  );
  const [visitDialogData, selectedVisit, paymentMethods] = await Promise.all([
    loadVisitDialogData(supabase, user.id, user.permissions),
    data.selected?.contact
      ? loadNextScheduledVisit(supabase, data.selected.contact.id)
      : Promise.resolve(null),
    loadPipelinePaymentMethods(supabase),
  ]);
  const [messagePage, storeSettings] = data.selected
    ? await Promise.all([
        fetchConversationMessages(supabase, data.selected.id).catch(() => null),
        supabase
          .from('store_settings')
          .select('store_name')
          .eq('id', 1)
          .maybeSingle(),
      ])
    : [null, null];

  return (
    <PaymentMethodsProvider methods={paymentMethods}>
      <ConversationsWorkspace
        key="conversation-list"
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
        messageLoadError={data.selected !== null && messagePage === null}
        profiles={data.profiles}
        products={data.products}
        lostReasons={data.lostReasons}
        rowCursor={data.cursor}
        rows={data.rows}
        selectedConversation={data.selected}
        selectedOpenTasks={data.selectedOpenTasks}
        selectedVisit={selectedVisit}
        stages={data.stages}
        storeName={storeSettings?.data?.store_name ?? null}
        tags={data.tags}
        unreadCount={data.unreadCount}
        otherUnreadCount={data.otherUnreadCount}
        canReassign={user.permissions.includes('contacts.reassign')}
        visitDialogData={visitDialogData}
      />
    </PaymentMethodsProvider>
  );
}
