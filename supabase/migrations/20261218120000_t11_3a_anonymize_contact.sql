alter table public.contacts
  add column if not exists anonymized_at timestamptz;

insert into public.permissions (key, description)
values ('contacts.anonymize', 'Anonymise contacts (LGPD)')
on conflict (key) do update
set description = excluded.description;

insert into public.role_permissions (role_key, permission_key)
values ('admin', 'contacts.anonymize')
on conflict do nothing;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if pg_catalog.current_setting('app.preserve_updated_at', true) = 'on' then
    return new;
  end if;

  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create or replace function public.guard_sale_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_catalog.current_setting('app.anonymizing_contact', true)
      = old.contact_id::text
    and new.note is null
    and (pg_catalog.to_jsonb(new) - 'note')
      = (pg_catalog.to_jsonb(old) - 'note')
  then
    return new;
  end if;

  if new.id is distinct from old.id
    or new.contact_id is distinct from old.contact_id
    or new.product_id is distinct from old.product_id
    or new.variant_id is distinct from old.variant_id
    or new.value is distinct from old.value
    or new.seller_id is distinct from old.seller_id
    or new.sold_at is distinct from old.sold_at
    or new.payment_method is distinct from old.payment_method
    or new.down_payment is distinct from old.down_payment
    or new.installments is distinct from old.installments
    or new.delivery_type is distinct from old.delivery_type
    or new.delivery_date is distinct from old.delivery_date
    or new.note is distinct from old.note
    or new.created_at is distinct from old.created_at
    or (
      old.reverted_at is not null
      and new.reverted_at is distinct from old.reverted_at
    )
  then
    raise exception using
      errcode = '23514',
      message = 'Sales are immutable except for reverting';
  end if;

  return new;
end;
$$;

create or replace function public.guard_contact_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_stage_kind public.stage_system_kind;
  new_stage_kind public.stage_system_kind;
begin
  if new.anonymized_at is distinct from old.anonymized_at
    and coalesce(
      pg_catalog.current_setting('app.anonymizing_contact', true),
      ''
    ) <> old.id::text
  then
    raise exception using
      errcode = '23514',
      message = 'Anonymized timestamp is managed by anonymize_contact';
  end if;

  if old.anonymized_at is not null
    and (
      new.name is distinct from old.name
      or new.phone_e164 is distinct from old.phone_e164
      or new.wa_jid is distinct from old.wa_jid
      or new.city is distinct from old.city
      or new.notes is distinct from old.notes
    )
  then
    raise exception using
      errcode = '23514',
      message = 'Anonymized contact identity cannot be changed';
  end if;

  if (
      new.assignee_user_id is distinct from old.assignee_user_id
      or new.assignee_kind is distinct from old.assignee_kind
    )
    and auth.uid() is not null
    and not public.has_permission('contacts.reassign')
    and not (
      old.assignee_user_id is null
      and new.assignee_kind = 'user'
      and new.assignee_user_id = auth.uid()
    )
  then
    raise exception using
      errcode = '42501',
      message = 'Reassigning contacts requires contacts.reassign';
  end if;

  if auth.uid() is not null
    and coalesce(pg_catalog.current_setting('app.pipeline_rpc', true), '') <> 'on'
  then
    if new.stage_id is distinct from old.stage_id then
      select stage.system_kind
      into old_stage_kind
      from public.pipeline_stages as stage
      where stage.id = old.stage_id;

      select stage.system_kind
      into new_stage_kind
      from public.pipeline_stages as stage
      where stage.id = new.stage_id;

      if new_stage_kind in ('won', 'lost')
        or old_stage_kind in ('won', 'lost')
      then
        raise exception using
          errcode = '42501',
          message = 'Terminal stages must be changed through pipeline RPCs';
      end if;
    end if;

    if new.lost_reason_id is distinct from old.lost_reason_id
      or new.lost_comment is distinct from old.lost_comment
      or new.lost_at is distinct from old.lost_at
      or new.lost_expected_price is distinct from old.lost_expected_price
      or new.lost_where is distinct from old.lost_where
      or new.lost_back_in_stock_alert is distinct from old.lost_back_in_stock_alert
      or new.recovery_date is distinct from old.recovery_date
      or (
        new.lost_variant_id is distinct from old.lost_variant_id
        and not (
          new.lost_variant_id is null
          and not exists (
            select 1
            from public.product_variants as variant
            where variant.id = old.lost_variant_id
          )
          and new.lost_reason_id is not distinct from old.lost_reason_id
          and new.lost_comment is not distinct from old.lost_comment
          and new.lost_at is not distinct from old.lost_at
          and new.lost_expected_price is not distinct from old.lost_expected_price
          and new.lost_where is not distinct from old.lost_where
          and new.lost_back_in_stock_alert is not distinct from old.lost_back_in_stock_alert
          and new.recovery_date is not distinct from old.recovery_date
        )
      )
    then
      raise exception using
        errcode = '42501',
        message = 'Lost fields must be changed through pipeline RPCs';
    end if;
  end if;

  if new.stage_id is distinct from old.stage_id then
    new.stage_entered_at := pg_catalog.now();
  end if;

  if not old.opt_out and new.opt_out then
    new.opt_out_at := pg_catalog.now();
  end if;

  return new;
