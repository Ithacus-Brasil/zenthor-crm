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

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f6500000-0000-4000-8000-000000000001',
    'automation-media-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Automation Media Manager"}'
  ),
  (
    'f6500000-0000-4000-8000-000000000002',
    'automation-media-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Automation Media Admin"}'
  ),
  (
    'f6500000-0000-4000-8000-000000000003',
    'automation-media-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Automation Media Seller"}'
  ),
  (
    'f6500000-0000-4000-8000-000000000004',
    'automation-media-inactive@example.test',
    '{"role":"admin"}',
    '{"full_name":"Automation Media Inactive"}'
  );

update public.profiles
set active = false
where id = 'f6500000-0000-4000-8000-000000000004';

insert into public.products (id, brand, model)
values (
  'f6500000-0000-4000-8000-000000000100',
  'Automation Media',
  'Test Model'
);

insert into public.product_media (
  id,
  product_id,
  storage_path,
  mime,
  kind,
  position
)
values
  (
    'f6500000-0000-4000-8000-000000000101',
    'f6500000-0000-4000-8000-000000000100',
    'products/automation-media/image-1.jpg',
    'image/jpeg',
    'image',
    0
  ),
  (
    'f6500000-0000-4000-8000-000000000102',
    'f6500000-0000-4000-8000-000000000100',
    'products/automation-media/image-2.jpg',
    'image/jpeg',
    'image',
    1
  ),
  (
    'f6500000-0000-4000-8000-000000000103',
    'f6500000-0000-4000-8000-000000000100',
    'products/automation-media/video.mp4',
    'video/mp4',
    'video',
    2
  );

insert into public.saved_files (
  id,
  title,
  category,
  kind,
  storage_path,
  mime,
  size_bytes,
  file_name
)
values
  (
    'f6500000-0000-4000-8000-000000000201',
    'Automation image',
    'catalog',
    'file',
    'automation-media/image.jpg',
    'image/jpeg',
    100,
    'image.jpg'
  ),
  (
    'f6500000-0000-4000-8000-000000000202',
    'Automation PDF',
    'catalog',
    'file',
    'automation-media/document.pdf',
    'application/pdf',
    100,
    'document.pdf'
  );

select has_table(
  'public',
  'automation_message_media',
  'automation message images have a dedicated table'
);
select has_column(
  'public',
  'automation_message_media',
  'code',
  'automation message image rows identify their automation'
);
select has_column(
  'public',
  'automation_message_media',
  'position',
  'automation message image rows preserve order'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.automation_message_media'::regclass
      and conname = 'automation_message_media_one_source'
  ),
  'exactly one media source is required'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.automation_message_media'::regclass
      and conname = 'automation_message_media_code_position_key'
  ),
  'each automation position is unique'
);
select ok(
  (
    select relation.relrowsecurity
    from pg_catalog.pg_class as relation
    where relation.oid = 'public.automation_message_media'::regclass
  ),
  'row-level security is enabled'
);
select ok(
  exists (
    select 1
    from pg_catalog.pg_trigger as trigger
    where trigger.tgrelid = 'public.automation_message_media'::regclass
      and trigger.tgname = 'automation_message_media_audit'
      and not trigger.tgisinternal
  ),
  'automation image changes are audited'
);
select ok(
  has_table_privilege(
    'authenticated',
    'public.automation_message_media',
    'SELECT'
  ),
  'authenticated staff can select automation images'
);
select ok(
  not has_table_privilege(
    'authenticated',
    'public.automation_message_media',
    'INSERT'
  ),
  'authenticated staff cannot insert automation images directly'
);
select ok(
  not has_table_privilege(
    'authenticated',
    'public.automation_message_media',
    'UPDATE'
  ),
  'authenticated staff cannot update automation images directly'
);
select ok(
  not has_table_privilege(
    'authenticated',
    'public.automation_message_media',
    'DELETE'
  ),
  'authenticated staff cannot delete automation images directly'
);

