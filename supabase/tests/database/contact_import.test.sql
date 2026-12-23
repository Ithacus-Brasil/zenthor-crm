begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

create function pg_temp.contact_import_sqlstate_is(
  p_sql text,
  p_expected text
)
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
values ('contact_import_custom', 'Perfil Personalizado de Importação', false);

insert into public.role_permissions (role_key, permission_key)
values ('contact_import_custom', 'contacts.import');

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000015001',
    'contact-import-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Import Admin Fixture"}'
  ),
  (
    '00000000-0000-0000-0000-000000015002',
    'seller-import@example.test',
    '{"role":"seller"}',
    '{"full_name":"Vendedor Ágil"}'
  ),
  (
    '00000000-0000-0000-0000-000000015003',
    'manager-import@example.test',
    '{"role":"manager"}',
    '{"full_name":"Manager Import Fixture"}'
  ),
  (
    '00000000-0000-0000-0000-000000015004',
    'custom-import@example.test',
    '{"role":"contact_import_custom"}',
    '{"full_name":"Custom Role Import"}'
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
    '00000000-0000-0000-0000-000000015011',
    'Pré-venda Importada',
    'presales',
    900,
    null,
    true
  ),
  (
    '00000000-0000-0000-0000-000000015012',
    'Outra Etapa Importada',
    'presales',
    901,
    null,
    true
  );

insert into public.source_details (id, source_type, label, active)
values (
  '00000000-0000-0000-0000-000000015021',
  'seeds',
  'Fonte de Teste Importada',
  true
);

insert into public.products (id, brand, model, version, price, active)
values
  (
    '00000000-0000-0000-0000-000000015031',
    'Fixture',
    'Scooter Ágil',
    'Pro',
    100,
    true
  ),
  (
    '00000000-0000-0000-0000-000000015032',
    'Outra Fixture',
    'Scooter Ágil',
    null,
    100,
    true
  ),
  (
    '00000000-0000-0000-0000-000000015033',
    'Fixture',
    'Modelo Único',
    null,
    100,
    true
  );

insert into public.tags (id, name)
values ('00000000-0000-0000-0000-000000015041', 'Etiqueta Café');

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  source_type,
  source_detail_id,
  model_interest_id,
  notes
)
values (
  '00000000-0000-0000-0000-000000015101',
  null,
  '+155500015101',
  (select id from public.pipeline_stages where system_kind = 'new_lead'),
  'none',
  null,
  null,
  null,
  null,
  'Observação anterior'
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  city,
  stage_id,
  assignee_kind,
  assignee_user_id,
  source_type,
  source_detail_id,
  model_interest_id,
  notes
)
values (
  '00000000-0000-0000-0000-000000015102',
  'Nome Preservado',
  '+155500015102',
  'Cidade Preservada',
  (select id from public.pipeline_stages where system_kind = 'qualified'),
  'user',
  '00000000-0000-0000-0000-000000015002',
  'nets',
  (
    select id
    from public.source_details
    where source_type = 'nets' and label = 'Meta Ads'
    limit 1
  ),
  '00000000-0000-0000-0000-000000015031',
  'Texto existente'
),
(
  '00000000-0000-0000-0000-000000015103',
  'Contato com vendedor preservado',
  '+155500015103',
  null,
  (select id from public.pipeline_stages where system_kind = 'qualified'),
  'user',
  '00000000-0000-0000-0000-000000015002',
  null,
  null,
  null,
  'Texto preservado'
);

insert into public.contacts (id, phone_e164, stage_id)
values
  (
    '00000000-0000-0000-0000-000000015201',
    '+551160000010',
    (select id from public.pipeline_stages where system_kind = 'new_lead')
  ),
  (
    '00000000-0000-0000-0000-000000015202',
    '+5511960000011',
    (select id from public.pipeline_stages where system_kind = 'new_lead')
  ),
  (
    '00000000-0000-0000-0000-000000015203',
    null,
    (select id from public.pipeline_stages where system_kind = 'new_lead')
  ),
  (
    '00000000-0000-0000-0000-000000015204',
    null,
    (select id from public.pipeline_stages where system_kind = 'new_lead')
  );

