create or replace function public.validate_stage_move_rule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  stage_phase public.pipeline_phase;
  stage_kind public.stage_system_kind;
  stage_active boolean;
  stage_position integer;
  qualified_stage_position integer;
  stage_allowed boolean;
begin
  if new.stage_id is null then
    return new;
  end if;

  select stage.phase, stage.system_kind, stage.active, stage.position
  into stage_phase, stage_kind, stage_active, stage_position
  from public.pipeline_stages as stage
  where stage.id = new.stage_id;

  if not found or not coalesce(stage_active, false) then
    raise exception using
      errcode = '22023',
      message = 'stage_not_allowed_for_rule';
  end if;

  if new.rule_key in ('new_contact', 'ai_start') then
    select qualified_stage.position
    into qualified_stage_position
    from public.pipeline_stages as qualified_stage
    where qualified_stage.active
      and qualified_stage.system_kind = 'qualified'::public.stage_system_kind
    order by qualified_stage.position, qualified_stage.id
    limit 1;

    stage_allowed :=
      stage_phase = 'presales'::public.pipeline_phase
      and stage_kind is distinct from 'qualified'::public.stage_system_kind
      and stage_kind is distinct from 'disqualified'::public.stage_system_kind
      and (
        qualified_stage_position is null
        or stage_position < qualified_stage_position
      );
  else
    stage_allowed :=
      stage_phase = 'sales'::public.pipeline_phase
      and stage_kind is distinct from 'won'::public.stage_system_kind
      and stage_kind is distinct from 'lost'::public.stage_system_kind;
  end if;

  if not coalesce(stage_allowed, false) then
    raise exception using
      errcode = '22023',
      message = 'stage_not_allowed_for_rule';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_stage_move_rule()
from public, anon, authenticated;

create or replace function public.automatic_stage_id(p_rule text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  configured_stage_id uuid;
  default_stage_id uuid;
begin
  select stage.id
  into configured_stage_id
  from public.stage_move_rules as rule
  join public.pipeline_stages as stage
    on stage.id = rule.stage_id
  where rule.rule_key = p_rule
    and stage.active
    and (
      p_rule not in ('new_contact', 'ai_start')
      or not exists (
        select 1
        from public.pipeline_stages as qualified_stage
        where qualified_stage.active
          and qualified_stage.system_kind =
            'qualified'::public.stage_system_kind
          and qualified_stage.position <= stage.position
      )
    )
    and (
      (
        p_rule in ('new_contact', 'ai_start')
        and stage.phase = 'presales'::public.pipeline_phase
        and stage.system_kind is distinct from 'qualified'::public.stage_system_kind
        and stage.system_kind is distinct from 'disqualified'::public.stage_system_kind
      )
      or (
        p_rule in (
          'ai_handoff',
          'visit_scheduled',
          'visit_attended',
          'visit_cancelled'
        )
        and stage.phase = 'sales'::public.pipeline_phase
        and stage.system_kind is distinct from 'won'::public.stage_system_kind
        and stage.system_kind is distinct from 'lost'::public.stage_system_kind
      )
    );

  if configured_stage_id is not null then
    return configured_stage_id;
  end if;

  if p_rule = 'new_contact' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.active
      and stage.system_kind = 'new_lead'::public.stage_system_kind;
  elsif p_rule = 'ai_start' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'ai_handling'::public.stage_system_kind
      and stage.active
    limit 1;
  elsif p_rule = 'ai_handoff' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.phase = 'sales'::public.pipeline_phase
      and stage.active
      and stage.system_kind is distinct from 'won'::public.stage_system_kind
      and stage.system_kind is distinct from 'lost'::public.stage_system_kind
    order by stage.position, stage.id
    limit 1;
  elsif p_rule = 'visit_scheduled' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'visit_scheduled'::public.stage_system_kind
      and stage.active;
  elsif p_rule = 'visit_attended' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'attended'::public.stage_system_kind
      and stage.active;
  elsif p_rule = 'visit_cancelled' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'negotiating'::public.stage_system_kind
      and stage.active;
  end if;

  return default_stage_id;
end;
$$;

revoke all on function public.automatic_stage_id(text)
from public, anon, authenticated;
grant execute on function public.automatic_stage_id(text)
to authenticated, service_role;
