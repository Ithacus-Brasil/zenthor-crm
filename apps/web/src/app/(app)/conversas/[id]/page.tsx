import { notFound } from 'next/navigation';
import { ConversationsWorkspace } from '@/components/conversations/conversations-workspace';
import { getCurrentUser } from '@/lib/auth/current-user';
import { parseConversationFilters } from '@/lib/conversations/filters';
import { fetchConversationMessages } from '@/lib/conversations/query';
import { loadConversationWorkspaceData } from '@/lib/conversations/page-data';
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

  const messagePage = await fetchConversationMessages(
    supabase,
    data.selected.id,
  ).catch(() => null);

  return (
    <ConversationsWorkspace
      key={data.selected.id}
      currentUserId={user.id}
      currentUserName={user.fullName}
      filters={filters}
      hasMoreMessages={messagePage?.hasMore ?? false}
      hasMoreRows={data.hasMore}
      initialMessageCursor={messagePage?.cursor ?? null}
      initialMessages={messagePage?.rows ?? []}
      loadError={data.loadError}
      messageLoadError={messagePage === null}
      profiles={data.profiles}
      rowCursor={data.cursor}
      rows={data.rows}
      selectedConversation={data.selected}
      stages={data.stages}
      unreadCount={data.unreadCount}
    />
  );
}
