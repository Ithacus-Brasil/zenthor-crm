import { formatPhoneBR, TIMEZONE, zonedLocalTimeToDate } from '@zenthor/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { queryInBatches } from '@/lib/utils';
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
import type { PipelinePaymentMethod } from './payment-methods';
import type { TimeAlertThresholds } from './time-alerts';

export type { PipelinePaymentMethod } from './payment-methods';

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
  | 'is_demo'
  | 'lost_reason_id'
  | 'lost_at'
>;
type StageRow = Database['public']['Tables']['pipeline_stages']['Row'];

function addCalendarDays(dayKey: string, days: number) {
  const day = new Date(`${dayKey}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

function saoPauloWeekRange(now: Date) {
  const today = saoPauloDate(now);
  const weekday = new Date(`${today}T00:00:00.000Z`).getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  const weekStart = addCalendarDays(today, -daysSinceMonday);
  const weekEnd = addCalendarDays(weekStart, 7);

  return {
    start: zonedLocalTimeToDate(weekStart, '00:00', TIMEZONE).toISOString(),
    end: zonedLocalTimeToDate(weekEnd, '00:00', TIMEZONE).toISOString(),
  };
}

export type PipelineCardData = {
  id: string;
  isDemo?: boolean;
  nextAction?:
    | { kind: 'task'; at: string; title: string; overdue: boolean }
    | { kind: 'visit'; at: string }
    | null;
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

export async function loadPipelinePaymentMethods(
  supabase: SupabaseClient<Database>,
): Promise<PipelinePaymentMethod[]> {
  const { data, error } = await supabase
    .from('payment_methods')
    .select('key, label, requires_down_payment, allows_installments')
    .eq('enabled', true)
    .order('position');

  if (error) throw error;

  return data ?? [];
}

export type PipelineData = {
  header: {
    visitsThisWeek: number;
    salesTarget: number | null;
  };
  timeAlerts: TimeAlertThresholds;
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
  const targetMonth = saoPauloDate(monthStart);
  const canViewAll = permissions.includes('contacts.view_all');
  const weekRange = saoPauloWeekRange(now);
  let visitsThisWeekQuery = supabase
    .from('visits')
    .select(
      canViewAll && filters.responsavel
        ? 'id, contacts!inner(assignee_kind,assignee_user_id)'
        : 'id',
      { count: 'exact', head: true },
    )
    .gte('starts_at', weekRange.start)
    .lt('starts_at', weekRange.end)
    .in('status', ['scheduled', 'attended', 'no_show']);

  if (!canViewAll) {
    visitsThisWeekQuery = visitsThisWeekQuery.eq('seller_id', currentUserId);
  } else if (filters.responsavel === 'eu') {
    visitsThisWeekQuery = visitsThisWeekQuery.eq(
      'contacts.assignee_user_id',
      currentUserId,
    );
  } else if (filters.responsavel === 'nenhum') {
    visitsThisWeekQuery = visitsThisWeekQuery.eq(
      'contacts.assignee_kind',
      'none',
    );
  } else if (filters.responsavel === 'ia') {
    visitsThisWeekQuery = visitsThisWeekQuery.eq(
      'contacts.assignee_kind',
      'ai',
    );
  } else if (filters.responsavel) {
    visitsThisWeekQuery = visitsThisWeekQuery.eq(
      'contacts.assignee_user_id',
      filters.responsavel,
    );
  }
  const appSettingsPromise = Promise.resolve()
    .then(() =>
      supabase
        .from('app_settings')
        .select('qualified_alert_minutes, unanswered_alert_minutes')
        .eq('id', 1)
        .maybeSingle(),
    )
    .catch(() => ({ data: null, error: null }));
  const [
    stagesResult,
    productResult,
    reasonResult,
    sourceResult,
    tagResult,
    profileResult,
    visitsThisWeekResult,
    monthlyTargetResult,
    appSettingsResult,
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
    canViewAll
      ? supabase
          .from('profiles')
          .select('id, full_name')
          .eq('active', true)
          .order('full_name')
      : Promise.resolve({ data: [], error: null }),
    visitsThisWeekQuery,
    supabase
      .from('monthly_targets')
      .select('sales_target')
      .eq('month', targetMonth)
      .maybeSingle(),
    appSettingsPromise,
  ]);

  if (stagesResult.error) throw stagesResult.error;
  if (productResult.error) throw productResult.error;
  if (reasonResult.error) throw reasonResult.error;
  if (sourceResult.error) throw sourceResult.error;
  if (tagResult.error) throw tagResult.error;
  if (profileResult.error) throw profileResult.error;
  if (visitsThisWeekResult.error) throw visitsThisWeekResult.error;
  if (monthlyTargetResult.error) throw monthlyTargetResult.error;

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
  const variantRows = await queryInBatches(productIds, (ids) =>
    supabase
      .from('product_variants')
      .select('id, product_id, color, quantity')
      .in('product_id', ids)
      .order('color'),
  );

  const variantsByProduct = new Map<
    string,
    { id: string; color: string; quantity: number }[]
  >();
  for (const variant of variantRows) {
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
  const [conversations, assignedProfiles, sales] = await Promise.all([
    queryInBatches(contactIds, (ids) =>
      supabase
        .from('conversations')
        .select(
          'id, contact_id, inbox, unread_count, last_message_at, last_message_direction, ai_paused',
        )
        .in('contact_id', ids)
        .order('last_message_at', { ascending: false, nullsFirst: false }),
    ),
    queryInBatches(assigneeIds, (ids) =>
      supabase.from('profiles').select('id, full_name').in('id', ids),
    ),
    queryInBatches(
      wonRows.map(({ id }) => id),
      (ids) =>
        supabase
          .from('sales')
          .select('contact_id, sold_at, delivery_date, reverted_at')
          .in('contact_id', ids)
          .is('reverted_at', null)
          .order('sold_at', { ascending: false }),
    ),
  ]);

  const conversationByContact = new Map<
    string,
    (typeof conversations)[number]
  >();
  for (const conversation of conversations) {
    if (
      conversation.inbox === 'sales' &&
      !conversationByContact.has(conversation.contact_id)
    ) {
      conversationByContact.set(conversation.contact_id, conversation);
    }
  }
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
  const openCardContactIds = visibleOpenRows.map(({ id }) => id);
  const [upcomingVisits, openTasks] = await Promise.all([
    queryInBatches(openCardContactIds, (ids) =>
      supabase
        .from('visits')
        .select('contact_id, starts_at')
        .in('contact_id', ids)
        .eq('status', 'scheduled')
        .gte('starts_at', now.toISOString())
        .order('starts_at', { ascending: true }),
    ),
    queryInBatches(openCardContactIds, (ids) =>
      supabase
        .from('tasks')
        .select('contact_id, due_at, title')
        .in('contact_id', ids)
        .eq('status', 'open')
        .order('due_at', { ascending: true }),
    ),
  ]);
  const firstVisitByContact = new Map<string, string>();
  for (const visit of upcomingVisits) {
    if (!firstVisitByContact.has(visit.contact_id)) {
      firstVisitByContact.set(visit.contact_id, visit.starts_at);
    }
  }
  const firstTaskByContact = new Map<
    string,
    { due_at: string; title: string }
  >();
  for (const task of openTasks) {
    if (task.contact_id && !firstTaskByContact.has(task.contact_id)) {
      firstTaskByContact.set(task.contact_id, {
        due_at: task.due_at,
        title: task.title,
      });
    }
  }
  const nextActionForContact = (
    contactId: string,
  ): PipelineCardData['nextAction'] => {
    const task = firstTaskByContact.get(contactId);
    const visitAt = firstVisitByContact.get(contactId);
    const taskAt = task ? new Date(task.due_at).getTime() : null;
    const overdue = taskAt !== null && taskAt < now.getTime();

    if (task && overdue) {
      return {
        kind: 'task',
        at: task.due_at,
        title: task.title,
        overdue: true,
      };
    }
    if (!visitAt) {
      return task
        ? {
            kind: 'task',
            at: task.due_at,
            title: task.title,
            overdue: false,
          }
        : null;
    }
    if (!task || new Date(visitAt).getTime() <= (taskAt ?? Infinity)) {
      return { kind: 'visit', at: visitAt };
    }
    return {
      kind: 'task',
      at: task.due_at,
      title: task.title,
      overdue: false,
    };
  };
  const profileById = new Map(
    [...(profileResult.data ?? []), ...assignedProfiles].map((profile) => [
      profile.id,
      profile.full_name,
    ]),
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
      isDemo: contact.is_demo,
      nextAction: null,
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
  for (const sale of sales) {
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
    header: {
      visitsThisWeek: visitsThisWeekResult.count ?? 0,
      salesTarget: monthlyTargetResult.data?.sales_target ?? null,
    },
    timeAlerts: {
      qualifiedMinutes: appSettingsResult.data?.qualified_alert_minutes ?? 30,
      unansweredMinutes: appSettingsResult.data?.unanswered_alert_minutes ?? 30,
    },
    phase,
    canViewAll,
    filters,
    stages,
    openCards: visibleOpenRows.map((contact) => ({
      ...cardFromContact(contact),
      nextAction: nextActionForContact(contact.id),
    })),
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
