import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { escapeLikePattern } from '@/lib/contacts/filters';
import { matchesConversationInbox, type ConversationFilters } from './filters';
import {
  fetchConversationById,
  fetchConversationPage,
  fetchUnreadConversationCount,
  type ConversationListRow,
  type ConversationPage,
} from './query';
import type {
  PipelineLostReasonOption,
  PipelineProductOption,
} from '@/lib/pipeline/page-data';

type StageRow = Database['public']['Tables']['pipeline_stages']['Row'];
type ProfileRow = Database['public']['Tables']['profiles']['Row'];
type TagRow = Database['public']['Tables']['tags']['Row'];
type TaskType = Database['public']['Enums']['task_type'];
type TaskPriority = Database['public']['Enums']['task_priority'];

export type ConversationStageOption = Pick<
  StageRow,
  'id' | 'name' | 'phase' | 'position' | 'system_kind'
>;
export type ConversationProfileOption = Pick<ProfileRow, 'id' | 'full_name'>;
export type ConversationProductOption = PipelineProductOption;
export type ConversationTagOption = Pick<TagRow, 'id' | 'name' | 'color'>;

export type ConversationWorkspaceData = {
  rows: ConversationListRow[];
  hasMore: boolean;
  cursor: ConversationPage['cursor'];
  unreadCount: number;
  otherUnreadCount: number;
  stages: ConversationStageOption[];
  profiles: ConversationProfileOption[];
  products: ConversationProductOption[];
  lostReasons: PipelineLostReasonOption[];
  tags: ConversationTagOption[];
  selected: ConversationListRow | null;
  selectedOpenTasks: {
    id: string;
    title: string;
    type: TaskType;
    dueAt: string;
    priority: TaskPriority;
    assigneeId: string;
    overdue: boolean;
  }[];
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
  if (contact.anonymized_at) return false;
  if (!matchesConversationInbox(conversation.inbox, filters.inbox ?? 'sales')) {
    return false;
  }

  if (filters.f === 'unread' && conversation.unread_count === 0) return false;
  if (
    (filters.f === 'mine' || filters.responsavel === 'eu') &&
    contact.assignee_user_id !== currentUserId
  ) {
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
    .is('deleted_at', null)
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
    otherUnreadResult,
    stagesResult,
    profilesResult,
    productsResult,
    variantsResult,
    lostReasonsResult,
    tagsResult,
    selectedResult,
  ] = await Promise.all([
    fetchConversationPage(supabase, filters).catch(() => null),
    fetchUnreadConversationCount(supabase, filters.inbox ?? 'sales').catch(
      () => null,
    ),
    fetchUnreadConversationCount(supabase, 'other').catch(() => null),
    supabase
      .from('pipeline_stages')
      .select('id, name, phase, position, system_kind')
      .eq('active', true)
      .order('phase')
      .order('position'),
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('active', true)
      .order('full_name'),
    supabase
      .from('products')
      .select('id, brand, model, version, price')
      .eq('active', true)
      .order('brand')
      .order('model'),
    supabase.from('product_variants').select('id, product_id, color, quantity'),
    supabase
      .from('lost_reasons')
      .select('id, label, system_kind, recovery_delay_days, position')
      .eq('active', true)
      .order('position'),
    supabase.from('tags').select('id, name, color').order('name'),
    selectedConversationId
      ? fetchConversationById(supabase, selectedConversationId, true).catch(
          () => null,
        )
      : Promise.resolve(null),
  ]);

  const selected = selectedResult;
  const rows = [...(pageResult?.rows ?? [])];
  const variantsByProduct = new Map<
    string,
    ConversationProductOption['variants']
  >();
  for (const variant of variantsResult.data ?? []) {
    const productVariants = variantsByProduct.get(variant.product_id) ?? [];
    productVariants.push({
      id: variant.id,
      color: variant.color,
      quantity: variant.quantity,
    });
    variantsByProduct.set(variant.product_id, productVariants);
  }
  const products: ConversationProductOption[] = (productsResult.data ?? []).map(
    (product) => ({
      id: product.id,
      brand: product.brand,
      model: product.model,
      version: product.version,
      price: product.price,
      variants: variantsByProduct.get(product.id) ?? [],
    }),
  );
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

  let selectedOpenTasks: ConversationWorkspaceData['selectedOpenTasks'] = [];
  if (selected?.contact) {
    try {
      const { data, error } = await supabase
        .from('tasks')
        .select('id, title, type, due_at, priority, assignee_id')
        .eq('contact_id', selected.contact.id)
        .eq('status', 'open')
        .order('due_at', { ascending: true })
        .limit(20);
      if (error) {
        console.error(
          '[conversations] Failed to load selected open tasks:',
          error.message,
        );
      } else {
        const now = Date.now();
        selectedOpenTasks = (data ?? []).map((task) => ({
          id: task.id,
          title: task.title,
          type: task.type,
          dueAt: task.due_at,
          priority: task.priority,
          assigneeId: task.assignee_id,
          overdue: new Date(task.due_at).getTime() < now,
        }));
      }
    } catch (error) {
      console.error(
        '[conversations] Failed to load selected open tasks:',
        error,
      );
    }
  }

  return {
    rows,
    hasMore: pageResult?.hasMore ?? false,
    cursor: pageResult?.cursor ?? null,
    unreadCount: unreadResult ?? 0,
    otherUnreadCount: otherUnreadResult ?? 0,
    stages: stagesResult.data ?? [],
    profiles: profilesResult.data ?? [],
    products,
    lostReasons: lostReasonsResult.data ?? [],
    tags: tagsResult.data ?? [],
    selected,
    selectedOpenTasks,
    loadError:
      !pageResult ||
      unreadResult === null ||
      otherUnreadResult === null ||
      Boolean(stagesResult.error) ||
      Boolean(profilesResult.error) ||
      Boolean(productsResult.error) ||
      Boolean(variantsResult.error) ||
      Boolean(lostReasonsResult.error) ||
      Boolean(tagsResult.error) ||
      selectedFilterError,
  };
}