update public.contacts
set wa_jid = '551160000012@s.whatsapp.net'
where id = '00000000-0000-0000-0000-000000015203';

update public.contacts
set wa_jid = '5511960000013@s.whatsapp.net'
where id = '00000000-0000-0000-0000-000000015204';

insert into public.contacts (id, phone_e164, wa_jid, anonymized_at)
values (
  '00000000-0000-0000-0000-000000015205',
  '+551160000014',
  '551160000014@s.whatsapp.net',
  pg_catalog.now()
);

insert into public.contacts (id, phone_e164, wa_jid)
values
  (
    '00000000-0000-0000-0000-000000015206',
    '+551160000015',
    null
  ),
  (
    '00000000-0000-0000-0000-000000015207',
    null,
    '5511960000015@s.whatsapp.net'
  );

select ok(
  public.has_permission('contacts.import') is false,
  'service role has no contacts.import permission'
);
select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.import_contacts(jsonb)',
    'EXECUTE'
  ),
  'anon cannot execute import_contacts'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000015002","role":"authenticated"}',
  true
);
set local role authenticated;
select ok(
  pg_temp.contact_import_sqlstate_is(
    $$select public.import_contacts('[{"row":2,"phone":"+5511990000000"}]'::jsonb)$$,
    '42501'
  ),
  'seller cannot import contacts'
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000015003","role":"authenticated"}',
  true
);
set local role authenticated;
select ok(
  pg_temp.contact_import_sqlstate_is(
    $$select public.import_contacts('[{"row":2,"phone":"+5511990000000"}]'::jsonb)$$,
    '42501'
  ),
  'manager cannot import contacts'
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000015004","role":"authenticated"}',
  true
);
set local role authenticated;
select is(
  public.import_contacts(
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'row', 23,
        'phone', '+5511990000099',
        'seller', 'Vendedor Ágil'
      )
    )
  ),
  pg_catalog.jsonb_build_object(
    'created',
    0,
    'updated',
    0,
    'errors',
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'row',
        23,
        'field',
        'seller',
        'message',
        'Sem permissão para atribuir vendedor.'
      )
    )
  ),
  'an importer without contacts.reassign gets a seller row error'
);
select is(
  public.import_contacts(
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'row', 24,
        'phone', '+155500015103',
        'seller', 'seller-import@example.test',
        'city', 'Cidade atualizada'
      )
    )
  ),
  '{"created":0,"updated":1,"errors":[]}'::jsonb,
  'an importer without contacts.reassign can enrich a contact already assigned to that seller'
);
reset role;
select is(
  (
    select city
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015103'
  ),
  'Cidade atualizada',
  'an assigned contact still receives other imported fields'
);
select is(
  (
    select assignee_user_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015103'
  ),
  '00000000-0000-0000-0000-000000015002'::uuid,
  'an assigned contact keeps its seller during import'
);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select ok(
  (
    select imported_at is null
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015101'
  ),
  'contacts created outside the importer keep imported_at null'
);

create temporary table contact_import_job_baseline as
select pg_catalog.count(*)::integer as count
from public.jobs;
grant select on contact_import_job_baseline to authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000015001","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  public.import_contacts(
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'row', 2,
        'phone', '+5511990000000',
        'name', 'Contato Importado',
        'stage', 'pre-venda importada',
        'seller', 'vendedor agil',
        'source', 'fonte de teste importada',
        'city', 'Cidade de Teste',
        'model', 'fixture scooter agil pro',
        'notes', 'Nota inicial do CSV',
        'tags', pg_catalog.jsonb_build_array(
          'etiqueta cafe',
          'Nova Etiqueta Importada'
        )
      )
    )
  ),
  '{"created":1,"updated":0,"errors":[]}'::jsonb,
  'admin creates a contact with mapped fields'
);

