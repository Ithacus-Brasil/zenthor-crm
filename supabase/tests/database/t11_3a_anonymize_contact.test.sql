begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

create function pg_temp.t11_3a_sqlstate_is(p_sql text, p_expected text)
returns boolean
language plpgsql
as $$
declare
  actual_state text;
begin
  execute p_sql;
  return false;
exception
  when others then
    get stacked diagnostics actual_state = returned_sqlstate;
    return actual_state = p_expected;
end;
$$;

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000013001',
    't11-3a-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"T11.3a Seller"}'
  ),
  (
    '00000000-0000-0000-0000-000000013002',
    't11-3a-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T11.3a Manager"}'
  ),
  (
    '00000000-0000-0000-0000-000000013003',
    't11-3a-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"T11.3a Admin"}'
  );

insert into public.products (id, brand, model, version, price, active)
values (
  '00000000-0000-0000-0000-000000013041',
  'T11.3a',
  'Privacy fixture',
  'Test',
  100,
  true
);

insert into public.product_variants (id, product_id, color, quantity)
values (
  '00000000-0000-0000-0000-000000013042',
  '00000000-0000-0000-0000-000000013041',
  'Fixture',
  4
);

insert into public.channels (id, label)
values ('00000000-0000-0000-0000-000000013011', 'T11.3a anonymisation fixture');

insert into public.contacts (
  id,
  name,
  phone_e164,
  wa_jid,
  city,
  stage_id,
  assignee_kind,
  assignee_user_id,
  source_type,
  model_interest_id,
  lost_comment,
  opt_out,
  notes,
  ad_referral,
  in_goiania,
  purchase_type,
  payment_interest,
  color_interest,
  usage,
  daily_distance_km
)
values (
  '00000000-0000-0000-0000-000000013021',
  'T11.3a Fresh Contact',
  '+15550130001',
  '15550130001@s.whatsapp.net',
  'Goiânia',
  (select id from public.pipeline_stages where system_kind = 'new_lead'),
  'user',
  '00000000-0000-0000-0000-000000013001',
  'nets',
  '00000000-0000-0000-0000-000000013041',
  'Comentário de perda privado',
  false,
  'Observação privada do contato',
  '{"utm_source":"private"}'::jsonb,
  true,
  'own_use',
  array['pix', 'credit_card'],
  'Azul',
  'work',
  25
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  wa_jid,
  stage_id
)
values (
  '00000000-0000-0000-0000-000000013022',
  'T11.3a Other Contact',
  '+15550130002',
  '15550130002@s.whatsapp.net',
  (select id from public.pipeline_stages where system_kind = 'new_lead')
);

insert into public.conversations (
  id,
  channel_id,
  contact_id,
  inbox,
  unread_count,
  last_message_at,
  last_message_preview,
  last_message_direction,
  ai_paused,
  ai_summary,
  ai_summary_at,
  created_at,
  updated_at
)
values
  (
    '00000000-0000-0000-0000-000000013031',
    '00000000-0000-0000-0000-000000013011',
    '00000000-0000-0000-0000-000000013021',
    'sales',
    2,
    '2026-12-16 12:00:00+00',
    'Private message preview',
    'in',
    false,
    'Private AI summary',
    '2026-12-16 12:00:00+00',
    '2026-12-15 12:00:00+00',
    '2026-12-16 12:00:00+00'
  ),
  (
    '00000000-0000-0000-0000-000000013032',
    '00000000-0000-0000-0000-000000013011',
    '00000000-0000-0000-0000-000000013022',
    'sales',
    0,
    null,
    null,
    null,
    false,
    null,
    null,
    pg_catalog.now(),
    pg_catalog.now()
  );

