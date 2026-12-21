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
    'eddd0000-0000-4000-8000-000000000101',
    'stage-moves-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Stage Moves Admin"}'
  ),
  (
    'eddd0000-0000-4000-8000-000000000102',
    'stage-moves-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Stage Moves Seller"}'
  );

update public.profiles
set rr_enabled = true,
    rr_order = 1
where id = 'eddd0000-0000-4000-8000-000000000102';

insert into public.channels (id, provider, label)
values (
  'eddd0000-0000-4000-8000-000000000201',
  'baileys',
  'Stage moves test'
);

insert into public.pipeline_stages (
  id,
  name,
  phase,
  position,
  system_kind,
  active
)
values
  (
    'eddd0000-0000-4000-8000-000000000301',
    'Custom presales contact',
    'presales',
    2,
    null,
    true
  ),
  (
    'eddd0000-0000-4000-8000-000000000302',
    'Custom presales AI start',
    'presales',
    1001,
    null,
    true
  ),
  (
    'eddd0000-0000-4000-8000-000000000303',
    'Custom sales handoff',
    'sales',
    1000,
    null,
    true
  ),
  (
    'eddd0000-0000-4000-8000-000000000304',
    'Custom sales visit',
    'sales',
    1001,
    null,
    true
  ),
  (
    'eddd0000-0000-4000-8000-000000000305',
    'Custom sales attended',
    'sales',
    1002,
    null,
    true
  ),
  (
    'eddd0000-0000-4000-8000-000000000306',
    'Custom sales cancelled',
    'sales',
    1003,
    null,
    true
  ),
  (
    'eddd0000-0000-4000-8000-000000000307',
    'Inactive custom presales',
    'presales',
    1002,
    null,
    false
  ),
  (
    'eddd0000-0000-4000-8000-000000000308',
    'Inactive custom sales',
    'sales',
    1004,
    null,
    false
  );

select is(
  (select count(*)::integer from public.stage_move_rules),
  6,
  'six automatic movement rules are seeded'
);
select results_eq(
  $$
    select rule_key, stage_id
    from public.stage_move_rules
    order by rule_key
  $$,
  $$
    values
      ('ai_handoff'::text, null::uuid),
      ('ai_start'::text, null::uuid),
      ('new_contact'::text, null::uuid),
      ('visit_attended'::text, null::uuid),
      ('visit_cancelled'::text, null::uuid),
      ('visit_scheduled'::text, null::uuid)
  $$,
  'all seeded rules use the default destination'
);

select is(
  public.automatic_stage_id('new_contact'),
  (select id from public.pipeline_stages where system_kind = 'new_lead'),
  'new_contact defaults to the active new-lead stage'
);
select is(
  public.automatic_stage_id('ai_start'),
  (select id from public.pipeline_stages where system_kind = 'ai_handling'),
  'ai_start defaults to the active AI-handling stage'
);
select is(
  public.automatic_stage_id('ai_handoff'),
  (
    select stage.id
    from public.pipeline_stages as stage
    where stage.phase = 'sales'
      and stage.active
      and stage.system_kind is distinct from 'won'
      and stage.system_kind is distinct from 'lost'
    order by stage.position, stage.id
    limit 1
  ),
  'ai_handoff defaults to the earliest active non-terminal sales stage'
);
select is(
  public.automatic_stage_id('visit_scheduled'),
  (
    select id
    from public.pipeline_stages
    where system_kind = 'visit_scheduled'
  ),
  'visit_scheduled defaults to the active visit stage'
);
select is(
  public.automatic_stage_id('visit_attended'),
  (select id from public.pipeline_stages where system_kind = 'attended'),
  'visit_attended defaults to the active attended stage'
);
select is(
  public.automatic_stage_id('visit_cancelled'),
  (select id from public.pipeline_stages where system_kind = 'negotiating'),
  'visit_cancelled defaults to the active negotiating stage'
);
select is(
  public.automatic_stage_id('unknown_rule'),
  null::uuid,
  'unknown rules have no destination'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eddd0000-0000-4000-8000-000000000102","role":"authenticated"}',
  true
);

