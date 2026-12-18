begin;

select plan(59);

insert into public.channels (id, provider, label)
values (
  'f7220000-0000-4000-8000-000000000001',
  'baileys',
  'Inbound test'
);

select ok(
  exists (
    select 1
    from storage.buckets
    where id = 'media'
      and not public
      and file_size_limit = 52428800
      and allowed_mime_types is null
  ),
  'private media bucket has a 50 MiB limit and no MIME restriction'
);

select ok(
  to_regprocedure(
    'public.apply_message_status(uuid,text,public.message_status)'
  ) is not null,
  'apply_message_status exists'
);

select ok(
  to_regprocedure('public.ingest_inbound_message(uuid,jsonb,boolean)')
    is not null,
  'three-argument ingest_inbound_message exists'
);

select ok(
  to_regprocedure('public.ingest_inbound_message(uuid,jsonb)') is null,
  'old two-argument ingest_inbound_message overload is removed'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.apply_message_status(uuid,text,public.message_status)',
    'execute'
  ),
  'authenticated cannot execute apply_message_status'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.ingest_inbound_message(uuid,jsonb,boolean)',
    'execute'
  ),
  'authenticated cannot execute ingest_inbound_message'
);

select ok(
  has_function_privilege(
    'service_role',
    'public.apply_message_status(uuid,text,public.message_status)',
    'execute'
  ),
  'service role can execute apply_message_status'
);

select ok(
  has_function_privilege(
    'service_role',
    'public.ingest_inbound_message(uuid,jsonb,boolean)',
    'execute'
  ),
  'service role can execute ingest_inbound_message'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"in-001",
        "chatJid":"5511991111111@s.whatsapp.net",
        "phoneE164":"+5511991111111",
        "fromMe":false,
        "timestamp":"2026-12-12T12:00:00Z",
        "pushName":"Inbound Lead",
        "type":"text",
        "body":"Oi!",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb
    )
  ),
  true,
  'first inbound message is inserted'
);

select is(
  (
    select count(*)::integer
    from public.messages
    where channel_id = 'f7220000-0000-4000-8000-000000000001'
      and provider_message_id = 'in-001'
  ),
  1,
  'first inbound message has one database row'
);

select is(
  (
    select stage.system_kind::text
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.wa_jid = '5511991111111@s.whatsapp.net'
  ),
  'new_lead',
  'new contact enters the new lead stage'
);

select is(
  (
    select name
    from public.contacts
    where wa_jid = '5511991111111@s.whatsapp.net'
  ),
  'Inbound Lead',
  'new contact name comes from pushName'
);

select is(
  (
    select phone_e164
    from public.contacts
    where wa_jid = '5511991111111@s.whatsapp.net'
  ),
  '+5511991111111',
  'new contact stores the normalized phone number'
);

select is(
  (
    select wa_jid
    from public.contacts
    where phone_e164 = '+5511991111111'
  ),
  '5511991111111@s.whatsapp.net',
  'new contact stores the chat JID'
);

select is(
  (
    select source_type::text
    from public.contacts
    where wa_jid = '5511991111111@s.whatsapp.net'
  ),
  'nets',
  'new contact uses the network source type'
);

select is(
  (
    select detail.label
    from public.contacts as contact
    join public.source_details as detail
      on detail.id = contact.source_detail_id
    where contact.wa_jid = '5511991111111@s.whatsapp.net'
  ),
  'WhatsApp direto',
  'new contact defaults to the direct WhatsApp source'
);

select is(
  (
    select assignee_kind::text
    from public.contacts
    where wa_jid = '5511991111111@s.whatsapp.net'
  ),
  'none',
  'new contact remains unassigned before the AI phase'
);

select is(
  (
    select ad_referral
    from public.contacts
    where wa_jid = '5511991111111@s.whatsapp.net'
  ),
  null::jsonb,
  'direct contact has no ad referral'
);

select is(
  (
    select conversation.unread_count
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.wa_jid = '5511991111111@s.whatsapp.net'
  ),
  1,
  'inbound message increments the conversation unread count'
);