insert into public.messages (
  id,
  conversation_id,
  channel_id,
  direction,
  sender_kind,
  type,
  media_path,
  media_mime,
  media_status,
  body,
  status,
  wa_timestamp
)
values
  (
    '00000000-0000-0000-0000-000000013051',
    '00000000-0000-0000-0000-000000013031',
    '00000000-0000-0000-0000-000000013011',
    'in',
    'contact',
    'image',
    '00000000-0000-0000-0000-000000013031/one.jpg',
    'image/jpeg',
    'ready',
    'Minha mensagem privada',
    'received',
    '2026-12-15 10:00:00+00'
  ),
  (
    '00000000-0000-0000-0000-000000013052',
    '00000000-0000-0000-0000-000000013031',
    '00000000-0000-0000-0000-000000013011',
    'in',
    'contact',
    'image',
    '00000000-0000-0000-0000-000000013031/two.jpg',
    'image/jpeg',
    'ready',
    'Outra mensagem privada',
    'received',
    '2026-12-15 11:00:00+00'
  ),
  (
    '00000000-0000-0000-0000-000000013053',
    '00000000-0000-0000-0000-000000013031',
    '00000000-0000-0000-0000-000000013011',
    'in',
    'contact',
    'image',
    '00000000-0000-0000-0000-000000013031/one.jpg',
    'image/jpeg',
    'ready',
    'Mensagem repetindo uma mídia',
    'received',
    '2026-12-15 12:00:00+00'
  );

insert into public.messages (
  id,
  conversation_id,
  channel_id,
  direction,
  sender_kind,
  body,
  status,
  quoted_message_id
)
values (
  '00000000-0000-0000-0000-000000013054',
  '00000000-0000-0000-0000-000000013032',
  '00000000-0000-0000-0000-000000013011',
  'out',
  'user',
  'Resposta de outro contato',
  'sent',
  null
);

update public.messages
set quoted_message_id = '00000000-0000-0000-0000-000000013051'
where id = '00000000-0000-0000-0000-000000013054';

insert into public.jobs (
  id,
  type,
  payload,
  status,
  attempts,
  max_attempts,
  last_error,
  locked_at,
  locked_by
)
values
  (
    '00000000-0000-0000-0000-000000013131',
    'ai.reply',
    '{"conversationId":"00000000-0000-0000-0000-000000013031","messageId":"00000000-0000-0000-0000-000000013051"}'::jsonb,
    'pending',
    0,
    3,
    null,
    null,
    null
  ),
  (
    '00000000-0000-0000-0000-000000013132',
    'media.download',
    '{"messageId":"00000000-0000-0000-0000-000000013052","ref":{"provider":"fake","id":"image-1"},"mime":"image/jpeg"}'::jsonb,
    'failed',
    1,
    3,
    'previous failure',
    null,
    null
  ),
  (
    '00000000-0000-0000-0000-000000013133',
    'message.edit',
    '{"message_id":"00000000-0000-0000-0000-000000013053","body":"Edited private text"}'::jsonb,
    'pending',
    0,
    3,
    null,
    null,
    null
  ),
  (
    '00000000-0000-0000-0000-000000013134',
    'ai.reply',
    '{"conversationId":"00000000-0000-0000-0000-000000013031","messageId":"00000000-0000-0000-0000-000000013051"}'::jsonb,
    'running',
    1,
    3,
    null,
    pg_catalog.now(),
    't11_3a_test_worker'
  ),
  (
    '00000000-0000-0000-0000-000000013135',
    'media.download',
    '{"messageId":"00000000-0000-0000-0000-000000013052","ref":{"provider":"fake","id":"image-1"},"mime":"image/jpeg"}'::jsonb,
    'running',
    1,
    3,
    null,
    pg_catalog.now(),
    't11_3a_test_worker'
  ),
  (
    '00000000-0000-0000-0000-000000013136',
    'message.edit',
    '{"message_id":"00000000-0000-0000-0000-000000013053","body":"Edited private text"}'::jsonb,
    'running',
    1,
    3,
    null,
    pg_catalog.now(),
    't11_3a_test_worker'
  );

insert into public.ai_turns (
  id,
  conversation_id,
  mode,
  input,
  output,
  tool_calls,
  handoff,
  model,
  error
)
values (
  '00000000-0000-0000-0000-000000013061',
  '00000000-0000-0000-0000-000000013031',
  'live',
  '{"text":"T11.3a Fresh Contact, private input"}'::jsonb,
  '{"text":"private output"}'::jsonb,
  '[{"name":"private_tool"}]'::jsonb,
  '{"reason":"private handoff"}'::jsonb,
  'gpt-test',
  'private error'
);

insert into public.ai_usage_events (
  purpose,
  mode,
  model,
  price_version,
  conversation_id,
  ai_turn_id,
  cost_usd
)
values (
  'reply',
  'live',
  'gpt-test',
  't11_3a_test',
  '00000000-0000-0000-0000-000000013031',
  '00000000-0000-0000-0000-000000013061',
  0.007
);

