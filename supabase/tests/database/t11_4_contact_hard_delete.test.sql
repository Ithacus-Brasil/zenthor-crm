begin;

select no_plan();

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000009001',
    'hard-delete-admin@example.test',
    '{"role":"admin"}',
    '{}'
  ),
  (
    '00000000-0000-0000-0000-000000009002',
    'hard-delete-seller@example.test',
    '{"role":"seller"}',
    '{}'
  ),
  (
    '00000000-0000-0000-0000-000000009003',
    'hard-delete-manager@example.test',
    '{"role":"manager"}',
    '{}'
  );

insert into public.contacts (id)
values
  ('00000000-0000-0000-0000-000000009101'),
  ('00000000-0000-0000-0000-000000009102'),
  ('00000000-0000-0000-0000-000000009103');

select set_config('app.demo_seed', 'on', true);
insert into public.contacts (id, is_demo)
values ('00000000-0000-0000-0000-000000009104', true);
select set_config('app.demo_seed', 'off', true);

insert into public.conversations (id, channel_id, contact_id)
values (
  '00000000-0000-0000-0000-000000009201',
  (select id from public.channels order by created_at limit 1),
  '00000000-0000-0000-0000-000000009101'
);

insert into public.messages (
  id,
  conversation_id,
  channel_id,
  direction,
  sender_kind,
  type,
  body
)
values (
  '00000000-0000-0000-0000-000000009301',
  '00000000-0000-0000-0000-000000009201',
  (select id from public.channels order by created_at limit 1),
  'in',
  'contact',
  'text',
  'Fixture message'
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
  media_status
)
values (
  '00000000-0000-0000-0000-000000009302',
  '00000000-0000-0000-0000-000000009201',
  (select id from public.channels order by created_at limit 1),
  'in',
  'contact',
  'image',
  'hard-delete/contact-media.jpg',
  'image/jpeg',
  'ready'
);

insert into public.jobs (type, payload, status)
values (
  'message.edit',
  '{"message_id":"00000000-0000-0000-0000-000000009301","body":"Edited fixture message"}',
  'done'
);

insert into public.tasks (id, title, type, contact_id, assignee_id, due_at)
values (
  '00000000-0000-0000-0000-000000009401',
  'Hard delete fixture task',
  'call',
  '00000000-0000-0000-0000-000000009101',
  '00000000-0000-0000-0000-000000009001',
  pg_catalog.now()
);

insert into public.visits (id, contact_id, seller_id, starts_at)
values (
  '00000000-0000-0000-0000-000000009501',
  '00000000-0000-0000-0000-000000009101',
  '00000000-0000-0000-0000-000000009001',
  pg_catalog.now() + interval '1 day'
);

insert into public.scheduled_messages (
  id,
  contact_id,
  conversation_id,
  code,
  scheduled_for
)
values (
  '00000000-0000-0000-0000-000000009601',
  '00000000-0000-0000-0000-000000009101',
  '00000000-0000-0000-0000-000000009201',
  'M5',
  pg_catalog.now() + interval '1 hour'
);

insert into public.cadence_runs (id, contact_id, anchor_at, total_steps)
values (
  '00000000-0000-0000-0000-000000009701',
  '00000000-0000-0000-0000-000000009101',
  pg_catalog.now(),
  3
);

insert into public.notifications (
  id,
  user_id,
  type,
  title,
  contact_id
)
values (
  '00000000-0000-0000-0000-000000009801',
  '00000000-0000-0000-0000-000000009001',
  'handoff',
  'Hard delete fixture',
  '00000000-0000-0000-0000-000000009101'
);

insert into public.tags (id, name)
values ('00000000-0000-0000-0000-000000009901', 'Hard delete fixture');

insert into public.contact_tags (contact_id, tag_id)
values (
  '00000000-0000-0000-0000-000000009101',
  '00000000-0000-0000-0000-000000009901'
);

insert into public.activities (contact_id, type, payload, actor_kind)
values (
  '00000000-0000-0000-0000-000000009101',
  'note',
  '{"text":"Fixture activity"}',
  'system'
);

insert into public.ai_turns (
  id,
  conversation_id,
  mode,
  input,
  output,
  model
)
values (
  '00000000-0000-0000-0000-000000009951',
  '00000000-0000-0000-0000-000000009201',
  'live',
  '{"body":"Fixture private turn"}',
  '{"body":"Fixture response"}',
  'fixture-model'
);