select is(
  (
    select contact.name
    from public.contacts as contact
    where contact.phone_e164 = '+5511990000000'
  ),
  'Contato Importado',
  'the imported contact stores its name'
);
select is(
  (
    select contact.stage_id
    from public.contacts as contact
    where contact.phone_e164 = '+5511990000000'
  ),
  '00000000-0000-0000-0000-000000015011'::uuid,
  'stage matching ignores case and accents'
);
select is(
  (
    select contact.assignee_user_id
    from public.contacts as contact
    where contact.phone_e164 = '+5511990000000'
  ),
  '00000000-0000-0000-0000-000000015002'::uuid,
  'seller matching ignores case and accents'
);
select is(
  (
    select contact.source_detail_id
    from public.contacts as contact
    where contact.phone_e164 = '+5511990000000'
  ),
  '00000000-0000-0000-0000-000000015021'::uuid,
  'source matching ignores case and accents'
);
select is(
  (
    select contact.model_interest_id
    from public.contacts as contact
    where contact.phone_e164 = '+5511990000000'
  ),
  '00000000-0000-0000-0000-000000015031'::uuid,
  'full brand, model, and version matching ignores accents'
);
select is(
  (
    select contact.city
    from public.contacts as contact
    where contact.phone_e164 = '+5511990000000'
  ),
  'Cidade de Teste',
  'the imported contact stores its city'
);
select is(
  (
    select contact.notes
    from public.contacts as contact
    where contact.phone_e164 = '+5511990000000'
  ),
  'Nota inicial do CSV',
  'new contacts keep the notes text without an enrichment prefix'
);
select ok(
  (
    select contact.imported_at is not null
    from public.contacts as contact
    where contact.phone_e164 = '+5511990000000'
  ),
  'newly imported contacts record imported_at'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.contact_tags as contact_tag
    join public.contacts as contact on contact.id = contact_tag.contact_id
    where contact.phone_e164 = '+5511990000000'
  ),
  2,
  'existing and newly created tags are attached'
);
select is(
  public.import_contacts(
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'row', 2,
        'phone', '+5511990000000',
        'tags', pg_catalog.jsonb_build_array(
          'Etiqueta Café',
          'Nova Etiqueta Importada'
        )
      )
    )
  ) -> 'updated',
  '1'::jsonb,
  'reimporting existing tags updates the contact'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.contact_tags as contact_tag
    join public.contacts as contact on contact.id = contact_tag.contact_id
    where contact.phone_e164 = '+5511990000000'
  ),
  2,
  'reimporting tags does not create duplicate associations'
);
select is(
  (
    select tag.color
    from public.tags as tag
    where tag.name = 'Nova Etiqueta Importada'
  ),
  '#64748b',
  'new tags use the default colour'
);
select is(
  (
    select activity.actor_kind::text
    from public.activities as activity
    join public.contacts as contact on contact.id = activity.contact_id
    where contact.phone_e164 = '+5511990000000'
      and activity.type = 'created'
    order by activity.id desc
    limit 1
  ),
  'user',
  'contact creation activity is attributed to the importing admin'
);
select is(
  (
    select activity.actor_id
    from public.activities as activity
    join public.contacts as contact on contact.id = activity.contact_id
    where contact.phone_e164 = '+5511990000000'
      and activity.type = 'created'
    order by activity.id desc
    limit 1
  ),
  '00000000-0000-0000-0000-000000015001'::uuid,
  'contact creation activity stores the importing admin id'
);

