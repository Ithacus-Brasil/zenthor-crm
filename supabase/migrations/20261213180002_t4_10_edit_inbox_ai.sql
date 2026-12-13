drop trigger if exists messages_record_insert on public.messages;

create trigger messages_record_insert
after insert on public.messages
for each row
when (new.sender_kind <> 'system')
execute function public.record_message_insert();

create or replace function public.edit_outbound_message(
  p_message_id uuid,
  p_body text
)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_message public.messages;
  normalized_body text := pg_catalog.regexp_replace(
    coalesce(p_body, ''),
    '^\s+|\s+$',
    '',
    'g'
  );
begin
  select message.*
  into target_message
  from public.messages as message
  where message.id = p_message_id
  for update;

  if not found
    or not public.can_see_conversation(target_message.conversation_id)
  then
    raise exception using
      errcode = '42501',
      message = 'Conversation is not visible';
  end if;

  if target_message.sender_user_id is distinct from auth.uid() then
    raise exception using
      errcode = '42501',
      message = 'Only the message author can edit this message';
  end if;

  if target_message.direction <> 'out'
    or target_message.sender_kind <> 'user'
    or target_message.type <> 'text'
    or target_message.status not in ('sent', 'delivered', 'read')
    or target_message.provider_message_id is null
  then
    raise exception using
      errcode = '22023',
      message = 'Message is not editable';
  end if;

  if target_message.created_at < pg_catalog.now() - interval '15 minutes' then
    raise exception using
      errcode = '22023',
      message = 'Message edit window has expired';
  end if;

  if normalized_body is null
    or normalized_body = ''
    or pg_catalog.char_length(normalized_body) > 4096
  then
    raise exception using
      errcode = '22023',
      message = 'Edited body must contain 1 to 4096 characters';
  end if;

  if target_message.body is not distinct from normalized_body then
    raise exception using
      errcode = '22023',
      message = 'Edited body must differ from the current body';
  end if;

  update public.messages as message
  set
    edited_body_history = message.edited_body_history
      || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'body', target_message.body,
          'caption', target_message.caption,
          'new_body', normalized_body,
          'source', 'crm',
          'edited_at', pg_catalog.now()
        )
      ),
    body = normalized_body,
    edited_at = pg_catalog.now(),
    error = case
      when message.error = 'edit_failed' then null
      else message.error
    end
  where message.id = p_message_id
  returning message.* into target_message;

  perform public.enqueue_job(
    'message.edit',
    pg_catalog.jsonb_build_object(
      'message_id', p_message_id,
      'body', normalized_body
    ),
    pg_catalog.now(),
    'message.edit:' || p_message_id::text || ':'
      || extract(epoch from pg_catalog.now())::text
  );

  return target_message;
end;
$$;

revoke all on function public.edit_outbound_message(uuid, text)
from public, anon, authenticated;
grant execute on function public.edit_outbound_message(uuid, text)
to authenticated;

create or replace function public.set_conversation_ai_paused(
  p_conversation_id uuid,
  p_paused boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_contact_id uuid;
  target_ai_paused boolean;
  actor_name text;
  actor_first_name text;
begin
  select conversation.contact_id, conversation.ai_paused
  into target_contact_id, target_ai_paused
  from public.conversations as conversation
  where conversation.id = p_conversation_id
  for update;

  if not found
    or not public.can_see_conversation(p_conversation_id)
  then
    raise exception using
      errcode = '42501',
      message = 'Conversation is not visible';
  end if;

  if target_ai_paused = p_paused then
    return;
  end if;

  select profile.full_name
  into actor_name
  from public.profiles as profile
  where profile.id = auth.uid();

  actor_first_name := coalesce(
    nullif(
      pg_catalog.split_part(
        pg_catalog.regexp_replace(
          pg_catalog.btrim(actor_name),
          '\s+',
          ' ',
          'g'
        ),
        ' ',
        1
      ),
      ''
    ),
    'Alguém'
  );

  update public.conversations as conversation
  set ai_paused = p_paused
  where conversation.id = p_conversation_id;

  insert into public.messages (
    conversation_id,
    direction,
    sender_kind,
    sender_user_id,
    type,
    body,
    status
  )
  values (
    p_conversation_id,
    'out',
    'system',
    auth.uid(),
    'text',
    case
      when p_paused then actor_first_name || ' pausou a IA.'
      else actor_first_name || ' devolveu a conversa à IA.'
    end,
    'sent'
  );

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    target_contact_id,
    case
      when p_paused then 'ai_paused'::public.activity_type
      else 'ai_resumed'::public.activity_type
    end,
    pg_catalog.jsonb_build_object('conversation_id', p_conversation_id),
    'user',
    auth.uid()
  );
