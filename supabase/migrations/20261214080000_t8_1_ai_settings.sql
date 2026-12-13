create type public.ai_tone as enum ('casual', 'formal');

create type public.ai_rule_kind as enum ('never', 'conduct');

create or replace function public.ai_qualification_fields_valid(p_fields jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  field_index integer;
  field_value jsonb;
  expected_key text;
begin
  if pg_catalog.jsonb_typeof(p_fields) is distinct from 'array'
    or pg_catalog.jsonb_array_length(p_fields) <> 6
  then
    return false;
  end if;

  for field_index in 1..6 loop
    field_value := p_fields -> (field_index - 1);
    expected_key := case field_index
      when 1 then 'name'
      when 2 then 'city'
      when 3 then 'model_interest'
      when 4 then 'payment_method'
      when 5 then 'purchase_timeframe'
      else 'usage'
    end;

    if pg_catalog.jsonb_typeof(field_value) is distinct from 'object' then
      return false;
    end if;

    if (
      select pg_catalog.count(*)
      from pg_catalog.jsonb_object_keys(field_value)
    ) <> 3
      or field_value ->> 'key' is distinct from expected_key
      or pg_catalog.jsonb_typeof(field_value -> 'enabled')
        is distinct from 'boolean'
      or pg_catalog.jsonb_typeof(field_value -> 'required')
        is distinct from 'boolean'
    then
      return false;
    end if;

    if (field_value ->> 'required')::boolean
      and not (field_value ->> 'enabled')::boolean
    then
      return false;
    end if;

    if field_index <= 3
      and (
        field_value ->> 'enabled' is distinct from 'true'
        or field_value ->> 'required' is distinct from 'true'
      )
    then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

create or replace function public.ai_visit_cities_valid(p_cities text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_cities is not null
    and pg_catalog.cardinality(p_cities) <= 30
    and not exists (
      select 1
      from pg_catalog.unnest(p_cities) as city(value)
      where pg_catalog.char_length(pg_catalog.btrim(city.value))
        not between 1 and 60
    );
$$;

create table public.ai_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default false,
  instructions text not null default '' check (
    pg_catalog.char_length(instructions) <= 4000
  ),
  tone_formality public.ai_tone not null default 'casual',
  emojis_enabled boolean not null default false,
  max_message_chars integer not null default 300 check (
    max_message_chars between 80 and 1000
  ),
  tone_notes text not null default '' check (
    pg_catalog.char_length(tone_notes) <= 1000
  ),
  qualification_fields jsonb not null default
    '[{"key":"name","enabled":true,"required":true},{"key":"city","enabled":true,"required":true},{"key":"model_interest","enabled":true,"required":true},{"key":"payment_method","enabled":true,"required":false},{"key":"purchase_timeframe","enabled":true,"required":false},{"key":"usage","enabled":false,"required":false}]'::jsonb
    check (public.ai_qualification_fields_valid(qualification_fields)),
  qualification_notes text not null default '' check (
    pg_catalog.char_length(qualification_notes) <= 1000
  ),
  handoff_on_qualified boolean not null default true,
  handoff_on_human_request boolean not null default true,
  handoff_on_visit_scheduled boolean not null default true,
  handoff_on_discount_request boolean not null default true,
  handoff_on_price_question boolean not null default true,
  handoff_message text not null default
    'Vou te passar para {seller_name}, da nossa equipe de vendas. Já já falam com você por aqui!'
    check (pg_catalog.char_length(pg_catalog.btrim(handoff_message)) between 1 and 500),
  handoff_notes text not null default '' check (
    pg_catalog.char_length(handoff_notes) <= 1000
  ),
  payment_methods public.sale_payment_method[] not null default array[
    'credit_card'::public.sale_payment_method,
    'pix'::public.sale_payment_method,
    'cash'::public.sale_payment_method,
    'down_payment_card'::public.sale_payment_method
  ] check (pg_catalog.cardinality(payment_methods) >= 1),
  payment_condition text not null default
    'Entrada e o restante parcelado no cartão de crédito. Não trabalhamos com financiamento.'
    check (pg_catalog.char_length(payment_condition) <= 500),
  max_installments smallint check (
    max_installments is null or max_installments between 1 and 36
  ),
  can_state_prices boolean not null default false,
  visit_cities text[] not null default array['Goiânia']::text[] check (
    public.ai_visit_cities_valid(visit_cities)
  ),
  other_city_instructions text not null default
    'Não insistir em visita à loja. Enviar fotos, vídeos e catálogo e passar para um vendedor combinar a entrega.'
    check (pg_catalog.char_length(other_city_instructions) <= 1000),
  updated_at timestamptz not null default pg_catalog.now(),
  updated_by uuid references public.profiles(id)
);

create table public.ai_rules (
  id uuid primary key default gen_random_uuid(),
  kind public.ai_rule_kind not null,
  text text not null check (
    pg_catalog.char_length(pg_catalog.btrim(text)) between 1 and 200
  ),
  enabled boolean not null default true,
  system_key text unique,
  position integer not null check (position > 0),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.ai_faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null check (
    pg_catalog.char_length(pg_catalog.btrim(question)) between 1 and 200
  ),
  answer text not null default '' check (
    pg_catalog.char_length(answer) <= 1000
  ),
  enabled boolean not null default false,
  position integer not null check (position > 0),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  check (not enabled or pg_catalog.btrim(answer) <> '')
);

create table public.round_robin_state (
  id smallint primary key default 1 check (id = 1),
  last_user_id uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default pg_catalog.now()
);

insert into public.ai_settings (id)
values (1);

insert into public.ai_rules (kind, text, position)
values
  (
    'never',
    'Falar em financiamento. O pagamento é com entrada e parcelamento no cartão.',
    1
  ),
  (
    'never',
    'Oferecer desconto ou condição diferente da padrão',
    2
  ),
  (
    'never',
    'Dizer que vai passar para um vendedor sem passar de verdade',
    3
  ),
  (
    'never',
    'Mandar frases de espera como "um momento, já te retorno"',
    4
  ),
  (
    'conduct',
    'Mandar fotos e informações aos poucos, em mensagens curtas, nunca um bloco único',
    1
  ),
  (
    'conduct',
    'Não perguntar de novo o que o cliente já disse na conversa',
    2
  ),
  (
    'conduct',
    'Não insistir em visita para quem mora em outra cidade (ver Cidades atendidas)',
    3
  ),
  (
    'conduct',
    'Nunca oferecer modelo ou cor sem estoque',
    4
  ),
  (
    'conduct',
    'Esperar alguns segundos e mostrar "digitando..." antes de responder',
    5
  );

update public.ai_rules
set system_key = case
  when text = 'Nunca oferecer modelo ou cor sem estoque' then 'stock_only'
  when text = 'Esperar alguns segundos e mostrar "digitando..." antes de responder'
    then 'typing_delay'
end
where text in (
  'Nunca oferecer modelo ou cor sem estoque',
  'Esperar alguns segundos e mostrar "digitando..." antes de responder'
);

insert into public.ai_faqs (question, position)
values
  ('Qual é a garantia?', 1),
  ('Vocês têm oficina própria?', 2),
  ('Posso fazer um test ride?', 3),
  ('Vocês entregam?', 4),
  ('Tem catálogo?', 5);

insert into public.round_robin_state (id)
values (1);

create or replace function public.set_ai_settings_updated_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  new.updated_by := coalesce(auth.uid(), old.updated_by);
  return new;
end;
$$;

create trigger ai_settings_set_updated_by
before update on public.ai_settings
for each row
execute function public.set_ai_settings_updated_by();

create trigger ai_rules_set_updated_at
before update on public.ai_rules
for each row
execute function public.set_updated_at();

create trigger ai_faqs_set_updated_at
before update on public.ai_faqs
for each row
execute function public.set_updated_at();

create or replace function public.guard_ai_system_rule()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.system_key is not null then
      raise exception using
        errcode = '23514',
        message = 'AI system rules are immutable';
    end if;

    return old;
  end if;

  if old.system_key is not null
    and (
      new.system_key is distinct from old.system_key
      or new.kind is distinct from old.kind
      or new.text is distinct from old.text
      or new.enabled is distinct from old.enabled
    )
  then
    raise exception using
      errcode = '23514',
      message = 'AI system rules are immutable';
  end if;

  return new;
end;
$$;

create trigger ai_rules_guard_system
before update or delete on public.ai_rules
for each row
execute function public.guard_ai_system_rule();

create trigger ai_settings_audit
after insert or update or delete on public.ai_settings
for each row
execute function public.audit_row_change();

create trigger ai_rules_audit
after insert or update or delete on public.ai_rules
for each row
execute function public.audit_row_change();

create trigger ai_faqs_audit
after insert or update or delete on public.ai_faqs
for each row
execute function public.audit_row_change();

alter table public.ai_settings enable row level security;
alter table public.ai_rules enable row level security;
alter table public.ai_faqs enable row level security;
alter table public.round_robin_state enable row level security;

revoke all on public.ai_settings, public.ai_rules, public.ai_faqs,
  public.round_robin_state
from public, anon, authenticated;

grant select on public.ai_settings, public.ai_rules, public.ai_faqs
to authenticated;
grant update (
  enabled,
  instructions,
  tone_formality,
  emojis_enabled,
  max_message_chars,
  tone_notes,
  qualification_fields,
  qualification_notes,
  handoff_on_qualified,
  handoff_on_human_request,
  handoff_on_visit_scheduled,
  handoff_on_discount_request,
  handoff_on_price_question,
  handoff_message,
  handoff_notes,
  payment_methods,
  payment_condition,
  max_installments,
  can_state_prices,
  visit_cities,
  other_city_instructions
)
on public.ai_settings
to authenticated;

grant select on public.ai_settings, public.ai_rules, public.ai_faqs
to service_role;
grant all on public.round_robin_state to service_role;

create policy ai_settings_select_authorized
on public.ai_settings
for select
to authenticated
using (public.has_permission('ai.configure'));

create policy ai_settings_update_authorized
on public.ai_settings
for update
to authenticated
using (public.has_permission('ai.configure'))
with check (public.has_permission('ai.configure'));

create policy ai_rules_select_authorized
on public.ai_rules
for select
to authenticated
using (public.has_permission('ai.configure'));

create policy ai_faqs_select_authorized
on public.ai_faqs
for select
to authenticated
using (public.has_permission('ai.configure'));

create or replace function public.save_ai_rules(p_rules jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rule_value jsonb;
  rule_id uuid;
  rule_kind public.ai_rule_kind;
  rule_text text;
  rule_enabled boolean;
  rule_position integer;
  never_position integer := 0;
  conduct_position integer := 0;
  editable_never_count integer := 0;
  editable_conduct_count integer := 0;
  seen_ids uuid[] := '{}'::uuid[];
  editable_ids uuid[] := '{}'::uuid[];
  existing_rule public.ai_rules%rowtype;
begin
  if not public.has_permission('ai.configure') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to configure AI';
  end if;

  if pg_catalog.jsonb_typeof(p_rules) is distinct from 'array' then
    raise exception using
      errcode = '22023',
      message = 'AI rules must be an array';
  end if;

  for rule_value in
    select item.value
    from pg_catalog.jsonb_array_elements(p_rules) as item(value)
  loop
    if pg_catalog.jsonb_typeof(rule_value) is distinct from 'object'
      or (
        select pg_catalog.count(*)
        from pg_catalog.jsonb_object_keys(rule_value)
      ) <> 4
      or not (rule_value ?& array['id', 'kind', 'text', 'enabled'])
      or rule_value ->> 'kind' is null
      or rule_value ->> 'kind' not in ('never', 'conduct')
      or pg_catalog.jsonb_typeof(rule_value -> 'text')
        is distinct from 'string'
      or pg_catalog.jsonb_typeof(rule_value -> 'enabled')
        is distinct from 'boolean'
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid AI rule';
    end if;

    if pg_catalog.jsonb_typeof(rule_value -> 'id') = 'null' then
      rule_id := null;
    else
      begin
        rule_id := (rule_value ->> 'id')::uuid;
      exception
        when invalid_text_representation then
          raise exception using
            errcode = '22023',
            message = 'Invalid AI rule id';
      end;
    end if;

    rule_kind := (rule_value ->> 'kind')::public.ai_rule_kind;
    rule_text := pg_catalog.btrim(rule_value ->> 'text');
    rule_enabled := (rule_value ->> 'enabled')::boolean;

    if rule_text is null
      or pg_catalog.char_length(rule_text) not between 1 and 200
    then
      raise exception using
        errcode = '22023',
        message = 'AI rule text must contain 1 to 200 characters';
    end if;

    if rule_kind = 'never' then
      never_position := never_position + 1;
      rule_position := never_position;
    else
      conduct_position := conduct_position + 1;
      rule_position := conduct_position;
    end if;

    if rule_id is null then
      if rule_kind = 'never' then
        editable_never_count := editable_never_count + 1;
      else
        editable_conduct_count := editable_conduct_count + 1;
      end if;

      insert into public.ai_rules (kind, text, enabled, position)
      values (rule_kind, rule_text, rule_enabled, rule_position)
      returning id into rule_id;
      editable_ids := pg_catalog.array_append(editable_ids, rule_id);
      continue;
    end if;

    if rule_id = any(seen_ids) then
      raise exception using
        errcode = '22023',
        message = 'Duplicate AI rule id';
    end if;
    seen_ids := pg_catalog.array_append(seen_ids, rule_id);

    select *
    into existing_rule
    from public.ai_rules as rule
    where rule.id = rule_id
    for update;

    if not found then
      raise exception using
        errcode = '22023',
        message = 'Unknown AI rule id';
    end if;

    if existing_rule.system_key is not null then
      if existing_rule.kind is distinct from rule_kind
        or existing_rule.text is distinct from rule_text
        or existing_rule.enabled is distinct from rule_enabled
      then
        raise exception using
          errcode = '23514',
          message = 'AI system rules are immutable';
      end if;

      update public.ai_rules
      set position = rule_position
      where id = rule_id;
    else
      if rule_kind = 'never' then
        editable_never_count := editable_never_count + 1;
      else
        editable_conduct_count := editable_conduct_count + 1;
      end if;

      update public.ai_rules
      set kind = rule_kind,
          text = rule_text,
          enabled = rule_enabled,
          position = rule_position
      where id = rule_id;
      editable_ids := pg_catalog.array_append(editable_ids, rule_id);
    end if;
  end loop;

  if editable_never_count > 30 or editable_conduct_count > 30 then
    raise exception using
      errcode = '22023',
      message = 'At most 30 editable rules are allowed per kind';
  end if;

  delete from public.ai_rules
  where system_key is null
    and not (id = any(editable_ids));

  update public.ai_settings
  set updated_at = pg_catalog.now()
  where id = 1;
end;
$$;

create or replace function public.save_ai_faqs(p_faqs jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  faq_value jsonb;
  faq_id uuid;
  faq_question text;
  faq_answer text;
  faq_enabled boolean;
  faq_position integer := 0;
  seen_ids uuid[] := '{}'::uuid[];
  kept_ids uuid[] := '{}'::uuid[];
  existing_faq public.ai_faqs%rowtype;
begin
  if not public.has_permission('ai.configure') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to configure AI';
  end if;

  if pg_catalog.jsonb_typeof(p_faqs) is distinct from 'array' then
    raise exception using
      errcode = '22023',
      message = 'AI FAQs must be an array';
  end if;

  if pg_catalog.jsonb_array_length(p_faqs) > 40 then
    raise exception using
      errcode = '22023',
      message = 'At most 40 FAQs are allowed';
  end if;

  for faq_value in
    select item.value
    from pg_catalog.jsonb_array_elements(p_faqs) as item(value)
  loop
    if pg_catalog.jsonb_typeof(faq_value) is distinct from 'object'
      or (
        select pg_catalog.count(*)
        from pg_catalog.jsonb_object_keys(faq_value)
      ) <> 4
      or not (faq_value ?& array['id', 'question', 'answer', 'enabled'])
      or pg_catalog.jsonb_typeof(faq_value -> 'question')
        is distinct from 'string'
      or pg_catalog.jsonb_typeof(faq_value -> 'answer')
        is distinct from 'string'
      or pg_catalog.jsonb_typeof(faq_value -> 'enabled')
        is distinct from 'boolean'
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid AI FAQ';
    end if;

    if pg_catalog.jsonb_typeof(faq_value -> 'id') = 'null' then
      faq_id := null;
    else
      begin
        faq_id := (faq_value ->> 'id')::uuid;
      exception
        when invalid_text_representation then
          raise exception using
            errcode = '22023',
            message = 'Invalid AI FAQ id';
      end;
    end if;

    faq_question := pg_catalog.btrim(faq_value ->> 'question');
    faq_answer := faq_value ->> 'answer';
    faq_enabled := (faq_value ->> 'enabled')::boolean;

    if faq_question is null
      or pg_catalog.char_length(faq_question) not between 1 and 200
      or pg_catalog.char_length(faq_answer) > 1000
      or (faq_enabled and pg_catalog.btrim(faq_answer) = '')
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid AI FAQ';
    end if;

    faq_position := faq_position + 1;

    if faq_id is null then
      insert into public.ai_faqs (
        question,
        answer,
        enabled,
        position
      )
      values (
        faq_question,
        faq_answer,
        faq_enabled,
        faq_position
      )
      returning id into faq_id;
      kept_ids := pg_catalog.array_append(kept_ids, faq_id);
      continue;
    end if;

    if faq_id = any(seen_ids) then
      raise exception using
        errcode = '22023',
        message = 'Duplicate AI FAQ id';
    end if;
    seen_ids := pg_catalog.array_append(seen_ids, faq_id);

    select *
    into existing_faq
    from public.ai_faqs as faq
    where faq.id = faq_id
    for update;

    if not found then
      raise exception using
        errcode = '22023',
        message = 'Unknown AI FAQ id';
    end if;

    update public.ai_faqs
    set question = faq_question,
        answer = faq_answer,
        enabled = faq_enabled,
        position = faq_position
    where id = faq_id;
    kept_ids := pg_catalog.array_append(kept_ids, faq_id);
  end loop;

  delete from public.ai_faqs
  where not (id = any(kept_ids));

  update public.ai_settings
  set updated_at = pg_catalog.now()
  where id = 1;
end;
$$;

create or replace function public.set_round_robin_pool(p_user_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_count integer;
  valid_count integer;
begin
  if not (
    public.has_permission('ai.configure')
    or public.has_permission('users.manage')
  ) then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to configure the round-robin pool';
  end if;

  -- Under READ COMMITTED, this lock makes the later profile UPDATE see the prior save.
  perform 1
  from public.round_robin_state
  where id = 1
  for update;

  if p_user_ids is null or pg_catalog.cardinality(p_user_ids) = 0 then
    raise exception using
      errcode = '22023',
      message = 'The round-robin pool must contain at least one user';
  end if;

  select pg_catalog.count(distinct selected.user_id)
  into selected_count
  from pg_catalog.unnest(p_user_ids) as selected(user_id);

  if selected_count <> pg_catalog.cardinality(p_user_ids) then
    raise exception using
      errcode = '22023',
      message = 'Round-robin users must be distinct';
  end if;

  select pg_catalog.count(*)
  into valid_count
  from public.profiles as profile
  where profile.id = any(p_user_ids)
    and profile.active
    and profile.role_key in ('seller', 'manager', 'admin');

  if valid_count <> pg_catalog.cardinality(p_user_ids) then
    raise exception using
      errcode = '22023',
      message = 'Round-robin users must be active sellers, managers, or admins';
  end if;

  update public.profiles as profile
  set rr_enabled = selected.user_id is not null,
      rr_order = selected.position
  from (
    select
      candidate.id,
      pool.user_id,
      pool.ordinality::integer as position
    from public.profiles as candidate
    left join pg_catalog.unnest(p_user_ids) with ordinality
      as pool(user_id, ordinality)
      on pool.user_id = candidate.id
  ) as selected
  where profile.id = selected.id
    and (profile.rr_enabled, profile.rr_order)
      is distinct from (selected.user_id is not null, selected.position);

  update public.ai_settings
  set updated_at = pg_catalog.now()
  where id = 1;
end;
$$;

revoke all on function public.save_ai_rules(jsonb)
from public, anon;
revoke all on function public.save_ai_faqs(jsonb)
from public, anon;
revoke all on function public.set_round_robin_pool(uuid[])
from public, anon;

grant execute on function public.save_ai_rules(jsonb) to authenticated;
grant execute on function public.save_ai_faqs(jsonb) to authenticated;
grant execute on function public.set_round_robin_pool(uuid[]) to authenticated;
