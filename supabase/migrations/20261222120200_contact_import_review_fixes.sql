-- D-107 review fixes: no landline match for 9-digit mobiles, field errors for
-- over-limit name/city/notes, no repeated import notes, and M9 rechecks
-- imported_at under the row lock.

create or replace function public.import_contacts(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_input jsonb;
  v_ordinality bigint;
  v_row integer;
  v_field text;
  v_phone text;
  v_phone_digits text;
  v_alt_phone text;
  v_alt_phone_digits text;
  v_match_count integer;
  v_match_anonymized boolean;
  v_contact_id uuid;
  v_contact public.contacts%rowtype;
  v_stage text;
  v_stage_id uuid;
  v_stage_kind public.stage_system_kind;
  v_stage_matches integer;
  v_existing_stage_phase public.pipeline_phase;
  v_existing_stage_kind public.stage_system_kind;
  v_seller text;
  v_seller_id uuid;
  v_seller_matches integer;
  v_source text;
  v_source_id uuid;
  v_source_type public.source_type;
  v_source_matches integer;
  v_model text;
  v_model_id uuid;
  v_model_matches integer;
  v_lookup_key text;
  v_name text;
  v_city text;
  v_notes text;
  v_new_notes text;
  v_tags jsonb;
  v_tag_item jsonb;
  v_tag_name text;
  v_tag_id uuid;
  v_tag_matches integer;
  v_row_errors jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_created integer := 0;
  v_updated integer := 0;
  v_previous_actor_kind text;
  v_assignee_kind public.assignee_kind;
  v_assignee_user_id uuid;
begin
  if not public.has_permission('contacts.import') then
    raise exception using
      errcode = '42501',
      message = 'Contact import permission required';
  end if;

  if p_rows is null
    or pg_catalog.jsonb_typeof(p_rows) is distinct from 'array'
  then
    raise exception using
      errcode = '22023',
      message = 'Import rows must be a JSON array';
  end if;

  if pg_catalog.jsonb_array_length(p_rows) > 500 then
    raise exception using
      errcode = '22023',
      message = 'Contact imports are limited to 500 rows per batch';
  end if;

  v_previous_actor_kind := pg_catalog.current_setting('app.actor_kind', true);
  perform pg_catalog.set_config('app.actor_kind', 'user', true);

  for v_input, v_ordinality in
    select item.value, item.ordinality
    from pg_catalog.jsonb_array_elements(p_rows)
      with ordinality as item(value, ordinality)
  loop
    v_row := v_ordinality::integer + 1;
    v_field := 'row';
    v_row_errors := '[]'::jsonb;
    v_stage_id := null;
    v_seller_id := null;
    v_source_id := null;
    v_source_type := null;
    v_model_id := null;

    begin
      if pg_catalog.jsonb_typeof(v_input) <> 'object' then
        raise exception using
          errcode = '22023',
          message = 'Import row must be an object';
      end if;

      if nullif(v_input ->> 'row', '') is not null then
        v_row := (v_input ->> 'row')::integer;
      end if;

      if v_row < 2 then
        raise exception using
          errcode = '22023',
          message = 'Import row number is invalid';
      end if;

      v_field := 'phone';
      v_phone := pg_catalog.btrim(coalesce(v_input ->> 'phone', ''));
      if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
        v_errors := v_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'phone',
            'message', 'Telefone inválido.'
          )
        );
        continue;
      end if;

      v_phone_digits := pg_catalog.regexp_replace(
        v_phone,
        '[^0-9]',
        '',
        'g'
      );
      v_alt_phone := null;
      v_alt_phone_digits := null;
      if v_phone_digits ~ '^55[0-9]{2}9[6-9][0-9]{7}$' then
        v_alt_phone_digits :=
          pg_catalog.substr(v_phone_digits, 1, 4)
          || pg_catalog.substr(v_phone_digits, 6);
      elsif v_phone_digits ~ '^55[0-9]{2}[6-9][0-9]{7}$' then
        v_alt_phone_digits :=
          pg_catalog.substr(v_phone_digits, 1, 4)
          || '9'
          || pg_catalog.substr(v_phone_digits, 5);
      end if;
      if v_alt_phone_digits is not null then
        v_alt_phone := '+' || v_alt_phone_digits;
      end if;

      select
        pg_catalog.count(*)::integer,
        coalesce(pg_catalog.bool_or(contact.anonymized_at is not null), false),
        (pg_catalog.array_agg(contact.id order by contact.id))[1]
      into v_match_count, v_match_anonymized, v_contact_id
      from public.contacts as contact
      where contact.phone_e164 in (v_phone, v_alt_phone)
        or pg_catalog.regexp_replace(
          pg_catalog.split_part(coalesce(contact.wa_jid, ''), '@', 1),
          '[^0-9]',
          '',
          'g'
        ) in (v_phone_digits, v_alt_phone_digits);

      if v_match_anonymized then
        v_errors := v_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'phone',
            'message', 'Contato anonimizado não pode ser enriquecido.'
          )
        );
        continue;
      end if;

      if v_match_count > 1 then
        v_errors := v_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'phone',
            'message', 'Mais de um contato corresponde ao telefone.'
          )
        );
        continue;
      end if;

      v_name := nullif(pg_catalog.btrim(v_input ->> 'name'), '');
      v_city := nullif(pg_catalog.btrim(v_input ->> 'city'), '');
      v_notes := nullif(pg_catalog.btrim(v_input ->> 'notes'), '');
      v_stage := nullif(pg_catalog.btrim(v_input ->> 'stage'), '');
      v_seller := nullif(pg_catalog.btrim(v_input ->> 'seller'), '');
      v_source := nullif(pg_catalog.btrim(v_input ->> 'source'), '');
      v_model := nullif(pg_catalog.btrim(v_input ->> 'model'), '');
      v_tags := v_input -> 'tags';

      if pg_catalog.char_length(v_name) > 160 then
        v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'name',
            'message', 'Nome com mais de 160 caracteres.'
          )
        );
        v_name := null;
      end if;
      if pg_catalog.char_length(v_city) > 120 then
        v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'city',
            'message', 'Cidade com mais de 120 caracteres.'
          )
        );
        v_city := null;
      end if;
      if pg_catalog.char_length(v_notes) > 4000 then
        v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'notes',
            'message', 'Observações com mais de 4000 caracteres.'
          )
        );
        v_notes := null;
      end if;

      if v_stage is not null then
        v_field := 'stage';
        v_lookup_key := extensions.unaccent(pg_catalog.lower(v_stage));
        select
          pg_catalog.count(*)::integer,
          (pg_catalog.array_agg(stage.id order by stage.id))[1],
          (pg_catalog.array_agg(stage.system_kind order by stage.id))[1]
        into v_stage_matches, v_stage_id, v_stage_kind
        from public.pipeline_stages as stage
        where stage.active
          and extensions.unaccent(
            pg_catalog.lower(pg_catalog.btrim(stage.name))
          ) = v_lookup_key;

        if v_stage_matches = 0 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'stage',
              'message', 'Etapa não encontrada.'
            )
          );
          v_stage_id := null;
        elsif v_stage_matches > 1 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'stage',
              'message', 'Etapa ambígua.'
            )
          );
          v_stage_id := null;
        elsif v_stage_kind in (
          'won'::public.stage_system_kind,
          'lost'::public.stage_system_kind,
          'visit_scheduled'::public.stage_system_kind,
          'attended'::public.stage_system_kind
        ) then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'stage',
              'message', 'Etapa final não pode ser importada.'
            )
          );
          v_stage_id := null;
        end if;
      end if;

      if v_seller is not null then
        v_field := 'seller';
        v_lookup_key := extensions.unaccent(pg_catalog.lower(v_seller));
        select
          pg_catalog.count(*)::integer,
          (pg_catalog.array_agg(profile.id order by profile.id))[1]
        into v_seller_matches, v_seller_id
        from public.profiles as profile
        where profile.active
          and profile.role_key in ('seller', 'manager', 'admin')
          and (
            extensions.unaccent(
              pg_catalog.lower(pg_catalog.btrim(profile.full_name))
            ) = v_lookup_key
            or (
              profile.email is not null
              and extensions.unaccent(
                pg_catalog.lower(pg_catalog.btrim(profile.email))
              ) = v_lookup_key
            )
          );

        if v_seller_matches = 0 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'seller',
              'message', 'Vendedor não encontrado.'
            )
          );
          v_seller_id := null;
        elsif v_seller_matches > 1 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'seller',
              'message', 'Vendedor ambíguo.'
            )
          );
          v_seller_id := null;
        end if;
      end if;

      if v_source is not null then
        v_field := 'source';
        v_lookup_key := extensions.unaccent(pg_catalog.lower(v_source));
        select
          pg_catalog.count(*)::integer,
          (pg_catalog.array_agg(detail.id order by detail.id))[1],
          (pg_catalog.array_agg(detail.source_type order by detail.id))[1]
        into v_source_matches, v_source_id, v_source_type
        from public.source_details as detail
        where detail.active
          and extensions.unaccent(
            pg_catalog.lower(pg_catalog.btrim(detail.label))
          ) = v_lookup_key;

        if v_source_matches = 0 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'source',
              'message', 'Origem não encontrada.'
            )
          );
          v_source_id := null;
          v_source_type := null;
        elsif v_source_matches > 1 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'source',
              'message', 'Origem ambígua.'
            )
          );
          v_source_id := null;
          v_source_type := null;
        end if;
      end if;

      if v_model is not null then
        v_field := 'model';
        v_lookup_key := extensions.unaccent(
          pg_catalog.lower(
            pg_catalog.btrim(
              pg_catalog.regexp_replace(v_model, '\s+', ' ', 'g')
            )
          )
        );
        select
          pg_catalog.count(*)::integer,
          (pg_catalog.array_agg(product.id order by product.id))[1]
        into v_model_matches, v_model_id
        from public.products as product
        where product.active
          and extensions.unaccent(
            pg_catalog.lower(
              pg_catalog.btrim(
                pg_catalog.regexp_replace(
                  pg_catalog.concat_ws(
                    ' ',
                    product.brand,
                    product.model,
                    nullif(pg_catalog.btrim(product.version), '')
                  ),
                  '\s+',
                  ' ',
                  'g'
                )
              )
            )
          ) = v_lookup_key;

        if v_model_matches = 0 then
          select
            pg_catalog.count(*)::integer,
            (pg_catalog.array_agg(product.id order by product.id))[1]
          into v_model_matches, v_model_id
          from public.products as product
          where product.active
            and extensions.unaccent(
              pg_catalog.lower(pg_catalog.btrim(product.model))
            ) = v_lookup_key;
        end if;

        if v_model_matches = 0 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'model',
              'message', 'Modelo não encontrado.'
            )
          );
          v_model_id := null;
        elsif v_model_matches > 1 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'model',
              'message', 'Modelo ambíguo.'
            )
          );
          v_model_id := null;
        end if;
      end if;

      if v_match_count = 0 then
        v_field := 'phone';
        if v_seller_id is null then
          v_assignee_kind := 'none'::public.assignee_kind;
          v_assignee_user_id := null;
        else
          v_assignee_kind := 'user'::public.assignee_kind;
          v_assignee_user_id := v_seller_id;
        end if;

        insert into public.contacts (
          name,
          phone_e164,
          city,
          stage_id,
          assignee_kind,
          assignee_user_id,
          source_type,
          source_detail_id,
          model_interest_id,
          notes,
          imported_at
        )
        values (
          v_name,
          v_phone,
          v_city,
          v_stage_id,
          v_assignee_kind,
          v_assignee_user_id,
          v_source_type,
          v_source_id,
          v_model_id,
          v_notes,
          pg_catalog.now()
        )
        returning id into v_contact_id;
      else
        select contact.*
        into v_contact
        from public.contacts as contact
        where contact.id = v_contact_id
        for update;

        select stage.phase, stage.system_kind
        into v_existing_stage_phase, v_existing_stage_kind
        from public.pipeline_stages as stage
        where stage.id = v_contact.stage_id;

        v_assignee_kind := v_contact.assignee_kind;
        v_assignee_user_id := v_contact.assignee_user_id;
        if v_contact.assignee_kind = 'none' and v_seller_id is not null then
          v_assignee_kind := 'user'::public.assignee_kind;
          v_assignee_user_id := v_seller_id;
        end if;

        v_new_notes := v_contact.notes;
        if v_notes is not null
          and (
            v_contact.notes is not distinct from v_notes
            or pg_catalog.strpos(
              coalesce(v_contact.notes, '') || E'\n\n',
              'Importado do uCars: ' || v_notes || E'\n\n'
            ) > 0
          )
        then
          v_notes := null;
        end if;
        if v_notes is not null then
          if nullif(pg_catalog.btrim(v_contact.notes), '') is null then
            v_new_notes := 'Importado do uCars: ' || v_notes;
          else
            v_new_notes :=
              v_contact.notes || E'\n\nImportado do uCars: ' || v_notes;
          end if;
          if pg_catalog.char_length(v_new_notes) > 4000 then
            v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
              pg_catalog.jsonb_build_object(
                'row', v_row,
                'field', 'notes',
                'message', 'Observações passariam de 4000 caracteres.'
              )
            );
            v_new_notes := v_contact.notes;
          end if;
        end if;

        v_field := 'row';
        update public.contacts as contact
        set name = case
              when nullif(pg_catalog.btrim(contact.name), '') is null
                then coalesce(v_name, contact.name)
              else contact.name
            end,
            city = case
              when nullif(pg_catalog.btrim(contact.city), '') is null
                then coalesce(v_city, contact.city)
              else contact.city
            end,
            model_interest_id = coalesce(
              contact.model_interest_id,
              v_model_id
            ),
            source_type = case
              when contact.source_type is null
                and contact.source_detail_id is null
                then coalesce(v_source_type, contact.source_type)
              else contact.source_type
            end,
            source_detail_id = case
              when contact.source_type is null
                and contact.source_detail_id is null
                then coalesce(v_source_id, contact.source_detail_id)
              else contact.source_detail_id
            end,
            stage_id = case
              when contact.stage_id is null
                or (
                  v_existing_stage_phase = 'presales'::public.pipeline_phase
                  and v_existing_stage_kind in (
                    'new_lead'::public.stage_system_kind,
                    'ai_handling'::public.stage_system_kind
                  )
                )
                then coalesce(v_stage_id, contact.stage_id)
              else contact.stage_id
            end,
            assignee_kind = v_assignee_kind,
            assignee_user_id = v_assignee_user_id,
            notes = v_new_notes,
            imported_at = pg_catalog.now()
        where contact.id = v_contact_id;
      end if;

      if v_tags is not null
        and pg_catalog.jsonb_typeof(v_tags) not in ('array', 'null')
      then
        v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'tags',
            'message', 'Etiquetas inválidas.'
          )
        );
      elsif pg_catalog.jsonb_typeof(v_tags) = 'array' then
        for v_tag_item in
          select tag.value
          from pg_catalog.jsonb_array_elements(v_tags) as tag(value)
        loop
          v_field := 'tags';
          if pg_catalog.jsonb_typeof(v_tag_item) <> 'string' then
            v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
              pg_catalog.jsonb_build_object(
                'row', v_row,
                'field', 'tags',
                'message', 'Etiquetas inválidas.'
              )
            );
            continue;
          end if;

          v_tag_name := nullif(pg_catalog.btrim(v_tag_item #>> '{}'), '');
          if v_tag_name is null then
            continue;
          end if;

          v_lookup_key := extensions.unaccent(
            pg_catalog.lower(v_tag_name)
          );
          select
            pg_catalog.count(*)::integer,
            (pg_catalog.array_agg(tag.id order by tag.id))[1]
          into v_tag_matches, v_tag_id
          from public.tags as tag
          where extensions.unaccent(
            pg_catalog.lower(pg_catalog.btrim(tag.name))
          ) = v_lookup_key;

          if v_tag_matches > 1 then
            v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
              pg_catalog.jsonb_build_object(
                'row', v_row,
                'field', 'tags',
                'message', 'Etiqueta ambígua.'
              )
            );
            continue;
          end if;

          if v_tag_matches = 0 then
            insert into public.tags (name)
            values (v_tag_name)
            on conflict do nothing
            returning id into v_tag_id;

            if v_tag_id is null then
              select tag.id
              into v_tag_id
              from public.tags as tag
              where extensions.unaccent(
                pg_catalog.lower(pg_catalog.btrim(tag.name))
              ) = v_lookup_key
              order by tag.id
              limit 1;
            end if;
          end if;

          if v_tag_id is not null then
            insert into public.contact_tags (contact_id, tag_id)
            values (v_contact_id, v_tag_id)
            on conflict do nothing;
          end if;
        end loop;
      end if;

      v_errors := v_errors || v_row_errors;
      if v_match_count = 0 then
        v_created := v_created + 1;
      else
        v_updated := v_updated + 1;
      end if;
    exception
      when others then
        v_errors := v_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', coalesce(v_field, 'row'),
            'message', 'Não foi possível importar esta linha.'
          )
        );
    end;
  end loop;

  perform pg_catalog.set_config(
    'app.actor_kind',
    coalesce(v_previous_actor_kind, ''),
    true
  );

  return pg_catalog.jsonb_build_object(
    'created', v_created,
    'updated', v_updated,
    'errors', v_errors
  );
