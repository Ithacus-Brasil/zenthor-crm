import { TIMEZONE, zonedLocalTimeToDate } from '@zenthor/core';
import type { OpeningHours } from '@zenthor/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import {
  agendaRange,
  type AgendaHoliday,
  type AgendaUrlState,
} from './calendar';

type VisitRow = Database['public']['Tables']['visits']['Row'];
type ScheduledMessageRow =
  Database['public']['Tables']['scheduled_messages']['Row'];

export type AgendaContact = {
  assigneeUserId: string | null;
  assigneeName?: string | null;
  conversationId: string | null;
  id: string;
  modelInterestId: string | null;
  name: string | null;
  phone: string | null;
};

export type AgendaScheduledMessage = Pick<
  ScheduledMessageRow,
  'id' | 'code' | 'scheduled_for' | 'status' | 'skip_reason'
> & { updated_at?: string };

export type AgendaVisit = Pick<
  VisitRow,
  | 'id'
  | 'contact_id'
  | 'seller_id'
  | 'product_id'
  | 'starts_at'
  | 'duration_min'
  | 'status'
  | 'confirmed_at'
  | 'notes'
  | 'send_reminder_m6'
  | 'cancel_reason'
> & {
  contact: AgendaContact | null;
  productModel: string | null;
  scheduledMessages: AgendaScheduledMessage[];
  sellerName: string | null;
};

export type AgendaProductOption = {
  brand: string;
  id: string;
  model: string;
  version: string | null;
};

export type AgendaProfileOption = {
  fullName: string;
  id: string;
};

export type AgendaPageData = {
  canReassign: boolean;
  currentUserId: string;
  defaultM6Enabled: boolean;
  holidays: AgendaHoliday[];
  hours: OpeningHours;
  m5At: `${number}${number}:${number}${number}`;
  m5Enabled: boolean;
  m6MinutesBefore: number;
  profiles: AgendaProfileOption[];
  products: AgendaProductOption[];
  state: AgendaUrlState;
  visits: AgendaVisit[];
};

export type VisitDialogData = Omit<AgendaPageData, 'state' | 'visits'>;

export function normalizeOpeningTime(
  value: string | null,
): OpeningHours[number]['opensAt'] {
  return value === null
    ? null
    : (value.slice(0, 5) as OpeningHours[number]['opensAt']);
}

function throwIfError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function loadVisitDialogData(
  supabase: SupabaseClient<Database>,
  currentUserId: string,
  permissions: readonly string[],
): Promise<VisitDialogData> {
  const [
    hoursResult,
    holidaysResult,
    profilesResult,
    productsResult,
    automationResult,
  ] = await Promise.all([
    supabase
      .from('opening_hours')
      .select('weekday, opens_at, closes_at, closed')
      .order('weekday'),
    supabase.from('holidays').select('date, label').order('date'),
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('active', true)
      .not('role_key', 'is', null)
      .order('full_name'),
    supabase
      .from('products')
      .select('id, brand, model, version')
      .eq('active', true)
      .order('brand')
      .order('model'),
    supabase
      .from('automation_messages')
      .select('code, enabled, timing')
      .in('code', ['M5', 'M6']),
  ]);

  throwIfError(hoursResult.error);
  throwIfError(holidaysResult.error);
  throwIfError(profilesResult.error);
  throwIfError(productsResult.error);
  throwIfError(automationResult.error);

  const hours: OpeningHours = (hoursResult.data ?? []).map((entry) => ({
    weekday: entry.weekday as OpeningHours[number]['weekday'],
    opensAt: normalizeOpeningTime(entry.opens_at),
    closesAt: normalizeOpeningTime(entry.closes_at),
    closed: entry.closed,
  }));
  const holidays: AgendaHoliday[] = (holidaysResult.data ?? []).map(
    (holiday) => ({
      date: holiday.date as AgendaHoliday['date'],
      label: holiday.label,
    }),
  );
  const profiles: AgendaProfileOption[] = (profilesResult.data ?? []).map(
    ({ id, full_name }) => ({ id, fullName: full_name }),
  );
  const products: AgendaProductOption[] = productsResult.data ?? [];
  const m5 = automationResult.data?.find(({ code }) => code === 'M5');
  const m6 = automationResult.data?.find(({ code }) => code === 'M6');
  const m5Timing =
    typeof m5?.timing === 'object' && m5.timing !== null
      ? (m5.timing as Record<string, unknown>)
      : {};
  const m6Timing =
    typeof m6?.timing === 'object' && m6.timing !== null
      ? (m6.timing as Record<string, unknown>)
      : {};

  return {
    canReassign: permissions.includes('contacts.reassign'),
    currentUserId,
    defaultM6Enabled: m6?.enabled ?? false,
    holidays,
    hours,
    m5At:
      typeof m5Timing.at === 'string'
        ? (m5Timing.at as VisitDialogData['m5At'])
        : '08:00',
    m5Enabled: m5?.enabled ?? false,
    m6MinutesBefore:
      typeof m6Timing.minutes_before === 'number'
        ? m6Timing.minutes_before
        : 30,
    profiles,
    products,
  };
}