select ok(
  pg_temp.sqlstate_is(
    $$
      insert into public.automation_message_media (
        id, code, position, source_media_id
      )
      values (
        'f6500000-0000-4000-8000-000000000301',
        'M5',
        5,
        'f6500000-0000-4000-8000-000000000101'
      )
    $$,
    '23514'
  ),
  'a sixth position is rejected'
);
select ok(
  pg_temp.sqlstate_is(
    $$
      insert into public.automation_message_media (
        id, code, position, source_media_id, saved_file_id
      )
      values (
        'f6500000-0000-4000-8000-000000000302',
        'M5',
        0,
        'f6500000-0000-4000-8000-000000000101',
        'f6500000-0000-4000-8000-000000000201'
      )
    $$,
    '23514'
  ),
  'both media source columns cannot be set'
);
select ok(
  pg_temp.sqlstate_is(
    $$
      insert into public.automation_message_media (
        id, code, position, source_media_id
      )
      values
        (
          'f6500000-0000-4000-8000-000000000303',
          'M5',
          0,
          'f6500000-0000-4000-8000-000000000101'
        ),
        (
          'f6500000-0000-4000-8000-000000000304',
          'M5',
          0,
          'f6500000-0000-4000-8000-000000000102'
        )
    $$,
    '23505'
  ),
  'duplicate code and position are rejected'
);
select throws_ok(
  $$
    insert into public.automation_message_media (
      id, code, position, source_media_id
    )
    values (
      'f6500000-0000-4000-8000-000000000305',
      'M5',
      0,
      'f6500000-0000-4000-8000-000000000103'
    )
  $$,
  '22023',
  'invalid_automation_image',
  'non-image product media is rejected'
);
select throws_ok(
  $$
    insert into public.automation_message_media (
      id, code, position, saved_file_id
    )
    values (
      'f6500000-0000-4000-8000-000000000306',
      'M5',
      0,
      'f6500000-0000-4000-8000-000000000202'
    )
  $$,
  '22023',
  'invalid_automation_image',
  'non-image saved files are rejected'
);
select throws_ok(
  $$
    insert into public.automation_message_media (
      id, code, position, source_media_id
    )
    values (
      'f6500000-0000-4000-8000-000000000307',
      'M6',
      0,
      'f6500000-0000-4000-8000-000000000101'
    )
  $$,
  '22023',
  'invalid_automation_image',
  'M6 cannot have automation images'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"f6500000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select ok(
  public.has_permission('templates.edit'),
  'manager has templates.edit permission'
);
select lives_ok(
  $$
    select public.set_automation_message_media(
      'M5',
      '[
        {"source_media_id":"f6500000-0000-4000-8000-000000000101"},
        {"saved_file_id":"f6500000-0000-4000-8000-000000000201"}
      ]'::jsonb
    )
  $$,
  'manager can set product and saved-file images'
);
select results_eq(
  $$
    select position::integer, source_media_id, saved_file_id, created_by
    from public.automation_message_media
    where code = 'M5'
    order by position
  $$,
  $$
    values
      (
        0,
        'f6500000-0000-4000-8000-000000000101'::uuid,
        null::uuid,
        'f6500000-0000-4000-8000-000000000001'::uuid
      ),
      (
        1,
        null::uuid,
        'f6500000-0000-4000-8000-000000000201'::uuid,
        'f6500000-0000-4000-8000-000000000001'::uuid
      )
  $$,
  'manager images are ordered by their array positions'
);
select lives_ok(
  $$
    select public.set_automation_message_media(
      'M5',
      '[{"source_media_id":"f6500000-0000-4000-8000-000000000102"}]'::jsonb
    )
  $$,
  'manager can replace automation images'
);
select is(
  (
    select count(*)::integer
    from public.automation_message_media
    where code = 'M5'
  ),
  1,
  'replacement removes the prior rows'
);
select lives_ok(
  $$select public.set_automation_message_media('M5', '[]'::jsonb)$$,
  'manager can clear automation images'
);
select is(
  (
    select count(*)::integer
    from public.automation_message_media
    where code = 'M5'
  ),
  0,
  'clearing removes all images for the code'
);
select throws_ok(
  $$
    select public.set_automation_message_media(
      'M5',
      '[
        {"source_media_id":"f6500000-0000-4000-8000-000000000101"},
        {"source_media_id":"f6500000-0000-4000-8000-000000000101"}
      ]'::jsonb
    )
  $$,
  '22023',
  'duplicate_automation_image',
  'the same product photo cannot be added twice'
);
select throws_ok(
  $$
    select public.set_automation_message_media(
      'M5',
      '[
        {"source_media_id":"f6500000-0000-4000-8000-000000000101"},
        {"source_media_id":"f6500000-0000-4000-8000-000000000101"},
        {"source_media_id":"f6500000-0000-4000-8000-000000000101"},
        {"source_media_id":"f6500000-0000-4000-8000-000000000101"},
        {"source_media_id":"f6500000-0000-4000-8000-000000000101"},
        {"source_media_id":"f6500000-0000-4000-8000-000000000101"}
      ]'::jsonb
    )
  $$,
  '22023',
  'too_many_automation_images',
  'a sixth automation image is rejected'
);
select throws_ok(
  $$select public.set_automation_message_media('M6', '[]'::jsonb)$$,
  '22023',
  'invalid_automation_image',
  'the RPC rejects M6 even when clearing images'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"f6500000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);
select lives_ok(
  $$
    select public.set_automation_message_media(
      'M7',
      '[{"source_media_id":"f6500000-0000-4000-8000-000000000101"}]'::jsonb
    )
  $$,
  'admin can set automation images'
);
select lives_ok(
  $$
    select public.set_automation_message_media(
      'M7',
      '[{"saved_file_id":"f6500000-0000-4000-8000-000000000201"}]'::jsonb
    )
  $$,
  'admin can replace automation images'
);
select lives_ok(
  $$select public.set_automation_message_media('M7', '[]'::jsonb)$$,
  'admin can clear automation images'
);
select lives_ok(
  $$
    select public.set_automation_message_media(
      'M5',
      '[
        {"source_media_id":"f6500000-0000-4000-8000-000000000101"},
        {"saved_file_id":"f6500000-0000-4000-8000-000000000201"}
      ]'::jsonb
    )
  $$,
  'admin can configure multiple images for seller visibility'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"f6500000-0000-4000-8000-000000000003","role":"authenticated"}',
  true
);
select throws_ok(
  $$
    select public.set_automation_message_media(
      'M5',
      '[{"source_media_id":"f6500000-0000-4000-8000-000000000101"}]'::jsonb
    )
  $$,
  '42501',
  'Permission denied to edit automation messages',
  'seller cannot change automation images'
);
select is(
  (
    select count(*)::integer
    from public.automation_message_media
    where code = 'M5'
  ),
  2,
  'active staff can select automation images'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"f6500000-0000-4000-8000-000000000004","role":"authenticated"}',
  true
);
select is(
  (
    select count(*)::integer
    from public.automation_message_media
    where code = 'M5'
  ),
  0,
  'inactive staff cannot select automation images'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
delete from public.product_media
where id = 'f6500000-0000-4000-8000-000000000101';
select is(
  (
    select count(*)::integer
    from public.automation_message_media
    where code = 'M5'
  ),
  1,
  'deleting a product photo cascades to its automation row'
);
delete from public.saved_files
where id = 'f6500000-0000-4000-8000-000000000201';
select is(
  (
    select count(*)::integer
    from public.automation_message_media
    where code = 'M5'
  ),
  0,
  'deleting a saved file cascades to its automation row'
);

select * from finish();
rollback;
