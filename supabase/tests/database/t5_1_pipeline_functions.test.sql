begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000000801',
    't5-pipeline-seller-a@example.test',
    '{"role":"seller"}',
    '{"full_name":"Pipeline Seller A"}'
  ),
  (
    '00000000-0000-0000-0000-000000000802',
    't5-pipeline-seller-b@example.test',
    '{"role":"seller"}',
    '{"full_name":"Pipeline Seller B"}'
  ),
  (
    '00000000-0000-0000-0000-000000000803',
    't5-pipeline-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Pipeline Manager"}'
  );

insert into public.products (id, brand, model, price)
values
  (
    '00000000-0000-0000-0000-000000000830',
    'Zenthor',
    'T5 A',
    1000
  ),
  (
    '00000000-0000-0000-0000-000000000833',
    'Zenthor',
    'T5 B',
    1500
  );

insert into public.product_variants (id, product_id, color, quantity)
values
  (
    '00000000-0000-0000-0000-000000000831',
    '00000000-0000-0000-0000-000000000830',
    'Azul',
    2
  ),
  (
    '00000000-0000-0000-0000-000000000832',
    '00000000-0000-0000-0000-000000000830',
    'Preto',
    0
  ),
  (
    '00000000-0000-0000-0000-000000000834',
    '00000000-0000-0000-0000-000000000833',
    'Branco',
    1
  );

insert into public.lost_reasons (id, label, active, position)
values (
  '00000000-0000-0000-0000-000000000840',
  'Inactive custom reason',
  false,
  99
), (
  '00000000-0000-0000-0000-000000000842',
  'Active custom reason',
  true,
  100
);

select lives_ok(
  $$
    insert into public.contacts (
      id,
      name,
      stage_id,
      lost_reason_id,
      lost_comment,
      lost_at,
      lost_variant_id,
      lost_expected_price,
      lost_where,
      lost_back_in_stock_alert,
      recovery_date
    )
    values (
      '00000000-0000-0000-0000-000000000824',
      'Service role lost insert',
      (select id from public.pipeline_stages where system_kind = 'lost'),
      (select id from public.lost_reasons where system_kind = 'price'),
      'Service role insert',
      pg_catalog.now(),
      '00000000-0000-0000-0000-000000000831',
      1000,
      'Service role location',
      true,
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 1
    )
  $$,
  'service role contact inserts can include terminal and lost state'
);

insert into public.pipeline_stages (
  id,
  name,
  phase,
  position,
  active
)
values (
  '00000000-0000-0000-0000-000000000841',
  'Inactive custom stage',
  'presales',
  999,
  false
);

insert into public.contacts (
  id,
  name,
  stage_id,
  assignee_kind,
  assignee_user_id
)
values
  (
    '00000000-0000-0000-0000-000000000810',
    'Normal move',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000811',
    'Invisible contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000802'
  ),
  (
    '00000000-0000-0000-0000-000000000812',
    'Reopen lost contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000813',
    'Won contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000814',
    'Price lost contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000815',
    'Bought elsewhere contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000816',
    'Unavailable contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000817',
    'Won sale contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000818',
    'Out of stock contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000819',
    'Validation contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000820',
    'Unassigned sale contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null
  ),
  (
    '00000000-0000-0000-0000-000000000821',
    'Direct write contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000822',
    'Service role contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000823',
    'Custom lost reason contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000801'
  ),
  (
    '00000000-0000-0000-0000-000000000825',
    'Delete lost variant contact',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000000803'
  );

