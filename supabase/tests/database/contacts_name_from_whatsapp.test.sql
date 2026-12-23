begin;

select plan(6);

insert into public.channels (id, provider, label)
values (
  'f7220000-0000-4000-8000-000000000001',
  'baileys',
  'WhatsApp name provenance test'
);

select public.ingest_inbound_message(
  'f7220000-0000-4000-8000-000000000001',
  '{
    "providerMessageId":"name-profile-001",
    "chatJid":"5511991111001@s.whatsapp.net",
    "phoneE164":"+5511991111001",
    "fromMe":false,
    "pushName":"Athos",
    "type":"text",
    "body":"Oi!"
  }'::jsonb
);

select is(
  (
    select name_from_whatsapp
    from public.contacts
    where wa_jid = '5511991111001@s.whatsapp.net'
  ),
  true,
  'a new contact with a push name is marked as profile-named'
);

select public.ingest_inbound_message(
  'f7220000-0000-4000-8000-000000000001',
  '{
    "providerMessageId":"name-profile-002",
    "chatJid":"5511991111002@s.whatsapp.net",
    "phoneE164":"+5511991111002",
    "fromMe":false,
    "pushName":null,
    "type":"text",
    "body":"Oi!"
  }'::jsonb
);

select is(
  (
    select name_from_whatsapp
    from public.contacts
    where wa_jid = '5511991111002@s.whatsapp.net'
  ),
  false,
  'a new contact without a push name is not profile-named'
);

insert into public.contacts (name, wa_jid)
values ('Manual Backfill Contact', '5511991111003@s.whatsapp.net');

update public.contacts
set name_from_whatsapp = false
where wa_jid = '5511991111001@s.whatsapp.net';

update public.contacts as contact
set name_from_whatsapp = true
where contact.name is not null
  and contact.assignee_kind <> 'user'::public.assignee_kind
  and exists (
    select 1
    from public.conversations as conversation
    join public.messages as message
      on message.conversation_id = conversation.id
    where conversation.contact_id = contact.id
      and message.direction = 'in'::public.message_direction
      and message.created_at between
          contact.created_at - interval '1 minute'
          and contact.created_at + interval '1 minute'
  )
  and not exists (
    select 1
    from public.conversations as conversation
    join public.messages as message
      on message.conversation_id = conversation.id
    where conversation.contact_id = contact.id
      and message.direction = 'in'::public.message_direction
      and message.body is not null
      and pg_catalog.strpos(
        pg_catalog.lower(message.body),
        pg_catalog.lower(contact.name)
      ) > 0
  );

select is(
  (
    select name_from_whatsapp
    from public.contacts
    where wa_jid = '5511991111003@s.whatsapp.net'
  ),
  false,
  'a manually created contact without an inbound near creation is not backfilled'
);

select is(
  (
    select name_from_whatsapp
    from public.contacts
    where wa_jid = '5511991111001@s.whatsapp.net'
  ),
  true,
  'a contact created near an inbound is included in the backfill'
);

select set_config('app.actor_kind', 'system', true);

update public.contacts
set name = name
where wa_jid = '5511991111001@s.whatsapp.net';

select is(
  (
    select name_from_whatsapp
    from public.contacts
    where wa_jid = '5511991111001@s.whatsapp.net'
  ),
  true,
  'updating a contact without changing its name keeps the profile flag'
);

update public.contacts
set name = 'Pedro'
where wa_jid = '5511991111001@s.whatsapp.net';

select is(
  (
    select name_from_whatsapp
    from public.contacts
    where wa_jid = '5511991111001@s.whatsapp.net'
  ),
  false,
  'a plain name update clears the profile flag'
);

select * from finish();
rollback;