reset role;
select is(
  (
    select pg_catalog.count(*)::integer
    from public.jobs
  ),
  (select count from contact_import_job_baseline),
  'contact import creates no jobs'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.conversations
    where contact_id = (
      select id
      from public.contacts
      where phone_e164 = '+5511990000000'
    )
  ),
  0,
  'contact import creates no conversations'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    where conversation.contact_id = (
      select id
      from public.contacts
      where phone_e164 = '+5511990000000'
    )
  ),
  0,
  'contact import creates no messages'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.scheduled_messages
    where contact_id = (
      select id
      from public.contacts
      where phone_e164 = '+5511990000000'
    )
  ),
  0,
  'contact import creates no scheduled messages'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.cadence_runs
    where contact_id = (
      select id
      from public.contacts
      where phone_e164 = '+5511990000000'
    )
  ),
  0,
  'contact import creates no cadence runs'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.tasks
    where contact_id = (
      select id
      from public.contacts
      where phone_e164 = '+5511990000000'
    )
  ),
  0,
  'contact import creates no tasks'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications
    where contact_id = (
      select id
      from public.contacts
      where phone_e164 = '+5511990000000'
    )
  ),
  0,
  'contact import creates no notifications'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.ai_turns as turn
    join public.conversations as conversation
      on conversation.id = turn.conversation_id
    where conversation.contact_id = (
      select id
      from public.contacts
      where phone_e164 = '+5511990000000'
    )
  ),
  0,
  'contact import creates no AI turns'
);
select is(
  (
    select first_inbound_at
    from public.contacts
    where phone_e164 = '+5511990000000'
  ),
  null,
  'first_inbound_at remains null'
);
select is(
  (
    select first_response_at
    from public.contacts
    where phone_e164 = '+5511990000000'
  ),
  null,
  'first_response_at remains null'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000015001","role":"authenticated"}',
  true
);
set local role authenticated;
select public.import_contacts(
  pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object(
      'row', 17,
      'phone', '+5511990000006',
      'stage', (
        select name
        from public.pipeline_stages
        where system_kind = 'negotiating'
      )
    )
  )
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is(
  (
    select last_outbound_at
    from public.contacts
    where phone_e164 = '+5511990000006'
  ),
  null,
  'an imported contact has no last_outbound_at'
);
set local role service_role;
select public.process_follow_ups('2030-01-02 15:00:00+00');
reset role;
select is(
  (
    select pg_catalog.count(*)::integer
    from public.cadence_runs
    where contact_id = (
      select id
      from public.contacts
      where phone_e164 = '+5511990000006'
    )
  ),
  0,
  'follow-up processing does not start a cadence for an imported contact without last_outbound_at'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000015001","role":"authenticated"}',
  true
);
set local role authenticated;
select is(
  public.import_contacts(
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'row', 3,
        'phone', '+155500015101',
        'name', 'Nome preenchido',
        'stage', 'Outra Etapa Importada',
        'seller', 'seller-import@example.test',
        'source', 'FONTE DE TESTE IMPORTADA',
        'city', 'Cidade preenchida',
        'model', 'Modelo Único',
        'notes', 'Nota nova',
        'tags', '[]'::jsonb
      )
    )
  ),
  '{"created":0,"updated":1,"errors":[]}'::jsonb,
  'admin enriches an existing contact'
);
select is(
  (
    select name
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015101'
  ),
  'Nome preenchido',
  'enrichment fills an empty name'
);
select is(
  (
    select city
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015101'
  ),
  'Cidade preenchida',
  'enrichment fills an empty city'
);
select is(
  (
    select model_interest_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015101'
  ),
  '00000000-0000-0000-0000-000000015033'::uuid,
  'model-only matching succeeds when unique'
);
select is(
  (
    select stage_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015101'
  ),
  '00000000-0000-0000-0000-000000015012'::uuid,
  'enrichment updates an eligible presales stage'
);
select is(
  (
    select assignee_user_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015101'
  ),
  '00000000-0000-0000-0000-000000015002'::uuid,
  'enrichment assigns a seller only when the contact is unassigned'
);
select is(
  (
    select source_detail_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015101'
  ),
  '00000000-0000-0000-0000-000000015021'::uuid,
  'enrichment fills an empty source'
);
select is(
  (
    select notes
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015101'
  ),
  E'Observação anterior\n\nImportado do uCars: Nota nova',
  'enrichment appends notes with the required prefix'
);
select ok(
  (
    select imported_at is not null
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015101'
  ),
  'enriched contacts record imported_at'
);

