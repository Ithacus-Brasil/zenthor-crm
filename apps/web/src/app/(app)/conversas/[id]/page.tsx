import { notFound } from 'next/navigation';
import { ConversationsWorkspace } from '@/components/conversations/conversations-workspace';
import { getCurrentUser } from '@/lib/auth/current-user';
import { parseConversationFilters } from '@/lib/conversations/filters';
import { fetchConversationMessages } from '@/lib/conversations/query';
import { loadConversationWorkspaceData } from '@/lib/conversations/page-data';
import {
  loadNextScheduledVisit,
  loadVisitDialogData,
} from '@/lib/agenda/page-data';
import { createClient } from '@/lib/supabase/server';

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

  const [messagePage, storeSettings, visitDialogData, selectedVisit] =
    await Promise.all([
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
    ]);

  return (
    <ConversationsWorkspace
      key={data.selected.id}
      currentUserId={user.id}
      currentUserName={user.fullName}
      currentUserRoleKey={user.roleKey}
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
      selectedVisit={selectedVisit}
      stages={data.stages}
      storeName={storeSettings.data?.store_name ?? null}
      tags={data.tags}
      unreadCount={data.unreadCount}
      otherUnreadCount={data.otherUnreadCount}
      canReassign={user.permissions.includes('contacts.reassign')}
      visitDialogData={visitDialogData}
    />
  );
}
