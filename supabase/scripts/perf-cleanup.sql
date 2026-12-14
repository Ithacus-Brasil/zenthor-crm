begin;

create temporary table perf_seed_contacts
on commit drop
as
select id
from public.contacts
where notes = 'perf-seed'
  and name >= 'Perf 0001'
  and name <= 'Perf 0500'
  and phone_e164 like '+556299000%';

create temporary table perf_seed_conversations
on commit drop
as
select conversation.id
from public.conversations as conversation
join perf_seed_contacts as contact
  on contact.id = conversation.contact_id
where conversation.id = pg_catalog.md5(
  't11.3b/perf/conversation/' || contact.id::text
)::uuid;

create temporary table perf_seed_messages
on commit drop
as
select message.id
from public.messages as message
join perf_seed_conversations as conversation
  on conversation.id = message.conversation_id;

delete from public.messages as message
using perf_seed_messages as seed
where message.id = seed.id;

delete from public.conversations as conversation
using perf_seed_conversations as seed
where conversation.id = seed.id;

delete from public.activities as activity
using perf_seed_contacts as seed
where activity.contact_id = seed.id;

delete from public.contact_tags as contact_tag
using perf_seed_contacts as seed
where contact_tag.contact_id = seed.id;

delete from public.contacts as contact
using perf_seed_contacts as seed
where contact.id = seed.id;

delete from public.audit_log as audit
where (audit.table_name = 'contacts'
    and audit.record_id in (
      select id::text from perf_seed_contacts
    ))
  or (audit.table_name = 'conversations'
    and audit.record_id in (
      select id::text from perf_seed_conversations
    ))
  or (audit.table_name = 'messages'
    and audit.record_id in (
      select id::text from perf_seed_messages
    ));

commit;

select 'contacts' as table_name, count(*)::bigint as row_count
from public.contacts
union all
select 'conversations', count(*)::bigint
from public.conversations
union all
select 'messages', count(*)::bigint
from public.messages
order by table_name;
