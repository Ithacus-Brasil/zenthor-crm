create type public.ai_usage_purpose as enum (
  'reply',
  'transcription_auto',
  'transcription_on_demand',
  'test_reply'
);

create type public.ai_mode as enum ('live', 'test');

create table public.ai_turns (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid
    references public.conversations (id) on delete set null,
  test_session_id uuid,
  mode public.ai_mode not null,
  input jsonb not null,
  output jsonb not null,
  tool_calls jsonb not null default '[]'::jsonb,
  handoff jsonb,
  model text not null,
  prompt_tokens integer not null default 0
    constraint ai_turns_prompt_tokens_nonnegative check (prompt_tokens >= 0),
  cached_prompt_tokens integer not null default 0
    constraint ai_turns_cached_prompt_tokens_nonnegative
    check (cached_prompt_tokens >= 0),
  completion_tokens integer not null default 0
    constraint ai_turns_completion_tokens_nonnegative
    check (completion_tokens >= 0),
  latency_ms integer
    constraint ai_turns_latency_ms_nonnegative
    check (latency_ms is null or latency_ms >= 0),
  rounds smallint not null default 1
    constraint ai_turns_rounds_positive check (rounds >= 1),
  error text,
  created_at timestamptz not null default pg_catalog.now(),
  constraint ai_turns_test_session_mode_check
    check (mode = 'test' or test_session_id is null)
);

create index ai_turns_conversation_created_at_idx
on public.ai_turns (conversation_id, created_at desc);

create index ai_turns_created_at_idx
on public.ai_turns (created_at desc);

create table public.ai_usage_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default pg_catalog.now(),
  purpose public.ai_usage_purpose not null,
  mode public.ai_mode not null,
  model text not null,
  input_tokens integer not null default 0
    constraint ai_usage_events_input_tokens_nonnegative
    check (input_tokens >= 0),
  cached_input_tokens integer not null default 0
    constraint ai_usage_events_cached_input_tokens_nonnegative
    check (cached_input_tokens >= 0),
  output_tokens integer not null default 0
    constraint ai_usage_events_output_tokens_nonnegative
    check (output_tokens >= 0),
  audio_seconds numeric(10, 3)
    constraint ai_usage_events_audio_seconds_nonnegative
    check (audio_seconds is null or audio_seconds >= 0),
  cost_usd numeric(12, 6)
    constraint ai_usage_events_cost_usd_nonnegative
    check (cost_usd is null or cost_usd >= 0),
  price_version text not null,
  conversation_id uuid
    references public.conversations (id) on delete set null,
  ai_turn_id uuid,
  user_id uuid
    references public.profiles (id) on delete set null,
  latency_ms integer
    constraint ai_usage_events_latency_ms_nonnegative
    check (latency_ms is null or latency_ms >= 0),
  error text
);

create index ai_usage_events_created_at_idx
on public.ai_usage_events (created_at desc);

create index ai_usage_events_purpose_created_at_idx
on public.ai_usage_events (purpose, created_at);

create index ai_usage_events_ai_turn_id_idx
on public.ai_usage_events (ai_turn_id)
where ai_turn_id is not null;

alter table public.ai_turns enable row level security;
alter table public.ai_usage_events enable row level security;

revoke all on public.ai_turns, public.ai_usage_events
from public, anon, authenticated, service_role;
grant select on public.ai_turns, public.ai_usage_events to authenticated;
grant select, insert on public.ai_turns, public.ai_usage_events to service_role;

revoke all on sequence public.ai_usage_events_id_seq
from public, anon, authenticated, service_role;
grant usage, select on sequence public.ai_usage_events_id_seq to service_role;

grant usage on type public.ai_usage_purpose, public.ai_mode
to authenticated, service_role;

create policy ai_turns_select_authorized
on public.ai_turns
for select
to authenticated
using (public.has_permission('ai.configure'));

create policy ai_usage_events_select_authorized
on public.ai_usage_events
for select
to authenticated
using (public.has_permission('ai.configure'));
