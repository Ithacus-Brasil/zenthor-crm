alter table public.notifications
  add column available_at timestamptz;

update public.notifications
set available_at = created_at;

alter table public.notifications
  alter column available_at set default pg_catalog.now(),
  alter column available_at set not null;

create index notifications_user_available_at_idx
on public.notifications (user_id, available_at desc);

drop policy notifications_select_own on public.notifications;
create policy notifications_select_own
on public.notifications
for select
to authenticated
using (
  user_id = auth.uid()
  and available_at <= pg_catalog.now()
);

drop policy notifications_update_own on public.notifications;
create policy notifications_update_own
on public.notifications
for update
to authenticated
using (
  user_id = auth.uid()
  and available_at <= pg_catalog.now()
)
with check (
  user_id = auth.uid()
  and available_at <= pg_catalog.now()
);

alter table public.ai_settings
  drop column handoff_on_human_request,
  drop column handoff_on_discount_request,
  drop column handoff_on_price_question,
  drop column handoff_message,
  add column workshop_user_id uuid
    references public.profiles (id) on delete set null,
  add column handoff_alert_minutes integer not null default 10
    check (handoff_alert_minutes between 1 and 240);

create or replace function public.validate_ai_workshop_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
    and new.workshop_user_id is not distinct from old.workshop_user_id
  then
    return new;
  end if;

  if new.workshop_user_id is not null
    and not exists (
      select 1
      from public.profiles as profile
      where profile.id = new.workshop_user_id
        and profile.active
        and exists (
          select 1
          from public.role_permissions as permission
          where permission.role_key = profile.role_key
            and permission.permission_key = 'contacts.view_all'
        )
    )
  then
    raise exception using
      errcode = '23514',
      message = 'workshop_user_must_be_active_and_view_all';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_ai_workshop_user()
from public, anon, authenticated;

create trigger ai_settings_validate_workshop_user
before insert or update of workshop_user_id on public.ai_settings
for each row
execute function public.validate_ai_workshop_user();

alter table public.contacts
  add column handoff_reason text
    constraint contacts_handoff_reason_valid
    check (
      handoff_reason is null
      or handoff_reason in (
        'price_question',
        'human_request',
        'negotiation',
        'financing',
        'resale',
        'cannot_answer',
        'other_city',
        'qualified',
        'visit_scheduled',
        'other',
        'workshop'
      )
    ),
  add column handoff_question text
    constraint contacts_handoff_question_valid
    check (
      handoff_question is null
      or (
        handoff_reason = 'cannot_answer'
        and pg_catalog.char_length(handoff_question) <= 500
      )
    ),
  add column handoff_alert_at timestamptz;

create index contacts_handoff_alert_at_idx
on public.contacts (handoff_alert_at)
where handoff_alert_at is not null;

create or replace function public.clear_contact_slots_on_anonymize()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.anonymized_at is null and new.anonymized_at is not null then
    new.in_goiania := null;
    new.purchase_type := null;
    new.payment_interest := '{}';
    new.color_interest := null;
    new.usage := null;
    new.daily_distance_km := null;
    new.handoff_question := null;
  end if;

  if old.anonymized_at is not null and (
    new.in_goiania is distinct from old.in_goiania
    or new.purchase_type is distinct from old.purchase_type
    or new.payment_interest is distinct from old.payment_interest
    or new.color_interest is distinct from old.color_interest
    or new.usage is distinct from old.usage
    or new.daily_distance_km is distinct from old.daily_distance_km
    or new.handoff_question is distinct from old.handoff_question
  ) then
    raise exception using
      errcode = '23514',
      message = 'Anonymized contact identity cannot be changed';
  end if;

  return new;
end;
$$;

alter function public.anonymize_contact(uuid)
rename to anonymize_contact_before_handoff_question;

revoke all on function public.anonymize_contact_before_handoff_question(uuid)
from public, anon, authenticated;

