import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import {
  buildConversationPageArgs,
  type ConversationCursor,
  type ConversationFilters,
} from './filters';

type ConversationRow = Database['public']['Tables']['conversations']['Row'];
type ContactRow = Database['public']['Tables']['contacts']['Row'];
type MessageRow = Database['public']['Tables']['messages']['Row'];
type ProfileRow = Database['public']['Tables']['profiles']['Row'];
type ProductRow = Database['public']['Tables']['products']['Row'];
type StageRow = Database['public']['Tables']['pipeline_stages']['Row'];
type TagRow = Database['public']['Tables']['tags']['Row'];

export type ConversationContactTag = Pick<TagRow, 'id' | 'name' | 'color'>;

export type ConversationContact = Pick<
  ContactRow,
  | 'id'
  | 'name'
  | 'phone_e164'
  | 'city'
  | 'created_at'
  | 'stage_id'
  | 'stage_entered_at'
  | 'assignee_kind'
  | 'assignee_user_id'
  | 'source_type'
  | 'model_interest_id'
  | 'in_goiania'
  | 'purchase_type'
  | 'payment_interest'
  | 'color_interest'
  | 'usage'
  | 'daily_distance_km'
  | 'handoff_reason'
  | 'handoff_question'
  | 'handoff_at'
  | 'is_demo'
  | 'opt_out'
  | 'automations_paused'
  | 'anonymized_at'
> & {
  stage: Pick<StageRow, 'id' | 'name' | 'phase' | 'system_kind'> | null;
  assignee: Pick<ProfileRow, 'id' | 'full_name'> | null;
  model: Pick<ProductRow, 'id' | 'brand' | 'model' | 'version'> | null;
  tags?: ConversationContactTag[];
};

export type ConversationListRow = Pick<
  ConversationRow,
  | 'id'
  | 'channel_id'
  | 'contact_id'
  | 'inbox'
  | 'unread_count'
  | 'last_message_at'
  | 'last_message_preview'
  | 'last_message_direction'
  | 'ai_paused'
  | 'contact_typing_at'
> & {
  contact: ConversationContact | null;
};

export type ConversationMessageRow = Pick<
  MessageRow,
  | 'id'
  | 'seq'
  | 'conversation_id'
  | 'direction'
  | 'sender_kind'
  | 'sender_user_id'
  | 'type'
  | 'body'
  | 'caption'
  | 'status'
  | 'error'
  | 'created_at'
  | 'wa_timestamp'
  | 'client_id'
  | 'media_path'
  | 'media_file_name'
  | 'media_mime'
  | 'media_size'
  | 'media_status'
  | 'media_duration_s'
  | 'location'
  | 'transcript'
  | 'quoted_message_id'
  | 'quoted_provider_message_id'
  | 'source_media_id'
  | 'saved_file_id'
  | 'provider_message_id'
  | 'edited_at'
> & {
  sender: Pick<ProfileRow, 'id' | 'full_name'> | null;
  source_media: Pick<
    Database['public']['Tables']['product_media']['Row'],
    'storage_path' | 'mime'
  > | null;
  saved_file: Pick<
    Database['public']['Tables']['saved_files']['Row'],
    'storage_path' | 'mime' | 'file_name'
  > | null;
  quoted?: QuotedMessagePreview | null;
};

export type QuotedMessagePreview = Pick<
  MessageRow,
  'id' | 'direction' | 'sender_kind' | 'type' | 'body' | 'caption'
>;

export type ConversationMessageWithSignedMedia = ConversationMessageRow & {
  media_signed_url?: string | null;
  media_signed_expires_at?: number;
  media_unavailable?: boolean;
};

export type ConversationPage = {
  rows: ConversationListRow[];
  hasMore: boolean;
  cursor: ConversationCursor | null;
};

export type MessagePage = {
  rows: ConversationMessageRow[];
  hasMore: boolean;
  cursor: { createdAt: string; seq: number } | null;
};

const conversationFields = `
  id,
  channel_id,
  contact_id,
  inbox,
  unread_count,
  last_message_at,
  last_message_preview,
  last_message_direction,
  ai_paused,
  contact_typing_at,
  contact:contacts!conversations_contact_id_fkey!inner(
    id,
    name,
    phone_e164,
    city,
    created_at,
    stage_id,
    stage_entered_at,
    assignee_kind,
    assignee_user_id,
    source_type,
    model_interest_id,
    in_goiania,
    purchase_type,
    payment_interest,
    color_interest,
    usage,
    daily_distance_km,
    handoff_reason,
    handoff_question,
    handoff_at,
    is_demo,
    opt_out,
    automations_paused,
    anonymized_at,
    stage:pipeline_stages!contacts_stage_id_fkey(id,name,phase,system_kind),
    assignee:profiles!contacts_assignee_user_id_fkey(id,full_name),
    model:products!contacts_model_interest_id_fkey(id,brand,model,version)
  )
`;