end;
$$;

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

create or replace function public.anonymize_contact(p_contact_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  contact_name text;
  conversation_ids uuid[] := array[]::uuid[];
  message_ids uuid[] := array[]::uuid[];
  media_paths text[] := array[]::text[];
  sale_ids text[] := array[]::text[];
  v_anonymized_at timestamptz;
begin
  if not public.has_permission('contacts.anonymize') then
    raise exception using
      errcode = '42501',
      message = 'Anonymisation permission required';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = p_contact_id
  for update;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'Contact not found';
  end if;

  if contact_record.anonymized_at is not null then
    return pg_catalog.jsonb_build_object('already', true);
  end if;

  v_anonymized_at := pg_catalog.now();
  contact_name := contact_record.name;

  select coalesce(
    pg_catalog.array_agg(conversation.id),
    array[]::uuid[]
  )
  into conversation_ids
  from public.conversations as conversation
  where conversation.contact_id = p_contact_id;

  select coalesce(
    pg_catalog.array_agg(distinct message.media_path order by message.media_path),
    array[]::text[]
  )
  into media_paths
  from public.messages as message
  where message.conversation_id = any(conversation_ids)
    and message.media_path is not null;

  select coalesce(
    pg_catalog.array_agg(message.id),
    array[]::uuid[]
  )
  into message_ids
  from public.messages as message
  where message.conversation_id = any(conversation_ids);

  select coalesce(
    pg_catalog.array_agg(sale.id::text),
    array[]::text[]
  )
  into sale_ids
  from public.sales as sale
  where sale.contact_id = p_contact_id;

  delete from public.jobs as job
  where job.status in (
      'pending'::public.job_status,
      'failed'::public.job_status
    )
    and (
      (
        job.type = 'ai.reply'
        and exists (
          select 1
          from pg_catalog.unnest(conversation_ids) as conversation_id
          where job.payload ->> 'conversationId' = conversation_id::text
        )
      )
      or (
        job.type = 'media.download'
        and exists (
          select 1
          from pg_catalog.unnest(message_ids) as message_id
          where job.payload ->> 'messageId' = message_id::text
        )
      )
      or (
        job.type = 'message.edit'
        and exists (
          select 1
          from pg_catalog.unnest(message_ids) as message_id
          where job.payload ->> 'message_id' = message_id::text
        )
      )
    );

  update public.jobs as job
  set status = 'failed'::public.job_status,
      attempts = job.max_attempts,
      last_error = 'anonymized',
      payload = '{}'::jsonb,
      locked_at = null,
      locked_by = null,
      updated_at = pg_catalog.now()
  where job.status = 'running'::public.job_status
    and (
      (
        job.type = 'ai.reply'
        and exists (
          select 1
          from pg_catalog.unnest(conversation_ids) as conversation_id
          where job.payload ->> 'conversationId' = conversation_id::text
        )
      )
      or (
        job.type = 'media.download'
        and exists (
          select 1
          from pg_catalog.unnest(message_ids) as message_id
          where job.payload ->> 'messageId' = message_id::text
        )
      )
      or (
        job.type = 'message.edit'
        and exists (
          select 1
          from pg_catalog.unnest(message_ids) as message_id
          where job.payload ->> 'message_id' = message_id::text
        )
      )
    );

  delete from public.messages as message
  where message.conversation_id = any(conversation_ids);

  update public.ai_turns
  set input = '{}'::jsonb,
      output = '{}'::jsonb,
      tool_calls = '[]'::jsonb,
      handoff = null,
      error = null
  where conversation_id = any(conversation_ids);

  update public.visits
  set status = case
        when status = 'scheduled'::public.visit_status
          and starts_at > v_anonymized_at
          then 'cancelled'::public.visit_status
        else status
      end,
      notes = null,
      cancel_reason = null
  where contact_id = p_contact_id;

  update public.scheduled_messages
  set status = 'skipped'::public.scheduled_message_status,
      skip_reason = 'anonymized'
  where contact_id = p_contact_id
    and status = 'scheduled'::public.scheduled_message_status;

  update public.cadence_runs
  set status = 'stopped'::public.cadence_run_status,
      stop_reason = 'anonymized'
  where contact_id = p_contact_id
    and status = 'active'::public.cadence_run_status;

  update public.tasks
  set title = 'Tarefa de contato anonimizado',
      suggested_message = null,
      status = case
        when status = 'open'::public.task_status
          then 'cancelled'::public.task_status
        else status
      end
  where contact_id = p_contact_id;

  perform pg_catalog.set_config(
    'app.anonymizing_contact',
    p_contact_id::text,
    true
  );

  update public.sales
  set note = null
  where contact_id = p_contact_id
    and note is not null;

  perform pg_catalog.set_config('app.anonymizing_contact', '', true);

  perform pg_catalog.set_config('app.preserve_updated_at', 'on', true);
  perform pg_catalog.set_config('app.pipeline_rpc', 'on', true);
  perform pg_catalog.set_config(
    'app.anonymizing_contact',
    p_contact_id::text,
    true
  );

  update public.contacts
  set name = null,
      phone_e164 = null,
      wa_jid = null,
      city = null,
      notes = null,
      lost_comment = null,
      ad_referral = null,
      opt_out = true,
      opt_out_at = coalesce(opt_out_at, v_anonymized_at),
      automations_paused = true,
      anonymized_at = v_anonymized_at
  where id = p_contact_id;

  perform pg_catalog.set_config('app.anonymizing_contact', '', true);
  perform pg_catalog.set_config('app.pipeline_rpc', '', true);

  update public.conversations
  set last_message_preview = null,
      ai_summary = null
  where id = any(conversation_ids);

  perform pg_catalog.set_config('app.preserve_updated_at', 'off', true);

  update public.activities
  set payload = payload - array[
        'comment',
        'title',
        'text',
        'reason',
        'reason_label',
        'where',
        'product_label',
        'variant_color',
        'from_name',
        'to_name',
        'notes',
        'note',
        'location',
        'address',
        'delivery_address',
        'delivery_notes',
        'cancel_reason',
        'message',
        'body',
        'description',
        'summary',
        'name',
        'phone_e164',
        'wa_jid',
        'city',
        'lost_comment',
        'ad_referral'
      ]::text[]
  where contact_id = p_contact_id
    and payload <> '{}'::jsonb;

  update public.activities
  set payload = pg_catalog.jsonb_set(
    payload,
    '{fields}',
    coalesce(payload -> 'fields', '{}'::jsonb)
      - array[
          'name',
          'phone_e164',
          'wa_jid',
          'city',
          'notes',
          'lost_comment',
          'lost_where',
          'ad_referral'
        ]::text[],
    false
  )
  where contact_id = p_contact_id
    and type = 'field_changed'::public.activity_type
    and payload ? 'fields';

  update public.notifications as notification
  set title = pg_catalog.left(
        case
          when contact_record.phone_e164 is not null then
            pg_catalog.replace(
              pg_catalog.replace(
                case
                  when contact_name is not null and contact_name <> ''
                    then pg_catalog.replace(
                      notification.title,
                      contact_name,
                      'Contato anonimizado'
                    )
                  else notification.title
                end,
                contact_record.phone_e164,
                'Contato anonimizado'
              ),
              case
                when contact_record.phone_e164 like '+%'
                  then pg_catalog.substr(contact_record.phone_e164, 2)
                else contact_record.phone_e164
              end,
              'Contato anonimizado'
            )
          when contact_name is not null and contact_name <> ''
            then pg_catalog.replace(
              notification.title,
              contact_name,
              'Contato anonimizado'
            )
          else notification.title
        end,
        200
      ),
      body = 'Contato anonimizado (LGPD).'
  where notification.contact_id = p_contact_id
    or notification.link like '%' || p_contact_id::text || '%'
    or exists (
      select 1
      from pg_catalog.unnest(conversation_ids) as conversation_id
      where notification.link like '%' || conversation_id::text || '%'
    );

  update public.audit_log
  set old = old - array[
        'name',
        'phone_e164',
        'wa_jid',
        'city',
        'notes',
        'lost_comment',
        'ad_referral'
      ]::text[],
      new = new - array[
        'name',
        'phone_e164',
        'wa_jid',
        'city',
        'notes',
        'lost_comment',
        'ad_referral'
      ]::text[]
  where table_name = 'contacts'
    and record_id = p_contact_id::text;

  update public.audit_log
  set old = old - 'note',
      new = new - 'note'
  where table_name = 'sales'
    and record_id = any(sale_ids);

  insert into public.audit_log (
    table_name,
    record_id,
    action,
    old,
    new,
    actor_id
  )
  values (
    'contacts',
    p_contact_id::text,
    'anonymize',
    null,
    null,
    auth.uid()
  );

  if pg_catalog.cardinality(media_paths) > 0 then
    perform public.enqueue_job(
      'media.purge',
      pg_catalog.jsonb_build_object(
        'bucket', 'media',
        'paths', pg_catalog.to_jsonb(media_paths)
      ),
      pg_catalog.now(),
      'media.purge:' || p_contact_id::text
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'anonymized',
    true,
    'media_paths',
    pg_catalog.cardinality(media_paths)
  );
end;
$$;

create or replace function public.neutralize_anonymized_ai_turn_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where conversation.id = new.conversation_id
      and contact.anonymized_at is not null
  ) then
    new.input := '{}'::jsonb;
    new.output := '{}'::jsonb;
    new.tool_calls := '[]'::jsonb;
    new.handoff := null;
    new.error := null;
  end if;

  return new;
