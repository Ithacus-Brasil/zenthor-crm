create or replace function public.close_missing_monthly_cost_snapshots()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timezone text;
  v_current_month date;
  v_first_month date;
  v_month date;
begin
  if not exists (
    select 1
    from public.cost_settings as settings
    where settings.id = 1
  ) then
    return;
  end if;

  select coalesce(settings.timezone, 'America/Sao_Paulo')
  into v_timezone
  from public.store_settings as settings
  where settings.id = 1;
  v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');
  v_current_month := date_trunc(
    'month',
    now() at time zone v_timezone
  )::date;

  select min(history.month)
  into v_first_month
  from (
    select snapshot.month
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month < v_current_month

    union all

    select date_trunc(
      'month',
      event.created_at at time zone v_timezone
    )::date as month
    from public.ai_usage_events as event
    where event.created_at
      < v_current_month::timestamp without time zone at time zone v_timezone
  ) as history;

  if v_first_month is null then
    return;
  end if;

  for v_month in
    select candidate.month
    from (
      select generate_series(
        v_first_month::timestamp without time zone,
        (v_current_month - interval '1 month')::timestamp without time zone,
        interval '1 month'
      )::date as month
    ) as candidate
    where not exists (
      select 1
      from public.monthly_cost_snapshots as snapshot
      where snapshot.month = candidate.month
    )
  loop
    perform public.close_cost_month(v_month);
  end loop;
end;
$$;

create function public.close_missing_cost_snapshots_before_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.close_missing_monthly_cost_snapshots();
  return null;
end;
$$;

revoke all on function public.close_missing_cost_snapshots_before_mutation()
from public, anon, authenticated;
grant execute on function public.close_missing_cost_snapshots_before_mutation()
to service_role;

create trigger cost_settings_close_missing_snapshots_before_mutation
before insert or update or delete on public.cost_settings
for each statement
execute function public.close_missing_cost_snapshots_before_mutation();

create trigger fixed_costs_close_missing_snapshots_before_mutation
before insert or update or delete on public.fixed_costs
for each statement
execute function public.close_missing_cost_snapshots_before_mutation();
