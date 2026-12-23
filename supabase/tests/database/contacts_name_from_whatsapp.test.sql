begin;

select plan(4);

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