update public.contacts
set stage_id = (
      select id from public.pipeline_stages where system_kind = 'lost'
    ),
    lost_reason_id = (
      select id from public.lost_reasons where system_kind = 'price'
    ),
    lost_comment = 'Existing lost comment',
    lost_at = pg_catalog.now(),
    lost_variant_id = '00000000-0000-0000-0000-000000000831',
    lost_expected_price = 900,
    lost_where = 'Existing location',
    lost_back_in_stock_alert = true,
    recovery_date = (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 3
where id = '00000000-0000-0000-0000-000000000812';

update public.contacts
set stage_id = (
  select id from public.pipeline_stages where system_kind = 'won'
)
where id = '00000000-0000-0000-0000-000000000813';

update public.contacts
set stage_id = (
      select id from public.pipeline_stages where system_kind = 'lost'
    ),
    lost_reason_id = (
      select id from public.lost_reasons where system_kind = 'unavailable'
    ),
    lost_comment = 'Lost before sale',
    lost_at = pg_catalog.now(),
    lost_variant_id = '00000000-0000-0000-0000-000000000831',
    lost_expected_price = 900,
    lost_where = 'Old location',
    lost_back_in_stock_alert = true,
    recovery_date = (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 5
where id = '00000000-0000-0000-0000-000000000817';

update public.contacts
set stage_id = (
      select id from public.pipeline_stages where system_kind = 'lost'
    ),
    lost_reason_id = (
      select id from public.lost_reasons where system_kind = 'unavailable'
    ),
    lost_comment = 'Deleted variant contact',
    lost_at = pg_catalog.now(),
    lost_variant_id = '00000000-0000-0000-0000-000000000832',
    lost_expected_price = 1000,
    lost_where = 'Existing location',
    lost_back_in_stock_alert = false,
    recovery_date = (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 3
where id = '00000000-0000-0000-0000-000000000825';

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000803',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000810',
      (select id from public.pipeline_stages where system_kind = 'ai_handling')
    )
  $$,
  'visible contact can move to an ordinary stage'
);
select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000810'
      and type = 'stage_changed'
  ),
  1,
  'normal move records exactly one stage_changed activity'
);
select lives_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000810',
      (select id from public.pipeline_stages where system_kind = 'ai_handling')
    )
  $$,
  'moving to the current stage is a no-op'
);
select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000810'
      and type = 'stage_changed'
  ),
  1,
  'a no-op does not create another stage_changed activity'
);
select throws_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000810',
      (select id from public.pipeline_stages where system_kind = 'won')
    )
  $$,
  '22023',
  'Use mark_won or mark_lost for terminal stages',
  'move_contact_stage rejects the won stage'
);
select throws_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000810',
      (select id from public.pipeline_stages where system_kind = 'lost')
    )
  $$,
  '22023',
  'Use mark_won or mark_lost for terminal stages',
  'move_contact_stage rejects the lost stage'
);
select lives_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000813',
      (select id from public.pipeline_stages where system_kind = 'won')
    )
  $$,
  'move_contact_stage treats the current won stage as a no-op'
);
select lives_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000812',
      (select id from public.pipeline_stages where system_kind = 'lost')
    )
  $$,
  'move_contact_stage treats the current lost stage as a no-op'
);
select ok(
  (
    select stage_id = (
        select id from public.pipeline_stages where system_kind = 'lost'
      )
      and lost_reason_id = (
        select id from public.lost_reasons where system_kind = 'price'
      )
      and lost_comment = 'Existing lost comment'
      and lost_at is not null
      and lost_variant_id = '00000000-0000-0000-0000-000000000831'
      and lost_expected_price = 900
      and lost_where = 'Existing location'
      and lost_back_in_stock_alert
      and recovery_date is not null
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000812'
  ),
  'no-op on a lost contact preserves every lost field'
);
select throws_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000810',
      '00000000-0000-0000-0000-000000000841'
    )
  $$,
  '22023',
  'Target stage must be active',
  'move_contact_stage rejects an inactive stage'
);
select lives_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000810',
      null
    )
  $$,
  'move_contact_stage can clear the optional stage'
);
select is(
  (
    select stage_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000810'
  ),
  null::uuid,
  'clearing the stage preserves the outside-pipeline option'
);