select is(
  (select count(*)::integer from public.stage_move_rules),
  6,
  'active sellers can read all movement rules'
);
select ok(
  pg_temp.sqlstate_is(
    $$insert into public.stage_move_rules (rule_key)
      values ('seller_inserted')$$,
    '42501'
  ),
  'sellers cannot insert movement rules'
);
select lives_ok(
  $$
    update public.stage_move_rules
    set stage_id = 'eddd0000-0000-4000-8000-000000000301'
    where rule_key = 'new_contact'
  $$,
  'seller updates are filtered by row-level security'
);
select is(
  (
    select stage_id
    from public.stage_move_rules
    where rule_key = 'new_contact'
  ),
  null::uuid,
  'seller updates leave movement rules unchanged'
);
select ok(
  pg_temp.sqlstate_is(
    $$delete from public.stage_move_rules where rule_key = 'new_contact'$$,
    '42501'
  ),
  'sellers cannot delete movement rules'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"eddd0000-0000-4000-8000-000000000101","role":"authenticated"}',
  true
);
select lives_ok(
  $$
    update public.stage_move_rules
    set stage_id = 'eddd0000-0000-4000-8000-000000000301'
    where rule_key = 'new_contact'
  $$,
  'admins can configure a valid movement destination'
);
select is(
  public.automatic_stage_id('new_contact'),
  'eddd0000-0000-4000-8000-000000000301'::uuid,
  'the configured active stage replaces the default'
);
select ok(
  pg_temp.sqlstate_is(
    $$insert into public.stage_move_rules (rule_key)
      values ('admin_inserted')$$,
    '42501'
  ),
  'admins cannot insert movement rules'
);
select ok(
  pg_temp.sqlstate_is(
    $$delete from public.stage_move_rules where rule_key = 'new_contact'$$,
    '42501'
  ),
  'admins cannot delete movement rules'
);
select lives_ok(
  $$
    update public.stage_move_rules
    set stage_id = null
    where rule_key = 'new_contact'
  $$,
  'admins can restore the default destination'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = 'eddd0000-0000-4000-8000-000000000303'
      where rule_key = 'new_contact'$$,
    '22023'
  ),
  'new_contact rejects a sales stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = 'eddd0000-0000-4000-8000-000000000303'
      where rule_key = 'ai_start'$$,
    '22023'
  ),
  'ai_start rejects a sales stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'new_lead')
      where rule_key = 'ai_handoff'$$,
    '22023'
  ),
  'ai_handoff rejects a presales stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'new_lead')
      where rule_key = 'visit_scheduled'$$,
    '22023'
  ),
  'visit_scheduled rejects a presales stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'new_lead')
      where rule_key = 'visit_attended'$$,
    '22023'
  ),
  'visit_attended rejects a presales stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'new_lead')
      where rule_key = 'visit_cancelled'$$,
    '22023'
  ),
  'visit_cancelled rejects a presales stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'qualified')
      where rule_key = 'new_contact'$$,
    '22023'
  ),
  'new_contact rejects the qualified stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'disqualified')
      where rule_key = 'ai_start'$$,
    '22023'
  ),
  'ai_start rejects the disqualified stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = 'eddd0000-0000-4000-8000-000000000302'
      where rule_key = 'ai_start'$$,
    '22023'
  ),
  'ai_start rejects a presales stage after qualified'
);
select lives_ok(
  $$
    update public.stage_move_rules
    set stage_id = 'eddd0000-0000-4000-8000-000000000301'
    where rule_key = 'ai_start'
  $$,
  'ai_start accepts a presales stage before qualified'
);
update public.pipeline_stages
set position = 1000
where id = 'eddd0000-0000-4000-8000-000000000301';
select is(
  public.automatic_stage_id('ai_start'),
  (
    select stage.id
    from public.pipeline_stages as stage
    where stage.system_kind = 'ai_handling'
      and stage.active
    limit 1
  ),
  'a configured stage reordered after qualified falls back to ai_handling'
);
update public.pipeline_stages
set position = 2
where id = 'eddd0000-0000-4000-8000-000000000301';

select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'won')
      where rule_key = 'ai_handoff'$$,
    '22023'
  ),
  'ai_handoff rejects the won stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'lost')
      where rule_key = 'ai_handoff'$$,
    '22023'
  ),
  'ai_handoff rejects the lost stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'won')
      where rule_key = 'visit_scheduled'$$,
    '22023'
  ),
  'visit_scheduled rejects the won stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'lost')
      where rule_key = 'visit_scheduled'$$,
    '22023'
  ),
  'visit_scheduled rejects the lost stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'won')
      where rule_key = 'visit_attended'$$,
    '22023'
  ),
  'visit_attended rejects the won stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'lost')
      where rule_key = 'visit_attended'$$,
    '22023'
  ),
  'visit_attended rejects the lost stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'won')
      where rule_key = 'visit_cancelled'$$,
    '22023'
  ),
  'visit_cancelled rejects the won stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = (select id from public.pipeline_stages where system_kind = 'lost')
      where rule_key = 'visit_cancelled'$$,
    '22023'
  ),
  'visit_cancelled rejects the lost stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = 'eddd0000-0000-4000-8000-000000000307'
      where rule_key = 'new_contact'$$,
    '22023'
  ),
  'new_contact rejects an inactive stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = 'eddd0000-0000-4000-8000-000000000307'
      where rule_key = 'ai_start'$$,
    '22023'
  ),
  'ai_start rejects an inactive stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = 'eddd0000-0000-4000-8000-000000000308'
      where rule_key = 'ai_handoff'$$,
    '22023'
  ),
  'ai_handoff rejects an inactive stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = 'eddd0000-0000-4000-8000-000000000308'
      where rule_key = 'visit_scheduled'$$,
    '22023'
  ),
  'visit_scheduled rejects an inactive stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = 'eddd0000-0000-4000-8000-000000000308'
      where rule_key = 'visit_attended'$$,
    '22023'
  ),
  'visit_attended rejects an inactive stage'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.stage_move_rules
      set stage_id = 'eddd0000-0000-4000-8000-000000000308'
      where rule_key = 'visit_cancelled'$$,
    '22023'
  ),
  'visit_cancelled rejects an inactive stage'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