create function public.anonymize_contact(p_contact_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.has_permission('contacts.anonymize') then
    raise exception using
      errcode = '42501',
      message = 'Anonymisation permission required';
  end if;

  update public.contacts
  set handoff_question = null
  where id = p_contact_id
    and anonymized_at is null
    and handoff_question is not null;

  result := public.anonymize_contact_before_handoff_question(p_contact_id);

  update public.audit_log
  set old = old - 'handoff_question',
      new = new - 'handoff_question'
  where table_name = 'contacts'
    and record_id = p_contact_id::text;

  return result;
end;
$$;

revoke all on function public.anonymize_contact(uuid)
from public, anon, authenticated;
grant execute on function public.anonymize_contact(uuid)
to authenticated;

drop function public.handoff_contact(uuid, text, boolean, uuid);

create function public.handoff_contact(
  p_conversation_id uuid,
  p_reason text,
  p_qualification_complete boolean,
  p_question text,
  p_notify_at timestamptz,
  p_alert_at timestamptz
)
returns table (
  seller_id uuid,
  seller_name text,
  already_handed_off boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_record public.conversations%rowtype;
  contact_record public.contacts%rowtype;
  contact_stage_phase public.pipeline_phase;
  sales_stage_id uuid;
  selected_seller_id uuid;
  selected_seller_name text;
  seller_full_name text;
  reason_label text;
  notification_body text;
  notification_title text;
  selected_workshop_user_id uuid;
begin
  perform pg_catalog.set_config('app.actor_kind', 'ai', true);

  if p_reason is null or p_reason not in (
    'price_question',
    'human_request',
    'negotiation',
    'financing',
    'resale',
    'cannot_answer',
    'other_city',
    'qualified',
    'visit_scheduled',
    'other',
    'workshop'
  ) then
    raise exception using
      errcode = '22023',
      message = 'invalid_reason';
  end if;

  if p_question is not null
    and (
      p_reason <> 'cannot_answer'
      or pg_catalog.char_length(p_question) > 500
    )
  then
    raise exception using
      errcode = '22023',
      message = 'invalid_question';
  end if;

  select conversation.*
  into conversation_record
  from public.conversations as conversation
  where conversation.id = p_conversation_id
  for update;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'conversation_not_found';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = conversation_record.contact_id
  for update;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'contact_not_found';
  end if;

  if contact_record.handoff_at is not null
    and (
      contact_record.assignee_kind = 'user'::public.assignee_kind
      or conversation_record.ai_paused
    )
  then
    select profile.full_name
    into seller_full_name
    from public.profiles as profile
    where profile.id = contact_record.assignee_user_id;

    selected_seller_name := coalesce(
      nullif(
        pg_catalog.split_part(
          pg_catalog.regexp_replace(
            pg_catalog.btrim(seller_full_name),
            '[[:space:]]+',
            ' ',
            'g'
          ),
          ' ',
          1
        ),
        ''
      ),
      'um vendedor'
    );

    return query
    select contact_record.assignee_user_id, selected_seller_name, true;
    return;
  end if;

  if p_reason = 'workshop' then
    select profile.id
    into selected_workshop_user_id
    from public.ai_settings as settings
    join public.profiles as profile
      on profile.id = settings.workshop_user_id
      and profile.active
    where settings.id = 1;

    update public.contacts as contact
    set handoff_reason = 'workshop',
        handoff_question = null,
        handoff_at = pg_catalog.now(),
        handoff_alert_at = null
    where contact.id = contact_record.id;

    update public.conversations as conversation
    set ai_paused = true,
        inbox = 'other'::public.inbox_kind
    where conversation.id = conversation_record.id;

    insert into public.messages (
      conversation_id,
      channel_id,
      direction,
      sender_kind,
      type,
      body,
      status
    )
    values (
      conversation_record.id,
      conversation_record.channel_id,
      'out'::public.message_direction,
      'system'::public.sender_kind,
      'text'::public.message_type,
      'A IA passou a conversa para a oficina.',
      'sent'::public.message_status
    );

    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id
    )
    values (
      contact_record.id,
      'ai_handoff'::public.activity_type,
      pg_catalog.jsonb_build_object(
        'conversation_id', conversation_record.id,
        'reason', 'workshop',
        'qualification_complete', p_qualification_complete,
        'workshop_user_id', selected_workshop_user_id
      ),
      'ai'::public.actor_kind,
      null
    );

    notification_title := 'Oficina: ' || coalesce(
      nullif(pg_catalog.btrim(contact_record.name), ''),
      contact_record.phone_e164,
      'contato'
    );

    if selected_workshop_user_id is not null then
      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link,
        contact_id,
        available_at
      )
      values (
        selected_workshop_user_id,
        'workshop'::public.notification_type,
        notification_title,
        'Atendimento de oficina solicitado.',
        '/conversas?c=' || conversation_record.id::text,
        contact_record.id,
        coalesce(p_notify_at, pg_catalog.now())
      );
    else
      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link,
        contact_id,
        available_at
      )
      select
        profile.id,
        'handoff_unassigned'::public.notification_type,
        'Lead da IA sem responsável pela oficina: ' || coalesce(
          nullif(pg_catalog.btrim(contact_record.name), ''),
          contact_record.phone_e164,
          'contato'
        ),
        'A oficina não tem responsável ativo configurado.',
        '/conversas?c=' || conversation_record.id::text,
        contact_record.id,
        coalesce(p_notify_at, pg_catalog.now())
      from public.profiles as profile
      where profile.active
        and exists (
          select 1
          from public.role_permissions as permission
          where permission.role_key = profile.role_key
            and permission.permission_key = 'contacts.reassign'
        );
    end if;

    return query
    select selected_workshop_user_id, null::text, false;
    return;
  end if;

  select visit.seller_id
  into selected_seller_id
  from public.visits as visit
  where visit.contact_id = contact_record.id
    and visit.status = 'scheduled'::public.visit_status
    and visit.created_by_kind = 'ai'::public.visit_created_by_kind
  limit 1;

  if selected_seller_id is null
    and contact_record.assignee_kind = 'user'::public.assignee_kind
    and exists (
      select 1
      from public.profiles as profile
      where profile.id = contact_record.assignee_user_id
        and profile.active
    )
  then
    selected_seller_id := contact_record.assignee_user_id;
  end if;

  if selected_seller_id is null then
    selected_seller_id := public.pick_round_robin_seller();
  end if;

  if selected_seller_id is not null then
    select profile.full_name
    into seller_full_name
    from public.profiles as profile
    where profile.id = selected_seller_id;

    selected_seller_name := coalesce(
      nullif(
        pg_catalog.split_part(
          pg_catalog.regexp_replace(
            pg_catalog.btrim(seller_full_name),
            '[[:space:]]+',
            ' ',
            'g'
          ),
          ' ',
          1
        ),
        ''
      ),
      'um vendedor'
    );
  else
    selected_seller_name := 'um vendedor';
  end if;

  select stage.phase
  into contact_stage_phase
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_record.stage_id is null
    or contact_stage_phase = 'presales'::public.pipeline_phase
  then
    select stage.id
    into sales_stage_id
    from public.pipeline_stages as stage
    where stage.phase = 'sales'::public.pipeline_phase
      and stage.active
      and stage.system_kind is distinct from 'won'::public.stage_system_kind
      and stage.system_kind is distinct from 'lost'::public.stage_system_kind
    order by stage.position, stage.id
    limit 1;

    if sales_stage_id is null then
      raise exception using
        errcode = '22023',
        message = 'sales_stage_missing';
    end if;
  end if;

  update public.contacts as contact
  set qualification_incomplete = not p_qualification_complete,
      handoff_at = pg_catalog.now(),
      handoff_reason = p_reason,
      handoff_question = case
        when p_reason = 'cannot_answer' then p_question
        else null
      end,
      handoff_alert_at = case
        when selected_seller_id is null then null
        else p_alert_at
      end,
      assignee_kind = case
        when selected_seller_id is null then 'none'::public.assignee_kind
        else 'user'::public.assignee_kind
      end,
      assignee_user_id = selected_seller_id,
      stage_id = coalesce(sales_stage_id, contact.stage_id)
  where contact.id = contact_record.id;

  update public.conversations as conversation
  set ai_paused = true
  where conversation.id = conversation_record.id;

  insert into public.messages (
    conversation_id,
    channel_id,
    direction,
    sender_kind,
    type,
    body,
    status
  )
  values (
    conversation_record.id,
    conversation_record.channel_id,
    'out'::public.message_direction,
    'system'::public.sender_kind,
    'text'::public.message_type,
    case
      when selected_seller_id is null
        then 'A IA passou a conversa. Nenhum vendedor no rodízio.'
      else 'A IA passou a conversa para ' || selected_seller_name || '.'
    end,
    'sent'::public.message_status
  );

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    contact_record.id,
    'ai_handoff'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'conversation_id', conversation_record.id,
      'reason', p_reason,
      'qualification_complete', p_qualification_complete,
      'seller_id', selected_seller_id
    ),
    'ai'::public.actor_kind,
    null
  );

  reason_label := case p_reason
    when 'qualified' then 'Qualificação completa'
    when 'human_request' then 'Pediu para falar com um vendedor'
    when 'visit_scheduled' then 'Visita agendada'
    when 'negotiation' then 'Quer negociar condições'
    when 'financing' then 'Insiste em financiamento'
    when 'resale' then 'Revenda, atacado ou aluguel'
    when 'cannot_answer' then 'A IA não soube responder'
    when 'price_question' then 'Perguntou o preço'
    when 'other_city' then 'Mora em outra cidade'
    else 'Outro motivo'
  end;
  notification_body := reason_label || case
    when p_qualification_complete then ''
    else ' · qualificação incompleta'
  end;

  if selected_seller_id is not null then
    notification_title := 'Novo lead da IA: ' || coalesce(
      nullif(pg_catalog.btrim(contact_record.name), ''),
      contact_record.phone_e164,
      'contato'
    );

    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      link,
      contact_id,
      available_at
    )
    values (
      selected_seller_id,
      'handoff'::public.notification_type,
      notification_title,
      notification_body,
      '/conversas?c=' || conversation_record.id::text,
      contact_record.id,
      coalesce(p_notify_at, pg_catalog.now())
    );
  else
    notification_title := 'Lead da IA sem vendedor: ' || coalesce(
      nullif(pg_catalog.btrim(contact_record.name), ''),
      contact_record.phone_e164,
      'contato'
    );

    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      link,
      contact_id,
      available_at
    )
    select
      profile.id,
      'handoff_unassigned'::public.notification_type,
      notification_title,
      notification_body,
      '/conversas?c=' || conversation_record.id::text,
      contact_record.id,
      coalesce(p_notify_at, pg_catalog.now())
    from public.profiles as profile
    where profile.active
      and exists (
        select 1
        from public.role_permissions as permission
        where permission.role_key = profile.role_key
          and permission.permission_key = 'contacts.reassign'
      );
  end if;

  return query
  select selected_seller_id, selected_seller_name, false;