select lives_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000812',
      (select id from public.pipeline_stages where system_kind = 'qualified')
    )
  $$,
  'lost contact can be reopened'
);
select ok(
  (
    select stage_id = (
        select id from public.pipeline_stages where system_kind = 'qualified'
      )
      and lost_reason_id is null
      and lost_comment is null
      and lost_at is null
      and lost_variant_id is null
      and lost_expected_price is null
      and lost_where is null
      and not lost_back_in_stock_alert
      and recovery_date is null
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000812'
  ),
  'reopening clears every lost field'
);
select throws_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000813',
      (select id from public.pipeline_stages where system_kind = 'qualified')
    )
  $$,
  '42501',
  'Sale must be reverted first',
  'moving from won is refused until its sale is reverted'
);
select throws_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000813',
      (select id from public.lost_reasons where system_kind = 'other')
    )
  $$,
  '42501',
  'Sale must be reverted first',
  'mark_lost cannot move a won contact out without a sale reversion'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000801',
    'role',
    'authenticated'
  )::text,
  true
);
select throws_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-0000-0000-000000000811',
      (select id from public.pipeline_stages where system_kind = 'qualified')
    )
  $$,
  '42501',
  'Contact is not visible',
  'seller cannot move an invisible contact'
);
select throws_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000811',
      (select id from public.lost_reasons where system_kind = 'price')
    )
  $$,
  '42501',
  'Contact is not visible',
  'seller cannot mark an invisible contact lost'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000811',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  '42501',
  'Contact is not visible',
  'seller cannot mark an invisible contact won'
);
select throws_ok(
  $$
    update public.contacts
    set lost_variant_id = null
    where id = '00000000-0000-0000-0000-000000000817'
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'seller cannot null a lost variant while it still exists'
);
select throws_ok(
  $$
    insert into public.contacts (name, stage_id)
    values (
      'Authenticated won insert',
      (select id from public.pipeline_stages where system_kind = 'won')
    )
  $$,
  '42501',
  'Terminal stages must be changed through pipeline RPCs',
  'authenticated contact inserts cannot use the won stage'
);
select throws_ok(
  $$
    insert into public.contacts (name, stage_id)
    values (
      'Authenticated lost insert',
      (select id from public.pipeline_stages where system_kind = 'lost')
    )
  $$,
  '42501',
  'Terminal stages must be changed through pipeline RPCs',
  'authenticated contact inserts cannot use the lost stage'
);
select throws_ok(
  $$
    insert into public.contacts (name, lost_reason_id)
    values (
      'Authenticated lost reason insert',
      (select id from public.lost_reasons where system_kind = 'price')
    )
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated contact inserts cannot set lost_reason_id'
);
select throws_ok(
  $$
    insert into public.contacts (name, lost_comment)
    values ('Authenticated lost comment insert', 'Direct insert')
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated contact inserts cannot set lost_comment'
);
select throws_ok(
  $$
    insert into public.contacts (name, lost_at)
    values ('Authenticated lost at insert', pg_catalog.now())
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated contact inserts cannot set lost_at'
);
select throws_ok(
  $$
    insert into public.contacts (name, lost_variant_id)
    values (
      'Authenticated lost variant insert',
      '00000000-0000-0000-0000-000000000831'
    )
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated contact inserts cannot set lost_variant_id'
);
select throws_ok(
  $$
    insert into public.contacts (name, lost_expected_price)
    values ('Authenticated expected price insert', 1000)
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated contact inserts cannot set lost_expected_price'
);
select throws_ok(
  $$
    insert into public.contacts (name, lost_where)
    values ('Authenticated lost location insert', 'Direct insert')
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated contact inserts cannot set lost_where'
);
select throws_ok(
  $$
    insert into public.contacts (name, lost_back_in_stock_alert)
    values ('Authenticated alert insert', true)
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated contact inserts cannot enable lost back-in-stock alerts'
);
select throws_ok(
  $$
    insert into public.contacts (name, recovery_date)
    values (
      'Authenticated recovery date insert',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated contact inserts cannot set recovery_date'
);
select lives_ok(
  $$
    insert into public.contacts (name)
    values ('Normal authenticated insert')
  $$,
  'authenticated normal contact inserts remain available'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000803',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    update public.contacts
    set stage_id = (
      select id from public.pipeline_stages where system_kind = 'won'
    )
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  '42501',
  'Terminal stages must be changed through pipeline RPCs',
  'authenticated direct update to won is denied'
);
select throws_ok(
  $$
    update public.contacts
    set stage_id = (
      select id from public.pipeline_stages where system_kind = 'lost'
    )
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  '42501',
  'Terminal stages must be changed through pipeline RPCs',
  'authenticated direct update to lost is denied'
);
select throws_ok(
  $$
    update public.contacts
    set stage_id = (
      select id from public.pipeline_stages where system_kind = 'qualified'
    )
    where id = '00000000-0000-0000-0000-000000000813'
  $$,
  '42501',
  'Terminal stages must be changed through pipeline RPCs',
  'authenticated cannot move directly out of won'
);
select throws_ok(
  $$
    update public.contacts
    set lost_reason_id = (
      select id from public.lost_reasons where system_kind = 'price'
    )
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated direct update of lost_reason_id is denied'
);
select throws_ok(
  $$
    update public.contacts
    set lost_comment = 'Direct write'
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated direct update of lost_comment is denied'
);
select throws_ok(
  $$
    update public.contacts
    set lost_at = pg_catalog.now()
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated direct update of lost_at is denied'
);
select throws_ok(
  $$
    update public.contacts
    set lost_variant_id = '00000000-0000-0000-0000-000000000831'
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated direct update of lost_variant_id is denied'
);
select throws_ok(
  $$
    update public.contacts
    set lost_expected_price = 1
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated direct update of lost_expected_price is denied'
);
select throws_ok(
  $$
    update public.contacts
    set lost_where = 'Direct write'
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated direct update of lost_where is denied'
);
select throws_ok(
  $$
    update public.contacts
    set lost_back_in_stock_alert = true
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated direct update of lost_back_in_stock_alert is denied'
);
select throws_ok(
  $$
    update public.contacts
    set recovery_date = (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  '42501',
  'Lost fields must be changed through pipeline RPCs',
  'authenticated direct update of recovery_date is denied'
);
select lives_ok(
  $$
    update public.contacts
    set stage_id = (
      select id from public.pipeline_stages where system_kind = 'qualified'
    )
    where id = '00000000-0000-0000-0000-000000000821'
  $$,
  'authenticated direct move between ordinary stages remains available'
);

select throws_ok(
  $$
    insert into public.sales (
      contact_id,
      product_id,
      variant_id,
      value,
      payment_method
    )
    values (
      '00000000-0000-0000-0000-000000000821',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'pix'
    )
  $$,
  '42501',
  'permission denied for table sales',
  'authenticated cannot insert sales directly'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select lives_ok(
  $$
    update public.contacts
    set stage_id = (
      select id from public.pipeline_stages where system_kind = 'lost'
    )
    where id = '00000000-0000-0000-0000-000000000822'
  $$,
  'service role can set a terminal stage'
);
select is(
  (
    select stage.system_kind::text
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000000822'
  ),
  'lost',
  'service-role stage update is saved'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000803',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000814',
      null
    )
  $$,
  '22023',
  'Lost reason is required',
  'mark_lost requires a reason'
);
select throws_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000814',
      '00000000-0000-0000-0000-000000000840'
    )
  $$,
  '22023',
  'Lost reason must be active',
  'mark_lost rejects an inactive reason'
);
select throws_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000814',
      (select id from public.lost_reasons where system_kind = 'price'),
      null,
      null,
      null,
      null,
      false,
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date - 1
    )
  $$,
  '22023',
  'Recovery date cannot be in the past',
  'mark_lost rejects a past recovery date'
);
select throws_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000814',
      (select id from public.lost_reasons where system_kind = 'unavailable')
    )
  $$,
  '22023',
  'Variant is required for unavailable reason',
  'unavailable reason requires a variant'
);
select throws_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000814',
      (select id from public.lost_reasons where system_kind = 'unavailable'),
      null,
      null,
      null,
      '00000000-0000-0000-0000-000000000899'
    )
  $$,
  '22023',
  'Variant is required for unavailable reason',
  'unavailable reason rejects a missing variant'
);

