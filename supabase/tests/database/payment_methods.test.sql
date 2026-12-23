begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

create function pg_temp.sqlstate_is(p_sql text, p_expected text)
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

insert into public.roles (key, name_pt, is_system)
values ('payment_method_viewer', 'Leitura de pagamentos', false);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-00000000b001',
    'payment-method-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Payment Method Admin"}'
  ),
  (
    '00000000-0000-0000-0000-00000000b002',
    'payment-method-seller@example.test',
    '{"role":"payment_method_viewer"}',
    '{"full_name":"Payment Method Viewer"}'
  );

insert into public.products (id, brand, model, price)
values (
  '00000000-0000-0000-0000-00000000b010',
  'Zenthor',
  'Payment Method Test',
  1000
);

insert into public.product_variants (id, product_id, color, quantity)
values (
  '00000000-0000-0000-0000-00000000b011',
  '00000000-0000-0000-0000-00000000b010',
  'Preto',
  10
);

insert into public.contacts (id, name, stage_id, assignee_kind, assignee_user_id)
select
  contact_id,
  'Payment Method Contact',
  (select id from public.pipeline_stages where system_kind = 'new_lead'),
  'user',
  '00000000-0000-0000-0000-00000000b002'
from (
  values
    ('00000000-0000-0000-0000-00000000b020'::uuid),
    ('00000000-0000-0000-0000-00000000b021'::uuid),
    ('00000000-0000-0000-0000-00000000b022'::uuid),
    ('00000000-0000-0000-0000-00000000b023'::uuid)
) as contacts(contact_id);

select results_eq(
  $$
    select key, label, enabled, requires_down_payment, allows_installments, position
    from public.payment_methods
    where key in ('credit_card', 'pix', 'cash', 'down_payment_card')
    order by position
  $$,
  $$
    values
      ('credit_card'::text, 'Cartão de crédito'::text, true, false, true, 1),
      ('pix'::text, 'Pix'::text, true, false, false, 2),
      ('cash'::text, 'Dinheiro'::text, true, false, false, 3),
      ('down_payment_card'::text, 'Entrada + cartão'::text, true, true, true, 4)
  $$,
  'the four legacy methods are seeded with their labels and flags in order'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-00000000b002',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (select count(*)::integer from public.payment_methods),
  4,
  'active profiles can read all payment methods'
);
select ok(
  pg_temp.sqlstate_is(
    $$insert into public.payment_methods (key, label, position)
      values ('seller_added', 'Seller Added', 5)$$,
    '42501'
  ),
  'profiles without ai.configure cannot insert payment methods'
);
select lives_ok(
  $$update public.payment_methods set label = 'Não deve mudar' where key = 'pix'$$,
  'updates by profiles without ai.configure are filtered by row-level security'
);
select is(
  (select label from public.payment_methods where key = 'pix'),
  'Pix',
  'profile without ai.configure leaves payment methods unchanged'
);
select ok(
  pg_temp.sqlstate_is(
    $$delete from public.payment_methods where key = 'pix'$$,
    '42501'
  ),
  'profiles without ai.configure cannot delete payment methods'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-00000000b001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    insert into public.payment_methods (
      key, label, enabled, requires_down_payment, allows_installments, position
    )
    values ('custom_transfer', 'Transferência personalizada', true, false, false, 5)
  $$,
  'admins can insert a custom payment method'
);
select lives_ok(
  $$
    insert into public.payment_methods (
      key, label, enabled, requires_down_payment, allows_installments, position
    )
    values ('disabled_custom', 'Forma desativada', false, false, false, 6)
  $$,
  'admins can insert a disabled payment method'
);
select lives_ok(
  $$
    insert into public.payment_methods (
      key, label, enabled, requires_down_payment, allows_installments, position
    )
    values ('custom_entry', 'Entrada personalizada', true, true, true, 7)
  $$,
  'admins can insert a method that requires a down payment'
);
select lives_ok(
  $$
    update public.payment_methods
    set label = 'Transferência renomeável',
        requires_down_payment = true,
        allows_installments = true
    where key = 'custom_transfer'
  $$,
  'admins can update labels and method flags'
);
select results_eq(
  $$
    select label, enabled, requires_down_payment, allows_installments
    from public.payment_methods
    where key = 'custom_transfer'
  $$,
  $$
    values ('Transferência renomeável'::text, true, true, true)
  $$,
  'admin updates persist the editable label and flags'
);
select lives_ok(
  $$
    update public.payment_methods
    set requires_down_payment = false,
        allows_installments = false
    where key = 'custom_transfer'
  $$,
  'admins can change method flags back to false'
);

select lives_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-00000000b020',
      '00000000-0000-0000-0000-00000000b010',
      '00000000-0000-0000-0000-00000000b011',
      1000,
      'custom_transfer',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  'mark_won accepts a custom method without flags'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-00000000b021',
      '00000000-0000-0000-0000-00000000b010',
      '00000000-0000-0000-0000-00000000b011',
      1000,
      'custom_transfer',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date,
      null,
      2::smallint
    )
  $$,
  '22023',
  'Installments require card payment',
  'mark_won rejects installments for methods that do not allow them'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-00000000b021',
      '00000000-0000-0000-0000-00000000b010',
      '00000000-0000-0000-0000-00000000b011',
      1000,
      'disabled_custom',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  '22023',
  'Payment method is not available',
  'mark_won rejects disabled methods'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-00000000b022',
      '00000000-0000-0000-0000-00000000b010',
      '00000000-0000-0000-0000-00000000b011',
      1000,
      'custom_entry',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  '22023',
  'Down payment card requires a positive down payment',
  'mark_won requires an entry for custom methods with the flag'
);
select lives_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-00000000b022',
      '00000000-0000-0000-0000-00000000b010',
      '00000000-0000-0000-0000-00000000b011',
      1000,
      'custom_entry',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date,
      100,
      12::smallint
    )
  $$,
  'mark_won accepts custom entry and installment flags'
);
select lives_ok(
  $$
    update public.payment_methods
    set enabled = true
    where key = 'down_payment_card'
  $$,
  'admins can enable the legacy down-payment method'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-00000000b023',
      '00000000-0000-0000-0000-00000000b010',
      '00000000-0000-0000-0000-00000000b011',
      1000,
      'down_payment_card',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  '22023',
  'Down payment card requires a positive down payment',
  'the legacy down-payment method still requires an entry'
);
select lives_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-00000000b023',
      '00000000-0000-0000-0000-00000000b010',
      '00000000-0000-0000-0000-00000000b011',
      1000,
      'down_payment_card',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date,
      100,
      12::smallint
    )
  $$,
  'down_payment_card accepts a positive entry and installments'
);
select lives_ok(
  $$
    update public.payment_methods
    set label = 'Transferência desativada', enabled = false
    where key = 'custom_transfer'
  $$,
  'admins can rename and disable a payment method after a sale'
);
select is(
  (
    select payment_method
    from public.sales
    where contact_id = '00000000-0000-0000-0000-00000000b020'
  ),
  'custom_transfer',
  'historical sales retain their payment key after rename and disable'
);
select ok(
  pg_temp.sqlstate_is(
    $$delete from public.payment_methods where key = 'pix'$$,
    '42501'
  ),
  'admins cannot delete payment methods'
);

reset role;
select throws_ok(
  $$
    update public.payment_methods
    set key = 'changed_key'
    where key = 'custom_transfer'
  $$,
  '22023',
  'Payment method key is immutable',
  'payment method keys cannot be changed'
);

select * from finish();
rollback;