insert into public.visits (
  id,
  contact_id,
  seller_id,
  starts_at,
  notes,
  cancel_reason
)
values (
  '00000000-0000-0000-0000-000000013071',
  '00000000-0000-0000-0000-000000013021',
  '00000000-0000-0000-0000-000000013001',
  pg_catalog.now() + interval '2 days',
  'Observação privada da visita',
  'Motivo privado anterior'
);

insert into public.cadence_runs (
  id,
  contact_id,
  anchor_at,
  total_steps
)
values (
  '00000000-0000-0000-0000-000000013081',
  '00000000-0000-0000-0000-000000013021',
  pg_catalog.now(),
  3
);

insert into public.tasks (
  id,
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  suggested_message,
  cadence_run_id
)
values (
  '00000000-0000-0000-0000-000000013091',
  'Ligar para T11.3a Fresh Contact',
  'whatsapp',
  '00000000-0000-0000-0000-000000013021',
  '00000000-0000-0000-0000-000000013001',
  pg_catalog.now() + interval '1 day',
  'Mensagem sugerida privada',
  '00000000-0000-0000-0000-000000013081'
);

insert into public.scheduled_messages (
  id,
  contact_id,
  conversation_id,
  visit_id,
  code,
  scheduled_for,
  message_id
)
values (
  '00000000-0000-0000-0000-000000013101',
  '00000000-0000-0000-0000-000000013021',
  '00000000-0000-0000-0000-000000013031',
  '00000000-0000-0000-0000-000000013071',
  'M5',
  pg_catalog.now() + interval '1 day',
  '00000000-0000-0000-0000-000000013051'
);

insert into public.sales (
  id,
  contact_id,
  product_id,
  variant_id,
  value,
  seller_id,
  payment_method,
  note
)
values (
  '00000000-0000-0000-0000-000000013111',
  '00000000-0000-0000-0000-000000013021',
  '00000000-0000-0000-0000-000000013041',
  '00000000-0000-0000-0000-000000013042',
  100,
  '00000000-0000-0000-0000-000000013001',
  'pix',
  'Nota de venda privada'
);

update public.contacts
set status = 'lead'
where id = '00000000-0000-0000-0000-000000013021';

insert into public.activities (contact_id, type, payload, actor_kind)
values
  (
    '00000000-0000-0000-0000-000000013021',
    'lost',
    '{"comment":"Comentário privado","reason_id":"fixture","reason_label":"Motivo privado","where":"Localização privada"}'::jsonb,
    'user'
  ),
  (
    '00000000-0000-0000-0000-000000013021',
    'note',
    '{"text":"Nota privada da atividade","notes":"Observação privada","message":"Mensagem privada"}'::jsonb,
    'user'
  ),
  (
    '00000000-0000-0000-0000-000000013021',
    'field_changed',
    '{"fields":{"name":{"from":"T11.3a Fresh Contact","to":null},"phone_e164":{"from":"+15550130001","to":null},"city":{"from":"Goiânia","to":null},"notes":{"from":"Observação privada","to":null},"lost_where":{"from":"Endereço privado","to":null},"status":{"from":"customer","to":"lead"}}}'::jsonb,
    'user'
  ),
  (
    '00000000-0000-0000-0000-000000013021',
    'visit_cancelled',
    '{"visit_id":"00000000-0000-0000-0000-000000013071","reason":"Cancelamento com endereço privado"}'::jsonb,
    'user'
  ),
  (
    '00000000-0000-0000-0000-000000013021',
    'won',
    '{"product_label":"Modelo de teste","variant_color":"Cor privada","delivery_notes":"Entrega em endereço privado"}'::jsonb,
    'user'
  ),
  (
    '00000000-0000-0000-0000-000000013021',
    'ai_handoff',
    '{"conversation_id":"00000000-0000-0000-0000-000000013031","reason":"Mensagem privada de handoff","seller_id":"00000000-0000-0000-0000-000000013001"}'::jsonb,
    'user'
  );