end;
$$;

create or replace function public.process_follow_ups(
  p_now timestamptz default pg_catalog.now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result_post_visit integer := 0;
  result_runs_started integer := 0;
  result_steps_created integer := 0;
  result_runs_stopped integer := 0;
  result_lost integer := 0;
  global_enabled boolean;
  store_timezone text;
  local_today date;
  m7_record public.automation_messages%rowtype;
  m9_record public.automation_messages%rowtype;
  m7_days_after integer;
  m7_at time;
  m9_days integer[];
  target_contact_id uuid;
  visit_record public.visits%rowtype;
  contact_record public.contacts%rowtype;
  run_record public.cadence_runs%rowtype;
  stage_kind public.stage_system_kind;
  due_date date;
  due_at timestamptz;
  scheduled_visit boolean;
  current_step integer;
  affected_rows integer;
  created_task_id uuid;
  lost_reason_id uuid;
  lost_reason_active boolean;
  lost_due_at timestamptz;
begin
  select settings.automations_enabled
  into global_enabled
  from public.app_settings as settings
  where settings.id = 1;

  if not coalesce(global_enabled, true) then
    return pg_catalog.jsonb_build_object(
      'post_visit_created', 0,
      'runs_started', 0,
      'steps_created', 0,
      'runs_stopped', 0,
      'lost', 0
    );
  end if;

  select coalesce(settings.timezone, 'America/Sao_Paulo')
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;
  store_timezone := coalesce(store_timezone, 'America/Sao_Paulo');
  local_today := (p_now at time zone store_timezone)::date;

  select message.*
  into m7_record
  from public.automation_messages as message
  where message.code = 'M7'::public.automation_code;

  if coalesce(m7_record.enabled, false) then
    m7_days_after := (m7_record.timing ->> 'days_after')::integer;
    m7_at := (m7_record.timing ->> 'at')::time;

    for visit_record in
      select visit.*
      from public.visits as visit
      join public.contacts as contact
        on contact.id = visit.contact_id
      where visit.status = 'attended'::public.visit_status
        and contact.is_demo = false
        and (
          (p_now at time zone store_timezone)::date
          - (
            (visit.starts_at at time zone store_timezone)::date
            + m7_days_after
          )
        ) between 0 and 3
      order by visit.contact_id, visit.id
    loop
      select contact.*
      into contact_record
      from public.contacts as contact
      where contact.id = visit_record.contact_id
        and contact.is_demo = false
      for update skip locked;

      if not found then
        continue;
      end if;

      select visit.*
      into visit_record
      from public.visits as visit
      where visit.id = visit_record.id
        and visit.contact_id = contact_record.id
        and visit.status = 'attended'::public.visit_status
      for share;

      if not found
        or contact_record.assignee_kind <> 'user'::public.assignee_kind
        or contact_record.assignee_user_id is null
        or contact_record.opt_out
        or contact_record.automations_paused
        or exists (
          select 1
          from public.pipeline_stages as stage
          where stage.id = contact_record.stage_id
            and stage.system_kind in (
              'won'::public.stage_system_kind,
              'lost'::public.stage_system_kind
            )
        )
      then
        continue;
      end if;

      due_date :=
        (visit_record.starts_at at time zone store_timezone)::date
        + m7_days_after;
      due_at := (due_date::timestamp + m7_at) at time zone store_timezone;

      insert into public.tasks (
        title,
        type,
        contact_id,
        assignee_id,
        due_at,
        priority,
        suggested_message,
        origin,
        visit_id,
        dedupe_key
      )
      values (
        'Retornar para quem visitou ontem',
        'whatsapp'::public.task_type,
        contact_record.id,
        contact_record.assignee_user_id,
        due_at,
        'normal'::public.task_priority,
        m7_record.template,
        'post_visit'::public.task_origin,
        visit_record.id,
        'post_visit:' || visit_record.id::text
      )
      on conflict (dedupe_key) do nothing;

      get diagnostics affected_rows = row_count;
      result_post_visit := result_post_visit + affected_rows;
    end loop;
  end if;

  select message.*
  into m9_record
  from public.automation_messages as message
  where message.code = 'M9'::public.automation_code;

  if coalesce(m9_record.enabled, false)
    and pg_catalog.jsonb_typeof(m9_record.timing -> 'days') = 'array'
  then
    select pg_catalog.array_agg(
      (element.value #>> '{}')::integer
      order by element.ordinality
    )
    into m9_days
    from pg_catalog.jsonb_array_elements(m9_record.timing -> 'days')
      with ordinality as element(value, ordinality);

    for target_contact_id in
      select contact.id
      from public.contacts as contact
      join public.pipeline_stages as stage
        on stage.id = contact.stage_id
      where stage.system_kind in (
          'negotiating'::public.stage_system_kind,
          'attended'::public.stage_system_kind
        )
        and contact.is_demo = false
        and contact.assignee_kind = 'user'::public.assignee_kind
        and contact.assignee_user_id is not null
        and not contact.opt_out
        and not contact.automations_paused
        and contact.last_outbound_at is not null
        and (
          contact.last_inbound_at is null
          or contact.last_inbound_at < contact.last_outbound_at
        )
        and (
          contact.imported_at is null
          or contact.last_outbound_at > contact.imported_at
        )
        and not exists (
          select 1
          from public.visits as visit
          where visit.contact_id = contact.id
            and visit.status = 'scheduled'::public.visit_status
        )
        and not exists (
          select 1
          from public.cadence_runs as run
          where run.contact_id = contact.id
            and run.status = 'active'::public.cadence_run_status
        )
        and p_now >= contact.last_outbound_at
          + (m9_days[1] * interval '1 day')
        and p_now < contact.last_outbound_at
          + (
            m9_days[pg_catalog.cardinality(m9_days)]
            * interval '1 day'
          )
      order by contact.id
    loop
      select contact.*
      into contact_record
      from public.contacts as contact
      where contact.id = target_contact_id
        and contact.is_demo = false
      for update skip locked;

      if not found then
        continue;
      end if;

      if contact_record.assignee_kind <> 'user'::public.assignee_kind
        or contact_record.assignee_user_id is null
        or contact_record.opt_out
        or contact_record.automations_paused
        or contact_record.last_outbound_at is null
        or (
          contact_record.last_inbound_at is not null
          and contact_record.last_inbound_at >= contact_record.last_outbound_at
        )
        or exists (
          select 1
          from public.visits as visit
          where visit.contact_id = contact_record.id
            and visit.status = 'scheduled'::public.visit_status
        )
        or exists (
          select 1
          from public.cadence_runs as run
          where run.contact_id = contact_record.id
            and run.status = 'active'::public.cadence_run_status
        )
      then
        continue;
      end if;

      select stage.system_kind
      into stage_kind
      from public.pipeline_stages as stage
      where stage.id = contact_record.stage_id;

      if stage_kind is null or stage_kind not in (
        'negotiating'::public.stage_system_kind,
        'attended'::public.stage_system_kind
      )
        or contact_record.last_outbound_at <= contact_record.imported_at
        or p_now < contact_record.last_outbound_at
          + (m9_days[1] * interval '1 day')
        or p_now >= contact_record.last_outbound_at
          + (
            m9_days[pg_catalog.cardinality(m9_days)]
            * interval '1 day'
          )
      then
        continue;
      end if;

      insert into public.cadence_runs (
        contact_id,
        anchor_at,
        total_steps
      )
      values (
        contact_record.id,
        contact_record.last_outbound_at,
        pg_catalog.cardinality(m9_days)::smallint
      )
      on conflict do nothing;

      get diagnostics affected_rows = row_count;
      if affected_rows > 0 then
        result_runs_started := result_runs_started + 1;
        insert into public.activities (
          contact_id,
          type,
          payload,
          actor_kind,
          actor_id
        )
        values (
          contact_record.id,
          'cadence_started'::public.activity_type,
          pg_catalog.jsonb_build_object(
            'anchor_at', contact_record.last_outbound_at,
            'total_steps', pg_catalog.cardinality(m9_days)
          ),
          'system'::public.actor_kind,
          null
        );
      end if;
    end loop;
  end if;

  for target_contact_id in
    select distinct run.contact_id
    from public.cadence_runs as run
    join public.contacts as contact
      on contact.id = run.contact_id
    where contact.is_demo = false
      and run.status = 'active'::public.cadence_run_status
    order by run.contact_id
  loop
    select contact.*
    into contact_record
    from public.contacts as contact
    where contact.id = target_contact_id
      and contact.is_demo = false
    for update skip locked;

    if not found then
      continue;
    end if;

    select run.*
    into run_record
    from public.cadence_runs as run
    where run.contact_id = target_contact_id
      and run.status = 'active'::public.cadence_run_status
    for update;

    if not found then
      continue;
    end if;

    select stage.system_kind
    into stage_kind
    from public.pipeline_stages as stage
    where stage.id = contact_record.stage_id;

    if stage_kind = 'lost'::public.stage_system_kind then
      update public.cadence_runs
      set status = 'completed'::public.cadence_run_status
      where id = run_record.id
        and status = 'active'::public.cadence_run_status;

      update public.tasks
      set status = 'cancelled'::public.task_status
      where cadence_run_id = run_record.id
        and origin = 'cadence'::public.task_origin
        and status = 'open'::public.task_status;
      continue;
    end if;

    select exists (
      select 1
      from public.visits as visit
      where visit.contact_id = contact_record.id
        and visit.status = 'scheduled'::public.visit_status
    )
    into scheduled_visit;

    if contact_record.opt_out
      or contact_record.automations_paused
      or not coalesce(m9_record.enabled, false)
      or stage_kind = 'won'::public.stage_system_kind
      or stage_kind is null
      or stage_kind not in (
        'negotiating'::public.stage_system_kind,
        'attended'::public.stage_system_kind
      )
      or scheduled_visit
      or contact_record.assignee_kind <> 'user'::public.assignee_kind
      or contact_record.assignee_user_id is null
    then
      update public.cadence_runs
      set status = 'stopped'::public.cadence_run_status,
        stop_reason = case
          when contact_record.opt_out then 'opt_out'
          when contact_record.automations_paused then 'paused'
          else 'ineligible'
        end
      where id = run_record.id;

      update public.tasks
      set status = 'cancelled'::public.task_status
      where cadence_run_id = run_record.id
        and origin = 'cadence'::public.task_origin
        and status = 'open'::public.task_status;

      insert into public.activities (
        contact_id,
        type,
        payload,
        actor_kind,
        actor_id
      )
      values (
        contact_record.id,
        'cadence_stopped'::public.activity_type,
        pg_catalog.jsonb_build_object(
          'reason',
          case
            when contact_record.opt_out then 'opt_out'
            when contact_record.automations_paused then 'paused'
            else 'ineligible'
          end
        ),
        'system'::public.actor_kind,
        null
      );
      result_runs_stopped := result_runs_stopped + 1;
      continue;
    end if;

    if m9_days is null then
      select pg_catalog.array_agg(
        (element.value #>> '{}')::integer
        order by element.ordinality
      )
      into m9_days
      from pg_catalog.jsonb_array_elements(m9_record.timing -> 'days')
        with ordinality as element(value, ordinality);
    end if;

    current_step := 0;
    for affected_rows in 1..least(
      run_record.total_steps::integer,
      pg_catalog.cardinality(m9_days)
    )
    loop
      if p_now >= run_record.anchor_at
        + (m9_days[affected_rows] * interval '1 day')
      then
        current_step := affected_rows;
      end if;
    end loop;

    if current_step > run_record.last_step then
      if run_record.last_step > 0 then
        update public.tasks
        set status = 'cancelled'::public.task_status
        where cadence_run_id = run_record.id
          and origin = 'cadence'::public.task_origin
          and status = 'open'::public.task_status;
      end if;

      insert into public.tasks (
        title,
        type,
        contact_id,
        assignee_id,
        due_at,
        priority,
        suggested_message,
        origin,
        cadence_run_id,
        dedupe_key
      )
      values (
        case
          when current_step = run_record.total_steps
            then pg_catalog.format(
              'Follow-up %s de %s sem resposta',
              current_step,
              run_record.total_steps
            )
          else pg_catalog.format(
            'Follow-up %s de %s',
            current_step,
            run_record.total_steps
          )
        end,
        'whatsapp'::public.task_type,
        contact_record.id,
        contact_record.assignee_user_id,
        run_record.anchor_at + (m9_days[current_step] * interval '1 day'),
        case
          when current_step = run_record.total_steps
            then 'high'::public.task_priority
          else 'normal'::public.task_priority
        end,
        m9_record.template,
        'cadence'::public.task_origin,
        run_record.id,
        pg_catalog.format('cadence:%s:%s', run_record.id, current_step)
      )
      on conflict (dedupe_key) do nothing
      returning id into created_task_id;

      get diagnostics affected_rows = row_count;
      if affected_rows > 0 and m9_record.ai_written then
        perform public.enqueue_job(
          'ai.follow_up_draft',
          pg_catalog.jsonb_build_object('taskId', created_task_id),
          pg_catalog.now(),
          pg_catalog.format('ai.follow_up_draft:%s', created_task_id)
        );
      end if;
      result_steps_created := result_steps_created + affected_rows;

      update public.cadence_runs
      set last_step = current_step,
          last_step_at = p_now
      where id = run_record.id;
      run_record.last_step := current_step::smallint;
      run_record.last_step_at := p_now;
    end if;

    lost_due_at := greatest(
      run_record.anchor_at
        + (m9_days[run_record.total_steps] * interval '1 day'),
      run_record.last_step_at
    ) + (
      coalesce(
        (
          select settings.auto_lost_days
          from public.app_settings as settings
          where settings.id = 1
        ),
        7
      ) * interval '1 day'
    );

    if run_record.last_step = run_record.total_steps
      and current_step = run_record.total_steps
      and p_now >= lost_due_at
    then
      select reason.id, reason.active
      into lost_reason_id, lost_reason_active
      from public.lost_reasons as reason
      where reason.system_kind = 'stopped_responding';

      if lost_reason_id is null or not coalesce(lost_reason_active, false) then
        update public.cadence_runs
        set status = 'stopped'::public.cadence_run_status,
            stop_reason = 'no_lost_reason'
        where id = run_record.id;

        update public.tasks
        set status = 'cancelled'::public.task_status
        where cadence_run_id = run_record.id
          and origin = 'cadence'::public.task_origin
          and status = 'open'::public.task_status;

        insert into public.activities (
          contact_id,
          type,
          payload,
          actor_kind,
          actor_id
        )
        values (
          contact_record.id,
          'cadence_stopped'::public.activity_type,
          pg_catalog.jsonb_build_object('reason', 'no_lost_reason'),
          'system'::public.actor_kind,
          null
        );
        result_runs_stopped := result_runs_stopped + 1;
      else
        perform public.apply_mark_lost(
          contact_record.id,
          lost_reason_id,
          'Sem resposta após o último follow-up',
          null,
          null,
          null,
          false,
          null,
          'system'::public.actor_kind,
          null
        );

        update public.cadence_runs
        set status = 'lost'::public.cadence_run_status,
            lost_at = p_now
        where id = run_record.id;

        insert into public.activities (
          contact_id,
          type,
          payload,
          actor_kind,
          actor_id
        )
        values (
          contact_record.id,
          'auto_lost'::public.activity_type,
          pg_catalog.jsonb_build_object(
            'reason_id', lost_reason_id,
            'lost_at', p_now,
            'due_at', lost_due_at
          ),
          'system'::public.actor_kind,
          null
        );
        result_lost := result_lost + 1;
      end if;
    end if;
  end loop;

  return pg_catalog.jsonb_build_object(
    'post_visit_created', result_post_visit,
    'runs_started', result_runs_started,
    'steps_created', result_steps_created,
    'runs_stopped', result_runs_stopped,
    'lost', result_lost
  );
end;
$$;