update public.stage_move_rules
set stage_id = case rule_key
  when 'new_contact' then 'eddd0000-0000-4000-8000-000000000301'::uuid
  when 'ai_start' then 'eddd0000-0000-4000-8000-000000000301'::uuid
  when 'ai_handoff' then 'eddd0000-0000-4000-8000-000000000303'::uuid
  when 'visit_scheduled' then 'eddd0000-0000-4000-8000-000000000304'::uuid
  when 'visit_attended' then 'eddd0000-0000-4000-8000-000000000305'::uuid
  when 'visit_cancelled' then 'eddd0000-0000-4000-8000-000000000306'::uuid
end;

select is(
  public.automatic_stage_id('ai_handoff'),
  'eddd0000-0000-4000-8000-000000000303'::uuid,
  'ai_handoff uses its configured sales stage'
);
select is(
  public.automatic_stage_id('visit_scheduled'),
  'eddd0000-0000-4000-8000-000000000304'::uuid,
  'visit_scheduled uses its configured sales stage'
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id
)
values (
  'eddd0000-0000-4000-8000-000000000401',
  'Configured handoff contact',
  '+5511993300001',
  'eddd0000-0000-4000-8000-000000000301',
  'none',
  null
);

insert into public.conversations (id, channel_id, contact_id, inbox)
values (
  'eddd0000-0000-4000-8000-000000000501',
  'eddd0000-0000-4000-8000-000000000201',
  'eddd0000-0000-4000-8000-000000000401',
  'sales'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      'eddd0000-0000-4000-8000-000000000501',
      'human_request',
      false,
      null,
      pg_catalog.now(),
      null
    )
  $$,
  'handoff_contact accepts a configured destination'
);
select is(
  (
    select stage_id
    from public.contacts
    where id = 'eddd0000-0000-4000-8000-000000000401'
  ),
  'eddd0000-0000-4000-8000-000000000303'::uuid,
  'handoff_contact moves the contact to the configured stage'
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id
)
values
  (
    'eddd0000-0000-4000-8000-000000000402',
    'Configured scheduled visit',
    '+5511993300002',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    'eddd0000-0000-4000-8000-000000000102'
  ),
  (
    'eddd0000-0000-4000-8000-000000000403',
    'Configured attended visit',
    '+5511993300003',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    'eddd0000-0000-4000-8000-000000000102'
  ),
  (
    'eddd0000-0000-4000-8000-000000000404',
    'Configured no-show visit',
    '+5511993300004',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    'eddd0000-0000-4000-8000-000000000102'
  );

