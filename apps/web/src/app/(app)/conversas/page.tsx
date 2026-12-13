import { ConversationsWorkspace } from '@/components/conversations/conversations-workspace';
import { getCurrentUser } from '@/lib/auth/current-user';
import { parseConversationFilters } from '@/lib/conversations/filters';
import { loadConversationWorkspaceData } from '@/lib/conversations/page-data';
import { createClient } from '@/lib/supabase/server';

type ConversasPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ConversasPage({
  searchParams,
}: ConversasPageProps) {
  const [rawParams, user] = await Promise.all([searchParams, getCurrentUser()]);
  const filters = parseConversationFilters(rawParams);
  const supabase = await createClient();
  const data = await loadConversationWorkspaceData(supabase, filters, user.id);

  return (
    <ConversationsWorkspace
      key="conversation-list"
      currentUserId={user.id}
      currentUserName={user.fullName}
      currentUserRoleKey={user.roleKey}
      filters={filters}
      hasMoreMessages={false}
      hasMoreRows={data.hasMore}
      initialMessageCursor={null}
      initialMessages={[]}
      loadError={data.loadError}
      messageLoadError={false}
      profiles={data.profiles}
      products={data.products}
      rowCursor={data.cursor}
      rows={data.rows}
      selectedConversation={null}
      stages={data.stages}
      storeName={null}
      tags={data.tags}
      unreadCount={data.unreadCount}
      otherUnreadCount={data.otherUnreadCount}
      canReassign={user.permissions.includes('contacts.reassign')}
    />
  );
}