select is(
  public.import_contacts(
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'row', 4,
        'phone', '+155500015102',
        'name', 'Nome substituto',
        'stage', 'Outra Etapa Importada',
        'seller', 'manager-import@example.test',
        'source', 'Fonte de Teste Importada',
        'city', 'Cidade substituta',
        'model', 'Modelo Único',
        'notes', 'Nota adicional',
        'tags', '[]'::jsonb
      )
    )
  ),
  '{"created":0,"updated":1,"errors":[]}'::jsonb,
  'a matched contact with existing values can still receive an import note'
);
select is(
  (
    select name
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015102'
  ),
  'Nome Preservado',
  'enrichment does not overwrite an existing name'
);
select is(
  (
    select city
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015102'
  ),
  'Cidade Preservada',
  'enrichment does not overwrite an existing city'
);
select is(
  (
    select model_interest_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015102'
  ),
  '00000000-0000-0000-0000-000000015031'::uuid,
  'enrichment does not overwrite an existing model'
);
select is(
  (
    select source_type::text || ':' || source_detail_id::text
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015102'
  ),
  (
    select 'nets:' || id::text
    from public.source_details
    where source_type = 'nets' and label = 'Meta Ads'
    limit 1
  ),
  'enrichment does not overwrite an existing source'
);
select is(
  (
    select stage_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015102'
  ),
  (select id from public.pipeline_stages where system_kind = 'qualified'),
  'enrichment does not move a contact out of a later presales stage'
);
select is(
  (
    select assignee_user_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015102'
  ),
  '00000000-0000-0000-0000-000000015002'::uuid,
  'enrichment does not overwrite an existing seller'
);
select is(
  (
    select notes
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015102'
  ),
  E'Texto existente\n\nImportado do uCars: Nota adicional',
  'enrichment preserves existing notes and appends the import'
);

select is(
  (
    public.import_contacts(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'row', 5,
          'phone', '+5511990000001',
          'name', 'Contato com campos desconhecidos',
          'stage', 'Etapa inexistente',
          'seller', 'Pessoa inexistente',
          'source', 'Origem inexistente',
          'city', 'Cidade preservada',
          'model', 'Modelo inexistente',
          'tags', '[]'::jsonb
        )
      )
    ) -> 'errors' -> 0 ->> 'row'
  ),
  '5',
  'unknown lookup errors retain the CSV row number'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.contacts
    where phone_e164 = '+5511990000001'
      and name = 'Contato com campos desconhecidos'
      and city = 'Cidade preservada'
      and stage_id is null
      and assignee_kind = 'none'
      and source_type is null
      and model_interest_id is null
  ),
  1,
  'unknown lookup fields do not block other fields from importing'
);
select is(
  (
    select pg_catalog.array_agg(error.value ->> 'field' order by error.ordinality)
    from pg_catalog.jsonb_array_elements(
      public.import_contacts(
        pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', 6,
            'phone', '+5511990000002',
            'stage', 'Etapa inexistente',
            'seller', 'Pessoa inexistente',
            'source', 'Origem inexistente',
            'model', 'Modelo inexistente'
          )
        )
      ) -> 'errors'
    ) with ordinality as error(value, ordinality)
  ),
  array['stage', 'seller', 'source', 'model']::text[],
  'unknown stage, seller, source, and model return field errors'
);

select ok(
  pg_temp.contact_import_sqlstate_is(
    $query$
      select public.import_contacts(
        (
          select pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'row', row_number + 1,
              'phone', '+5511990000000'
            )
          )
          from pg_catalog.generate_series(1, 501) as rows(row_number)
        )
      )
    $query$,
    '22023'
  ),
  'batches over 500 rows are rejected'
);