const messageFields = `
  id,
  seq,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  caption,
  status,
  error,
  created_at,
  wa_timestamp,
  client_id,
  media_path,
  media_file_name,
  media_mime,
  media_size,
  media_status,
  media_duration_s,
  location,
  transcript,
  quoted_message_id,
  quoted_provider_message_id,
  saved_file_id,
  provider_message_id,
  edited_at,
  sender:profiles!messages_sender_user_id_fkey(id,full_name),
  source_media:product_media!messages_source_media_id_fkey(storage_path,mime),
  saved_file:saved_files!messages_saved_file_id_fkey(storage_path,mime,file_name)
`;

export async function fetchConversationPage(
  supabase: SupabaseClient<Database>,
  filters: ConversationFilters,
  cursor: ConversationCursor | null = null,
  pageSize = 40,
): Promise<ConversationPage> {
  const { data: idRows, error: idError } = await supabase.rpc(
    'list_conversation_page_ids',
    buildConversationPageArgs(filters, cursor, pageSize),
  );
  if (idError) throw idError;

  const hasMore = idRows.length > pageSize;
  const pageIds = idRows.slice(0, pageSize).map(({ conversation_id }) => {
    return conversation_id;
  });
  if (pageIds.length === 0) {
    return { rows: [], hasMore: false, cursor: null };
  }

  const { data, error } = await supabase
    .from('conversations')
    .select(conversationFields)
    .is('contact.anonymized_at', null)
    .eq('inbox', filters.inbox ?? 'sales')
    .in('id', pageIds)
    .returns<ConversationListRow[]>();
  if (error) throw error;

  const order = new Map(pageIds.map((id, index) => [id, index]));
  const rows = [...data].sort(
    (first, second) =>
      (order.get(first.id) ?? Number.MAX_SAFE_INTEGER) -
      (order.get(second.id) ?? Number.MAX_SAFE_INTEGER),
  );
  const last = rows.at(-1);

  return {
    rows,
    hasMore,
    cursor: last ? { lastMessageAt: last.last_message_at, id: last.id } : null,
  };
}

export async function fetchConversationById(
  supabase: SupabaseClient<Database>,
  conversationId: string,
  includeContactTags = false,
): Promise<ConversationListRow | null> {
  const { data, error } = await supabase
    .from('conversations')
    .select(conversationFields)
    .is('contact.anonymized_at', null)
    .eq('id', conversationId)
    .maybeSingle()
    .returns<ConversationListRow>();
  if (error) throw error;
  if (!includeContactTags || !data?.contact) return data;

  const { data: contactTagRows, error: contactTagsError } = await supabase
    .from('contact_tags')
    .select('tag_id')
    .eq('contact_id', data.contact.id);
  if (contactTagsError) throw contactTagsError;

  const tagIds = contactTagRows.map(({ tag_id }) => tag_id);
  if (tagIds.length === 0) {
    return { ...data, contact: { ...data.contact, tags: [] } };
  }

  const { data: tags, error: tagsError } = await supabase
    .from('tags')
    .select('id, name, color')
    .in('id', tagIds);
  if (tagsError) throw tagsError;

  return { ...data, contact: { ...data.contact, tags: tags ?? [] } };
}

export async function fetchUnreadConversationCount(
  supabase: SupabaseClient<Database>,
  inbox: Database['public']['Enums']['inbox_kind'] = 'sales',
): Promise<number> {
  const { count, error } = await supabase
    .from('conversations')
    .select(
      'id,contact:contacts!conversations_contact_id_fkey!inner(anonymized_at)',
      { count: 'exact', head: true },
    )
    .is('contact.anonymized_at', null)
    .eq('inbox', inbox)
    .gt('unread_count', 0);
  if (error) throw error;
  return count ?? 0;
}