insert into public.notifications (
  id,
  user_id,
  type,
  title,
  body,
  link,
  contact_id
)
values (
  '00000000-0000-0000-0000-000000013121',
  '00000000-0000-0000-0000-000000013003',
  'task_due',
  'Ligar para T11.3a Fresh Contact',
  'Acompanhar T11.3a Fresh Contact.',
  '/contatos/00000000-0000-0000-0000-000000013021?conversa=00000000-0000-0000-0000-000000013031',
  '00000000-0000-0000-0000-000000013021'
),
(
  '00000000-0000-0000-0000-000000013122',
  '00000000-0000-0000-0000-000000013003',
  'handoff',
  'Handoff para +15550130001 / 15550130001',
  'Contato no telefone +15550130001 / 15550130001',
  '/conversas?c=00000000-0000-0000-0000-000000013031',
  '00000000-0000-0000-0000-000000013021'
);

select pg_catalog.set_config('app.preserve_updated_at', 'on', true);
update public.conversations
set unread_count = 4,
    last_message_at = '2026-12-16 12:00:00+00',
    last_message_preview = 'Private message preview',
    last_message_direction = 'in',
    ai_summary = 'Private AI summary',
    ai_summary_at = '2026-12-16 12:00:00+00',
    updated_at = '2026-12-16 12:00:00+00'
where id = '00000000-0000-0000-0000-000000013031';
select pg_catalog.set_config('app.preserve_updated_at', 'off', true);

select set_config(
  'test.t11_3a.contact_snapshot',
  (
    select pg_catalog.jsonb_build_object(
      'status', status,
      'stage_id', stage_id,
      'source_type', source_type,
      'model_interest_id', model_interest_id,
      'created_at', created_at,
      'updated_at', updated_at
    )::text
    from public.contacts
    where id = '00000000-0000-0000-0000-000000013021'
  ),
  true
);

select set_config(
  'test.t11_3a.conversation_snapshot',
  (
    select pg_catalog.jsonb_build_object(
      'inbox', inbox,
      'unread_count', unread_count,
      'last_message_at', last_message_at,
      'last_message_direction', last_message_direction,
      'ai_summary_at', ai_summary_at,
      'created_at', created_at,
      'updated_at', updated_at
    )::text
    from public.conversations
    where id = '00000000-0000-0000-0000-000000013031'
  ),
  true
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000013001","role":"authenticated"}',
  true
);
select ok(
  pg_temp.t11_3a_sqlstate_is(
    $$select public.anonymize_contact('00000000-0000-0000-0000-000000013021'::uuid)$$,
    '42501'
  ),
  'seller cannot anonymise contacts'
);
select ok(
  pg_temp.t11_3a_sqlstate_is(
    $$update public.contacts
      set anonymized_at = pg_catalog.now()
      where id = '00000000-0000-0000-0000-000000013021'$$,
    '23514'
  ),
  'seller cannot forge the anonymized timestamp'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000013002","role":"authenticated"}',
  true
);
select ok(
  pg_temp.t11_3a_sqlstate_is(
    $$select public.anonymize_contact('00000000-0000-0000-0000-000000013021'::uuid)$$,
    '42501'
  ),
  'manager cannot anonymise contacts'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000013003","role":"authenticated"}',
  true
);
select ok(
  pg_temp.t11_3a_sqlstate_is(
    $$select public.anonymize_contact('00000000-0000-0000-0000-000000013999'::uuid)$$,
    'P0002'
  ),
  'missing contacts raise P0002 for admins'
);

select set_config(
  'test.t11_3a.dashboard_leads',
  (
    public.dashboard_metrics(current_date - 1, current_date + 1)
      -> 'leads' ->> 'count'
  ),
  true
);

update public.contacts
set handoff_reason = 'cannot_answer',
    handoff_question = 'Qual é a cobertura?'
where id = '00000000-0000-0000-0000-000000013021';

select set_config(
  'test.t11_3a.result',
  public.anonymize_contact('00000000-0000-0000-0000-000000013021')::text,
  true
);
select is(
  current_setting('test.t11_3a.result')::jsonb ->> 'anonymized',
  'true',
  'first anonymisation reports success'
);
select ok(
  pg_temp.t11_3a_sqlstate_is(
    $$update public.contacts
      set name = 'T11.3a Tampered Name'
      where id = '00000000-0000-0000-0000-000000013021'$$,
    '23514'
  ),
  'anonymized contact identity cannot be edited'
);
select ok(
  pg_temp.t11_3a_sqlstate_is(
    $$update public.contacts
      set handoff_question = 'Qual é o preço?'
      where id = '00000000-0000-0000-0000-000000013021'$$,
    '23514'
  ),
  'anonymized handoff question cannot be restored'
);
select is(
  (current_setting('test.t11_3a.result')::jsonb ->> 'media_paths')::integer,
  2,
  'first anonymisation reports distinct media paths'
);

