begin;

select plan(64);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000000701',
    'contacts-seller-a@example.test',
    '{"role":"seller"}',
    '{"full_name":"Contacts Seller A"}'
  ),
  (
    '00000000-0000-0000-0000-000000000702',
    'contacts-seller-b@example.test',
    '{"role":"seller"}',
    '{"full_name":"Contacts Seller B"}'
  ),
  (
    '00000000-0000-0000-0000-000000000703',
    'contacts-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Contacts Manager"}'
  ),
  (
    '00000000-0000-0000-0000-000000000704',
    'contacts-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Contacts Admin"}'
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000703',
    'role',
    'authenticated'
  )::text,
  true
);

insert into public.contacts (
  id,
  name,
  stage_id,
  assignee_kind,
  assignee_user_id,
  source_type,
  source_detail_id
)
values
  (
    '00000000-0000-0000-0000-000000000710',
    'Own Contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000701',
    'nets',
    (
      select id
      from public.source_details
      where source_type = 'nets' and label = 'Meta Ads'
    )
  ),
  (
    '00000000-0000-0000-0000-000000000711',
    'Other Contact',
    null,
    'user',
    '00000000-0000-0000-0000-000000000702',
    null,
    null
  ),
  (
    '00000000-0000-0000-0000-000000000712',
    'AI Contact',
    null,
    'ai',
    null,
    null,
    null
  ),
  (
    '00000000-0000-0000-0000-000000000713',
    'Unassigned Contact',
    null,
    'none',
    null,
    null,
    null
  ),
  (
    '00000000-0000-0000-0000-000000000716',
    'Sale Contact',
    null,
    'user',
    '00000000-0000-0000-0000-000000000701',
    null,
    null
  );

insert into public.products (id, brand, model, price)
values (
  '00000000-0000-0000-0000-000000000720',
  'Zenthor',
  'ZTX',
  12990
);

insert into public.product_variants (
  id,
  product_id,
  color,
  quantity
)
values
  (
    '00000000-0000-0000-0000-000000000721',
    '00000000-0000-0000-0000-000000000720',
    'Branco',
    2
  ),
  (
    '00000000-0000-0000-0000-000000000722',
    '00000000-0000-0000-0000-000000000720',
    'Cinza',
    0
  );

insert into public.tags (id, name)
values ('00000000-0000-0000-0000-000000000723', 'Contacts Test');

insert into public.contact_tags (contact_id, tag_id)
values
  (
    '00000000-0000-0000-0000-000000000710',
    '00000000-0000-0000-0000-000000000723'
  ),
  (
    '00000000-0000-0000-0000-000000000711',
    '00000000-0000-0000-0000-000000000723'
  ),
  (
    '00000000-0000-0000-0000-000000000712',
    '00000000-0000-0000-0000-000000000723'
  ),
  (
    '00000000-0000-0000-0000-000000000713',
    '00000000-0000-0000-0000-000000000723'
  );

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select throws_ok(
  $$
    insert into public.sales (
      id,
      contact_id,
      product_id,
      variant_id,
      value,
      payment_method,
      reverted_at
    )
    values (
      '00000000-0000-0000-0000-000000000726',
      '00000000-0000-0000-0000-000000000716',
      '00000000-0000-0000-0000-000000000720',
      '00000000-0000-0000-0000-000000000721',
      12990,
      'pix',
      pg_catalog.now()
    )
  $$,
  '23514',
  'Sales must be inserted unreverted',
  'service role cannot insert an already-reverted sale'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000703',
    'role',
    'authenticated'
  )::text,
  true
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000701',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (select count(*)::integer from public.contacts),
  4,
  'seller sees own and unassigned contacts including AI-held leads'
);
select is(
  (
    select count(*)::integer
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000711'
  ),
  0,
  'seller cannot see another seller contact'
);
select is(
  (
    select count(*)::integer
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000712'
  ),
  1,
  'AI-held contacts are visible as unassigned'
);
select results_eq(
  $$
    select payload
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000710'
      and type = 'created'
  $$,
  $$
    values (
      pg_catalog.jsonb_build_object(
        'source_type',
        'nets',
        'source_detail_id',
        (
          select id
          from public.source_details
          where source_type = 'nets' and label = 'Meta Ads'
        )
      )
    )
  $$,
  'contact creation records its source details'
);