select lives_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000814',
      (select id from public.lost_reasons where system_kind = 'price'),
      '  preço  ',
      1234.56
    )
  $$,
  'mark_lost saves price-specific details'
);
select ok(
  (
    select lost_reason_id = (
        select id from public.lost_reasons where system_kind = 'price'
      )
      and lost_comment = 'preço'
      and lost_at is not null
      and lost_expected_price = 1234.56
      and lost_where is null
      and lost_variant_id is null
      and not lost_back_in_stock_alert
      and recovery_date = (
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 30
      )
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000814'
  ),
  'price reason defaults recovery date and clears other reason fields'
);
select results_eq(
  $$
    select payload, actor_kind::text, actor_id
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000814'
      and type = 'lost'
  $$,
  $$
    values (
      pg_catalog.jsonb_build_object(
        'reason_id',
        (select id from public.lost_reasons where system_kind = 'price'),
        'reason_label',
        (select label from public.lost_reasons where system_kind = 'price'),
        'reason_kind',
        'price',
        'recovery_date',
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 30,
        'comment',
        'preço',
        'back_in_stock_alert',
        false,
        'expected_price',
        1234.56
      ),
      'user'::text,
      '00000000-0000-0000-0000-000000000803'::uuid
    )
  $$,
  'mark_lost logs one activity with reason details and actor'
);
select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000814'
      and type = 'stage_changed'
  ),
  1,
  'mark_lost logs exactly one stage_changed activity'
);
select lives_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000815',
      (select id from public.lost_reasons where system_kind = 'bought_elsewhere'),
      'Comprou fora',
      77,
      '  Goiânia  ',
      '00000000-0000-0000-0000-000000000831',
      true,
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 5
    )
  $$,
  'mark_lost saves bought-elsewhere details and custom recovery date'
);
select ok(
  (
    select lost_expected_price is null
      and lost_where = 'Goiânia'
      and lost_variant_id is null
      and not lost_back_in_stock_alert
      and recovery_date = (
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 5
      )
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000815'
  ),
  'bought-elsewhere reason retains only its fields'
);
select lives_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000816',
      (select id from public.lost_reasons where system_kind = 'unavailable'),
      'Sem estoque',
      77,
      'Goiânia',
      '00000000-0000-0000-0000-000000000831',
      true
    )
  $$,
  'mark_lost saves unavailable variant details'
);
select ok(
  (
    select lost_expected_price is null
      and lost_where is null
      and lost_variant_id = '00000000-0000-0000-0000-000000000831'
      and lost_back_in_stock_alert
      and recovery_date is null
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000816'
  ),
  'unavailable reason retains only its fields'
);
select results_eq(
  $$
    select payload
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000816'
      and type = 'lost'
  $$,
  $$
    values (
      pg_catalog.jsonb_build_object(
        'reason_id',
        (select id from public.lost_reasons where system_kind = 'unavailable'),
        'reason_label',
        (select label from public.lost_reasons where system_kind = 'unavailable'),
        'reason_kind',
        'unavailable',
        'recovery_date',
        null,
        'comment',
        'Sem estoque',
        'back_in_stock_alert',
        true,
        'variant_id',
        '00000000-0000-0000-0000-000000000831',
        'product_id',
        (
          select product.id
          from public.products as product
          join public.product_variants as variant
            on variant.product_id = product.id
          where variant.id = '00000000-0000-0000-0000-000000000831'
        ),
        'product_label',
        (
          select pg_catalog.concat_ws(
            ' ',
            product.brand,
            product.model,
            product.version
          )
          from public.products as product
          join public.product_variants as variant
            on variant.product_id = product.id
          where variant.id = '00000000-0000-0000-0000-000000000831'
        ),
        'variant_color',
        (
          select variant.color
          from public.product_variants as variant
          where variant.id = '00000000-0000-0000-0000-000000000831'
        )
      )
    )
  $$,
  'unavailable lost activity snapshots the comment, variant, and alert preference'
);
select throws_ok(
  $$
    update public.contacts
    set stage_id = (
      select id from public.pipeline_stages where system_kind = 'qualified'
    )
    where id = '00000000-0000-0000-0000-000000000816'
  $$,
  '42501',
  'Terminal stages must be changed through pipeline RPCs',
  'authenticated cannot move directly out of lost'
);
select lives_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000823',
      '00000000-0000-0000-0000-000000000842',
      null,
      77,
      'Goiânia',
      '00000000-0000-0000-0000-000000000831',
      true,
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 1
    )
  $$,
  'custom lost reason ignores fields that belong to system reasons'
);
select ok(
  (
    select lost_expected_price is null
      and lost_where is null
      and lost_variant_id is null
      and not lost_back_in_stock_alert
      and recovery_date = (
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 1
      )
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000823'
  ),
  'custom lost reason retains no reason-specific fields'
);
select lives_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000814',
      (select id from public.lost_reasons where system_kind = 'other'),
      '  outro  '
    )
  $$,
  'mark_lost can update details for an already-lost contact'
);
select ok(
  (
    select stage.system_kind = 'lost'
      and lost_comment = 'outro'
      and lost_expected_price is null
      and lost_where is null
      and lost_variant_id is null
      and not lost_back_in_stock_alert
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000000814'
  ),
  're-marking lost replaces details and clears unrelated fields'
);
select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000814'
      and type = 'lost'
  ),
  2,
  're-marking lost logs a second lost activity'
);