select is(
  public.import_contacts(
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'row', 7,
        'phone', '+5511960000010',
        'name', 'CSV com nono dígito'
      ),
      pg_catalog.jsonb_build_object(
        'row', 8,
        'phone', '+551160000011',
        'name', 'CSV sem nono dígito'
      ),
      pg_catalog.jsonb_build_object(
        'row', 9,
        'phone', '+5511960000012',
        'name', 'CSV com nono dígito no JID'
      ),
      pg_catalog.jsonb_build_object(
        'row', 10,
        'phone', '+551160000013',
        'name', 'CSV sem nono dígito no JID'
      )
    )
  ),
  '{"created":0,"updated":4,"errors":[]}'::jsonb,
  'Brazilian mobile matching handles both ninth-digit directions on phone and JID'
);
select is(
  (
    select phone_e164
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015201'
  ),
  '+551160000010',
  'CSV with the ninth digit preserves the contact phone without it'
);
select is(
  (
    select phone_e164
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015202'
  ),
  '+5511960000011',
  'CSV without the ninth digit preserves the contact phone with it'
);
select is(
  (
    select name
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015203'
  ),
  'CSV com nono dígito no JID',
  'CSV with the ninth digit matches a JID without it'
);
select is(
  (
    select name
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015204'
  ),
  'CSV sem nono dígito no JID',
  'CSV without the ninth digit matches a JID with it'
);

select is(
  (
    public.import_contacts(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'row', 11,
          'phone', '+5511960000015',
          'name', 'Não deve ser aplicado'
        )
      )
    ) -> 'errors' -> 0 ->> 'field'
  ),
  'phone',
  'multiple matching contacts return a phone error'
);
select is(
  (
    public.import_contacts(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'row', 12,
          'phone', '+5511960000014',
          'name', 'Não deve enriquecer anonimizado'
        )
      )
    ) -> 'errors' -> 0 ->> 'field'
  ),
  'phone',
  'a matching anonymized contact returns a phone error'
);
select is(
  (
    select name
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015205'
  ),
  null,
  'anonymized contacts are never enriched'
);

select is(
  (
    public.import_contacts(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'row', 13,
          'phone', 'not-e164',
          'name', 'Linha inválida'
        ),
        pg_catalog.jsonb_build_object(
          'row', 14,
          'phone', '+5511990000003',
          'name', 'Linha válida'
        )
      )
    ) -> 'created'
  ),
  '1'::jsonb,
  'a bad row does not prevent a valid row from importing'
);
select is(
  (
    public.import_contacts(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'row', 15,
          'phone', '+5511990000004',
          'stage', (
            select name
            from public.pipeline_stages
            where system_kind = 'won'
          )
        )
      )
    ) -> 'errors' -> 0 ->> 'field'
  ),
  'stage',
  'won stages are rejected as a field error'
);
select is(
  (
    public.import_contacts(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'row', 16,
          'phone', '+5511990000005',
          'stage', (
            select name
            from public.pipeline_stages
            where system_kind = 'lost'
          )
        )
      )
    ) -> 'errors' -> 0 ->> 'field'
  ),
  'stage',
  'lost stages are rejected as a field error'
);
select is(
  (
    public.import_contacts(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'row', 17,
          'phone', '+5511990000007',
          'stage', (
            select name
            from public.pipeline_stages
            where system_kind = 'visit_scheduled'
          )
        )
      )
    ) -> 'errors' -> 0 ->> 'field'
  ),
  'stage',
  'visit_scheduled stages are rejected as a field error'
);
select is(
  (
    public.import_contacts(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'row', 18,
          'phone', '+5511990000008',
          'stage', (
            select name
            from public.pipeline_stages
            where system_kind = 'attended'
          )
        )
      )
    ) -> 'errors' -> 0 ->> 'field'
  ),
  'stage',
  'attended stages are rejected as a field error'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.contacts
    where phone_e164 in (
        '+5511990000004',
        '+5511990000005',
        '+5511990000007',
        '+5511990000008'
      )
      and stage_id is null
  ),
  4,
  'contacts can be created while rejected stage fields are skipped'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
update public.automation_messages
set enabled = true
where code = 'M9';
insert into public.contacts (id, phone_e164, last_outbound_at)
values (
  '00000000-0000-0000-0000-000000015301',
  '+5511990000077',
  pg_catalog.now() - interval '2 days'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000015001","role":"authenticated"}',
  true
);
set local role authenticated;
select is(
  public.import_contacts(
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'row', 30,
        'phone', '+5511990000077',
        'stage', (
          select name
          from public.pipeline_stages
          where system_kind = 'negotiating'
        ),
        'seller', 'seller-import@example.test'
      )
    )
  ),
  '{"created":0,"updated":1,"errors":[]}'::jsonb,
  'a history contact is enriched into negotiation with a seller'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select public.process_follow_ups(pg_catalog.now());