select ok(
  (
    select name is null
      and phone_e164 is null
      and wa_jid is null
      and city is null
      and notes is null
      and lost_comment is null
      and ad_referral is null
    from public.contacts
    where id = '00000000-0000-0000-0000-000000013021'
  ),
  'contact identifiers and free-text PII are cleared'
);
select ok(
  (
    select in_goiania is null
      and purchase_type is null
      and payment_interest = '{}'::text[]
      and color_interest is null
      and usage is null
      and daily_distance_km is null
      and handoff_question is null
    from public.contacts
    where id = '00000000-0000-0000-0000-000000013021'
  ),
  'qualification slots are cleared when a contact is anonymized'
);
select ok(
  (
    select opt_out
      and opt_out_at is not null
      and automations_paused
      and anonymized_at is not null
    from public.contacts
    where id = '00000000-0000-0000-0000-000000013021'
  ),
  'contact is opted out, paused, and timestamped'
);
reset role;
select ok(
  pg_temp.t11_3a_sqlstate_is(
    $$insert into public.visits (
        id, contact_id, seller_id, starts_at
      )
      values (
        '00000000-0000-0000-0000-000000013072',
        '00000000-0000-0000-0000-000000013021',
        '00000000-0000-0000-0000-000000013001',
        pg_catalog.now() + interval '3 days'
      )$$,
    '23514'
  ),
  'visits cannot be created for anonymized contacts'
);
select ok(
  pg_temp.t11_3a_sqlstate_is(
    $$insert into public.tasks (
        id, title, type, contact_id, assignee_id, due_at
      )
      values (
        '00000000-0000-0000-0000-000000013092',
        'Private new task',
        'whatsapp',
        '00000000-0000-0000-0000-000000013021',
        '00000000-0000-0000-0000-000000013001',
        pg_catalog.now() + interval '1 day'
      )$$,
    '23514'
  ),
  'tasks cannot be created for anonymized contacts'
);
select is(
  (
    select pg_catalog.jsonb_build_object(
      'status', status,
      'stage_id', stage_id,
      'source_type', source_type,
      'model_interest_id', model_interest_id,
      'created_at', created_at,
      'updated_at', updated_at
    )
    from public.contacts
    where id = '00000000-0000-0000-0000-000000013021'
  ),
  current_setting('test.t11_3a.contact_snapshot')::jsonb,
  'contact status, pipeline, source, product, and timestamps are retained'
);
select is(
  (
    select count(*)::integer
    from public.conversations
    where id = '00000000-0000-0000-0000-000000013031'
  ),
  1,
  'conversation row is retained'
);
select ok(
  (
    select last_message_preview is null and ai_summary is null
    from public.conversations
    where id = '00000000-0000-0000-0000-000000013031'
  ),
  'conversation preview and AI summary are cleared'
);
select is(
  (
    select pg_catalog.jsonb_build_object(
      'inbox', inbox,
      'unread_count', unread_count,
      'last_message_at', last_message_at,
      'last_message_direction', last_message_direction,
      'ai_summary_at', ai_summary_at,
      'created_at', created_at,
      'updated_at', updated_at
    )
    from public.conversations
    where id = '00000000-0000-0000-0000-000000013031'
  ),
  current_setting('test.t11_3a.conversation_snapshot')::jsonb,
  'conversation inbox, aggregates, and timestamps are retained'
);
select is(
  (
    select count(*)::integer
    from public.messages
    where conversation_id = '00000000-0000-0000-0000-000000013031'
  ),
  0,
  'contact conversation messages are deleted'
);
insert into public.messages (
  id,
  conversation_id,
  channel_id,
  direction,
  sender_kind,
  body,
  status,
  wa_timestamp
)
values (
  '00000000-0000-0000-0000-000000013055',
  '00000000-0000-0000-0000-000000013031',
  '00000000-0000-0000-0000-000000013011',
  'in',
  'contact',
  'Late private inbound message',
  'received',
  pg_catalog.now()
);
select is(
  (
    select count(*)::integer
    from public.messages
    where id = '00000000-0000-0000-0000-000000013055'
  ),
  0,
  'message inserts are skipped for anonymized conversations'
);
select is(
  (
    select quoted_message_id
    from public.messages
    where id = '00000000-0000-0000-0000-000000013054'
  ),
  null::uuid,
  'quote reference is cleared by its on-delete set-null foreign key'
);
select is(
  (
    select status::text
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000013101'
  ),
  'skipped',
  'pending confirmation is skipped'
);
select is(
  (
    select skip_reason
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000013101'
  ),
  'anonymized',
  'pending confirmation records anonymisation as its reason'
);
select is(
  (
    select message_id
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000013101'
  ),
  null::uuid,
  'scheduled message reference is cleared by its on-delete set-null foreign key'
);
select ok(
  (
    select input = '{}'::jsonb
      and output = '{}'::jsonb
      and tool_calls = '[]'::jsonb
      and handoff is null
      and error is null
    from public.ai_turns
    where id = '00000000-0000-0000-0000-000000013061'
  ),
  'AI turn content is neutralised while its row remains'
);
insert into public.ai_turns (
  id,
  conversation_id,
  mode,
  input,
  output,
  tool_calls,
  handoff,
  model,
  error
)
values (
  '00000000-0000-0000-0000-000000013062',
  '00000000-0000-0000-0000-000000013031',
  'live',
  '{"text":"Late private input"}'::jsonb,
  '{"text":"Late private output"}'::jsonb,
  '[{"name":"late private tool"}]'::jsonb,
  '{"reason":"Late private handoff"}'::jsonb,
  'gpt-test',
  'Late private error'
);
select ok(
  (
    select input = '{}'::jsonb
      and output = '{}'::jsonb
      and tool_calls = '[]'::jsonb
      and handoff is null
      and error is null
    from public.ai_turns
    where id = '00000000-0000-0000-0000-000000013062'
  ),
  'late AI turns are neutralised on insert'
);
select is(
  (
    select cost_usd
    from public.ai_usage_events
    where ai_turn_id = '00000000-0000-0000-0000-000000013061'
  ),
  0.007::numeric,
  'AI usage events remain unchanged'
);
select is(
  (
    select status::text
    from public.visits
    where id = '00000000-0000-0000-0000-000000013071'
  ),
  'cancelled',
  'future scheduled visit is cancelled'
);
select ok(
  (
    select notes is null and cancel_reason is null
    from public.visits
    where id = '00000000-0000-0000-0000-000000013071'
  ),
  'visit notes and cancellation reason are cleared'
);
select ok(
  (
    select status = 'cancelled'::public.task_status
      and title = 'Tarefa de contato anonimizado'
      and suggested_message is null
    from public.tasks
    where id = '00000000-0000-0000-0000-000000013091'
  ),
  'open task is closed, anonymised, and stripped of its suggestion'
);
select is(
  (
    select status::text || ':' || stop_reason
    from public.cadence_runs
    where id = '00000000-0000-0000-0000-000000013081'
  ),
  'stopped:anonymized',
  'active cadence is stopped with the anonymisation reason'
);
select ok(
  (
    select note is null and value = 100
    from public.sales
    where id = '00000000-0000-0000-0000-000000013111'
  ),
  'sale note is cleared while its amount remains'
);
select ok(
  not exists (
    select 1
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000013021'
      and type = 'lost'::public.activity_type
      and payload ? 'comment'
  ),
  'lost activity comment is removed'
);
select ok(
  not exists (
    select 1
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000013021'
      and type = 'task_created'::public.activity_type
      and payload ? 'title'
  ),
  'task-created activity title is removed'
);
select ok(
  not exists (
    select 1
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000013021'
      and payload ?| array[
        'comment',
        'title',
        'text',
        'reason',
        'reason_label',
        'where',
        'product_label',
        'variant_color',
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
        'summary'
      ]
  ),
  'free-text keys are removed from every activity type'
);
select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000013021'
      and type = 'field_changed'::public.activity_type
      and coalesce(payload -> 'fields' ?| array[
        'name',
        'phone_e164',
        'wa_jid',
        'city',
        'notes',
        'lost_comment',
        'lost_where',
        'ad_referral'
      ], false)
  ),
  0,
  'trigger-generated contact-change PII is removed from activities'
);
select ok(
  exists (
    select 1
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000013021'
      and type = 'field_changed'::public.activity_type
      and payload -> 'fields' ? 'status'
  ),
  'non-PII field-change metadata is retained'
);
select is(
  (
    select title
    from public.notifications
    where id = '00000000-0000-0000-0000-000000013121'
  ),
  'Ligar para Contato anonimizado',
  'linked notification title is anonymised'
);
select is(
  (
    select body
    from public.notifications
    where id = '00000000-0000-0000-0000-000000013121'
  ),
  'Contato anonimizado (LGPD).',
  'linked notification body is anonymised'
);
select is(
  (
    select title
    from public.notifications
    where id = '00000000-0000-0000-0000-000000013122'
  ),
  'Handoff para Contato anonimizado / Contato anonimizado',
  'handoff notification phone formats are anonymised'
);
select is(
  (
    select body
    from public.notifications
    where id = '00000000-0000-0000-0000-000000013122'
  ),
  'Contato anonimizado (LGPD).',
  'handoff notification body is replaced'
);
select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'contacts'
      and record_id = '00000000-0000-0000-0000-000000013021'
      and (
        coalesce(old ?| array[
          'name',
          'phone_e164',
          'wa_jid',
          'city',
          'notes',
          'lost_comment',
          'ad_referral'
        ], false)
        or coalesce(new ?| array[
          'name',
          'phone_e164',
          'wa_jid',
          'city',
          'notes',
          'lost_comment',
          'ad_referral'
        ], false)
      )
  ),
  0,
  'contact audit entries are redacted, including the anonymisation update'
);
select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'sales'
      and record_id = '00000000-0000-0000-0000-000000013111'
      and (
        coalesce(old ? 'note', false)
        or coalesce(new ? 'note', false)
      )
  ),
  0,
  'sales audit entries no longer contain notes'
);
select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'contacts'
      and record_id = '00000000-0000-0000-0000-000000013021'
      and action = 'anonymize'
  ),
  1,
  'one explicit anonymisation audit row is recorded'
);
select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'contacts'
      and record_id = '00000000-0000-0000-0000-000000013021'
      and action = 'anonymize'
      and old is null
      and new is null
  ),
  1,
  'explicit audit row has null old and new values'
);