select throws_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000814',
      (select id from public.lost_reasons where system_kind = 'price'),
      null,
      -1
    )
  $$,
  '22023',
  'Expected price must be nonnegative',
  'mark_lost rejects a negative expected price'
);
select throws_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000815',
      (select id from public.lost_reasons where system_kind = 'bought_elsewhere'),
      null,
      null,
      pg_catalog.repeat('x', 201)
    )
  $$,
  '22023',
  'Where cannot exceed 200 characters',
  'mark_lost rejects an overlong location'
);
select throws_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000000814',
      (select id from public.lost_reasons where system_kind = 'price'),
      pg_catalog.repeat('x', 1001)
    )
  $$,
  '22023',
  'Lost comment cannot exceed 1000 characters',
  'mark_lost rejects an overlong comment'
);

select lives_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000817',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'credit_card',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date,
      100,
      12::smallint,
      'home_delivery',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 2,
      '  venda  '
    )
  $$,
  'mark_won creates a sale with payment and delivery details'
);
select is(
  (
    select count(*)::integer
    from public.sales
    where contact_id = '00000000-0000-0000-0000-000000000817'
  ),
  1,
  'mark_won inserts one sale'
);
select ok(
  (
    select seller_id = '00000000-0000-0000-0000-000000000801'
      and payment_method = 'credit_card'
      and down_payment = 100
      and installments = 12
      and delivery_type = 'home_delivery'
      and delivery_date = (
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 2
      )
      and note = 'venda'
      and sold_at = (
        (
          (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
          + time '12:00'
        ) at time zone 'America/Sao_Paulo'
      )
    from public.sales
    where contact_id = '00000000-0000-0000-0000-000000000817'
  ),
  'mark_won stores the assigned seller and normalized sale details'
);
select ok(
  (
    select contact.status = 'customer'
      and stage.system_kind = 'won'
      and contact.lost_reason_id is null
      and contact.lost_comment is null
      and contact.lost_at is null
      and contact.lost_variant_id is null
      and contact.lost_expected_price is null
      and contact.lost_where is null
      and not contact.lost_back_in_stock_alert
      and contact.recovery_date is null
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000000817'
  ),
  'mark_won changes stage and clears every lost field'
);
select is(
  (
    select quantity
    from public.product_variants
    where id = '00000000-0000-0000-0000-000000000831'
  ),
  1,
  'mark_won decrements the selected variant'
);
select is(
  (
    select movement.reason::text
    from public.stock_movements as movement
    join public.sales as sale on sale.id = movement.sale_id
    where sale.contact_id = '00000000-0000-0000-0000-000000000817'
  ),
  'sale',
  'mark_won creates a sale-reason stock movement'
);
select results_eq(
  $$
    select payload
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000817'
      and type = 'won'
  $$,
  $$
    values (
      pg_catalog.jsonb_build_object(
        'sale_id',
        (
          select id
          from public.sales
          where contact_id = '00000000-0000-0000-0000-000000000817'
        ),
        'product_id',
        '00000000-0000-0000-0000-000000000830',
        'product_label',
        (
          select pg_catalog.concat_ws(
            ' ',
            product.brand,
            product.model,
            product.version
          )
          from public.products as product
          where product.id = '00000000-0000-0000-0000-000000000830'
        ),
        'variant_id',
        '00000000-0000-0000-0000-000000000831',
        'variant_color',
        (
          select color
          from public.product_variants
          where id = '00000000-0000-0000-0000-000000000831'
        ),
        'value',
        1000::numeric,
        'payment_method',
        'credit_card',
        'installments',
        12,
        'delivery_date',
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 2
      )
    )
  $$,
  'mark_won records complete sale details in the activity payload'
);
select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000000817'
      and type = 'stage_changed'
  ),
  2,
  'mark_won records the lost-to-won stage change exactly once'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      null,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  '22023',
  'Sale value must be greater than zero',
  'mark_won rejects a null sale value'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000817',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  '22023',
  'Contact already has an unreverted sale',
  'mark_won rejects a contact with an unreverted sale'
);