select lives_ok(
  $$
    insert into public.contacts (id, name)
    values ('00000000-0000-0000-0000-000000000714', 'Seller Contact')
  $$,
  'seller can create a contact'
);
select results_eq(
  $$
    select assignee_kind::text, assignee_user_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000714'
  $$,
  $$
    values (
      'user'::text,
      '00000000-0000-0000-0000-000000000701'::uuid
    )
  $$,
  'seller-created contact is assigned to the seller'
);
select throws_ok(
  $$
    insert into public.contacts (name, assignee_kind, assignee_user_id)
    values (
      'Forbidden Assignment',
      'user',
      '00000000-0000-0000-0000-000000000702'
    )
  $$,
  '42501',
  'Reassigning contacts requires contacts.reassign',
  'seller cannot assign a new contact to another user'
);
select lives_ok(
  $$
    update public.contacts
    set assignee_kind = 'user',
        assignee_user_id = '00000000-0000-0000-0000-000000000701'
    where id = '00000000-0000-0000-0000-000000000712'
  $$,
  'seller can claim an unassigned AI contact'
);
select is(
  (
    select assignee_user_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000712'
  ),
  '00000000-0000-0000-0000-000000000701'::uuid,
  'claimed contact is assigned to the seller'
);
select throws_ok(
  $$
    update public.contacts
    set assignee_kind = 'user',
        assignee_user_id = '00000000-0000-0000-0000-000000000702'
    where id = '00000000-0000-0000-0000-000000000710'
  $$,
  '42501',
  'Reassigning contacts requires contacts.reassign',
  'seller cannot reassign their contact'
);
select throws_ok(
  $$
    update public.contacts
    set assignee_kind = 'none',
        assignee_user_id = null
    where id = '00000000-0000-0000-0000-000000000710'
  $$,
  '42501',
  'Reassigning contacts requires contacts.reassign',
  'seller cannot unassign their contact'
);

select lives_ok(
  $$
    update public.contacts
    set stage_entered_at = pg_catalog.now() - interval '1 day'
    where id = '00000000-0000-0000-0000-000000000710'
  $$,
  'seller can update the stage entry timestamp fixture'
);
select lives_ok(
  $$
    update public.contacts
    set stage_id = (
      select id from public.pipeline_stages where system_kind = 'ai_handling'
    )
    where id = '00000000-0000-0000-0000-000000000710'
  $$,
  'seller can change the stage of their contact'
);
select results_eq(
  $$
    select payload
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000710'
      and type = 'stage_changed'
  $$,
  $$
    values (
      pg_catalog.jsonb_build_object(
        'from_stage_id',
        (select id from public.pipeline_stages where system_kind = 'new_lead'),
        'to_stage_id',
        (select id from public.pipeline_stages where system_kind = 'ai_handling'),
        'from_name',
        'Novo lead',
        'to_name',
        'IA atendendo'
      )
    )
  $$,
  'stage activity includes ids and names'
);
select is(
  (
    select stage_entered_at
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000710'
  ),
  pg_catalog.now(),
  'stage change refreshes stage_entered_at'
);
select lives_ok(
  $$
    update public.contacts
    set name = 'Own Contact Updated',
        city = 'Goiânia'
    where id = '00000000-0000-0000-0000-000000000710'
  $$,
  'seller can update contact name and city'
);
select results_eq(
  $$
    select payload -> 'fields'
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000710'
      and type = 'field_changed'
  $$,
  $$
    values (
      pg_catalog.jsonb_build_object(
        'name',
        pg_catalog.jsonb_build_object(
          'from',
          'Own Contact',
          'to',
          'Own Contact Updated'
        ),
        'city',
        pg_catalog.jsonb_build_object('from', null, 'to', 'Goiânia')
      )
    )
  $$,
  'one field-changed activity contains both changed fields'
);
select lives_ok(
  $$
    update public.contacts
    set opt_out = true
    where id = '00000000-0000-0000-0000-000000000710'
  $$,
  'seller can opt a contact out'
);
select ok(
  (
    select opt_out_at is not null
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000710'
  ),
  'opt-out sets opt_out_at'
);
select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000710'
      and type = 'opt_out'
  ),
  1,
  'opt-out creates an activity'
);

