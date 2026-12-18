begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '90000000-0000-4000-8000-000000000001',
    't9-1-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T9.1 Manager"}'
  ),
  (
    '90000000-0000-4000-8000-000000000002',
    't9-1-seller-a@example.test',
    '{"role":"seller"}',
    '{"full_name":"T9.1 Seller A"}'
  ),
  (
    '90000000-0000-4000-8000-000000000003',
    't9-1-seller-b@example.test',
    '{"role":"seller"}',
    '{"full_name":"T9.1 Seller B"}'
  );

insert into public.products (id, brand, model)
values
  (
    '92000000-0000-4000-8000-000000000001',
    'T9.1',
    'List Product A'
  ),
  (
    '92000000-0000-4000-8000-000000000002',
    'T9.1',
    'List Product B'
  );

insert into public.tags (id, name)
values
  ('93000000-0000-4000-8000-000000000001', 'T9.1 Tag A'),
  ('93000000-0000-4000-8000-000000000002', 'T9.1 Tag B'),
  ('93000000-0000-4000-8000-000000000003', 'T9.1 Tag Seller B'),
  ('93000000-0000-4000-8000-000000000004', 'T9.1 list scope');

set local role service_role;

insert into public.contacts (
  id,
  name,
  city,
  stage_id,
  assignee_kind,
  assignee_user_id,
  source_type,
  source_detail_id,
  model_interest_id,
  lost_reason_id,
  lost_at,
  opt_out,
  last_inbound_at,
  created_at,
  updated_at
)
values
  (
    '91000000-0000-4000-8000-000000000001',
    'List Contact A',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '90000000-0000-4000-8000-000000000002',
    'nets',
    (
      select id
      from public.source_details
      where source_type = 'nets' and label = 'Meta Ads'
    ),
    '92000000-0000-4000-8000-000000000001',
    (select id from public.lost_reasons where system_kind = 'price'),
    pg_catalog.now() - interval '6 days',
    false,
    pg_catalog.now() - interval '6 days',
    pg_catalog.now() - interval '6 days',
    pg_catalog.now() - interval '6 days'
  ),
  (
    '91000000-0000-4000-8000-000000000002',
    'List Contact B',
    'Anápolis',
    (select id from public.pipeline_stages where system_kind = 'qualified'),
    'none',
    null,
    'seeds',
    null,
    '92000000-0000-4000-8000-000000000002',
    (select id from public.lost_reasons where system_kind = 'payment'),
    pg_catalog.now() - interval '30 days',
    false,
    pg_catalog.now() - interval '20 days',
    pg_catalog.now() - interval '40 days',
    pg_catalog.now() - interval '40 days'
  ),
  (
    '91000000-0000-4000-8000-000000000003',
    'List Contact C',
    'goiania',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'ai',
    null,
    'spears',
    null,
    '92000000-0000-4000-8000-000000000001',
    null,
    null,
    false,
    null,
    pg_catalog.now() - interval '1 day',
    pg_catalog.now() - interval '1 day'
  ),
  (
    '91000000-0000-4000-8000-000000000004',
    'List Contact D',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'qualified'),
    'user',
    '90000000-0000-4000-8000-000000000003',
    'nets',
    null,
    '92000000-0000-4000-8000-000000000001',
    null,
    pg_catalog.now() - interval '10 days',
    false,
    pg_catalog.now() - interval '10 days',
    pg_catalog.now() - interval '11 days',
    pg_catalog.now() - interval '11 days'
  ),
  (
    '91000000-0000-4000-8000-000000000005',
    'Opted Out List Contact',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '90000000-0000-4000-8000-000000000002',
    'nets',
    (
      select id
      from public.source_details
      where source_type = 'nets' and label = 'Meta Ads'
    ),
    '92000000-0000-4000-8000-000000000001',
    (select id from public.lost_reasons where system_kind = 'price'),
    pg_catalog.now() - interval '6 days',
    true,
    pg_catalog.now() - interval '6 days',
    pg_catalog.now() - interval '6 days',
    pg_catalog.now() - interval '6 days'
  ),
  (
    '91000000-0000-4000-8000-000000000006',
    'Range Before',
    'Cidade%Literal',
    null,
    'user',
    '90000000-0000-4000-8000-000000000003',
    null,
    null,
    null,
    null,
    null,
    false,
    null,
    '2026-06-01 02:59:59+00',
    pg_catalog.now() - interval '3 days'
  ),
  (
    '91000000-0000-4000-8000-000000000007',
    'Range Start',
    'Vila_Nova',
    null,
    'user',
    '90000000-0000-4000-8000-000000000003',
    null,
    null,
    null,
    null,
    null,
    false,
    null,
    '2026-06-01 03:00:00+00',
    pg_catalog.now() - interval '4 days'
  ),
  (
    '91000000-0000-4000-8000-000000000008',
    'Range End',
    null,
    null,
    'user',
    '90000000-0000-4000-8000-000000000003',
    null,
    null,
    null,
    null,
    null,
    false,
    null,
    '2026-06-02 02:59:59+00',
    pg_catalog.now() - interval '4 days'
  ),
  (
    '91000000-0000-4000-8000-000000000009',
    'Range After',
    null,
    null,
    'user',
    '90000000-0000-4000-8000-000000000003',
    null,
    null,
    null,
    null,
    null,
    false,
    null,
    '2026-06-02 03:00:00+00',
    pg_catalog.now() - interval '5 days'
  );