select lives_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000820',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      900,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  'mark_won creates an unassigned contact sale'
);
select is(
  (
    select seller_id
    from public.sales
    where contact_id = '00000000-0000-0000-0000-000000000820'
  ),
  '00000000-0000-0000-0000-000000000803'::uuid,
  'mark_won attributes an unassigned contact sale to the caller'
);

select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000833',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  '22023',
  'Variant does not belong to product',
  'mark_won rejects a variant from another product'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      0,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  '22023',
  'Sale value must be greater than zero',
  'mark_won requires a positive sale value'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'pix',
      null
    )
  $$,
  '22023',
  'Sale date must be today or earlier',
  'mark_won requires a sale date'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 1
    )
  $$,
  '22023',
  'Sale date must be today or earlier',
  'mark_won rejects a future sale date'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date,
      -1
    )
  $$,
  '22023',
  'Down payment must be between zero and sale value',
  'mark_won rejects negative down payment'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date,
      1001
    )
  $$,
  '22023',
  'Down payment must be between zero and sale value',
  'mark_won rejects down payment above sale value'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'down_payment_card',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  '22023',
  'Down payment card requires a positive down payment',
  'down-payment card requires a positive down payment'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'cash',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date,
      null,
      2::smallint
    )
  $$,
  '22023',
  'Installments require card payment',
  'installments are restricted to card payments'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'credit_card',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date,
      null,
      25::smallint
    )
  $$,
  '22023',
  'Installments must be between 1 and 24',
  'installments must be between 1 and 24'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date,
      null,
      null,
      null,
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date - 1
    )
  $$,
  '22023',
  'Delivery date cannot be before sale date',
  'delivery date cannot precede the sale date'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000819',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000831',
      1000,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date,
      null,
      null,
      null,
      null,
      pg_catalog.repeat('x', 1001)
    )
  $$,
  '22023',
  'Sale note cannot exceed 1000 characters',
  'mark_won rejects an overlong note'
);
select throws_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000000818',
      '00000000-0000-0000-0000-000000000830',
      '00000000-0000-0000-0000-000000000832',
      1000,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  'P0001',
  'Variant out of stock',
  'out-of-stock error propagates from mark_won'
);
select is(
  (
    select count(*)::integer
    from public.sales
    where contact_id = '00000000-0000-0000-0000-000000000818'
  ),
  0,
  'out-of-stock sale is rolled back'
);
select is(
  (
    select stage.system_kind::text
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000000818'
  ),
  'new_lead',
  'out-of-stock contact stage remains unchanged'
);

