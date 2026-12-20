create or replace function public.start_conversation(
  p_contact_id uuid default null,
  p_phone text default null,
  p_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contact_id uuid;
  v_stage_id uuid;
  v_channel_id uuid;
  v_conversation_id uuid;
  v_anonymized_at timestamptz;
  v_phone text;
begin
  if public.current_role_key() is null then
    raise exception using
      errcode = '42501',
      message = 'not_authenticated';
  end if;

  if (p_contact_id is null) = (p_phone is null) then
    raise exception using
      errcode = '22023',
      message = 'contact_or_phone_required';
  end if;

  if p_phone is not null
    and p_phone !~ '^\+[1-9][0-9]{7,14}$'
  then
    raise exception using
      errcode = '22023',
      message = 'invalid_phone';
  end if;

  if p_contact_id is not null then
    v_contact_id := p_contact_id;
  else
    select contact.id
    into v_contact_id
    from public.contacts as contact
    where contact.phone_e164 = p_phone;

    if not found then
      select stage.id
      into v_stage_id
      from public.pipeline_stages as stage
      where stage.active
        and stage.system_kind = 'new_lead'::public.stage_system_kind;

      if not found then
        raise exception using
          errcode = 'P0001',
          message = 'new_lead_stage_missing';
      end if;

      insert into public.contacts (
        name,
        phone_e164,
        stage_id,
        assignee_kind,
        assignee_user_id
      )
      values (
        nullif(pg_catalog.btrim(p_name), ''),
        p_phone,
        v_stage_id,
        'user'::public.assignee_kind,
        auth.uid()
      )
      returning id into v_contact_id;
    end if;
  end if;

  if not coalesce(public.can_see_contact(v_contact_id), false) then
    raise exception using
      errcode = '42501',
      message = 'contact_not_visible';
  end if;

  select contact.anonymized_at, contact.phone_e164
  into v_anonymized_at, v_phone
  from public.contacts as contact
  where contact.id = v_contact_id;

  if not found then
    raise exception using
      errcode = '42501',
      message = 'contact_not_visible';
  end if;

  if v_anonymized_at is not null then
    raise exception using
      errcode = '22023',
      message = 'contact_anonymized';
  end if;

  if v_phone is null then
    raise exception using
      errcode = '22023',
      message = 'contact_without_phone';
  end if;

  select channel.id
  into v_channel_id
  from public.channels as channel
  order by channel.created_at, channel.id
  limit 1;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'no_channel';
  end if;

  insert into public.conversations (channel_id, contact_id, inbox)
  values (v_channel_id, v_contact_id, 'sales'::public.inbox_kind)
  on conflict on constraint conversations_channel_id_contact_id_key
  do nothing;

  select conversation.id
  into v_conversation_id
  from public.conversations as conversation
  where conversation.channel_id = v_channel_id
    and conversation.contact_id = v_contact_id;

  return v_conversation_id;
end;
$$;

revoke all on function public.start_conversation(uuid, text, text)
from public, anon, authenticated;
grant execute on function public.start_conversation(uuid, text, text)
to authenticated;
