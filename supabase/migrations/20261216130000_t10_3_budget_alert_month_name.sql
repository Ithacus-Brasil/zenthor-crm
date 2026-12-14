create or replace function public.ai_usage_budget_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timezone text;
  v_month date;
  v_alert_month date;
  v_budget numeric(10, 2);
  v_spent numeric;
  v_month_names text[] := array[
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro'
  ];
begin
  begin
    select coalesce(settings.timezone, 'America/Sao_Paulo')
    into v_timezone
    from public.store_settings as settings
    where settings.id = 1;

    v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');
    v_month := pg_catalog.date_trunc(
      'month',
      pg_catalog.now() at time zone v_timezone
    )::date;

    select settings.budget_alert_month
    into v_alert_month
    from public.cost_settings as settings
    where settings.id = 1;

    if v_alert_month = v_month then
      return new;
    end if;

    select settings.ai_budget_usd, settings.budget_alert_month
    into v_budget, v_alert_month
    from public.cost_settings as settings
    where settings.id = 1
    for update;

    if v_budget is null or v_alert_month = v_month then
      return new;
    end if;

    select coalesce(sum(coalesce(event.cost_usd, 0)), 0)
    into v_spent
    from public.ai_usage_events as event
    where event.created_at >= v_month::timestamp without time zone
        at time zone v_timezone
      and event.created_at < (v_month + interval '1 month')::date
        ::timestamp without time zone at time zone v_timezone;

    if v_spent >= v_budget * 0.8 then
      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link
      )
      select
        profile.id,
        'ai_budget'::public.notification_type,
        'IA usou 80% do limite mensal',
        'US$ ' || pg_catalog.to_char(v_spent, 'FM999999999999999990.00')
          || ' de US$ '
          || pg_catalog.to_char(v_budget, 'FM999999999999999990.00')
          || ' em ' || v_month_names[extract(month from v_month)::integer],
        '/painel'
      from public.profiles as profile
      where profile.role_key = 'admin'
        and profile.active;

      update public.cost_settings
      set budget_alert_month = v_month
      where id = 1;
    end if;
  exception
    when others then
      return new;
  end;

  return new;
end;
$$;