export async function loadAgendaPageData(
  supabase: SupabaseClient<Database>,
  state: AgendaUrlState,
  currentUserId: string,
  permissions: readonly string[],
): Promise<AgendaPageData> {
  const [
    hoursResult,
    holidaysResult,
    profilesResult,
    productsResult,
    automationResult,
  ] = await Promise.all([
    supabase
      .from('opening_hours')
      .select('weekday, opens_at, closes_at, closed')
      .order('weekday'),
    supabase.from('holidays').select('date, label').order('date'),
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('active', true)
      .not('role_key', 'is', null)
      .order('full_name'),
    supabase
      .from('products')
      .select('id, brand, model, version')
      .eq('active', true)
      .order('brand')
      .order('model'),
    supabase
      .from('automation_messages')
      .select('code, enabled, timing')
      .in('code', ['M5', 'M6']),
  ]);

  throwIfError(hoursResult.error);
  throwIfError(holidaysResult.error);
  throwIfError(profilesResult.error);
  throwIfError(productsResult.error);
  throwIfError(automationResult.error);

  const hours: OpeningHours = (hoursResult.data ?? []).map((entry) => ({
    weekday: entry.weekday as OpeningHours[number]['weekday'],
    opensAt: normalizeOpeningTime(entry.opens_at),
    closesAt: normalizeOpeningTime(entry.closes_at),
    closed: entry.closed,
  }));
  const holidays: AgendaHoliday[] = (holidaysResult.data ?? []).map(
    (holiday) => ({
      date: holiday.date as AgendaHoliday['date'],
      label: holiday.label,
    }),
  );
  const profiles: AgendaProfileOption[] = (profilesResult.data ?? []).map(
    ({ id, full_name }) => ({ id, fullName: full_name }),
  );
  const products: AgendaProductOption[] = productsResult.data ?? [];
  const m5 = automationResult.data?.find(({ code }) => code === 'M5');
  const m6 = automationResult.data?.find(({ code }) => code === 'M6');
  const m5Timing =
    typeof m5?.timing === 'object' && m5.timing !== null
      ? (m5.timing as Record<string, unknown>)
      : {};
  const m6Timing =
    typeof m6?.timing === 'object' && m6.timing !== null
      ? (m6.timing as Record<string, unknown>)
      : {};
  const range = agendaRange(state.view, state.date);
  const rangeStart = zonedLocalTimeToDate(
    range.start,
    '00:00',
    TIMEZONE,
  ).toISOString();
  const rangeEnd = zonedLocalTimeToDate(
    range.end,
    '00:00',
    TIMEZONE,
  ).toISOString();
  let visitsQuery = supabase
    .from('visits')
    .select(
      'id, contact_id, seller_id, product_id, starts_at, duration_min, status, confirmed_at, notes, send_reminder_m6, cancel_reason',
    )
    .in('status', ['scheduled', 'attended', 'no_show'])
    .gte('starts_at', rangeStart)
    .lt('starts_at', rangeEnd)
    .order('starts_at');

  if (state.seller !== 'todos') {
    visitsQuery = visitsQuery.eq('seller_id', state.seller);
  }

  const { data: visitRows, error: visitsError } = await visitsQuery;
  throwIfError(visitsError);
  const visits = (visitRows ?? []) as Pick<
    VisitRow,
    | 'id'
    | 'contact_id'
    | 'seller_id'
    | 'product_id'
    | 'starts_at'
    | 'duration_min'
    | 'status'
    | 'confirmed_at'
    | 'notes'
    | 'send_reminder_m6'
    | 'cancel_reason'
  >[];
  const visitIds = visits.map(({ id }) => id);
  const contactIds = [...new Set(visits.map(({ contact_id }) => contact_id))];
  const sellerIds = [...new Set(visits.map(({ seller_id }) => seller_id))];
  const productIds = [
    ...new Set(
      visits.flatMap(({ product_id }) => (product_id ? [product_id] : [])),
    ),
  ];
  const [
    contactsResult,
    sellersResult,
    visitProductsResult,
    conversationsResult,
    messagesResult,
  ] = await Promise.all([
    contactIds.length > 0
      ? supabase
          .from('contacts')
          .select('id, name, phone_e164, model_interest_id, assignee_user_id')
          .in('id', contactIds)
      : Promise.resolve({ data: [], error: null }),
    sellerIds.length > 0
      ? supabase.from('profiles').select('id, full_name').in('id', sellerIds)
      : Promise.resolve({ data: [], error: null }),
    productIds.length > 0
      ? supabase.from('products').select('id, model').in('id', productIds)
      : Promise.resolve({ data: [], error: null }),
    contactIds.length > 0
      ? supabase
          .from('conversations')
          .select('id, contact_id, last_message_at, created_at')
          .in('contact_id', contactIds)
          .eq('inbox', 'sales')
          .order('last_message_at', {
            ascending: false,
            nullsFirst: false,
          })
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    visitIds.length > 0
      ? supabase
          .from('scheduled_messages')
          .select(
            'id, visit_id, code, scheduled_for, status, skip_reason, updated_at',
          )
          .in('visit_id', visitIds)
          .order('scheduled_for')
      : Promise.resolve({ data: [], error: null }),
  ]);

  throwIfError(contactsResult.error);
  throwIfError(sellersResult.error);
  throwIfError(visitProductsResult.error);
  throwIfError(conversationsResult.error);
  throwIfError(messagesResult.error);

  const conversationsByContact = new Map<string, string>();
  for (const conversation of conversationsResult.data ?? []) {
    if (!conversationsByContact.has(conversation.contact_id)) {
      conversationsByContact.set(conversation.contact_id, conversation.id);
    }
  }
  const contactsById = new Map(
    (contactsResult.data ?? []).map((contact) => [
      contact.id,
      {
        id: contact.id,
        name: contact.name,
        phone: contact.phone_e164,
        modelInterestId: contact.model_interest_id,
        assigneeUserId: contact.assignee_user_id,
        conversationId: conversationsByContact.get(contact.id) ?? null,
      },
    ]),
  );
  const sellersById = new Map(
    (sellersResult.data ?? []).map((seller) => [seller.id, seller.full_name]),
  );
  const productsById = new Map(
    (visitProductsResult.data ?? []).map((product) => [
      product.id,
      product.model,
    ]),
  );
  const messagesByVisit = new Map<string, AgendaScheduledMessage[]>();
  for (const message of messagesResult.data ?? []) {
    if (!message.visit_id) continue;
    const messages = messagesByVisit.get(message.visit_id) ?? [];
    messages.push(message);
    messagesByVisit.set(message.visit_id, messages);
  }

  return {
    canReassign: permissions.includes('contacts.reassign'),
    currentUserId,
    defaultM6Enabled: m6?.enabled ?? false,
    holidays,
    hours,
    m5At:
      typeof m5Timing.at === 'string'
        ? (m5Timing.at as AgendaPageData['m5At'])
        : '08:00',
    m5Enabled: m5?.enabled ?? false,
    m6MinutesBefore:
      typeof m6Timing.minutes_before === 'number'
        ? m6Timing.minutes_before
        : 30,
    profiles,
    products,
    state,
    visits: visits.map((visit) => ({
      ...visit,
      contact: contactsById.get(visit.contact_id) ?? null,
      productModel: visit.product_id
        ? (productsById.get(visit.product_id) ?? null)
        : null,
      sellerName: sellersById.get(visit.seller_id) ?? null,
      scheduledMessages: messagesByVisit.get(visit.id) ?? [],
    })),
  };
}

