create type public.channel_provider as enum ('baileys', 'meta_cloud');

create type public.channel_status as enum (
  'disconnected',
  'qr_pending',
  'connecting',
  'connected',
  'logged_out'
);

create type public.channel_command as enum ('connect', 'reconnect', 'logout');

create type public.command_status as enum (
  'pending',
  'processing',
  'done',
  'failed'
);

create type public.inbox_kind as enum ('sales', 'other');

create type public.message_direction as enum ('in', 'out');

create type public.sender_kind as enum (
  'contact',
  'user',
  'ai',
  'automation',
  'system'
);

create type public.message_type as enum (
  'text',
  'image',
  'video',
  'audio',
  'document',
  'location',
  'sticker',
  'reaction',
  'unsupported'
);

create type public.media_status as enum ('none', 'pending', 'ready', 'failed');

create type public.message_status as enum (
  'queued',
  'sending',
  'sent',
  'delivered',
  'read',
  'failed',
  'received'
);

create type public.quick_reply_kind as enum ('quick_reply', 'follow_up');

create table public.channels (
  id uuid primary key default gen_random_uuid(),
  provider public.channel_provider not null default 'baileys',
  label text not null,
  phone_e164 text,
  status public.channel_status not null default 'disconnected',
  qr_code text,
  qr_expires_at timestamptz,
  last_connected_at timestamptz,
  last_error text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

insert into public.channels (label)
values ('WhatsApp principal');

create table public.channel_auth_state (
  channel_id uuid not null
    references public.channels (id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (channel_id, key)
);

create table public.channel_commands (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null
    references public.channels (id) on delete cascade,
  command public.channel_command not null,
  status public.command_status not null default 'pending',
  requested_by uuid references public.profiles (id) on delete set null
    default auth.uid(),
  error text,
  created_at timestamptz not null default pg_catalog.now(),
  processed_at timestamptz
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null
    references public.channels (id) on delete restrict,
  contact_id uuid not null
    references public.contacts (id) on delete cascade,
  inbox public.inbox_kind not null default 'sales',
  unread_count integer not null default 0
    constraint conversations_unread_count_nonnegative check (unread_count >= 0),
  last_message_at timestamptz,
  last_message_preview text,
  last_message_direction public.message_direction,
  ai_paused boolean not null default false,
  ai_summary text,
  ai_summary_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (channel_id, contact_id)
);

create index conversations_inbox_last_message_at_idx
on public.conversations (inbox, last_message_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null
    references public.conversations (id) on delete cascade,
  channel_id uuid not null
    references public.channels (id) on delete restrict,
  direction public.message_direction not null,
  sender_kind public.sender_kind not null,
  sender_user_id uuid references public.profiles (id) on delete set null,
  type public.message_type not null default 'text',
  body text,
  caption text,
  media_path text,
  media_mime text,
  media_size bigint,
  media_status public.media_status not null default 'none',
  media_duration_s numeric(10, 3),
  location jsonb,
  transcript text,
  provider_message_id text,
  client_id uuid constraint messages_client_id_key unique,
  status public.message_status not null default 'queued',
  error text,
  attempts integer not null default 0,
  next_attempt_at timestamptz,
  edited_at timestamptz,
  edited_body_history jsonb not null default '[]'::jsonb,
  quoted_message_id uuid
    references public.messages (id) on delete set null,
  ad_referral jsonb,
  source_media_id uuid
    references public.product_media (id) on delete set null,
  wa_timestamp timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint messages_channel_provider_message_unique
    unique (channel_id, provider_message_id)
);

create index messages_conversation_created_at_idx
on public.messages (conversation_id, created_at desc);

create index messages_next_attempt_queued_idx
on public.messages (next_attempt_at)
where status = 'queued';

create index messages_body_trgm_idx
on public.messages using gin (body extensions.gin_trgm_ops);

create table public.quick_replies (
  id uuid primary key default gen_random_uuid(),
  shortcut text not null unique,
  title text not null,
  body text not null,
  kind public.quick_reply_kind not null default 'quick_reply',
  media_ids uuid[] not null default '{}',
  active boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint quick_replies_shortcut_format
    check (shortcut ~ '^[a-z0-9_-]{1,32}$')
);

create index quick_replies_active_position_idx
on public.quick_replies (position)
where active;

create or replace function public.can_see_conversation(
  p_conversation_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations as conversation
    where conversation.id = p_conversation_id
      and public.can_see_contact(conversation.contact_id)
  );
$$;

create or replace function public.notify_channel_command()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.pg_notify('channel_commands', new.id::text);
  return new;
end;
$$;

create or replace function public.guard_conversation_unread_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and new.unread_count is distinct from old.unread_count
    and new.unread_count <> 0
  then
    raise exception using
      errcode = '42501',
      message = 'Authenticated users may only clear unread counts';
  end if;

  return new;
end;
$$;

create or replace function public.prepare_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_channel_id uuid;
begin
  select conversation.channel_id
  into conversation_channel_id
  from public.conversations as conversation
  where conversation.id = new.conversation_id;

  if not found
    or (
      auth.uid() is not null
      and not public.can_see_conversation(new.conversation_id)
    )
  then
    raise exception using
      errcode = '23503',
      message = 'Conversation does not exist';
  end if;

  if new.channel_id is not null
    and new.channel_id is distinct from conversation_channel_id
  then
    raise exception using
      errcode = '23514',
      message = 'Message channel must match conversation channel';
  end if;

  new.channel_id := conversation_channel_id;
  new.created_at := coalesce(new.created_at, pg_catalog.now());
  new.updated_at := pg_catalog.now();

  return new;
end;
$$;

create or replace function public.record_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  message_ts timestamptz := coalesce(new.wa_timestamp, new.created_at);
  response_ts timestamptz := coalesce(new.wa_timestamp, pg_catalog.now());
  conversation_contact_id uuid;
  preview text;
begin
  select conversation.contact_id
  into conversation_contact_id
  from public.conversations as conversation
  where conversation.id = new.conversation_id;

  preview := pg_catalog.left(
    coalesce(
      nullif(new.body, ''),
      nullif(new.caption, ''),
      case new.type
        when 'image' then '📷 Foto'
        when 'video' then '🎥 Vídeo'
        when 'audio' then '🎤 Áudio'
        when 'document' then '📄 Documento'
        when 'location' then '📍 Localização'
        when 'sticker' then 'Figurinha'
        when 'reaction' then 'Reação'
        when 'unsupported' then 'Mensagem não suportada'
        else null
      end
    ),
    140
  );

  update public.conversations as conversation
  set
    last_message_at = greatest(
      coalesce(conversation.last_message_at, message_ts),
      message_ts
    ),
    last_message_preview = case
      when message_ts >= coalesce(
        conversation.last_message_at,
        '-infinity'::timestamptz
      )
        then preview
      else conversation.last_message_preview
    end,
    last_message_direction = case
      when message_ts >= coalesce(
        conversation.last_message_at,
        '-infinity'::timestamptz
      )
        then new.direction
      else conversation.last_message_direction
    end,
    unread_count = conversation.unread_count + case
      when new.direction = 'in'
        and pg_catalog.current_setting('app.message_import', true)
          is distinct from 'on'
        then 1
      else 0
    end
  where conversation.id = new.conversation_id;

  update public.contacts as contact
  set
    first_inbound_at = case
      when new.direction = 'in'
        then least(coalesce(contact.first_inbound_at, message_ts), message_ts)
      else contact.first_inbound_at
    end,
    last_inbound_at = case
      when new.direction = 'in'
        then greatest(coalesce(contact.last_inbound_at, message_ts), message_ts)
      else contact.last_inbound_at
    end,
    last_outbound_at = case
      when new.direction = 'out'
        then greatest(coalesce(contact.last_outbound_at, message_ts), message_ts)
      else contact.last_outbound_at
    end,
    first_response_at = case
      when new.status in ('sent', 'delivered', 'read')
        and new.direction = 'out'
        and new.sender_kind in ('user', 'ai')
        and contact.first_inbound_at is not null
        and contact.first_response_at is null
        and response_ts >= contact.first_inbound_at
        then response_ts
      else contact.first_response_at
    end
  where contact.id = conversation_contact_id;

  if new.status = 'queued' then
    perform pg_catalog.pg_notify('outbound', new.id::text);
  end if;

  return new;
end;
$$;

create or replace function public.record_message_status_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  response_ts timestamptz := coalesce(new.wa_timestamp, pg_catalog.now());
begin
  if old.status in ('queued', 'sending', 'failed')
    and new.status in ('sent', 'delivered', 'read')
    and new.direction = 'out'
    and new.sender_kind in ('user', 'ai')
  then
    update public.contacts as contact
    set first_response_at = response_ts
    from public.conversations as conversation
    where conversation.id = new.conversation_id
      and contact.id = conversation.contact_id
      and contact.first_inbound_at is not null
      and contact.first_response_at is null
      and response_ts >= contact.first_inbound_at;
  end if;

  return new;
end;
$$;

create or replace function public.notify_queued_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is distinct from new.status
    and new.status = 'queued'
  then
    perform pg_catalog.pg_notify('outbound', new.id::text);
  end if;

  return new;
end;
$$;

create trigger channels_set_updated_at
before update on public.channels
for each row
execute function public.set_updated_at();

create trigger channel_auth_state_set_updated_at
before update on public.channel_auth_state
for each row
execute function public.set_updated_at();

create trigger channel_commands_notify_insert
after insert on public.channel_commands
for each row
execute function public.notify_channel_command();

create trigger channel_commands_audit_row_change
after insert or update or delete on public.channel_commands
for each row
execute function public.audit_row_change();

create trigger conversations_set_updated_at
before update on public.conversations
for each row
execute function public.set_updated_at();

create trigger conversations_guard_unread_count
before update on public.conversations
for each row
execute function public.guard_conversation_unread_count();

create trigger messages_prepare_insert
before insert on public.messages
for each row
execute function public.prepare_message_insert();

create trigger messages_set_updated_at
before update on public.messages
for each row
execute function public.set_updated_at();

create trigger messages_record_insert
after insert on public.messages
for each row
execute function public.record_message_insert();

create trigger messages_record_status_update
after update of status on public.messages
for each row
when (
  old.status in ('queued', 'sending', 'failed')
  and new.status in ('sent', 'delivered', 'read')
)
execute function public.record_message_status_update();

create trigger messages_notify_queued
after update of status on public.messages
for each row
when (old.status is distinct from new.status and new.status = 'queued')
execute function public.notify_queued_message();

create trigger quick_replies_set_updated_at
before update on public.quick_replies
for each row
execute function public.set_updated_at();

create trigger channels_audit_row_change
after insert or update or delete on public.channels
for each row
execute function public.audit_row_change();

create trigger quick_replies_audit_row_change
after insert or update or delete on public.quick_replies
for each row
execute function public.audit_row_change();

alter table public.channels enable row level security;
alter table public.channel_auth_state enable row level security;
alter table public.channel_commands enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.quick_replies enable row level security;

create policy channels_select_manage
on public.channels
for select
to authenticated
using (public.has_permission('whatsapp.manage'));

create policy channels_update_manage
on public.channels
for update
to authenticated
using (public.has_permission('whatsapp.manage'))
with check (public.has_permission('whatsapp.manage'));

create policy channel_commands_select_manage
on public.channel_commands
for select
to authenticated
using (public.has_permission('whatsapp.manage'));

create policy channel_commands_insert_manage
on public.channel_commands
for insert
to authenticated
with check (
  public.has_permission('whatsapp.manage')
  and requested_by = auth.uid()
  and status = 'pending'
);

create policy conversations_select_visible
on public.conversations
for select
to authenticated
using (public.can_see_contact(contact_id));

create policy conversations_insert_visible
on public.conversations
for insert
to authenticated
with check (public.can_see_contact(contact_id));

create policy conversations_update_visible
on public.conversations
for update
to authenticated
using (public.can_see_contact(contact_id))
with check (public.can_see_contact(contact_id));

create policy messages_select_visible
on public.messages
for select
to authenticated
using (public.can_see_conversation(conversation_id));

create policy messages_insert_outbound
on public.messages
for insert
to authenticated
with check (
  direction = 'out'
  and sender_kind = 'user'
  and sender_user_id = auth.uid()
  and status = 'queued'
  and provider_message_id is null
  and attempts = 0
  and public.can_see_conversation(conversation_id)
);

create policy quick_replies_select_active_role
on public.quick_replies
for select
to authenticated
using (public.current_role_key() is not null);

create policy quick_replies_insert_manage
on public.quick_replies
for insert
to authenticated
with check (public.has_permission('templates.edit'));

create policy quick_replies_update_manage
on public.quick_replies
for update
to authenticated
using (public.has_permission('templates.edit'))
with check (public.has_permission('templates.edit'));

create policy quick_replies_delete_manage
on public.quick_replies
for delete
to authenticated
using (public.has_permission('templates.edit'));

create view public.channels_public (
  id,
  label,
  provider,
  status,
  last_connected_at
)
as
select
  channel.id,
  channel.label,
  channel.provider,
  channel.status,
  channel.last_connected_at
from public.channels as channel
where public.current_role_key() is not null;

revoke all on type
  public.channel_provider,
  public.channel_status,
  public.channel_command,
  public.command_status,
  public.inbox_kind,
  public.message_direction,
  public.sender_kind,
  public.message_type,
  public.media_status,
  public.message_status,
  public.quick_reply_kind
from public, anon, authenticated;

grant usage on type
  public.channel_provider,
  public.channel_status,
  public.channel_command,
  public.command_status,
  public.inbox_kind,
  public.message_direction,
  public.sender_kind,
  public.message_type,
  public.media_status,
  public.message_status,
  public.quick_reply_kind
to authenticated, service_role;

revoke all on table
  public.channels,
  public.channel_auth_state,
  public.channel_commands,
  public.conversations,
  public.messages,
  public.quick_replies,
  public.channels_public
from public, anon, authenticated;

grant select, update on table public.channels to authenticated;
grant all on table public.channels to service_role;

grant all on table public.channel_auth_state to service_role;

grant select on table public.channel_commands to authenticated;
grant insert (channel_id, command) on table public.channel_commands
to authenticated;
grant all on table public.channel_commands to service_role;

grant select on table public.conversations to authenticated;
grant insert (channel_id, contact_id) on table public.conversations
to authenticated;
grant update (inbox, ai_paused, unread_count) on table public.conversations
to authenticated;
grant all on table public.conversations to service_role;

grant select on table public.messages to authenticated;
grant insert (
  conversation_id,
  client_id,
  direction,
  sender_kind,
  sender_user_id,
  status,
  type,
  body,
  caption,
  media_path,
  media_mime,
  media_size,
  media_duration_s,
  location,
  quoted_message_id,
  source_media_id
) on table public.messages to authenticated;
grant all on table public.messages to service_role;

grant select, insert, update, delete on table public.quick_replies
to authenticated;
grant all on table public.quick_replies to service_role;

grant select on table public.channels_public to authenticated;

revoke all on function public.can_see_conversation(uuid)
from public, anon, authenticated;
grant execute on function public.can_see_conversation(uuid)
to authenticated;

revoke all on function public.notify_channel_command()
from public, anon, authenticated;
revoke all on function public.guard_conversation_unread_count()
from public, anon, authenticated;
revoke all on function public.prepare_message_insert()
from public, anon, authenticated;
revoke all on function public.record_message_insert()
from public, anon, authenticated;
revoke all on function public.record_message_status_update()
from public, anon, authenticated;
revoke all on function public.notify_queued_message()
from public, anon, authenticated;

do $$
declare
  table_name text;
begin
  if exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
      and not puballtables
  )
  then
    foreach table_name in array array[
      'conversations',
      'messages',
      'channels',
      'channel_commands'
    ]
    loop
      if not exists (
        select 1
        from pg_catalog.pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = table_name
      )
      then
        execute pg_catalog.format(
          'alter publication supabase_realtime add table public.%I',
          table_name
        );
      end if;
    end loop;
  end if;
end;
$$;