reset role;
select is(
  (
    select count(*)::integer
    from public.jobs
    where idempotency_key = 'media.purge:00000000-0000-0000-0000-000000013021'
      and type = 'media.purge'
  ),
  1,
  'one media purge job is queued'
);
select is(
  (
    select payload
    from public.jobs
    where idempotency_key = 'media.purge:00000000-0000-0000-0000-000000013021'
  ),
  '{"bucket":"media","paths":["00000000-0000-0000-0000-000000013031/one.jpg","00000000-0000-0000-0000-000000013031/two.jpg"]}'::jsonb,
  'media purge job contains distinct media paths'
);
select is(
  (
    select count(*)::integer
    from public.jobs
    where id in (
      '00000000-0000-0000-0000-000000013131',
      '00000000-0000-0000-0000-000000013132',
      '00000000-0000-0000-0000-000000013133'
    )
  ),
  0,
  'pending and failed content jobs are deleted'
);
select is(
  (
    select count(*)::integer
    from public.jobs
    where id in (
      '00000000-0000-0000-0000-000000013134',
      '00000000-0000-0000-0000-000000013135',
      '00000000-0000-0000-0000-000000013136'
    )
      and status = 'failed'::public.job_status
      and last_error = 'anonymized'
      and payload = '{}'::jsonb
      and locked_at is null
      and locked_by is null
      and attempts = max_attempts
  ),
  3,
  'running content jobs fail and clear their payload and lock'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000013003","role":"authenticated"}',
  true
);
select is(
  public.anonymize_contact('00000000-0000-0000-0000-000000013021')
    ->> 'already',
  'true',
  'repeat anonymisation is idempotent'
);
select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'contacts'
      and record_id = '00000000-0000-0000-0000-000000013021'
      and action = 'anonymize'
  ),
  1,
  'repeat anonymisation does not add audit entries'
);
reset role;
select is(
  (
    select count(*)::integer
    from public.jobs
    where idempotency_key = 'media.purge:00000000-0000-0000-0000-000000013021'
  ),
  1,
  'repeat anonymisation does not enqueue another media purge'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000013003","role":"authenticated"}',
  true
);
select is(
  (
    public.dashboard_metrics(current_date - 1, current_date + 1)
      -> 'leads' ->> 'count'
  ),
  current_setting('test.t11_3a.dashboard_leads'),
  'dashboard lead count is unchanged'
);
select is(
  (
    select count(*)::integer
    from public.list_conversation_page_ids()
    where conversation_id = '00000000-0000-0000-0000-000000013031'
  ),
  0,
  'anonymised conversation is excluded from the inbox page query'
);
select is(
  (
    select count(*)::integer
    from public.list_contacts('{}'::jsonb) as contact
    where contact.id = '00000000-0000-0000-0000-000000013021'
  ),
  0,
  'opt-out excludes anonymised contact from saved lists'
);