insert into public.ai_usage_events (
  purpose,
  mode,
  model,
  price_version,
  conversation_id,
  ai_turn_id
)
values (
  'reply',
  'live',
  'fixture-model',
  'hard-delete-fixture',
  '00000000-0000-0000-0000-000000009201',
  '00000000-0000-0000-0000-000000009951'
);

insert into public.products (id, brand, model, price)
values (
  '00000000-0000-0000-0000-000000009961',
  'Fixture',
  'Hard delete model',
  100
);

insert into public.product_variants (id, product_id, color, quantity)
values (
  '00000000-0000-0000-0000-000000009962',
  '00000000-0000-0000-0000-000000009961',
  'Fixture color',
  4
);

insert into public.sales (
  id,
  contact_id,
  product_id,
  variant_id,
  value,
  payment_method,
  seller_id
)
values (
  '00000000-0000-0000-0000-000000009963',
  '00000000-0000-0000-0000-000000009101',
  '00000000-0000-0000-0000-000000009961',
  '00000000-0000-0000-0000-000000009962',
  100,
  'pix',
  '00000000-0000-0000-0000-000000009001'
);

insert into public.sales (
  id,
  contact_id,
  product_id,
  variant_id,
  value,
  payment_method,
  seller_id,
  is_demo
)
values (
  '00000000-0000-0000-0000-000000009964',
  '00000000-0000-0000-0000-000000009104',
  '00000000-0000-0000-0000-000000009961',
  '00000000-0000-0000-0000-000000009962',
  100,
  'pix',
  '00000000-0000-0000-0000-000000009001',
  true
);

insert into public.audit_log (table_name, record_id, action, old, new)
values
  (
    'contacts',
    '00000000-0000-0000-0000-000000009101',
    'update',
    '{"note":"fixture"}',
    null
  ),
  (
    'sales',
    '00000000-0000-0000-0000-000000009963',
    'update',
    '{"note":"fixture"}',
    null
  );

select is(
  (
    select pg_catalog.array_agg(constraint_row.conname::text order by constraint_row.conname)
    from pg_catalog.pg_constraint as constraint_row
    where constraint_row.contype = 'f'
      and constraint_row.confrelid = 'public.contacts'::regclass
  ),
  array[
    'activities_contact_id_fkey',
    'cadence_runs_contact_id_fkey',
    'contact_tags_contact_id_fkey',
    'conversations_contact_id_fkey',
    'notifications_contact_id_fkey',
    'sales_contact_id_fkey',
    'scheduled_messages_contact_id_fkey',
    'tasks_contact_id_fkey',
    'visits_contact_id_fkey'
  ]::text[],
  'the contact foreign keys remain reviewed'
);

select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.delete_contact(uuid)',
    'EXECUTE'
  ),
  'anon cannot execute delete_contact'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000009002","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$ select public.delete_contact('00000000-0000-0000-0000-000000009102') $$,
  '42501',
  'Permanent contact deletion permission required',
  'seller cannot delete a contact'
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000009003","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$ select public.delete_contact('00000000-0000-0000-0000-000000009103') $$,
  '42501',
  'Permanent contact deletion permission required',
  'manager cannot delete a contact'
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000009001","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$ select public.delete_contact('00000000-0000-0000-0000-000000009199') $$,
  'P0002',
  'Contact not found',
  'an unknown contact id raises not found'
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"role":"anon"}',
  true
);
set local role anon;
select throws_ok(
  $$ select public.delete_contact('00000000-0000-0000-0000-000000009101') $$,
  '42501',
  'permission denied for function delete_contact',
  'anon cannot call delete_contact'
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000009001","role":"authenticated"}',
  true
);
set local role authenticated;
select is(
  public.delete_contact('00000000-0000-0000-0000-000000009101'),
  '{"deleted":true,"media":1}'::jsonb,
  'admin deletes the contact and queues its media purge'
);
reset role;

