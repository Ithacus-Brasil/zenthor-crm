import type { Database } from '@zenthor/db';

type SourceType = Database['public']['Enums']['source_type'];
type InboxKind = Database['public']['Enums']['inbox_kind'];
type FilterSearchParams =
  URLSearchParams | Record<string, string | string[] | undefined>;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sourceTypes: readonly SourceType[] = ['seeds', 'nets', 'spears'];

export type ConversationFocus = 'all' | 'unread' | 'mine' | 'ai';
export type ConversationInbox = Database['public']['Enums']['inbox_kind'];

export type ConversationFilters = {
  f: ConversationFocus;
  inbox?: InboxKind;
  q?: string;
  etapa?: string | 'fora';
  responsavel?: string | 'eu' | 'nenhum' | 'ia';
  origem?: SourceType;
};

export function conversationFilterHref(
  pathname: string,
  params: URLSearchParams,
) {
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export type ConversationCursor = {
  lastMessageAt: string | null;
  id: string;
};

export function matchesConversationInbox(
  conversationInbox: ConversationInbox,
  selectedInbox: ConversationInbox = 'sales',
) {
  return conversationInbox === selectedInbox;
}

function readParam(params: FilterSearchParams, name: string) {
  if (params instanceof URLSearchParams) {
    return params.get(name) ?? undefined;
  }

  const value = params[name];
  return Array.isArray(value) ? value[0] : value;
}

export function parseConversationFilters(
  searchParams: FilterSearchParams,
): ConversationFilters {
  const query = readParam(searchParams, 'q')?.trim();
  const focus = readParam(searchParams, 'f');
  const stage = readParam(searchParams, 'etapa');
  const assignee = readParam(searchParams, 'responsavel');
  const sourceType = readParam(searchParams, 'origem');
  const inbox = readParam(searchParams, 'inbox');

  const filters: ConversationFilters = {
    f: focus === 'unread' || focus === 'mine' || focus === 'ai' ? focus : 'all',
    inbox: inbox === 'other' ? 'other' : 'sales',
  };

  if (query) filters.q = query;
  if (stage === 'fora' || (stage && uuidPattern.test(stage))) {
    filters.etapa = stage;
  }
  if (
    assignee === 'eu' ||
    assignee === 'nenhum' ||
    assignee === 'ia' ||
    (assignee && uuidPattern.test(assignee))
  ) {
    filters.responsavel = assignee;
  }
  if (sourceType && sourceTypes.includes(sourceType as SourceType)) {
    filters.origem = sourceType as SourceType;
  }

  return filters;
}

export function buildConversationPageArgs(
  filters: ConversationFilters,
  cursor: ConversationCursor | null = null,
  pageSize = 40,
): Database['public']['Functions']['list_conversation_page_ids']['Args'] {
  const query = filters.q ?? '';
  const digits = query.replace(/\D/g, '');
  const assignee = filters.responsavel;

  let assigneeMode: 'all' | 'mine' | 'none' | 'ai' | 'specific' = 'all';
  let assigneeId: string | null = null;

  if (assignee === 'eu') {
    assigneeMode = 'mine';
  } else if (assignee === 'nenhum') {
    assigneeMode = 'none';
  } else if (assignee === 'ia') {
    assigneeMode = 'ai';
  } else if (assignee) {
    assigneeMode = 'specific';
    assigneeId = assignee;
  }

  const args: Database['public']['Functions']['list_conversation_page_ids']['Args'] =
    {
      p_focus: filters.f,
      p_inbox: filters.inbox ?? 'sales',
      p_stage_none: filters.etapa === 'fora',
      p_assignee_mode: assigneeMode,
      p_limit: pageSize + 1,
    };

  if (query) args.p_query = query;
  if (digits) args.p_phone_digits = digits;
  if (filters.etapa && filters.etapa !== 'fora') {
    args.p_stage_id = filters.etapa;
  }
  if (assigneeId) args.p_assignee_id = assigneeId;
  if (filters.origem) args.p_source_type = filters.origem;
  if (cursor?.lastMessageAt) args.p_cursor_at = cursor.lastMessageAt;
  if (cursor) args.p_cursor_id = cursor.id;

  return args;
}