export async function fetchConversationMessages(
  supabase: SupabaseClient<Database>,
  conversationId: string,
  cursor: { createdAt: string; seq: number } | null = null,
  pageSize = 50,
): Promise<MessagePage> {
  let query = supabase
    .from('messages')
    .select(messageFields)
    .eq('conversation_id', conversationId);

  if (cursor) {
    query = query.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},seq.lt.${cursor.seq})`,
    );
  }

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('seq', { ascending: false })
    .limit(pageSize + 1)
    .returns<ConversationMessageRow[]>();
  if (error) throw error;

  const hasMore = data.length > pageSize;
  const rows = await attachQuotedMessages(
    supabase,
    data.slice(0, pageSize).reverse(),
  );
  const oldest = rows[0];

  return {
    rows,
    hasMore,
    cursor: oldest ? { createdAt: oldest.created_at, seq: oldest.seq } : null,
  };
}

export async function signConversationMessageMedia(
  supabase: SupabaseClient<Database>,
  messages: readonly ConversationMessageRow[],
): Promise<ConversationMessageWithSignedMedia[]> {
  const paths = Array.from(
    new Set(
      messages.flatMap((message) =>
        message.media_status === 'ready' && message.media_path
          ? [message.media_path]
          : [],
      ),
    ),
  );
  const sourcePaths = Array.from(
    new Set(
      messages.flatMap((message) =>
        message.media_status === 'ready' && message.source_media?.storage_path
          ? [message.source_media.storage_path]
          : [],
      ),
    ),
  );
  const savedFilePaths = Array.from(
    new Set(
      messages.flatMap((message) =>
        message.media_status === 'ready' && message.saved_file?.storage_path
          ? [message.saved_file.storage_path]
          : [],
      ),
    ),
  );
  const expiresAt = Date.now() + 60 * 60 * 1000;
  const signPaths = async (
    bucket: 'media' | 'inventory' | 'files',
    values: string[],
  ) => {
    if (values.length === 0) return new Map<string, string>();
    try {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrls(values, 3600);
      if (error) throw error;
      return new Map(
        (data ?? []).flatMap((item) =>
          item.path && item.signedUrl
            ? ([[item.path, item.signedUrl]] as const)
            : [],
        ),
      );
    } catch {
      return new Map<string, string>();
    }
  };
  const [signedUrls, sourceSignedUrls, savedFileSignedUrls] = await Promise.all(
    [
      signPaths('media', paths),
      signPaths('inventory', sourcePaths),
      signPaths('files', savedFilePaths),
    ],
  );

  return messages.map((message) => {
    const signedUrl =
      (message.media_path ? signedUrls.get(message.media_path) : null) ??
      (message.source_media?.storage_path
        ? sourceSignedUrls.get(message.source_media.storage_path)
        : null) ??
      (message.saved_file?.storage_path
        ? savedFileSignedUrls.get(message.saved_file.storage_path)
        : null) ??
      null;
    return {
      ...message,
      media_signed_url: signedUrl,
      media_signed_expires_at: signedUrl ? expiresAt : undefined,
      media_unavailable: message.media_status === 'ready' && !signedUrl,
    };
  });
}

export async function signConversationMessageDownloadUrl(
  supabase: SupabaseClient<Database>,
  message: {
    media_path?: string | null;
    media_file_name?: string | null;
    saved_file?: {
      storage_path: string | null;
      file_name: string | null;
    } | null;
  },
): Promise<string | null> {
  const mediaPath = message.media_path ?? message.saved_file?.storage_path;
  if (!mediaPath) return null;

  const filename =
    message.media_file_name?.trim() ||
    message.saved_file?.file_name?.trim() ||
    mediaPath.split('/').at(-1) ||
    'document';
  const { data, error } = await supabase.storage
    .from(message.media_path ? 'media' : 'files')
    .createSignedUrl(mediaPath, 3600, { download: filename });
  if (error) throw error;
  return data?.signedUrl ?? null;
}

export async function fetchConversationMessageById(
  supabase: SupabaseClient<Database>,
  messageId: string,
): Promise<ConversationMessageRow | null> {
  const { data, error } = await supabase
    .from('messages')
    .select(messageFields)
    .eq('id', messageId)
    .maybeSingle()
    .returns<ConversationMessageRow>();
  if (error) throw error;
  if (!data) return null;
  const [row] = await attachQuotedMessages(supabase, [data]);
  return row ?? data;
}

const quotedMessageFields = 'id, direction, sender_kind, type, body, caption';

/**
 * Adds a short preview of the message each row replies to. Quoted messages
 * already in the page are reused; the rest are read in one extra query.
 * A failed lookup never blocks the conversation: the quote shows as
 * unavailable instead.
 */
export async function attachQuotedMessages(
  supabase: SupabaseClient<Database>,
  rows: ConversationMessageRow[],
): Promise<ConversationMessageRow[]> {
  const byId = new Map<string, QuotedMessagePreview>(
    rows.map((row) => [row.id, row]),
  );
  const missingIds = [
    ...new Set(
      rows
        .map((row) => row.quoted_message_id)
        .filter((id): id is string => Boolean(id) && !byId.has(id!)),
    ),
  ];
  if (missingIds.length > 0) {
    const { data, error } = await supabase
      .from('messages')
      .select(quotedMessageFields)
      .in('id', missingIds)
      .returns<QuotedMessagePreview[]>();
    if (!error) {
      for (const quoted of data ?? []) byId.set(quoted.id, quoted);
    }
  }
  return rows.map((row) => {
    if (!row.quoted_message_id) return row;
    const quoted = byId.get(row.quoted_message_id);
    return {
      ...row,
      quoted: quoted
        ? {
            id: quoted.id,
            direction: quoted.direction,
            sender_kind: quoted.sender_kind,
            type: quoted.type,
            body: quoted.body,
            caption: quoted.caption,
          }
        : null,
    };
  });
}