select is(
  (
    select count(*)::integer
    from public.contacts
    where id = '00000000-0000-0000-0000-000000009101'
  ),
  0,
  'contact is deleted'
);
select is(
  (
    select count(*)::integer
    from public.conversations
    where id = '00000000-0000-0000-0000-000000009201'
  ),
  0,
  'conversation is deleted'
);
select is(
  (
    select count(*)::integer
    from public.messages
    where conversation_id = '00000000-0000-0000-0000-000000009201'
  ),
  0,
  'messages including media are deleted'
);
select is(
  (
    select count(*)::integer
    from public.tasks
    where id = '00000000-0000-0000-0000-000000009401'
  ),
  0,
  'tasks are deleted'
);
select is(
  (
    select count(*)::integer
    from public.visits
    where id = '00000000-0000-0000-0000-000000009501'
  ),
  0,
  'visits are deleted'
);
select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000009601'
  ),
  0,
  'scheduled messages are deleted'
);
select is(
  (
    select count(*)::integer
    from public.cadence_runs
    where id = '00000000-0000-0000-0000-000000009701'
  ),
  0,
  'cadence runs are deleted'
);
select is(
  (
    select count(*)::integer
    from public.notifications
    where id = '00000000-0000-0000-0000-000000009801'
  ),
  0,
  'notifications are deleted'
);
select is(
  (
    select count(*)::integer
    from public.contact_tags
    where contact_id = '00000000-0000-0000-0000-000000009101'
  ),
  0,
  'contact tags are deleted'
);
select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000009101'
  ),
  0,
  'activities are deleted'
);
select is(
  (
    select count(*)::integer
    from public.sales
    where id = '00000000-0000-0000-0000-000000009963'
  ),
  0,
  'sales are deleted'
);
select is(
  (
    select quantity
    from public.product_variants
    where id = '00000000-0000-0000-0000-000000009962'
  ),
  4,
  'stock is restored'
);
select is(
  (
    select count(*)::integer
    from public.stock_movements
    where variant_id = '00000000-0000-0000-0000-000000009962'
      and reason = 'sale_reverted'::public.stock_movement_reason
      and sale_id is null
  ),
  1,
  'sale reversal movement remains with a null sale id'
);
select is(
  (
    select count(*)::integer
    from public.jobs
    where type = 'media.purge'
      and idempotency_key = 'media.purge:00000000-0000-0000-0000-000000009101'
      and payload = '{"bucket":"media","paths":["hard-delete/contact-media.jpg"]}'::jsonb
      and status = 'pending'::public.job_status
  ),
  1,
  'media purge job contains the collected path'
);
select is(
  (
    select count(*)::integer
    from public.jobs
    where type = 'message.edit'
      and payload ->> 'message_id' = '00000000-0000-0000-0000-000000009301'
  ),
  0,
  'completed message.edit jobs for deleted messages are removed'
);
select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'contacts'
      and record_id = '00000000-0000-0000-0000-000000009101'
      and action = 'delete'
      and actor_id = '00000000-0000-0000-0000-000000009001'
      and old is null
      and new is null
  ),
  1,
  'only the minimal contact deletion audit row remains'
);
select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'sales'
      and record_id = '00000000-0000-0000-0000-000000009963'
  ),
  0,
  'sales audit rows are deleted'
);
select is(
  (
    select count(*)::integer
    from public.ai_turns
    where id = '00000000-0000-0000-0000-000000009951'
  ),
  0,
  'AI turn content is deleted'
);
select is(
  (
    select count(*)::integer
    from public.ai_usage_events
    where price_version = 'hard-delete-fixture'
      and conversation_id is null
      and ai_turn_id is null
  ),
  1,
  'AI usage costs remain without conversation or turn links'
);

create temporary table demo_sale_stock_before (quantity integer);
insert into pg_temp.demo_sale_stock_before
select quantity
from public.product_variants
where id = '00000000-0000-0000-0000-000000009962';

set local role authenticated;
select is(
  public.delete_contact('00000000-0000-0000-0000-000000009104'),
  '{"deleted":true,"media":0}'::jsonb,
  'admin deletes a demo contact with a demo sale'
);
reset role;

select is(
  (
    select quantity
    from public.product_variants
    where id = '00000000-0000-0000-0000-000000009962'
  ),
  (select quantity from pg_temp.demo_sale_stock_before),
  'deleting a demo sale does not restore stock'
);
select is(
  (
    select count(*)::integer
    from public.sales
    where id = '00000000-0000-0000-0000-000000009964'
  ),
  0,
  'the demo sale is deleted'
);

select * from finish();
rollback;