end;
$$;

revoke all on function public.set_conversation_ai_paused(uuid, boolean)
from public, anon, authenticated;
grant execute on function public.set_conversation_ai_paused(uuid, boolean)
to authenticated;

create or replace function public.record_conversation_takeover()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_contact_id uuid;
  target_ai_paused boolean;
  actor_name text;
  actor_first_name text;
  notice_body text;
  event_actor_kind public.actor_kind;
  event_actor_id uuid;
  event_payload jsonb;
begin
  if new.direction <> 'out'
    or new.sender_kind <> 'user'
    or new.imported
  then
    return new;
  end if;

  select conversation.contact_id, conversation.ai_paused
  into target_contact_id, target_ai_paused
  from public.conversations as conversation
  where conversation.id = new.conversation_id
  for update;

  if not found or target_ai_paused then
    return new;
  end if;

  if new.sender_user_id is null then
    notice_body := 'Conversa assumida pelo celular da loja. A IA ficou pausada.';
    event_actor_kind := 'system';
    event_actor_id := null;
    event_payload := pg_catalog.jsonb_build_object(
      'conversation_id',
      new.conversation_id,
      'source',
      'phone'
    );
  else
    select profile.full_name
    into actor_name
    from public.profiles as profile
    where profile.id = new.sender_user_id;

    actor_first_name := coalesce(
      nullif(
        pg_catalog.split_part(
          pg_catalog.regexp_replace(
            pg_catalog.btrim(actor_name),
            '\s+',
            ' ',
            'g'
          ),
          ' ',
          1
        ),
        ''
      ),
      'Alguém'
    );
    notice_body := actor_first_name || ' assumiu a conversa. A IA ficou pausada.';
    event_actor_kind := 'user';
    event_actor_id := new.sender_user_id;
    event_payload := pg_catalog.jsonb_build_object(
      'conversation_id',
      new.conversation_id
    );
  end if;

  update public.conversations as conversation
  set ai_paused = true
  where conversation.id = new.conversation_id
    and not conversation.ai_paused;

  if not found then
    return new;
  end if;

  insert into public.messages (
    conversation_id,
    direction,
    sender_kind,
    sender_user_id,
    type,
    body,
    status
  )
  values (
    new.conversation_id,
    'out',
    'system',
    new.sender_user_id,
    'text',
    notice_body,
    'sent'
  );

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    target_contact_id,
    'ai_paused',
    event_payload,
    event_actor_kind,
    event_actor_id
  );

  return new;
end;
$$;

revoke all on function public.record_conversation_takeover()
from public, anon, authenticated;

create trigger messages_record_conversation_takeover
after insert on public.messages
for each row
when (
  new.direction = 'out'
  and new.sender_kind = 'user'
  and not new.imported
)
execute function public.record_conversation_takeover();

create or replace function public.set_conversation_inbox(
  p_conversation_id uuid,
  p_inbox public.inbox_kind
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_contact_id uuid;
  previous_inbox public.inbox_kind;
begin
  select conversation.contact_id, conversation.inbox
  into target_contact_id, previous_inbox
  from public.conversations as conversation
  where conversation.id = p_conversation_id
  for update;

  if not found
    or not public.can_see_conversation(p_conversation_id)
  then
    raise exception using
      errcode = '42501',
      message = 'Conversation is not visible';
  end if;

  if previous_inbox = p_inbox then
    return;
  end if;

  update public.conversations as conversation
  set inbox = p_inbox
  where conversation.id = p_conversation_id;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    target_contact_id,
    'inbox_changed',
    pg_catalog.jsonb_build_object(
      'conversation_id',
      p_conversation_id,
      'from',
      previous_inbox,
      'to',
      p_inbox
    ),
    'user',
    auth.uid()
  );