reset role;
insert into public.contacts (
  id,
  name,
  phone_e164,
  wa_jid,
  stage_id
)
values (
  '00000000-0000-0000-0000-000000013024',
  'T11.3a Past Visit Contact',
  '+15550130004',
  '15550130004@s.whatsapp.net',
  (select id from public.pipeline_stages where system_kind = 'new_lead')
);
insert into public.visits (
  id,
  contact_id,
  seller_id,
  starts_at
)
values (
  '00000000-0000-0000-0000-000000013073',
  '00000000-0000-0000-0000-000000013024',
  '00000000-0000-0000-0000-000000013001',
  pg_catalog.now() - interval '2 days'
);
insert into public.scheduled_messages (
  id,
  contact_id,
  visit_id,
  code,
  scheduled_for
)
values (
  '00000000-0000-0000-0000-000000013102',
  '00000000-0000-0000-0000-000000013024',
  '00000000-0000-0000-0000-000000013073',
  'M5',
  pg_catalog.now() - interval '1 day'
);
select is(
  public.anonymize_contact(
    '00000000-0000-0000-0000-000000013024'::uuid
  ) ->> 'anonymized',
  'true',
  'contact with a past scheduled visit is anonymized'
);
select is(
  (
    select status::text
    from public.visits
    where id = '00000000-0000-0000-0000-000000013073'
  ),
  'cancelled',
  'past scheduled visit is cancelled during anonymization'
);
select is(
  (
    select status::text || ':' || skip_reason
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000013102'
  ),
  'skipped:anonymized',
  'past visit confirmation is skipped during anonymization'
);
set local role authenticated;
select throws_ok(
  $$
    select public.mark_visit_no_show(
      '00000000-0000-0000-0000-000000013073'
    )
  $$,
  '22023',
  'Visit is not scheduled',
  'no-show on an anonymized past visit uses the existing not-scheduled error'
);
reset role;
insert into public.contacts (id, name, phone_e164, wa_jid)
values (
  '00000000-0000-0000-0000-000000013023',
  'T11.3a No Media Contact',
  '+15550130003',
  '15550130003@s.whatsapp.net'
);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000013003","role":"authenticated"}',
  true
);
select is(
  (
    public.anonymize_contact('00000000-0000-0000-0000-000000013023')
      ->> 'media_paths'
  )::integer,
  0,
  'contact without media reports zero paths'
);
reset role;
select is(
  (
    select count(*)::integer
    from public.jobs
    where idempotency_key = 'media.purge:00000000-0000-0000-0000-000000013023'
  ),
  0,
  'contact without media does not enqueue a purge job'
);

select set_config(
  'request.jwt.claims',
  '{"role":"service_role"}',
  true
);

select ok(
  (
    select contact_id <> '00000000-0000-0000-0000-000000013021'
      and inserted
    from public.ingest_inbound_message(
      '00000000-0000-0000-0000-000000013011',
      pg_catalog.jsonb_build_object(
        'providerMessageId', 't11-3a-inbound-reattachment-check',
        'chatJid', '15550130001@s.whatsapp.net',
        'phoneE164', '+15550130001',
        'pushName', 'T11.3a Returned Lead',
        'type', 'text',
        'body', 'Inbound reattachment check',
        'fromMe', false,
        'timestamp', pg_catalog.now()
      ),
      false
    )
  ),
  'inbound from the cleared JID and phone creates a fresh contact'
);

select finish();
rollback;