select set_config(
  'test.stage_move_rules.visit_date',
  (
    select candidate::text
    from (
      select
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
          + day_offset as candidate
      from pg_catalog.generate_series(1, 30) as days(day_offset)
    ) as dates
    where extract(isodow from candidate)::integer between 1 and 6
      and not exists (
        select 1
        from public.holidays as holiday
        where holiday.date = candidate
      )
    order by candidate
    limit 1
  ),
  true
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eddd0000-0000-4000-8000-000000000102","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    select public.schedule_visit(
      'eddd0000-0000-4000-8000-000000000402',
      (
        (
          current_setting('test.stage_move_rules.visit_date')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  'schedule_visit accepts a configured destination'
);
select is(
  (
    select stage_id
    from public.contacts
    where id = 'eddd0000-0000-4000-8000-000000000402'
  ),
  'eddd0000-0000-4000-8000-000000000304'::uuid,
  'schedule_visit moves the contact to the configured visit stage'
);
select lives_ok(
  $$
    select public.cancel_visit(
      (
        select id
        from public.visits
        where contact_id = 'eddd0000-0000-4000-8000-000000000402'
          and status = 'scheduled'
      )
    )
  $$,
  'cancel_visit accepts a contact in the configured visit stage'
);
select is(
  (
    select stage_id
    from public.contacts
    where id = 'eddd0000-0000-4000-8000-000000000402'
  ),
  'eddd0000-0000-4000-8000-000000000306'::uuid,
  'cancel_visit moves a configured visit to the configured cancel stage'
);

select lives_ok(
  $$
    select public.schedule_visit(
      'eddd0000-0000-4000-8000-000000000403',
      (
        (
          current_setting('test.stage_move_rules.visit_date')::date::timestamp
          + time '11:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  'schedule_visit creates a visit for the attended destination test'
);

reset role;
update public.visits
set starts_at = pg_catalog.now() - interval '1 hour'
where contact_id = 'eddd0000-0000-4000-8000-000000000403'
  and status = 'scheduled';
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eddd0000-0000-4000-8000-000000000102","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    select public.mark_visit_attended(
      (
        select id
        from public.visits
        where contact_id = 'eddd0000-0000-4000-8000-000000000403'
      )
    )
  $$,
  'mark_visit_attended accepts a configured attended destination'
);
select is(
  (
    select stage_id
    from public.contacts
    where id = 'eddd0000-0000-4000-8000-000000000403'
  ),
  'eddd0000-0000-4000-8000-000000000305'::uuid,
  'mark_visit_attended moves the contact to the configured stage'
);

select lives_ok(
  $$
    select public.schedule_visit(
      'eddd0000-0000-4000-8000-000000000404',
      (
        (
          current_setting('test.stage_move_rules.visit_date')::date::timestamp
          + time '12:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  'schedule_visit creates a visit for the no-show destination test'
);

reset role;
update public.visits
set starts_at = pg_catalog.now() - interval '1 hour'
where contact_id = 'eddd0000-0000-4000-8000-000000000404'
  and status = 'scheduled';
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eddd0000-0000-4000-8000-000000000102","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    select public.mark_visit_no_show(
      (
        select id
        from public.visits
        where contact_id = 'eddd0000-0000-4000-8000-000000000404'
      )
    )
  $$,
  'mark_visit_no_show accepts a configured cancel destination'
);
select is(
  (
    select stage_id
    from public.contacts
    where id = 'eddd0000-0000-4000-8000-000000000404'
  ),
  'eddd0000-0000-4000-8000-000000000306'::uuid,
  'mark_visit_no_show moves a configured visit to the cancel stage'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id
)
values (
  'eddd0000-0000-4000-8000-000000000405',
  'Disqualified visit protection',
  '+5511993300005',
  (select id from public.pipeline_stages where system_kind = 'disqualified'),
  'none',
  null
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.contacts
      set stage_id = 'eddd0000-0000-4000-8000-000000000304'
      where id = 'eddd0000-0000-4000-8000-000000000405'$$,
    '22023'
  ),
  'disqualified contacts cannot move to the configured visit stage'
);

update public.pipeline_stages
set active = false
where id = 'eddd0000-0000-4000-8000-000000000304';

select is(
  public.automatic_stage_id('visit_scheduled'),
  (
    select id
    from public.pipeline_stages
    where system_kind = 'visit_scheduled'
  ),
  'inactive configured destinations fall back to the active default'
);

select public.ingest_inbound_message(
  'eddd0000-0000-4000-8000-000000000201',
  '{
    "providerMessageId":"stage-move-inbound-001",
    "chatJid":"5511993300006@s.whatsapp.net",
    "phoneE164":"+5511993300006",
    "fromMe":false,
    "timestamp":"2026-12-21T12:00:00Z",
    "pushName":"Configured inbound lead",
    "type":"text",
    "body":"Oi!",
    "caption":null,
    "media":null,
    "location":null,
    "quotedProviderMessageId":null,
    "adReferral":null
  }'::jsonb
);

select is(
  (
    select contact.stage_id
    from public.contacts as contact
    where contact.wa_jid = '5511993300006@s.whatsapp.net'
  ),
  'eddd0000-0000-4000-8000-000000000301'::uuid,
  'inbound contacts enter the configured new_contact stage'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eddd0000-0000-4000-8000-000000000102","role":"authenticated"}',
  true
);
select is(
  public.start_conversation(null, '+5511993300007', 'Configured start lead')
    is not null,
  true,
  'start_conversation creates a new contact'
);
select is(
  (
    select contact.stage_id
    from public.contacts as contact
    where contact.phone_e164 = '+5511993300007'
  ),
  'eddd0000-0000-4000-8000-000000000301'::uuid,
  'start_conversation uses the configured new_contact stage'
);

select finish();
rollback;