update public.contacts
set recovery_date = case id
  when '91000000-0000-4000-8000-000000000001'::uuid then current_date + 10
  when '91000000-0000-4000-8000-000000000002'::uuid then current_date + 5
end
where id in (
  '91000000-0000-4000-8000-000000000001',
  '91000000-0000-4000-8000-000000000002'
);

insert into public.contact_tags (contact_id, tag_id)
values
  (
    '91000000-0000-4000-8000-000000000001',
    '93000000-0000-4000-8000-000000000001'
  ),
  (
    '91000000-0000-4000-8000-000000000002',
    '93000000-0000-4000-8000-000000000002'
  ),
  (
    '91000000-0000-4000-8000-000000000004',
    '93000000-0000-4000-8000-000000000003'
  ),
  (
    '91000000-0000-4000-8000-000000000005',
    '93000000-0000-4000-8000-000000000001'
  );

insert into public.contact_tags (contact_id, tag_id)
select id, '93000000-0000-4000-8000-000000000004'::uuid
from public.contacts
where id between
  '91000000-0000-4000-8000-000000000001'::uuid
  and '91000000-0000-4000-8000-000000000009'::uuid;

reset role;

select has_table(
  'public',
  'saved_lists',
  'saved lists have a dedicated table'
);
select has_function(
  'public',
  'saved_list_filters_valid',
  array['jsonb'],
  'saved list filters have a database validator'
);
select has_function(
  'public',
  'list_contacts',
  array['jsonb'],
  'saved lists use a live contact query'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.list_contacts(jsonb)',
    'EXECUTE'
  ),
  'authenticated users can execute live list queries'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.list_contacts(jsonb)',
    'EXECUTE'
  ),
  'anonymous users cannot execute live list queries'
);
select ok(
  public.saved_list_filters_valid('{}'::jsonb),
  'an empty filter object is valid'
);
select ok(
  public.saved_list_filters_valid('{"stage_ids":["none"]}'::jsonb),
  'the outside-pipeline stage sentinel is valid'
);
select ok(
  not public.saved_list_filters_valid('{"unknown":true}'::jsonb),
  'unknown filter keys are rejected'
);
select ok(
  not public.saved_list_filters_valid('{"source_types":["whatsapp"]}'::jsonb),
  'unsupported source types are rejected'
);
select ok(
  not public.saved_list_filters_valid(
    '{"product_ids":["not-a-uuid"]}'::jsonb
  ),
  'invalid UUID filter values are rejected'
);
select ok(
  not public.saved_list_filters_valid('{"tag_ids":[1]}'::jsonb),
  'filter arrays must contain strings'
);
select ok(
  not public.saved_list_filters_valid(
    '{"date_field":"created_at","from":"2026-02-30","to":"2026-03-01"}'::jsonb
  ),
  'impossible calendar dates are rejected'
);
select ok(
  not public.saved_list_filters_valid(
    '{"date_field":"created_at","from":"2026-06-02","to":"2026-06-01"}'::jsonb
  ),
  'reversed date ranges are rejected'
);
select is(
  public.normalize_city_name('  GOIÂNIA '),
  public.normalize_city_name('goiania'),
  'city normalization ignores accents, case, and outer spaces'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '90000000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    insert into public.saved_lists (name, filters)
    values ('Private saved list', '{}'::jsonb)
  $$,
  'a manager can create a private saved list'
);
select lives_ok(
  $$
    insert into public.saved_lists (name, shared, filters)
    values ('Shared saved list', true, '{}'::jsonb)
  $$,
  'a user with contacts.view_all can share a list'
);
select is(
  (
    select owner_id
    from public.saved_lists
    where name = 'Private saved list'
  ),
  '90000000-0000-4000-8000-000000000001'::uuid,
  'saved list ownership defaults to the current user'
);
select throws_ok(
  $$
    insert into public.saved_lists (name, filters)
    values ('Invalid saved filters', '{"unknown":true}'::jsonb)
  $$,
  '23514',
  null,
  'the table rejects unknown saved-list filters'
);
select throws_ok(
  $$
    insert into public.saved_lists (name, filters)
    values ('Invalid list date', '{"date_field":"created_at","relative_days":0}'::jsonb)
  $$,
  '23514',
  null,
  'the table rejects invalid date filter values'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '90000000-0000-4000-8000-000000000002',
    'role',
    'authenticated'
  )::text,
  true
);
select is(
  (
    select count(*)::integer
    from public.saved_lists
    where name = 'Private saved list'
  ),
  0,
  'sellers cannot see another user’s private list'
);
select is(
  (
    select count(*)::integer
    from public.saved_lists
    where name = 'Shared saved list'
  ),
  1,
  'shared lists are visible to other authenticated users'
);
select throws_ok(
  $$
    insert into public.saved_lists (name, shared, filters)
    values ('Seller shared list', true, '{}'::jsonb)
  $$,
  '42501',
  null,
  'sharing requires contacts.view_all'
);
update public.saved_lists
set name = 'Seller changed shared list'
where name = 'Shared saved list';
reset role;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '90000000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);
select is(
  (
    select name
    from public.saved_lists
    where name = 'Shared saved list'
  ),
  'Shared saved list',
  'non-owners cannot change shared lists'
);