select lives_ok(
  $$
    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id
    )
    values (
      '00000000-0000-0000-0000-000000000710',
      'note',
      '{"text":"Seller note"}',
      'user',
      auth.uid()
    )
  $$,
  'seller can add a note activity'
);
select throws_ok(
  $$
    insert into public.activities (
      contact_id,
      type,
      actor_kind,
      actor_id
    )
    values (
      '00000000-0000-0000-0000-000000000710',
      'won',
      'user',
      auth.uid()
    )
  $$,
  '42501',
  'new row violates row-level security policy for table "activities"',
  'seller cannot insert a won activity'
);
select throws_ok(
  $$
    update public.activities
    set payload = '{}'::jsonb
    where contact_id = '00000000-0000-0000-0000-000000000710'
      and type = 'note'
  $$,
  '42501',
  'permission denied for table activities',
  'seller cannot update activities'
);
select throws_ok(
  $$
    delete from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000710'
      and type = 'note'
  $$,
  '42501',
  'permission denied for table activities',
  'seller cannot delete activities'
);

select results_eq(
  $$
    select contact_id
    from public.contact_tags
    order by contact_id
  $$,
  $$
    values
      ('00000000-0000-0000-0000-000000000710'::uuid),
      ('00000000-0000-0000-0000-000000000712'::uuid),
      ('00000000-0000-0000-0000-000000000713'::uuid)
  $$,
  'contact tag rows follow contact visibility'
);
select lives_ok(
  $$
    insert into public.contact_tags (contact_id, tag_id)
    values (
      '00000000-0000-0000-0000-000000000714',
      '00000000-0000-0000-0000-000000000723'
    )
  $$,
  'seller can tag a visible contact'
);
select throws_ok(
  $$
    insert into public.contact_tags (contact_id, tag_id)
    values (
      '00000000-0000-0000-0000-000000000711',
      '00000000-0000-0000-0000-000000000723'
    )
  $$,
  '42501',
  'new row violates row-level security policy for table "contact_tags"',
  'seller cannot tag another seller contact'
);
select lives_ok(
  $$
    delete from public.contacts
    where id = '00000000-0000-0000-0000-000000000710'
  $$,
  'seller delete is filtered by RLS'
);
select is(
  (
    select count(*)::integer
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000710'
  ),
  1,
  'seller cannot delete a contact'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000703',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    insert into public.contacts (source_detail_id)
    values (
      (
        select id
        from public.source_details
        where source_type = 'nets' and label = 'Meta Ads'
      )
    )
  $$,
  '23514',
  'new row for relation "contacts" violates check constraint "contacts_source_detail_requires_type"',
  'source detail cannot omit its source type'
);
select throws_ok(
  $$
    insert into public.contacts (source_type, source_detail_id)
    values (
      'seeds',
      (
        select id
        from public.source_details
        where source_type = 'nets' and label = 'Meta Ads'
      )
    )
  $$,
  '23503',
  'insert or update on table "contacts" violates foreign key constraint "contacts_source_detail_type_fkey"',
  'source detail must match its source type'
);
select throws_ok(
  $$
    insert into public.contacts (phone_e164)
    values ('123')
  $$,
  '23514',
  'new row for relation "contacts" violates check constraint "contacts_phone_e164_valid"',
  'contact phone must be valid E.164'
);
select lives_ok(
  $$
    update public.contacts
    set assignee_kind = 'user',
        assignee_user_id = '00000000-0000-0000-0000-000000000702'
    where id = '00000000-0000-0000-0000-000000000710'
  $$,
  'manager can reassign a contact'
);
select results_eq(
  $$
    select payload, actor_id
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000710'
      and type = 'assigned'
      and payload ->> 'to_user_id' = '00000000-0000-0000-0000-000000000702'
    order by id desc
    limit 1
  $$,
  $$
    values (
      pg_catalog.jsonb_build_object(
        'from_kind',
        'user',
        'from_user_id',
        '00000000-0000-0000-0000-000000000701',
        'to_kind',
        'user',
        'to_user_id',
        '00000000-0000-0000-0000-000000000702'
      ),
      '00000000-0000-0000-0000-000000000703'::uuid
    )
  $$,
  'manager reassignment activity records the manager actor'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000701',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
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
      '00000000-0000-0000-0000-000000000725',
      '00000000-0000-0000-0000-000000000716',
      '00000000-0000-0000-0000-000000000720',
      '00000000-0000-0000-0000-000000000721',
      12990,
      'pix',
      '00000000-0000-0000-0000-000000000702'
    )
  $$,
  '42501',
  'permission denied for table sales',
  'seller cannot create sales directly'
);