select is(
  (
    select last_message_preview
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.wa_jid = '5511991111111@s.whatsapp.net'
  ),
  'Oi!',
  'conversation preview uses the inbound body'
);

select is(
  (
    select direction::text
    from public.messages
    where provider_message_id = 'in-001'
  ),
  'in',
  'normal inbound message has inbound direction'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"in-001",
        "chatJid":"5511991111111@s.whatsapp.net",
        "phoneE164":"+5511991111111",
        "fromMe":false,
        "timestamp":"2026-12-12T12:00:00Z",
        "pushName":"Inbound Lead",
        "type":"text",
        "body":"Oi!",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb
    )
  ),
  false,
  'duplicate provider message is ignored'
);

select is(
  (
    select count(*)::integer
    from public.messages
    where channel_id = 'f7220000-0000-4000-8000-000000000001'
      and provider_message_id = 'in-001'
  ),
  1,
  'duplicate does not create another message row'
);

select is(
  (
    select conversation.unread_count
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.wa_jid = '5511991111111@s.whatsapp.net'
  ),
  1,
  'duplicate does not increment unread count'
);

update public.contacts
set stage_id = null, stage_entered_at = null
where wa_jid = '5511991111111@s.whatsapp.net';

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"in-001",
        "chatJid":"5511991111111@s.whatsapp.net",
        "phoneE164":"+5511991111111",
        "fromMe":false,
        "timestamp":"2026-12-12T12:00:00Z",
        "pushName":"Inbound Lead",
        "type":"text",
        "body":"Oi!",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb
    )
  ),
  false,
  'replayed provider message remains a duplicate after its contact changes'
);

select is(
  (
    select stage_id
    from public.contacts
    where wa_jid = '5511991111111@s.whatsapp.net'
  ),
  null::uuid,
  'replaying a duplicate does not restore a cleared pipeline stage'
);

select is(
  (
    select message_id
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"in-001",
        "chatJid":"5511991111111@s.whatsapp.net",
        "phoneE164":"+5511991111111",
        "fromMe":false,
        "timestamp":"2026-12-12T12:00:00Z",
        "pushName":"Inbound Lead",
        "type":"text",
        "body":"Oi!",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb
    )
  ),
  (
    select id
    from public.messages
    where provider_message_id = 'in-001'
  ),
  'duplicate returns the existing message id'
);

select is(
  (
    select conversation_id
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"in-001",
        "chatJid":"5511991111111@s.whatsapp.net",
        "phoneE164":"+5511991111111",
        "fromMe":false,
        "timestamp":"2026-12-12T12:00:00Z",
        "pushName":"Inbound Lead",
        "type":"text",
        "body":"Oi!",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb
    )
  ),
  (
    select conversation.id
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    where message.provider_message_id = 'in-001'
  ),
  'duplicate returns the existing conversation id'
);

select is(
  (
    select contact_id
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"in-001",
        "chatJid":"5511991111111@s.whatsapp.net",
        "phoneE164":"+5511991111111",
        "fromMe":false,
        "timestamp":"2026-12-12T12:00:00Z",
        "pushName":"Inbound Lead",
        "type":"text",
        "body":"Oi!",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb
    )
  ),
  (
    select conversation.contact_id
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    where message.provider_message_id = 'in-001'
  ),
  'duplicate returns the existing contact id'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"ad-001",
        "chatJid":"5511992222222@s.whatsapp.net",
        "phoneE164":"+5511992222222",
        "fromMe":false,
        "timestamp":"2026-12-12T12:01:00Z",
        "pushName":"Ad Lead",
        "type":"text",
        "body":"Tenho interesse",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":{
          "title":"Oferta",
          "sourceUrl":"https://example.test/ad",
          "ctwaClid":"clid-001"
        }
      }'::jsonb
    )
  ),
  true,
  'message with an ad referral is inserted'
);

select is(
  (
    select detail.label
    from public.contacts as contact
    join public.source_details as detail
      on detail.id = contact.source_detail_id
    where contact.wa_jid = '5511992222222@s.whatsapp.net'
  ),
  'Meta Ads',
  'ad referral selects the Meta Ads source'
);

