import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { escapeLikePattern } from '@/lib/contacts/filters';
import type { ConversationFilters } from './filters';
import {
  fetchConversationById,
  fetchConversationPage,
  fetchUnreadConversationCount,
  type ConversationListRow,
  type ConversationPage,
} from './query';

type StageRow = Database['public']['Tables']['pipeline_stages']['Row'];
type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export type ConversationStageOption = Pick<
  StageRow,
  'id' | 'name' | 'phase' | 'position'
>;
export type ConversationProfileOption = Pick<ProfileRow, 'id' | 'full_name'>;

export type ConversationWorkspaceData = {
  rows: ConversationListRow[];
  hasMore: boolean;
  cursor: ConversationPage['cursor'];
  unreadCount: number;
  stages: ConversationStageOption[];
  profiles: ConversationProfileOption[];
  selected: ConversationListRow | null;
  loadError: boolean;
};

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

async function matchesSelectedFilters(
  supabase: SupabaseClient<Database>,
  conversation: ConversationListRow,
  filters: ConversationFilters,
  currentUserId: string,
) {
  const contact = conversation.contact;
  if (!contact) return false;

  if (filters.f === 'unread' && conversation.unread_count === 0) return false;
  if (
    (filters.f === 'mine' || filters.responsavel === 'eu') &&
    contact.assignee_user_id !== currentUserId
  ) {
    return false;
  }
  if (
    filters.f === 'ai' &&
    (contact.assignee_kind !== 'ai' || conversation.ai_paused)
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
  if (filters.etapa === 'fora' && contact.stage_id !== null) return false;
  if (
    filters.etapa &&
    filters.etapa !== 'fora' &&
    contact.stage_id !== filters.etapa
  ) {
    return false;
  }
  if (filters.origem && contact.source_type !== filters.origem) return false;

  const query = filters.q?.trim();
  if (!query) return true;

  const lowerQuery = query.toLocaleLowerCase('pt-BR');
  if (contact.name?.toLocaleLowerCase('pt-BR').includes(lowerQuery))
    return true;

  const digits = query.replace(/\D/g, '');
  if (digits && contact.phone_e164?.replace(/\D/g, '').includes(digits)) {
    return true;
  }

  const { data, error } = await supabase
    .from('messages')
    .select('id')
    .eq('conversation_id', conversation.id)
    .ilike('body', `%${escapeLikePattern(query)}%`)
    .limit(1);
  if (error) throw error;
  return Boolean(data?.length);
}

export async function loadConversationWorkspaceData(
  supabase: SupabaseClient<Database>,
  filters: ConversationFilters,
  currentUserId: string,
  selectedConversationId?: string,
): Promise<ConversationWorkspaceData> {
  const [
    pageResult,
    unreadResult,
    stagesResult,
    profilesResult,
    selectedResult,
  ] = await Promise.all([
    fetchConversationPage(supabase, filters).catch(() => null),
    fetchUnreadConversationCount(supabase).catch(() => null),
    supabase
      .from('pipeline_stages')
      .select('id, name, phase, position')
      .eq('active', true)
      .order('phase')
      .order('position'),
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('active', true)
      .order('full_name'),
    selectedConversationId
      ? fetchConversationById(supabase, selectedConversationId).catch(
          () => null,
        )
      : Promise.resolve(null),
  ]);

  const selected = selectedResult;
  const rows = [...(pageResult?.rows ?? [])];
  let selectedFilterError = false;
  if (selected && !rows.some(({ id }) => id === selected.id)) {
    try {
      if (
        await matchesSelectedFilters(supabase, selected, filters, currentUserId)
      ) {
        rows.push(selected);
        rows.sort(compareConversationRows);
      }
    } catch {
      selectedFilterError = true;
    }
  }

  return {
    rows,
    hasMore: pageResult?.hasMore ?? false,
    cursor: pageResult?.cursor ?? null,
    unreadCount: unreadResult ?? 0,
    stages: stagesResult.data ?? [],
    profiles: profilesResult.data ?? [],
    selected,
    loadError:
      !pageResult ||
      unreadResult === null ||
      Boolean(stagesResult.error) ||
      Boolean(profilesResult.error) ||
      selectedFilterError,
  };
}