select lives_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000716',
      '00000000-0000-0000-0000-000000000720',
      '00000000-0000-0000-0000-000000000721',
      12990,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  'seller can record a sale through mark_won'
);
select is(
  (
    select seller_id
    from public.sales
    where contact_id = '00000000-0000-0000-0000-000000000716'
  ),
  '00000000-0000-0000-0000-000000000701'::uuid,
  'seller sale defaults to the current user'
);
select is(
  (
    select quantity
    from public.product_variants
    where id = '00000000-0000-0000-0000-000000000721'
  ),
  1,
  'sale decrements variant stock'
);
select is(
  (
    select status::text
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000716'
  ),
  'customer',
  'sale converts the contact to a customer'
);
select results_eq(
  $$
    select payload, actor_kind::text, actor_id
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000716'
      and type = 'won'
  $$,
  $$
    values (
      pg_catalog.jsonb_build_object(
        'sale_id',
        (
          select id
          from public.sales
          where contact_id = '00000000-0000-0000-0000-000000000716'
        ),
        'product_id',
        '00000000-0000-0000-0000-000000000720',
        'product_label',
        (
          select pg_catalog.concat_ws(
            ' ',
            product.brand,
            product.model,
            product.version
          )
          from public.products as product
          where product.id = '00000000-0000-0000-0000-000000000720'
        ),
        'variant_id',
        '00000000-0000-0000-0000-000000000721',
        'variant_color',
        (
          select color
          from public.product_variants
          where id = '00000000-0000-0000-0000-000000000721'
        ),
        'value',
        12990::numeric,
        'payment_method',
        (
          select payment_method
          from public.sales
          where contact_id = '00000000-0000-0000-0000-000000000716'
        ),
        'installments',
        (
          select installments
          from public.sales
          where contact_id = '00000000-0000-0000-0000-000000000716'
        ),
        'delivery_date',
        (
          select delivery_date
          from public.sales
          where contact_id = '00000000-0000-0000-0000-000000000716'
        )
      ),
      'user'::text,
      '00000000-0000-0000-0000-000000000701'::uuid
    )
  $$,
  'sale creates a won activity with sale details'
);

reset role;

select results_eq(
  $$
    select variant_id, "before", "after", reason::text, sale_id
    from public.stock_movements
    where sale_id = (
      select id
      from public.sales
      where contact_id = '00000000-0000-0000-0000-000000000716'
    )
  $$,
  $$
    values (
      '00000000-0000-0000-0000-000000000721'::uuid,
      2,
      1,
      'sale'::text,
      (
        select id
        from public.sales
        where contact_id = '00000000-0000-0000-0000-000000000716'
      )
    )
  $$,
  'sale movement records its sale id'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000701',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    update public.sales
    set value = 1
    where contact_id = '00000000-0000-0000-0000-000000000716'
  $$,
  '42501',
  'permission denied for table sales',
  'seller cannot change a sale value'
);
select throws_ok(
  $$
    update public.sales
    set variant_id = '00000000-0000-0000-0000-000000000722'
    where contact_id = '00000000-0000-0000-0000-000000000716'
  $$,
  '42501',
  'permission denied for table sales',
  'seller cannot change a sale variant'
);