select is(
  (
    select pg_catalog.count(*)::integer
    from public.cadence_runs
    where contact_id = '00000000-0000-0000-0000-000000015301'
  ),
  0,
  'an outbound message older than the import does not start M9'
);

update public.contacts
set imported_at = pg_catalog.now() - interval '3 days'
where id = '00000000-0000-0000-0000-000000015301';
select public.process_follow_ups(pg_catalog.now());
select is(
  (
    select pg_catalog.count(*)::integer
    from public.cadence_runs
    where contact_id = '00000000-0000-0000-0000-000000015301'
  ),
  1,
  'an outbound message after the import starts M9 as usual'
);

insert into public.contacts (id, phone_e164, notes)
values (
  '00000000-0000-0000-0000-000000015302',
  '+551134567890',
  'Fixo'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000015001","role":"authenticated"}',
  true
);
set local role authenticated;
select is(
  public.import_contacts(
    '[{"row":31,"phone":"+5511934567890","notes":"Celular"}]'::jsonb
  ),
  '{"created":1,"updated":0,"errors":[]}'::jsonb,
  'a mobile number is not matched to the landline without the 9'
);
select is(
  public.import_contacts(
    '[{"row":32,"phone":"+5511990000077","notes":"Nota repetida"}]'::jsonb
  ) -> 'updated',
  '1'::jsonb,
  'a first import note is appended'
);
select is(
  public.import_contacts(
    '[{"row":32,"phone":"+5511990000077","notes":"Nota repetida"}]'::jsonb
  ) -> 'updated',
  '1'::jsonb,
  'a repeated import still counts as an update'
);
select is(
  public.import_contacts(
    '[{"row":34,"phone":"+5511990000077","notes":"Nota"}]'::jsonb
  ) -> 'updated',
  '1'::jsonb,
  'a note that is only the start of an earlier note is imported'
);
select is(
  public.import_contacts(
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'row', 33,
        'phone', '+5511990000078',
        'name', pg_catalog.repeat('n', 161),
        'city', 'Cidade curta'
      )
    )
  ),
  '{"created":1,"updated":0,"errors":[{"row":33,"field":"name","message":"Nome com mais de 160 caracteres."}]}'::jsonb,
  'an over-limit name is a field error and the rest of the row imports'
);
select is(
  public.import_contacts(
    '[{"row":40,"phone":"+5511990000999","seller":"custom role import"}]'::jsonb
  ),
  '{"created":1,"updated":0,"errors":[]}'::jsonb,
  'imports can assign contacts to active users with custom roles'
);
select is(
  (
    select assignee_user_id
    from public.contacts
    where phone_e164 = '+5511990000999'
  ),
  '00000000-0000-0000-0000-000000015004'::uuid,
  'custom-role users can be selected as imported sellers'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  (
    select notes
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015302'
  ),
  'Fixo',
  'the landline contact is untouched'
);
select is(
  (
    select (
      pg_catalog.length(notes)
      - pg_catalog.length(pg_catalog.replace(notes, 'Nota repetida', ''))
    ) / pg_catalog.length('Nota repetida')
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015301'
  ),
  1,
  're-importing the same note does not append it twice'
);
select ok(
  (
    select name is null and city = 'Cidade curta'
    from public.contacts
    where phone_e164 = '+5511990000078'
  ),
  'the over-limit name is skipped and the city is saved'
);
select ok(
  (
    select notes like E'%Importado do uCars: Nota repetida\n\nImportado do uCars: Nota'
    from public.contacts
    where id = '00000000-0000-0000-0000-000000015301'
  ),
  'the shorter note is appended after the earlier one'
);

select finish();
rollback;
