create type public.pipeline_phase as enum ('presales', 'sales');

create type public.stage_system_kind as enum (
  'new_lead',
  'ai_handling',
  'qualified',
  'negotiating',
  'visit_scheduled',
  'attended',
  'won',
  'lost'
);

create type public.lost_reason_kind as enum (
  'price',
  'payment',
  'bought_elsewhere',
  'lives_far',
  'stopped_responding',
  'unavailable',
  'just_browsing',
  'other'
);

create type public.source_type as enum ('seeds', 'nets', 'spears');

create table public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  name text not null constraint pipeline_stages_name_nonempty
    check (pg_catalog.btrim(name) <> ''),
  phase public.pipeline_phase not null,
  position integer not null,
  system_kind public.stage_system_kind unique,
  active boolean not null default true,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.lost_reasons (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  system_kind public.lost_reason_kind unique,
  recovery_delay_days integer constraint lost_reasons_recovery_delay_days_valid
    check (
      recovery_delay_days is null
      or recovery_delay_days between 1 and 365
    ),
  active boolean not null default true,
  position integer not null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  color text not null default '#64748b'
    constraint tags_color_valid check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create unique index tags_name_lower_unique on public.tags (pg_catalog.lower(name));

create table public.source_details (
  id uuid primary key default gen_random_uuid(),
  source_type public.source_type not null,
  label text not null,
  active boolean not null default true,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint source_details_type_label_unique unique (source_type, label)
);

create table public.app_settings (
  id smallint primary key default 1
    constraint app_settings_singleton check (id = 1),
  auto_lost_days integer not null default 7
    constraint app_settings_auto_lost_days_valid
    check (auto_lost_days between 1 and 90),
  automations_enabled boolean not null default true,
  read_receipts_enabled boolean not null default false,
  ai_debounce_seconds integer not null default 8
    constraint app_settings_ai_debounce_seconds_valid
    check (ai_debounce_seconds between 0 and 60),
  updated_at timestamptz not null default pg_catalog.now(),
  updated_by uuid references public.profiles (id)
);

create or replace function public.guard_pipeline_stage_system_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.system_kind is not null then
    if tg_op = 'DELETE' then
      raise exception using
        errcode = '23514',
        message = 'System pipeline stages cannot be deleted';
    end if;

    if new.system_kind is distinct from old.system_kind
      or (new.active is distinct from old.active and not new.active)
      or new.phase is distinct from old.phase
    then
      raise exception using
        errcode = '23514',
        message = 'System pipeline stage phase, kind, and active status are protected';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_pipeline_stage_system_fields()
  from public, anon, authenticated;

create or replace function public.guard_lost_reason_system_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.system_kind is not null then
    if tg_op = 'DELETE' then
      raise exception using
        errcode = '23514',
        message = 'System lost reasons cannot be deleted';
    end if;

    if new.system_kind is distinct from old.system_kind
      or (new.active is distinct from old.active and not new.active)
    then
      raise exception using
        errcode = '23514',
        message = 'System lost reason kind and active status are protected';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_lost_reason_system_fields()
  from public, anon, authenticated;

create or replace function public.reorder_pipeline_stages(
  p_phase public.pipeline_phase,
  p_ids uuid[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  stage_count integer;
  requested_count integer;
  distinct_requested_count integer;
begin
  if p_ids is null then
    raise exception using
      errcode = '22023',
      message = 'Stage IDs must match all stages in the requested phase';
  end if;

  select pg_catalog.count(*)::integer
  into stage_count
  from public.pipeline_stages as stage
  where stage.phase = p_phase;

  select
    pg_catalog.count(*)::integer,
    pg_catalog.count(distinct requested.id)::integer
  into requested_count, distinct_requested_count
  from pg_catalog.unnest(p_ids) as requested(id);

  if requested_count <> stage_count
    or distinct_requested_count <> requested_count
    or exists (
      select 1
      from pg_catalog.unnest(p_ids) as requested(id)
      left join public.pipeline_stages as stage
        on stage.id = requested.id
        and stage.phase = p_phase
      where stage.id is null
    )
  then
    raise exception using
      errcode = '22023',
      message = 'Stage IDs must match all stages in the requested phase';
  end if;

  update public.pipeline_stages as stage
  set position = requested.ordinality::integer
  from pg_catalog.unnest(p_ids) with ordinality as requested(id, ordinality)
  where stage.id = requested.id
    and stage.phase = p_phase;
end;
$$;

revoke all on function public.reorder_pipeline_stages(
  public.pipeline_phase,
  uuid[]
) from public, anon, authenticated;
grant execute on function public.reorder_pipeline_stages(
  public.pipeline_phase,
  uuid[]
) to authenticated;

insert into public.pipeline_stages (name, phase, position, system_kind)
values
  ('Novo lead', 'presales', 1, 'new_lead'),
  ('IA atendendo', 'presales', 2, 'ai_handling'),
  ('Qualificado', 'presales', 3, 'qualified'),
  ('Em negociação', 'sales', 1, 'negotiating'),
  ('Visita agendada', 'sales', 2, 'visit_scheduled'),
  ('Compareceu', 'sales', 3, 'attended'),
  ('Ganho', 'sales', 4, 'won'),
  ('Perdido', 'sales', 5, 'lost')
on conflict do nothing;

insert into public.lost_reasons (
  label,
  system_kind,
  recovery_delay_days,
  position
)
values
  ('Preço', 'price', 30, 1),
  ('Forma de pagamento', 'payment', 30, 2),
  ('Comprou em outro lugar', 'bought_elsewhere', null, 3),
  ('Mora longe / outra cidade', 'lives_far', null, 4),
  ('Parou de responder', 'stopped_responding', 15, 5),
  ('Modelo ou cor indisponível', 'unavailable', null, 6),
  ('Só pesquisando', 'just_browsing', 45, 7),
  ('Outro', 'other', null, 8)
on conflict do nothing;

insert into public.source_details (source_type, label)
values
  ('nets', 'Meta Ads'),
  ('nets', 'Instagram'),
  ('nets', 'Mercado Livre'),
  ('nets', 'Site'),
  ('nets', 'WhatsApp direto'),
  ('seeds', 'Indicação de cliente'),
  ('seeds', 'Indicação de amigo'),
  ('spears', 'Prospecção ativa')
on conflict do nothing;

insert into public.app_settings (id)
values (1)
on conflict do nothing;

create trigger pipeline_stages_set_updated_at
before update on public.pipeline_stages
for each row
execute function public.set_updated_at();

create trigger pipeline_stages_guard_system_fields
before update or delete on public.pipeline_stages
for each row
execute function public.guard_pipeline_stage_system_fields();

create trigger pipeline_stages_audit_row_change
after insert or update or delete on public.pipeline_stages
for each row
execute function public.audit_row_change();

create trigger lost_reasons_set_updated_at
before update on public.lost_reasons
for each row
execute function public.set_updated_at();

create trigger lost_reasons_guard_system_fields
before update or delete on public.lost_reasons
for each row
execute function public.guard_lost_reason_system_fields();

create trigger lost_reasons_audit_row_change
after insert or update or delete on public.lost_reasons
for each row
execute function public.audit_row_change();

create trigger tags_set_updated_at
before update on public.tags
for each row
execute function public.set_updated_at();

create trigger tags_audit_row_change
after insert or update or delete on public.tags
for each row
execute function public.audit_row_change();

create trigger source_details_set_updated_at
before update on public.source_details
for each row
execute function public.set_updated_at();

create trigger source_details_audit_row_change
after insert or update or delete on public.source_details
for each row
execute function public.audit_row_change();

create trigger app_settings_set_updated_at
before update on public.app_settings
for each row
execute function public.set_updated_at();

create trigger app_settings_audit_row_change
after insert or update or delete on public.app_settings
for each row
execute function public.audit_row_change();

alter table public.pipeline_stages enable row level security;
alter table public.lost_reasons enable row level security;
alter table public.tags enable row level security;
alter table public.source_details enable row level security;
alter table public.app_settings enable row level security;

revoke all on type
  public.pipeline_phase,
  public.stage_system_kind,
  public.lost_reason_kind,
  public.source_type
from public, anon, authenticated;

grant usage on type
  public.pipeline_phase,
  public.stage_system_kind,
  public.lost_reason_kind,
  public.source_type
to authenticated, service_role;

revoke all on table
  public.pipeline_stages,
  public.lost_reasons,
  public.tags,
  public.source_details,
  public.app_settings
from public, anon, authenticated;

grant select on table
  public.pipeline_stages,
  public.lost_reasons,
  public.tags,
  public.source_details,
  public.app_settings
to authenticated;

grant insert, update, delete on table
  public.pipeline_stages,
  public.lost_reasons,
  public.tags,
  public.source_details
to authenticated;

grant update on table public.app_settings to authenticated;

create policy pipeline_stages_select_authenticated
on public.pipeline_stages
for select
to authenticated
using (public.current_role_key() is not null);

create policy pipeline_stages_insert_authorized
on public.pipeline_stages
for insert
to authenticated
with check (public.has_permission('stages.edit'));

create policy pipeline_stages_update_authorized
on public.pipeline_stages
for update
to authenticated
using (public.has_permission('stages.edit'))
with check (public.has_permission('stages.edit'));

create policy pipeline_stages_delete_authorized
on public.pipeline_stages
for delete
to authenticated
using (public.has_permission('stages.edit'));

create policy lost_reasons_select_authenticated
on public.lost_reasons
for select
to authenticated
using (public.current_role_key() is not null);

create policy lost_reasons_insert_authorized
on public.lost_reasons
for insert
to authenticated
with check (public.has_permission('settings.edit'));

create policy lost_reasons_update_authorized
on public.lost_reasons
for update
to authenticated
using (public.has_permission('settings.edit'))
with check (public.has_permission('settings.edit'));

create policy lost_reasons_delete_authorized
on public.lost_reasons
for delete
to authenticated
using (public.has_permission('settings.edit'));

create policy tags_select_authenticated
on public.tags
for select
to authenticated
using (public.current_role_key() is not null);

create policy tags_insert_authorized
on public.tags
for insert
to authenticated
with check (public.has_permission('templates.edit'));

create policy tags_update_authorized
on public.tags
for update
to authenticated
using (public.has_permission('templates.edit'))
with check (public.has_permission('templates.edit'));

create policy tags_delete_authorized
on public.tags
for delete
to authenticated
using (public.has_permission('templates.edit'));

create policy source_details_select_authenticated
on public.source_details
for select
to authenticated
using (public.current_role_key() is not null);

create policy source_details_insert_authorized
on public.source_details
for insert
to authenticated
with check (public.has_permission('settings.edit'));

create policy source_details_update_authorized
on public.source_details
for update
to authenticated
using (public.has_permission('settings.edit'))
with check (public.has_permission('settings.edit'));

create policy source_details_delete_authorized
on public.source_details
for delete
to authenticated
using (public.has_permission('settings.edit'));

create policy app_settings_select_authenticated
on public.app_settings
for select
to authenticated
using (public.current_role_key() is not null);

create policy app_settings_update_authorized
on public.app_settings
for update
to authenticated
using (public.has_permission('settings.edit'))
with check (public.has_permission('settings.edit'));
