alter table public.messages
add column seq bigint generated always as identity;

drop index public.messages_conversation_created_at_idx;

create index messages_conversation_created_at_seq_idx
on public.messages (conversation_id, created_at desc, seq desc);