end;
$$;

revoke all on function public.neutralize_anonymized_ai_turn_insert()
from public, anon, authenticated;

create trigger ai_turns_neutralize_anonymized_contact_insert
before insert on public.ai_turns
for each row
execute function public.neutralize_anonymized_ai_turn_insert();

create or replace function public.skip_anonymized_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where conversation.id = new.conversation_id
      and contact.anonymized_at is not null
  ) then
    return null;
  end if;

  return new;
end;
$$;

revoke all on function public.skip_anonymized_message_insert()
from public, anon, authenticated;

create trigger messages_anonymized_contact_insert_guard
before insert on public.messages
for each row
execute function public.skip_anonymized_message_insert();

create or replace function public.reject_anonymized_contact_work()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.contact_id is not null and exists (
    select 1
    from public.contacts as contact
    where contact.id = new.contact_id
      and contact.anonymized_at is not null
  ) then
    raise exception using
      errcode = '23514',
      message = 'Anonymized contacts cannot receive new work';
  end if;

  return new;
end;
$$;

revoke all on function public.reject_anonymized_contact_work()
from public, anon, authenticated;

create trigger visits_reject_anonymized_contact
before insert or update of contact_id on public.visits
for each row
execute function public.reject_anonymized_contact_work();

create trigger tasks_reject_anonymized_contact
before insert or update of contact_id on public.tasks
for each row
execute function public.reject_anonymized_contact_work();

revoke all on function public.anonymize_contact(uuid)
from public, anon, authenticated;
grant execute on function public.anonymize_contact(uuid)
to authenticated;
