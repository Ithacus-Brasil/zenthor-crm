grant usage on schema private to authenticated;

create function private.conversation_ids_matching_message_body(
  p_pattern text,
  p_inbox public.inbox_kind
)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct message.conversation_id
  from public.messages as message
  join public.conversations as conversation
    on conversation.id = message.conversation_id
  where conversation.inbox = p_inbox
    and message.body ilike p_pattern escape E'\\'
$$;

revoke all on function private.conversation_ids_matching_message_body(
  text,
  public.inbox_kind
)
from public, anon, authenticated;
grant execute on function private.conversation_ids_matching_message_body(
  text,
  public.inbox_kind
)
to authenticated;

create or replace function public.list_conversation_page_ids(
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
    and contact.anonymized_at is null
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
        and (
          (
            pg_catalog.char_length(pg_catalog.btrim(p_query)) >= 3
            and conversation.id in (
              select private.conversation_ids_matching_message_body(
                search_value.text_pattern,
                p_inbox
              )
            )
          )
          or (
            pg_catalog.char_length(pg_catalog.btrim(p_query)) < 3
            and exists (
              select 1
              from public.messages as message
              where message.conversation_id = conversation.id
                and message.body ilike search_value.text_pattern escape E'\\'
            )
          )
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
