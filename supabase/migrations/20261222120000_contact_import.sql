create extension if not exists unaccent with schema extensions;

alter table public.contacts
  add column if not exists imported_at timestamptz;

insert into public.permissions (key, description)
values ('contacts.import', 'Import contacts from CSV')
on conflict (key) do update
set description = excluded.description;

insert into public.role_permissions (role_key, permission_key)
values ('admin', 'contacts.import')
on conflict do nothing;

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
              coalesce(v_contact.notes, ''),
              'Importado do uCars: ' || v_notes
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

revoke all on function public.import_contacts(jsonb)
from public, anon;
grant execute on function public.import_contacts(jsonb) to authenticated;