end;
$$;

revoke all on function public.handoff_contact(
  uuid,
  text,
  boolean,
  text,
  timestamptz,
  timestamptz
)
from public, anon, authenticated;
grant execute on function public.handoff_contact(
  uuid,
  text,
  boolean,
  text,
  timestamptz,
  timestamptz
)
to service_role;

create or replace function public.clear_handoff_alert_on_user_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sender_kind = 'user'::public.sender_kind then
    update public.contacts as contact
    set handoff_alert_at = null
    from public.conversations as conversation
    where conversation.id = new.conversation_id
      and contact.id = conversation.contact_id
      and contact.handoff_alert_at is not null;
  end if;

  return new;
end;
$$;

revoke all on function public.clear_handoff_alert_on_user_message()
from public, anon, authenticated;

create trigger messages_clear_handoff_alert_on_user_message
after insert on public.messages
for each row
execute function public.clear_handoff_alert_on_user_message();

create or replace function public.process_handoff_alerts(p_now timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  conversation_id uuid;
  alert_minutes integer;
  processed_count integer := 0;
  notification_title text;
begin
  select settings.handoff_alert_minutes
  into alert_minutes
  from public.ai_settings as settings
  where settings.id = 1;

  for contact_record in
    select contact.*
    from public.contacts as contact
    where contact.handoff_alert_at <= p_now
    order by contact.handoff_alert_at, contact.id
    for update skip locked
  loop
    update public.contacts
    set handoff_alert_at = null
    where id = contact_record.id;

    processed_count := processed_count + 1;

    if contact_record.handoff_at is not null
      and not exists (
        select 1
        from public.conversations as conversation
        join public.messages as message
          on message.conversation_id = conversation.id
        where conversation.contact_id = contact_record.id
          and message.sender_kind = 'user'::public.sender_kind
          and message.created_at > contact_record.handoff_at
      )
    then
      select conversation.id
      into conversation_id
      from public.conversations as conversation
      where conversation.contact_id = contact_record.id
      order by conversation.last_message_at desc nulls last, conversation.id
      limit 1;

      notification_title := 'Sem resposta: ' || coalesce(
        nullif(pg_catalog.btrim(contact_record.name), ''),
        contact_record.phone_e164,
        'contato'
      );

      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link,
        contact_id,
        available_at
      )
      select
        recipient.user_id,
        'handoff_no_reply'::public.notification_type,
        notification_title,
        'Lead da IA sem resposta há ' || alert_minutes::text || ' min',
        case
          when conversation_id is null then null
          else '/conversas?c=' || conversation_id::text
        end,
        contact_record.id,
        p_now
      from (
        select contact_record.assignee_user_id as user_id
        where contact_record.assignee_user_id is not null
        union
        select profile.id
        from public.profiles as profile
        where profile.active
          and profile.role_key in ('manager', 'admin')
      ) as recipient
      join public.profiles as profile
        on profile.id = recipient.user_id
        and profile.active;
    end if;
  end loop;

  return processed_count;
end;
$$;

revoke all on function public.process_handoff_alerts(timestamptz)
from public, anon, authenticated;
grant execute on function public.process_handoff_alerts(timestamptz)
to service_role;