select is(
  (
    select ad_referral
    from public.contacts
    where wa_jid = '5511992222222@s.whatsapp.net'
  ),
  '{"title":"Oferta","sourceUrl":"https://example.test/ad","ctwaClid":"clid-001"}'::jsonb,
  'ad referral is persisted on the contact'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"out-001",
        "chatJid":"5511991111111@s.whatsapp.net",
        "phoneE164":"+5511991111111",
        "fromMe":true,
        "timestamp":"2026-12-12T12:02:00Z",
        "pushName":null,
        "status":"delivered",
        "type":"text",
        "body":"Perfeito",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":"in-001",
        "adReferral":null
      }'::jsonb
    )
  ),
  true,
  'other-device message is inserted'
);

select is(
  (
    select direction::text
    from public.messages
    where provider_message_id = 'out-001'
  ),
  'out',
  'other-device message has outbound direction'
);

select is(
  (
    select sender_kind::text
    from public.messages
    where provider_message_id = 'out-001'
  ),
  'user',
  'other-device message is attributed to a user'
);

select is(
  (
    select sender_user_id
    from public.messages
    where provider_message_id = 'out-001'
  ),
  null::uuid,
  'other-device message has no CRM user id'
);

select is(
  (
    select status::text
    from public.messages
    where provider_message_id = 'out-001'
  ),
  'delivered',
  'other-device message records its existing delivery receipt'
);

select is(
  (
    select quoted_message_id
    from public.messages
    where provider_message_id = 'out-001'
  ),
  (
    select id
    from public.messages
    where provider_message_id = 'in-001'
  ),
  'quoted provider message resolves within the channel'
);

select public.ingest_inbound_message(
  'f7220000-0000-4000-8000-000000000001',
  '{
    "providerMessageId":"reaction-001",
    "chatJid":"5511991111111@s.whatsapp.net",
    "phoneE164":"+5511991111111",
    "fromMe":false,
    "timestamp":"2026-12-12T12:02:15Z",
    "pushName":"Inbound Lead",
    "type":"reaction",
    "body":"❤️",
    "caption":null,
    "media":null,
    "location":null,
    "quotedProviderMessageId":null,
    "reactionTargetId":"in-001",
    "adReferral":null
  }'::jsonb
);

select is(
  (
    select quoted_message_id
    from public.messages
    where provider_message_id = 'reaction-001'
  ),
  (
    select id
    from public.messages
    where provider_message_id = 'in-001'
  ),
  'reaction target resolves into quoted_message_id'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"fromme-new-name-001",
        "chatJid":"5511996666666@s.whatsapp.net",
        "phoneE164":"+5511996666666",
        "fromMe":true,
        "timestamp":"2026-12-12T12:02:30Z",
        "pushName":"Nome da loja",
        "type":"text",
        "body":"Olá",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb
    )
  ),
  true,
  'fromMe message to a new number is inserted'
);

select is(
  (
    select name
    from public.contacts
    where wa_jid = '5511996666666@s.whatsapp.net'
  ),
  null::text,
  'fromMe pushName is ignored when creating a contact'
);

insert into public.contacts (
  phone_e164,
  status,
  source_type
)
values ('+5511997777777', 'lead', 'nets');

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"fromme-existing-name-001",
        "chatJid":"5511997777777@s.whatsapp.net",
        "phoneE164":"+5511997777777",
        "fromMe":true,
        "timestamp":"2026-12-12T12:02:45Z",
        "pushName":"Nome da loja",
        "type":"text",
        "body":"Olá novamente",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb
    )
  ),
  true,
  'fromMe message is inserted for an unnamed contact'
);