select throws_ok(
  $$
    update public.sales
    set reverted_at = pg_catalog.now()
    where contact_id = '00000000-0000-0000-0000-000000000716'
  $$,
  '42501',
  'permission denied for table sales',
  'seller cannot update a sale to revert it'
);
select throws_ok(
  $$
    select public.revert_sale((
      select id
      from public.sales
      where contact_id = '00000000-0000-0000-0000-000000000716'
    ))
  $$,
  '42501',
  'Reverting sales requires sales.revert',
  'seller cannot revert a sale through the RPC'
);
select is(
  (
    select quantity
    from public.product_variants
    where id = '00000000-0000-0000-0000-000000000721'
  ),
  1,
  'seller revert attempts leave stock unchanged'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000703',
    'role',
    'authenticated'
  )::text,
  true
);
select throws_ok(
  $$
    update public.sales
    set reverted_at = pg_catalog.now()
    where contact_id = '00000000-0000-0000-0000-000000000716'
  $$,
  '42501',
  'permission denied for table sales',
  'manager cannot update a sale to revert it'
);
select throws_ok(
  $$
    select public.revert_sale((
      select id
      from public.sales
      where contact_id = '00000000-0000-0000-0000-000000000716'
    ))
  $$,
  '42501',
  'Reverting sales requires sales.revert',
  'manager cannot revert a sale through the RPC'
);
select is(
  (
    select quantity
    from public.product_variants
    where id = '00000000-0000-0000-0000-000000000721'
  ),
  1,
  'manager revert attempts leave stock unchanged'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000704',
    'role',
    'authenticated'
  )::text,
  true
);
select lives_ok(
  $$
    select public.revert_sale((
      select id
      from public.sales
      where contact_id = '00000000-0000-0000-0000-000000000716'
    ))
  $$,
  'admin can revert a sale through the RPC'
);
select ok(
  (
    select reverted_at is not null
    from public.sales
    where contact_id = '00000000-0000-0000-0000-000000000716'
  ),
  'admin revert sets reverted_at'
);
select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'sales'
      and record_id = (
        select id::text
        from public.sales
        where contact_id = '00000000-0000-0000-0000-000000000716'
      )
      and action = 'update'
  ),
  1,
  'admin sale revert is audited'
);
select throws_ok(
  $$
    select public.revert_sale((
      select id
      from public.sales
      where contact_id = '00000000-0000-0000-0000-000000000716'
    ))
  $$,
  '22023',
  'Sale already reverted',
  'a second revert is rejected'
);
select throws_ok(
  $$
    select public.revert_sale(
      '00000000-0000-0000-0000-000000000799'
    )
  $$,
  '42501',
  'Sale is not visible',
  'a missing sale is not visible'
);

reset role;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000701',
    'role',
    'authenticated'
  )::text,
  true
);
select throws_ok(
  $$
    update public.sales
    set reverted_at = null
    where contact_id = '00000000-0000-0000-0000-000000000716'
  $$,
  '42501',
  'permission denied for table sales',
  'seller cannot un-revert a sale'
);

reset role;

select results_eq(
  $$
    select "before", "after", reason::text, sale_id
    from public.stock_movements
    where sale_id = (
      select id
      from public.sales
      where contact_id = '00000000-0000-0000-0000-000000000716'
    )
    order by id
  $$,
  $$
    values
      (
        2,
        1,
        'sale'::text,
        (
          select id
          from public.sales
          where contact_id = '00000000-0000-0000-0000-000000000716'
        )
      ),
      (
        1,
        2,
        'sale_reverted'::text,
        (
          select id
          from public.sales
          where contact_id = '00000000-0000-0000-0000-000000000716'
        )
      )
  $$,
  'sale reversal restores stock with its sale id'
);
select is(
  (
    select quantity
    from public.product_variants
    where id = '00000000-0000-0000-0000-000000000721'
  ),
  2,
  'sale reversal restores one unit'
);
select is(
  (
    select status::text
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000716'
  ),
  'customer',
  'sale reversal does not change customer status'
);

set local role authenticated;

select throws_ok(
  $$
    insert into public.sales (
      contact_id,
      product_id,
      variant_id,
      value,
      payment_method,
      seller_id
    )
    values (
      '00000000-0000-0000-0000-000000000716',
      '00000000-0000-0000-0000-000000000720',
      '00000000-0000-0000-0000-000000000722',
      12990,
      'pix',
      auth.uid()
    )
  $$,
  '42501',
  'permission denied for table sales',
  'seller cannot insert a sale directly'
);
select is(
  (
    select count(*)::integer
    from public.sales
    where contact_id = '00000000-0000-0000-0000-000000000716'
  ),
  1,
  'failed zero-stock sale is not inserted'
);

select set_config('request.jwt.claims', '{}', true);
set local role anon;
select throws_ok(
  $$select * from public.contacts$$,
  '42501',
  'permission denied for table contacts',
  'anonymous users cannot read contacts'
);

reset role;
select set_config('request.jwt.claims', '{}', true);
select set_config('app.actor_kind', 'ai', true);
insert into public.contacts (id, name)
values ('00000000-0000-0000-0000-000000000717', 'AI Actor Contact');
select is(
  (
    select actor_kind::text
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000717'
      and type = 'created'
  ),
  'ai',
  'activity actor uses the AI GUC when auth.uid is null'
);
select is(
  (
    select actor_id
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000717'
      and type = 'created'
  ),
  null::uuid,
  'AI activity has no user actor id'
);

select * from finish();

rollback;
