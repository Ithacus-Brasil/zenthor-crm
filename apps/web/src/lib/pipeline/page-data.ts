import { formatPhoneBR } from '@zenthor/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import {
  buildContactsQuery,
  type ContactQueryFilters,
} from '@/lib/contacts/query';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  parsePipelineFilters,
  parsePipelinePhase,
  pipelinePhaseValue,
  type PipelineSearchParams,
} from './filters';
import {
  hasPipelineConversation,
  saoPauloDate,
  saoPauloMonthStart,
  saoPauloToday,
  wonCardDateLabel,
} from './board';

type ContactRow = Database['public']['Tables']['contacts']['Row'];
type ContactForCard = Pick<
  ContactRow,
  | 'id'
  | 'name'
  | 'phone_e164'
  | 'stage_id'
  | 'stage_entered_at'
  | 'assignee_kind'
  | 'assignee_user_id'
  | 'source_type'
  | 'source_detail_id'
  | 'model_interest_id'
  | 'lost_reason_id'
  | 'lost_at'
>;
type StageRow = Database['public']['Tables']['pipeline_stages']['Row'];

export type PipelineCardData = {
  id: string;
  name: string;
  phone: string | null;
  stageId: string;
  stageEnteredAt: string | null;
  assigneeUserId?: string | null;
  assigneeKind: ContactForCard['assignee_kind'];
  assigneeName: string | null;
  sourceLabel: string | null;
  modelId: string | null;
  model: string | null;
  conversation: {
    id: string;
    unreadCount: number;
    lastMessageAt: string | null;
    lastMessageDirection: 'in' | 'out' | null;
    aiPaused: boolean;
  } | null;
  wonDateLabel?: string;
};

export type PipelineProductOption = {
  id: string;
  brand: string;
  model: string;
  version: string | null;
  price: number | null;
  variants: {
    id: string;
    color: string;
    quantity: number;
  }[];
};

export type PipelineLostReasonOption = {
  id: string;
  label: string;
  system_kind: Database['public']['Enums']['lost_reason_kind'] | null;
  recovery_delay_days: number | null;
  position: number;
};

export type PipelineLostReasonCount = {
  id: string;
  label: string;
  position: number;
  count: number;
};

export type PipelineData = {
  phase: ReturnType<typeof parsePipelinePhase>;
  canViewAll: boolean;
  filters: ReturnType<typeof parsePipelineFilters>;
  stages: Pick<
    StageRow,
    'id' | 'name' | 'phase' | 'position' | 'system_kind'
  >[];
  openCards: PipelineCardData[];
  openCount: number;
  reachedOpenLimit: boolean;
  wonCards: PipelineCardData[];
  salesThisMonthCount: number;
  lostReasonCounts: PipelineLostReasonCount[];
  lostStageId: string | null;
  products: PipelineProductOption[];
  lostReasons: PipelineLostReasonOption[];
  profileOptions: { id: string; full_name: string }[];
  tagOptions: { id: string; name: string; color: string }[];
};

async function fetchContactsForStage(
  supabase: SupabaseClient<Database>,
  filters: ContactQueryFilters,
  stageId: string,
  options: { lostAtFrom?: string; now?: string } = {},
) {
  const rows: ContactForCard[] = [];
  const pageSize = 1000;
  let from = 0;

  for (;;) {
    let query = buildContactsQuery(supabase, filters)
      .is('anonymized_at', null)
      .eq('stage_id', stageId);
    if (options.lostAtFrom) {
      query = query
        .gte('lost_at', options.lostAtFrom)
        .lte('lost_at', options.now ?? new Date().toISOString());
    }
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) throw error;

    const page = (data ?? []) as ContactForCard[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
    from += pageSize;
  }
}