select is(
  (
    select name
    from public.contacts
    where phone_e164 = '+5511997777777'
  ),
  null::text,
  'fromMe pushName does not fill an existing null contact name'
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  status,
  stage_id,
  source_type,
  source_detail_id,
  ad_referral
)
values (
  'f7220000-0000-4000-8000-000000000101',
  'Imported Name',
  '+5511993333333',
  'lead',
  null,
  'nets',
  (
    select id
    from public.source_details
    where source_type = 'nets'
      and label = 'WhatsApp direto'
  ),
  '{"first":"touch"}'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"imported-001",
        "chatJid":"5511993333333@s.whatsapp.net",
        "phoneE164":"+5511993333333",
        "fromMe":false,
        "timestamp":"2026-12-12T12:03:00Z",
        "pushName":"Incoming Name",
        "type":"text",
        "body":"Olá novamente",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":{"new":"touch"}
      }'::jsonb
    )
  ),
  true,
  'history-imported contact message is inserted'
);

select is(
  (
    select wa_jid
    from public.contacts
    where id = 'f7220000-0000-4000-8000-000000000101'
  ),
  '5511993333333@s.whatsapp.net',
  'phone match fills the missing WhatsApp JID'
);

select is(
  (
    select name
    from public.contacts
    where id = 'f7220000-0000-4000-8000-000000000101'
  ),
  'Imported Name',
  'existing contact name is not overwritten'
);

select is(
  (
    select ad_referral
    from public.contacts
    where id = 'f7220000-0000-4000-8000-000000000101'
  ),
  '{"first":"touch"}'::jsonb,
  'existing contact keeps its first ad referral'
);

select is(
  (
    select stage.system_kind::text
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = 'f7220000-0000-4000-8000-000000000101'
  ),
  'new_lead',
  'inbound promotes a history-imported lead to new lead'
);

insert into public.contacts (
  phone_e164,
  status,
  source_type
)
values ('+5511994444444', 'lead', 'nets');

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"name-fill-001",
        "chatJid":"5511994444444@s.whatsapp.net",
        "phoneE164":"+5511994444444",
        "fromMe":false,
        "timestamp":"2026-12-12T12:04:00Z",
        "pushName":"Filled Name",
        "type":"text",
        "body":"Olá",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb
    )
  ),
  true,
  'inbound message for unnamed contact is inserted'
);

select is(
  (
    select name
    from public.contacts
    where phone_e164 = '+5511994444444'
  ),
  'Filled Name',
  'inbound pushName fills an existing null contact name'
);

insert into public.contacts (name, wa_jid, status)
values ('LID contact', '123456789@lid', 'lead');

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7220000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"lid-phone-001",
        "chatJid":"123456789@lid",
        "phoneE164":"+5511998888888",
        "fromMe":false,
        "timestamp":"2026-12-12T12:05:00Z",
        "pushName":"LID contact",
        "type":"text",
        "body":"Olá",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb
    )
  ),
  true,
  'LID-matched contact accepts an unclaimed phone number'
);

select is(
  (
    select phone_e164
    from public.contacts
    where wa_jid = '123456789@lid'
  ),
  '+5511998888888',
  'phone number is attached to the existing LID contact'
);

select is(
  public.apply_message_status(
    'f7220000-0000-4000-8000-000000000001',
    'out-001',
    'read'
  ),
  true,
  'status can advance from sent to read'
);

select is(
  public.apply_message_status(
    'f7220000-0000-4000-8000-000000000001',
    'out-001',
    'delivered'
  ),
  false,
  'lower delivery status cannot overwrite read'
);

select is(
  (
    select status::text
    from public.messages
    where provider_message_id = 'out-001'
  ),
  'read',
  'message remains read after a lower status arrives'
);

select is(
  public.apply_message_status(
    'f7220000-0000-4000-8000-000000000001',
    'in-001',
    'read'
  ),
  false,
  'received messages are not changed by delivery status updates'
);

select is(
  (
    select status::text
    from public.messages
    where provider_message_id = 'in-001'
  ),
  'received',
  'inbound message remains received'
);

update public.messages
set status = 'failed'
where provider_message_id = 'out-001';

select is(
  public.apply_message_status(
    'f7220000-0000-4000-8000-000000000001',
    'out-001',
    'read'
  ),
  false,
  'failed messages are not changed by delivery status updates'
);

select is(
  (
    select status::text
    from public.messages
    where provider_message_id = 'out-001'
  ),
  'failed',
  'failed message remains failed after a delivery status update'
);

select * from finish();

rollback;
