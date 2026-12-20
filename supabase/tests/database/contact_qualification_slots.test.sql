begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

create function pg_temp.contact_slot_sqlstate_is(p_sql text, p_expected text)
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

select has_column('public', 'contacts', 'in_goiania', 'in_goiania is stored');
select has_column(
  'public',
  'contacts',
  'purchase_type',
  'purchase_type is stored'
);
select has_column(
  'public',
  'contacts',
  'payment_interest',
  'payment_interest is stored'
);
select has_column(
  'public',
  'contacts',
  'color_interest',
  'color_interest is stored'
);
select has_column('public', 'contacts', 'usage', 'usage is stored');
select has_column(
  'public',
  'contacts',
  'daily_distance_km',
  'daily_distance_km is stored'
);

insert into public.contacts (
  id,
  in_goiania,
  purchase_type,
  payment_interest,
  color_interest,
  usage,
  daily_distance_km
)
values (
  '00000000-0000-0000-0000-000000014001',
  true,
  'own_use',
  array['pix', 'credit_card'],
  'Azul',
  'work',
  25
);

select is(
  (
    select payment_interest
    from public.contacts
    where id = '00000000-0000-0000-0000-000000014001'
  ),
  array['pix', 'credit_card']::text[],
  'valid payment interests are stored'
);

select set_config(
  'app.anonymizing_contact',
  '00000000-0000-0000-0000-000000014001',
  true
);
update public.contacts
set anonymized_at = pg_catalog.now()
where id = '00000000-0000-0000-0000-000000014001';
select set_config('app.anonymizing_contact', '', true);

select ok(
  pg_temp.contact_slot_sqlstate_is(
    $$update public.contacts set in_goiania = true
      where id = '00000000-0000-0000-0000-000000014001'$$,
    '23514'
  ),
  'anonymized contacts cannot change in_goiania'
);
select ok(
  pg_temp.contact_slot_sqlstate_is(
    $$update public.contacts set purchase_type = 'own_use'
      where id = '00000000-0000-0000-0000-000000014001'$$,
    '23514'
  ),
  'anonymized contacts cannot change purchase_type'
);
select ok(
  pg_temp.contact_slot_sqlstate_is(
    $$update public.contacts set payment_interest = array['pix']
      where id = '00000000-0000-0000-0000-000000014001'$$,
    '23514'
  ),
  'anonymized contacts cannot change payment_interest'
);
select ok(
  pg_temp.contact_slot_sqlstate_is(
    $$update public.contacts set color_interest = 'Azul'
      where id = '00000000-0000-0000-0000-000000014001'$$,
    '23514'
  ),
  'anonymized contacts cannot change color_interest'
);
select ok(
  pg_temp.contact_slot_sqlstate_is(
    $$update public.contacts set usage = 'work'
      where id = '00000000-0000-0000-0000-000000014001'$$,
    '23514'
  ),
  'anonymized contacts cannot change usage'
);
select ok(
  pg_temp.contact_slot_sqlstate_is(
    $$update public.contacts set daily_distance_km = 25
      where id = '00000000-0000-0000-0000-000000014001'$$,
    '23514'
  ),
  'anonymized contacts cannot change daily_distance_km'
);

insert into public.contacts (id)
values ('00000000-0000-0000-0000-000000014006');

select is(
  (
    select payment_interest
    from public.contacts
    where id = '00000000-0000-0000-0000-000000014006'
  ),
  '{}'::text[],
  'payment interests default to an empty array'
);

select ok(
  pg_temp.contact_slot_sqlstate_is(
    $$insert into public.contacts (id, purchase_type)
      values ('00000000-0000-0000-0000-000000014002', 'trade_in')$$,
    '23514'
  ),
  'unknown purchase types are rejected'
);

select ok(
  pg_temp.contact_slot_sqlstate_is(
    $$insert into public.contacts (id, payment_interest)
      values ('00000000-0000-0000-0000-000000014003', array['cash'])$$,
    '23514'
  ),
  'unknown payment interests are rejected'
);

select ok(
  pg_temp.contact_slot_sqlstate_is(
    $$insert into public.contacts (id, daily_distance_km)
      values ('00000000-0000-0000-0000-000000014004', 1001)$$,
    '23514'
  ),
  'daily distance above 1000 km is rejected'
);

select ok(
  pg_temp.contact_slot_sqlstate_is(
    $$insert into public.contacts (id, color_interest)
      values ('00000000-0000-0000-0000-000000014005', pg_catalog.repeat('x', 61))$$,
    '23514'
  ),
  'colors longer than 60 characters are rejected'
);

select finish();
rollback;