export async function loadPipelineData(
  supabase: SupabaseClient<Database>,
  params: PipelineSearchParams,
  currentUserId: string,
  permissions: readonly string[],
  now = new Date(),
): Promise<PipelineData> {
  const phase = parsePipelinePhase(params.fase);
  const filters = parsePipelineFilters(params);
  const contactFilters = { ...filters, currentUserId };
  const monthStart = saoPauloMonthStart(now);
  const [
    stagesResult,
    productResult,
    reasonResult,
    sourceResult,
    tagResult,
    profileResult,
  ] = await Promise.all([
    supabase
      .from('pipeline_stages')
      .select('id, name, phase, position, system_kind')
      .eq('active', true)
      .order('phase')
      .order('position'),
    supabase
      .from('products')
      .select('id, brand, model, version, price, active')
      .order('brand')
      .order('model'),
    supabase
      .from('lost_reasons')
      .select('id, label, system_kind, recovery_delay_days, position, active')
      .order('position'),
    supabase.from('source_details').select('id, source_type, label'),
    supabase.from('tags').select('id, name, color').order('name'),
    permissions.includes('contacts.view_all')
      ? supabase
          .from('profiles')
          .select('id, full_name')
          .eq('active', true)
          .order('full_name')
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (stagesResult.error) throw stagesResult.error;
  if (productResult.error) throw productResult.error;
  if (reasonResult.error) throw reasonResult.error;
  if (sourceResult.error) throw sourceResult.error;
  if (tagResult.error) throw tagResult.error;
  if (profileResult.error) throw profileResult.error;

  const stages = stagesResult.data ?? [];
  const wonStage = stages.find(({ system_kind }) => system_kind === 'won');
  const lostStage = stages.find(({ system_kind }) => system_kind === 'lost');
  const columns = stages.filter(
    (stage) =>
      stage.phase === pipelinePhaseValue(phase) &&
      stage.system_kind !== 'won' &&
      stage.system_kind !== 'lost',
  );
  const productIds = (productResult.data ?? []).map(({ id }) => id);
  const variantResult =
    productIds.length > 0
      ? await supabase
          .from('product_variants')
          .select('id, product_id, color, quantity')
          .in('product_id', productIds)
          .order('color')
      : { data: [], error: null };
  if (variantResult.error) throw variantResult.error;

  const variantsByProduct = new Map<
    string,
    { id: string; color: string; quantity: number }[]
  >();
  for (const variant of variantResult.data ?? []) {
    const variants = variantsByProduct.get(variant.product_id) ?? [];
    variants.push({
      id: variant.id,
      color: variant.color,
      quantity: variant.quantity,
    });
    variantsByProduct.set(variant.product_id, variants);
  }

  const productsById = new Map(
    (productResult.data ?? []).map((product) => [product.id, product]),
  );
  const products: PipelineProductOption[] = (productResult.data ?? [])
    .filter(({ active }) => active)
    .map((product) => ({
      id: product.id,
      brand: product.brand,
      model: product.model,
      version: product.version,
      price: product.price,
      variants: variantsByProduct.get(product.id) ?? [],
    }));
  const reasonsById = new Map(
    (reasonResult.data ?? []).map((reason) => [reason.id, reason]),
  );

  let openRows: ContactForCard[] = [];
  let openCount = 0;
  let reachedOpenLimit = false;
  if (columns.length > 0) {
    const query = buildContactsQuery(supabase, contactFilters)
      .is('anonymized_at', null)
      .in(
        'stage_id',
        columns.map(({ id }) => id),
      );
    const { data, count, error } = await query.range(0, 499);
    if (error) throw error;
    openRows = (data ?? []) as ContactForCard[];
    openCount = count ?? openRows.length;
    reachedOpenLimit = openCount > 500;
  }

  const wonRows =
    phase === 'vendas' && wonStage
      ? await fetchContactsForStage(supabase, contactFilters, wonStage.id)
      : [];
  const lostRows = lostStage
    ? await fetchContactsForStage(supabase, contactFilters, lostStage.id, {
        lostAtFrom: monthStart,
        now: now.toISOString(),
      })
    : [];
  const contactIds = [
    ...new Set([...openRows, ...wonRows, ...lostRows].map(({ id }) => id)),
  ];
  const assigneeIds = [
    ...new Set(
      [...openRows, ...wonRows]
        .map(({ assignee_user_id }) => assignee_user_id)
        .filter((id): id is string => id !== null),
    ),
  ];
  const [conversationResult, assignedProfilesResult, salesResult] =
    await Promise.all([
      contactIds.length > 0
        ? supabase
            .from('conversations')
            .select(
              'id, contact_id, inbox, unread_count, last_message_at, last_message_direction, ai_paused',
            )
            .in('contact_id', contactIds)
            .order('last_message_at', { ascending: false, nullsFirst: false })
        : Promise.resolve({ data: [], error: null }),
      assigneeIds.length > 0
        ? supabase
            .from('profiles')
            .select('id, full_name')
            .in('id', assigneeIds)
        : Promise.resolve({ data: [], error: null }),
      wonRows.length > 0
        ? supabase
            .from('sales')
            .select('contact_id, sold_at, delivery_date, reverted_at')
            .in(
              'contact_id',
              wonRows.map(({ id }) => id),
            )
            .is('reverted_at', null)
            .order('sold_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

  if (conversationResult.error) throw conversationResult.error;
  if (assignedProfilesResult.error) throw assignedProfilesResult.error;
  if (salesResult.error) throw salesResult.error;

  const conversationByContact = new Map<
    string,
    NonNullable<typeof conversationResult.data>[number]
  >();
  for (const conversation of conversationResult.data ?? []) {
    if (
      conversation.inbox === 'sales' &&
      !conversationByContact.has(conversation.contact_id)
    ) {
      conversationByContact.set(conversation.contact_id, conversation);
    }
  }
  const conversations = conversationResult.data ?? [];
  const visibleOpenRows = openRows.filter(({ id }) =>
    hasPipelineConversation(id, conversations),
  );
  const visibleWonRows = wonRows.filter(({ id }) =>
    hasPipelineConversation(id, conversations),
  );
  const visibleLostRows = lostRows.filter(({ id }) =>
    hasPipelineConversation(id, conversations),
  );
  openCount = Math.max(0, openCount - openRows.length + visibleOpenRows.length);
  const profileById = new Map(
    [...(profileResult.data ?? []), ...(assignedProfilesResult.data ?? [])].map(
      (profile) => [profile.id, profile.full_name],
    ),
  );
  const detailById = new Map(
    (sourceResult.data ?? []).map((detail) => [detail.id, detail.label]),
  );
  const cardFromContact = (contact: ContactForCard): PipelineCardData => {
    const conversation = conversationByContact.get(contact.id);
    const model = contact.model_interest_id
      ? (productsById.get(contact.model_interest_id)?.model ?? null)
      : null;
    const sourceLabel =
      (contact.source_detail_id
        ? detailById.get(contact.source_detail_id)
        : null) ??
      (contact.source_type
        ? ptBR.settings.sources.groups[contact.source_type]
        : null);

    return {
      id: contact.id,
      name:
        contact.name?.trim() ||
        (contact.phone_e164
          ? formatPhoneBR(contact.phone_e164)
          : ptBR.contacts.unknown),
      phone: contact.phone_e164,
      stageId: contact.stage_id ?? '',
      stageEnteredAt: contact.stage_entered_at,
      assigneeUserId: contact.assignee_user_id,
      assigneeKind: contact.assignee_kind,
      assigneeName: contact.assignee_user_id
        ? (profileById.get(contact.assignee_user_id) ?? null)
        : null,
      sourceLabel: sourceLabel ?? null,
      modelId: contact.model_interest_id,
      model,
      conversation: conversation
        ? {
            id: conversation.id,
            unreadCount: conversation.unread_count,
            lastMessageAt: conversation.last_message_at,
            lastMessageDirection: conversation.last_message_direction,
            aiPaused: conversation.ai_paused,
          }
        : null,
    };
  };
  const latestSaleByContact = new Map<
    string,
    { delivery_date: string | null; sold_at: string }
  >();
  for (const sale of salesResult.data ?? []) {
    if (!latestSaleByContact.has(sale.contact_id)) {
      latestSaleByContact.set(sale.contact_id, {
        delivery_date: sale.delivery_date,
        sold_at: sale.sold_at,
      });
    }
  }
  const wonCards = visibleWonRows.flatMap((contact) => {
    const sale = latestSaleByContact.get(contact.id);
    const saleDate = sale ? saoPauloDate(sale.sold_at) : null;
    const today = saoPauloToday(now);
    if (
      !sale ||
      !saleDate ||
      saleDate.slice(0, 7) !== today.slice(0, 7) ||
      saleDate > today
    ) {
      return [];
    }
    return [
      {
        ...cardFromContact(contact),
        wonDateLabel: wonCardDateLabel(sale, saoPauloToday(now)),
      },
    ];
  });
  const reasonCounts = new Map<string, number>();
  for (const contact of visibleLostRows) {
    if (contact.lost_reason_id) {
      reasonCounts.set(
        contact.lost_reason_id,
        (reasonCounts.get(contact.lost_reason_id) ?? 0) + 1,
      );
    }
  }
  const lostReasonCounts = [...reasonCounts.entries()]
    .flatMap(([id, count]) => {
      const reason = reasonsById.get(id);
      return reason
        ? [{ id, label: reason.label, position: reason.position, count }]
        : [];
    })
    .sort(
      (left, right) =>
        right.count - left.count || left.position - right.position,
    );

  return {
    phase,
    canViewAll: permissions.includes('contacts.view_all'),
    filters,
    stages,
    openCards: visibleOpenRows.map(cardFromContact),
    openCount,
    reachedOpenLimit,
    wonCards,
    salesThisMonthCount: wonCards.length,
    lostReasonCounts,
    lostStageId: lostStage?.id ?? null,
    products,
    lostReasons: (reasonResult.data ?? [])
      .filter(({ active }) => active)
      .map(({ id, label, system_kind, recovery_delay_days, position }) => ({
        id,
        label,
        system_kind,
        recovery_delay_days,
        position,
      })),
    profileOptions: profileResult.data ?? [],
    tagOptions: tagResult.data ?? [],
  };
}