end;
$$;

revoke all on function public.set_conversation_inbox(uuid, public.inbox_kind)
from public, anon, authenticated;
grant execute on function public.set_conversation_inbox(uuid, public.inbox_kind)
to authenticated;

revoke update (inbox, ai_paused) on public.conversations from authenticated;

drop function public.list_conversation_page_ids(
  text,
  text,
  text,
  uuid,
  boolean,
  text,
  uuid,
  public.source_type,
  timestamptz,
  uuid,
  integer
);

create function public.list_conversation_page_ids(
  p_query text default null,
  p_phone_digits text default null,
  p_focus text default 'all',
  p_stage_id uuid default null,
  p_stage_none boolean default false,
  p_assignee_mode text default 'all',
  p_assignee_id uuid default null,
  p_source_type public.source_type default null,
  p_cursor_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 41,
  p_inbox public.inbox_kind default 'sales'
)
returns table (conversation_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  with search_value as (
    select
      '%' || pg_catalog.replace(
        pg_catalog.replace(
          pg_catalog.replace(
            coalesce(p_query, ''),
            E'\\',
            E'\\\\'
          ),
          '%',
          E'\\%'
        ),
        '_',
        E'\\_'
      ) || '%' as text_pattern
  )
  select conversation.id
  from public.conversations as conversation
  join public.contacts as contact
    on contact.id = conversation.contact_id
  cross join search_value
  where conversation.inbox = p_inbox
    and (
      (
        coalesce(p_query, '') = ''
        and p_phone_digits is null
      )
      or (
        coalesce(p_query, '') <> ''
        and contact.name ilike search_value.text_pattern escape E'\\'
      )
      or (
        p_phone_digits is not null
        and contact.phone_e164 ilike '%' || p_phone_digits || '%'
      )
      or (
        coalesce(p_query, '') <> ''
        and exists (
          select 1
          from public.messages as message
          where message.conversation_id = conversation.id
            and message.body ilike search_value.text_pattern escape E'\\'
        )
      )
    )
    and (
      p_focus = 'all'
      or (p_focus = 'unread' and conversation.unread_count > 0)
      or (p_focus = 'mine' and contact.assignee_user_id = auth.uid())
      or (
        p_focus = 'ai'
        and p_inbox = 'sales'
        and contact.assignee_kind = 'ai'
        and not conversation.ai_paused
      )
    )
    and (
      (not p_stage_none and p_stage_id is null)
      or (p_stage_none and contact.stage_id is null)
      or (p_stage_id is not null and contact.stage_id = p_stage_id)
    )
    and (
      p_assignee_mode = 'all'
      or (
        p_assignee_mode = 'mine'
        and contact.assignee_user_id = auth.uid()
      )
      or (
        p_assignee_mode = 'none'
        and contact.assignee_kind = 'none'
      )
      or (
        p_assignee_mode = 'ai'
        and contact.assignee_kind = 'ai'
      )
      or (
        p_assignee_mode = 'specific'
        and contact.assignee_user_id = p_assignee_id
      )
    )
    and (
      p_source_type is null
      or contact.source_type = p_source_type
    )
    and (
      p_cursor_id is null
      or (
        p_cursor_at is not null
        and (
          conversation.last_message_at is null
          or conversation.last_message_at < p_cursor_at
          or (
            conversation.last_message_at = p_cursor_at
            and conversation.id > p_cursor_id
          )
        )
      )
      or (
        p_cursor_at is null
        and conversation.last_message_at is null
        and conversation.id > p_cursor_id
      )
    )
  order by conversation.last_message_at desc nulls last, conversation.id
  limit greatest(1, least(coalesce(p_limit, 41), 101));
$$;

revoke all on function public.list_conversation_page_ids(
  text,
  text,
  text,
  uuid,
  boolean,
  text,
  uuid,
  public.source_type,
  timestamptz,
  uuid,
  integer,
  public.inbox_kind
)
from public, anon, authenticated;
grant execute on function public.list_conversation_page_ids(
  text,
  text,
  text,
  uuid,
  boolean,
  text,
  uuid,
  public.source_type,
  timestamptz,
  uuid,
  integer,
  public.inbox_kind
)
to authenticated;