select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"tag_ids":["93000000-0000-4000-8000-000000000004"]}'::jsonb
    )
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000002'::uuid),
      ('91000000-0000-4000-8000-000000000003'::uuid),
      ('91000000-0000-4000-8000-000000000004'::uuid),
      ('91000000-0000-4000-8000-000000000006'::uuid),
      ('91000000-0000-4000-8000-000000000007'::uuid),
      ('91000000-0000-4000-8000-000000000008'::uuid),
      ('91000000-0000-4000-8000-000000000009'::uuid)
  $$,
  'live contact lists always exclude opted-out contacts'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"tag_ids":["93000000-0000-4000-8000-000000000004"]}'::jsonb
    )
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000002'::uuid),
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000004'::uuid),
      ('91000000-0000-4000-8000-000000000003'::uuid),
      ('91000000-0000-4000-8000-000000000006'::uuid),
      ('91000000-0000-4000-8000-000000000007'::uuid),
      ('91000000-0000-4000-8000-000000000008'::uuid),
      ('91000000-0000-4000-8000-000000000009'::uuid)
  $$,
  'live contact lists order by recovery date, lost date, update time, then id'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      jsonb_build_object(
        'lost_reason_ids',
        jsonb_build_array(
          (select id::text from public.lost_reasons where system_kind = 'price')
        )
      )
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ values ('91000000-0000-4000-8000-000000000001'::uuid) $$,
  'lost reason filters match the selected reason and exclude opt-outs'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"product_ids":["92000000-0000-4000-8000-000000000001"]}'::jsonb
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000003'::uuid),
      ('91000000-0000-4000-8000-000000000004'::uuid)
  $$,
  'product filters match model interest'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"product_ids":["92000000-0000-4000-8000-000000000001","92000000-0000-4000-8000-000000000002"]}'::jsonb
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000002'::uuid),
      ('91000000-0000-4000-8000-000000000003'::uuid),
      ('91000000-0000-4000-8000-000000000004'::uuid)
  $$,
  'values inside product filters are ORed'
);
select results_eq(
  $$
    select id
    from public.list_contacts('{"cities":["goi"]}'::jsonb)
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000003'::uuid),
      ('91000000-0000-4000-8000-000000000004'::uuid)
  $$,
  'city matching is accent- and case-insensitive partial text'
);
select results_eq(
  $$
    select id
    from public.list_contacts('{"cities":["goi","ANÁ"]}'::jsonb)
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000002'::uuid),
      ('91000000-0000-4000-8000-000000000003'::uuid),
      ('91000000-0000-4000-8000-000000000004'::uuid)
  $$,
  'multiple city values are ORed'
);
select results_eq(
  $$
    select id
    from public.list_contacts('{"cities":["%"]}'::jsonb)
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ values ('91000000-0000-4000-8000-000000000006'::uuid) $$,
  'percent signs in city filters are literal'
);
select results_eq(
  $$
    select id
    from public.list_contacts('{"cities":["_"]}'::jsonb)
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ values ('91000000-0000-4000-8000-000000000007'::uuid) $$,
  'underscores in city filters are literal'
);
select results_eq(
  $$
    select id
    from public.list_contacts('{"source_types":["nets"]}'::jsonb)
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000004'::uuid)
  $$,
  'source type filters match exact source types'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      jsonb_build_object(
        'source_detail_ids',
        jsonb_build_array(
          (
            select id::text
            from public.source_details
            where source_type = 'nets' and label = 'Meta Ads'
          )
        )
      )
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ values ('91000000-0000-4000-8000-000000000001'::uuid) $$,
  'source detail filters match exact details'
);
select results_eq(
  $$
    select id
    from public.list_contacts('{"assignee_ids":["none"]}'::jsonb)
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ values ('91000000-0000-4000-8000-000000000002'::uuid) $$,
  'unassigned filter matches assignee_kind none'
);
select results_eq(
  $$
    select id
    from public.list_contacts('{"assignee_ids":["ai"]}'::jsonb)
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ values ('91000000-0000-4000-8000-000000000003'::uuid) $$,
  'AI filter matches assignee_kind ai'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"assignee_ids":["90000000-0000-4000-8000-000000000002"]}'::jsonb
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ values ('91000000-0000-4000-8000-000000000001'::uuid) $$,
  'assignee UUID filters match the assigned user'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"tag_ids":["93000000-0000-4000-8000-000000000001"]}'::jsonb
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ values ('91000000-0000-4000-8000-000000000001'::uuid) $$,
  'tag filters match linked contact tags'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"tag_ids":["93000000-0000-4000-8000-000000000001","93000000-0000-4000-8000-000000000002"]}'::jsonb
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000002'::uuid)
  $$,
  'values inside tag filters are ORed'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      jsonb_build_object(
        'stage_ids',
        jsonb_build_array(
          (select id::text from public.pipeline_stages where system_kind = 'new_lead')
        )
      )
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000003'::uuid)
  $$,
  'stage filters match the selected stage'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      jsonb_build_object(
        'stage_ids',
        jsonb_build_array(
          'none',
          (select id::text from public.pipeline_stages where system_kind = 'new_lead')
        )
      )
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000003'::uuid),
      ('91000000-0000-4000-8000-000000000006'::uuid),
      ('91000000-0000-4000-8000-000000000007'::uuid),
      ('91000000-0000-4000-8000-000000000008'::uuid),
      ('91000000-0000-4000-8000-000000000009'::uuid)
  $$,
  'stage filters OR the outside-pipeline sentinel with stage IDs'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      jsonb_build_object(
        'lost_reason_ids',
        jsonb_build_array(
          (select id::text from public.lost_reasons where system_kind = 'price')
        ),
        'product_ids',
        jsonb_build_array('92000000-0000-4000-8000-000000000001'),
        'cities',
        jsonb_build_array('goiania'),
        'source_types',
        jsonb_build_array('nets'),
        'tag_ids',
        jsonb_build_array('93000000-0000-4000-8000-000000000001'),
        'stage_ids',
        jsonb_build_array(
          (select id::text from public.pipeline_stages where system_kind = 'new_lead')
        )
      )
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ values ('91000000-0000-4000-8000-000000000001'::uuid) $$,
  'different filter groups are ANDed together'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"date_field":"lost_at","relative_days":7}'::jsonb
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ values ('91000000-0000-4000-8000-000000000001'::uuid) $$,
  'relative days filter lost_at using the current timestamp'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"date_field":"created_at","from":"2026-06-01","to":"2026-06-01"}'::jsonb
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000007'::uuid),
      ('91000000-0000-4000-8000-000000000008'::uuid)
  $$,
  'from and to include Sao Paulo calendar-day boundaries'
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"date_field":"last_inbound_at","relative_days":30}'::jsonb
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$
    values
      ('91000000-0000-4000-8000-000000000001'::uuid),
      ('91000000-0000-4000-8000-000000000002'::uuid),
      ('91000000-0000-4000-8000-000000000004'::uuid)
  $$,
  'relative last inbound filters never match a null timestamp'
);
select results_eq(
  $$
    select id
    from public.list_contacts('{"unknown":true}'::jsonb)
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
  $$,
  $$ select null::uuid where false $$,
  'the live list function returns no rows for invalid filters'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '90000000-0000-4000-8000-000000000002',
    'role',
    'authenticated'
  )::text,
  true
);
select results_eq(
  $$
    select id
    from public.list_contacts(
      '{"tag_ids":["93000000-0000-4000-8000-000000000003"]}'::jsonb
    )
    where id between
      '91000000-0000-4000-8000-000000000001'::uuid
      and '91000000-0000-4000-8000-000000000009'::uuid
    order by id
  $$,
  $$ select null::uuid where false $$,
  'seller lists respect contact RLS for another seller’s contacts'
);

reset role;
select finish();
rollback;