select throws_ok(
  $$
    update public.sales
    set id = '00000000-0000-0000-0000-000000000898'
    where contact_id = '00000000-0000-0000-0000-000000000817'
  $$,
  '42501',
  'permission denied for table sales',
  'authenticated cannot update sale id'
);
select throws_ok(
  $$
    update public.sales
    set payment_method = 'cash'
    where contact_id = '00000000-0000-0000-0000-000000000817'
  $$,
  '42501',
  'permission denied for table sales',
  'authenticated cannot update payment method'
);
select throws_ok(
  $$
    update public.sales
    set down_payment = 101
    where contact_id = '00000000-0000-0000-0000-000000000817'
  $$,
  '42501',
  'permission denied for table sales',
  'authenticated cannot update down payment'
);
select throws_ok(
  $$
    update public.sales
    set installments = 11
    where contact_id = '00000000-0000-0000-0000-000000000817'
  $$,
  '42501',
  'permission denied for table sales',
  'authenticated cannot update installments'
);
select throws_ok(
  $$
    update public.sales
    set delivery_type = 'store_pickup'
    where contact_id = '00000000-0000-0000-0000-000000000817'
  $$,
  '42501',
  'permission denied for table sales',
  'authenticated cannot update delivery type'
);
select throws_ok(
  $$
    update public.sales
    set delivery_date = (
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date + 3
    )
    where contact_id = '00000000-0000-0000-0000-000000000817'
  $$,
  '42501',
  'permission denied for table sales',
  'authenticated cannot update delivery date'
);
select throws_ok(
  $$
    update public.sales
    set note = 'Changed'
    where contact_id = '00000000-0000-0000-0000-000000000817'
  $$,
  '42501',
  'permission denied for table sales',
  'authenticated cannot update sale note'
);

select is(
  (
    select quantity
    from public.product_variants
    where id = '00000000-0000-0000-0000-000000000832'
  ),
  0,
  'the lost contact variant is out of stock before deletion'
);
select lives_ok(
  $$
    delete from public.product_variants
    where id = '00000000-0000-0000-0000-000000000832'
  $$,
  'manager can delete a zero-stock lost contact variant'
);
select ok(
  (
    select lost_variant_id is null
      and lost_reason_id = (
        select id from public.lost_reasons where system_kind = 'unavailable'
      )
      and lost_comment = 'Deleted variant contact'
      and lost_expected_price = 1000
      and lost_where = 'Existing location'
      and not lost_back_in_stock_alert
      and recovery_date is not null
    from public.contacts
    where id = '00000000-0000-0000-0000-000000000825'
  ),
  'deleting the variant only nulls the lost variant reference'
);

select * from finish();
rollback;
