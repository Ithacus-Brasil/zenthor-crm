create or replace function public.ai_log_summary(p_since timestamptz)
returns table (
  live_turns bigint,
  test_turns bigint,
  cost_usd numeric,
  unpriced_calls bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (
      select count(*)
      from public.ai_turns
      where created_at >= p_since and mode = 'live'
    ),
    (
      select count(*)
      from public.ai_turns
      where created_at >= p_since and mode = 'test'
    ),
    (
      select coalesce(sum(event.cost_usd), 0)
      from public.ai_usage_events as event
      where event.created_at >= p_since
    ),
    (
      select count(*)
      from public.ai_usage_events as event
      where event.created_at >= p_since and event.cost_usd is null
    )
$$;

revoke all on function public.ai_log_summary(timestamptz)
from public, anon;

grant execute on function public.ai_log_summary(timestamptz)
to authenticated;