export async function loadNextScheduledVisit(
  supabase: SupabaseClient<Database>,
  contactId: string,
): Promise<AgendaVisit | null> {
  const { data: visit, error: visitError } = await supabase
    .from('visits')
    .select(
      'id, contact_id, seller_id, product_id, starts_at, duration_min, status, confirmed_at, notes, send_reminder_m6, cancel_reason',
    )
    .eq('contact_id', contactId)
    .eq('status', 'scheduled')
    .order('starts_at')
    .limit(1)
    .maybeSingle();
  throwIfError(visitError);
  if (!visit) return null;

  const [
    contactResult,
    sellerResult,
    productResult,
    conversationResult,
    messagesResult,
  ] = await Promise.all([
    supabase
      .from('contacts')
      .select('id, name, phone_e164, model_interest_id, assignee_user_id')
      .eq('id', contactId)
      .maybeSingle(),
    supabase
      .from('profiles')
      .select('full_name')
      .eq('id', visit.seller_id)
      .maybeSingle(),
    visit.product_id
      ? supabase
          .from('products')
          .select('model')
          .eq('id', visit.product_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from('conversations')
      .select('id, last_message_at, created_at')
      .eq('contact_id', contactId)
      .eq('inbox', 'sales')
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('scheduled_messages')
      .select('id, code, scheduled_for, status, skip_reason, updated_at')
      .eq('visit_id', visit.id)
      .order('scheduled_for'),
  ]);
  throwIfError(contactResult.error);
  throwIfError(sellerResult.error);
  throwIfError(productResult.error);
  throwIfError(conversationResult.error);
  throwIfError(messagesResult.error);

  return {
    ...visit,
    contact: contactResult.data
      ? {
          id: contactResult.data.id,
          name: contactResult.data.name,
          phone: contactResult.data.phone_e164,
          modelInterestId: contactResult.data.model_interest_id,
          assigneeUserId: contactResult.data.assignee_user_id,
          conversationId: conversationResult.data?.id ?? null,
        }
      : null,
    productModel: productResult.data?.model ?? null,
    sellerName: sellerResult.data?.full_name ?? null,
    scheduledMessages: messagesResult.data ?? [],
  };
}
