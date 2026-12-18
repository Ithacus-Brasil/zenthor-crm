begin;

select plan(52);

insert into public.channels (id, provider, label)
values (
  'f7260000-0000-4000-8000-000000000001',
  'baileys',
  'History import test'
);

select ok(
  to_regprocedure('public.ingest_inbound_message(uuid,jsonb,boolean)')
    is not null,
  'three-argument history ingest function exists'
);

select ok(
  to_regprocedure('public.ingest_inbound_message(uuid,jsonb)') is null,
  'two-argument history ingest overload is removed'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.ingest_inbound_message(uuid,jsonb,boolean)',
    'execute'
  ),
  'authenticated cannot execute history ingest'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.apply_history_contacts(uuid,jsonb)',
    'execute'
  ),
  'authenticated cannot execute apply_history_contacts'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.apply_history_unread(uuid,jsonb)',
    'execute'
  ),
  'authenticated cannot execute apply_history_unread'
);

select ok(
  has_function_privilege(
    'service_role',
    'public.ingest_inbound_message(uuid,jsonb,boolean)',
    'execute'
  ),
  'service role can execute history ingest'
);

select ok(
  has_function_privilege(
    'service_role',
    'public.apply_history_contacts(uuid,jsonb)',
    'execute'
  ),
  'service role can execute apply_history_contacts'
);

select ok(
  has_function_privilege(
    'service_role',
    'public.apply_history_unread(uuid,jsonb)',
    'execute'
  ),
  'service role can execute apply_history_unread'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7260000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"history-newest",
        "chatJid":"5511998888888@s.whatsapp.net",
        "phoneE164":"+5511998888888",
        "fromMe":false,
        "timestamp":"2026-12-12T12:00:00Z",
        "pushName":null,
        "type":"text",
        "body":"Última mensagem",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":{"campaign":"history"}
      }'::jsonb,
      true
    )
  ),
  true,
  'first history message is inserted'
);

select is(
  (
    select stage_id
    from public.contacts
    where wa_jid = '5511998888888@s.whatsapp.net'
  ),
  null::uuid,
  'new history contact stays outside the pipeline'
);

select is(
  (
    select stage_entered_at
    from public.contacts
    where wa_jid = '5511998888888@s.whatsapp.net'
  ),
  null::timestamptz,
  'new history contact has no stage entry timestamp'
);

select is(
  (
    select source_type::text
    from public.contacts
    where wa_jid = '5511998888888@s.whatsapp.net'
  ),
  null::text,
  'new history contact has no source type'
);

select is(
  (
    select source_detail_id
    from public.contacts
    where wa_jid = '5511998888888@s.whatsapp.net'
  ),
  null::uuid,
  'new history contact has no source detail'
);

select is(
  (
    select assignee_kind::text
    from public.contacts
    where wa_jid = '5511998888888@s.whatsapp.net'
  ),
  'none',
  'new history contact is unassigned'
);

select is(
  (
    select ad_referral
    from public.contacts
    where wa_jid = '5511998888888@s.whatsapp.net'
  ),
  '{"campaign":"history"}'::jsonb,
  'history contact preserves the message ad referral'
);

select is(
  (
    select imported
    from public.messages
    where provider_message_id = 'history-newest'
  ),
  true,
  'history message is marked imported'
);

select is(
  (
    select conversation.unread_count
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.wa_jid = '5511998888888@s.whatsapp.net'
  ),
  0,
  'imported message does not increment unread count'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7260000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"history-newest",
        "chatJid":"5511998888888@s.whatsapp.net",
        "phoneE164":"+5511998888888",
        "fromMe":false,
        "timestamp":"2026-12-12T12:00:00Z",
        "pushName":null,
        "type":"text",
        "body":"Última mensagem",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":{"campaign":"history"}
      }'::jsonb,
      true
    )
  ),
  false,
  'reimported provider message is a duplicate'
);

select is(
  (
    select count(*)::integer
    from public.messages
    where provider_message_id = 'history-newest'
  ),
  1,
  'reimport does not create a duplicate message row'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7260000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"history-older",
        "chatJid":"5511998888888@s.whatsapp.net",
        "phoneE164":"+5511998888888",
        "fromMe":false,
        "timestamp":"2026-12-12T11:00:00Z",
        "pushName":null,
        "type":"text",
        "body":"Mensagem antiga",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb,
      true
    )
  ),
  true,
  'older out-of-order history message is inserted'
);

select is(
  (
    select conversation.last_message_at
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.wa_jid = '5511998888888@s.whatsapp.net'
  ),
  '2026-12-12T12:00:00Z'::timestamptz,
  'older history timestamp does not regress the conversation timestamp'
);

select is(
  (
    select conversation.last_message_preview
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.wa_jid = '5511998888888@s.whatsapp.net'
  ),
  'Última mensagem',
  'older history message does not regress the conversation preview'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7260000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"history-reply",
        "chatJid":"5511998888888@s.whatsapp.net",
        "phoneE164":"+5511998888888",
        "fromMe":true,
        "status":"read",
        "timestamp":"2026-12-12T12:02:00Z",
        "pushName":null,
        "type":"text",
        "body":"Resposta histórica",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":"history-newest",
        "adReferral":null
      }'::jsonb,
      true
    )
  ),
  true,
  'historical reply is inserted'
);

select is(
  (
    select first_response_at
    from public.contacts
    where wa_jid = '5511998888888@s.whatsapp.net'
  ),
  null::timestamptz,
  'historical reply does not set first_response_at'
);

select is(
  (
    select stage_id
    from public.contacts
    where wa_jid = '5511998888888@s.whatsapp.net'
  ),
  null::uuid,
  'existing history contact stage remains unchanged on import'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7260000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"history-media",
        "chatJid":"5511998888888@s.whatsapp.net",
        "phoneE164":"+5511998888888",
        "fromMe":false,
        "timestamp":"2026-12-12T12:03:00Z",
        "pushName":null,
        "type":"image",
        "body":null,
        "caption":null,
        "media":{
          "mime":"image/jpeg",
          "size":128,
          "durationS":null,
          "fileName":"photo.jpg"
        },
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb,
      true
    )
  ),
  true,
  'historical media message is inserted'
);

select is(
  (
    select media_status::text || ':' || error
    from public.messages
    where provider_message_id = 'history-media'
  ),
  'failed:history',
  'historical media is not downloaded and is marked failed'
);

select is(
  public.apply_history_contacts(
    'f7260000-0000-4000-8000-000000000001',
    '[{"jid":"5511998888888@s.whatsapp.net","name":"Nome do histórico"}]'::jsonb
  ),
  1,
  'history contact name fills an existing null name'
);

select is(
  (
    select name
    from public.contacts
    where wa_jid = '5511998888888@s.whatsapp.net'
  ),
  'Nome do histórico',
  'history contact name is stored'
);

select is(
  public.apply_history_contacts(
    'f7260000-0000-4000-8000-000000000001',
    '[{"jid":"5511998888888@s.whatsapp.net","name":"Nome diferente"}]'::jsonb
  ),
  0,
  'history contact names do not overwrite a known name'
);

select is(
  (
    select name
    from public.contacts
    where wa_jid = '5511998888888@s.whatsapp.net'
  ),
  'Nome do histórico',
  'existing contact name remains unchanged'
);

select is(
  public.apply_history_contacts(
    'f7260000-0000-4000-8000-000000000001',
    '[{"jid":"5511997777777@s.whatsapp.net","name":"Unknown"}]'::jsonb
  ),
  0,
  'history contact application never creates contacts'
);

select is(
  (
    select count(*)::integer
    from public.contacts
    where wa_jid = '5511997777777@s.whatsapp.net'
  ),
  0,
  'unknown history contact remains absent'
);

select is(
  public.apply_history_unread(
    'f7260000-0000-4000-8000-000000000001',
    '[{"jid":"5511998888888@s.whatsapp.net","unreadCount":-5}]'::jsonb
  ),
  1,
  'history unread count is clamped at zero'
);

select is(
  (
    select conversation.unread_count
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.wa_jid = '5511998888888@s.whatsapp.net'
  ),
  0,
  'negative history unread count stores zero'
);

select is(
  public.apply_history_unread(
    'f7260000-0000-4000-8000-000000000001',
    '[{"jid":"5511998888888@s.whatsapp.net","unreadCount":2}]'::jsonb
  ),
  1,
  'history unread count applies before live messages'
);

select is(
  (
    select conversation.unread_count
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.wa_jid = '5511998888888@s.whatsapp.net'
  ),
  2,
  'history unread count is restored'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7260000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"live-after-history",
        "chatJid":"5511998888888@s.whatsapp.net",
        "phoneE164":"+5511998888888",
        "fromMe":false,
        "timestamp":"2026-12-12T12:04:00Z",
        "pushName":null,
        "type":"text",
        "body":"Mensagem ao vivo",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb,
      false
    )
  ),
  true,
  'live inbound message after import is inserted'
);

select is(
  (
    select stage.system_kind::text
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.wa_jid = '5511998888888@s.whatsapp.net'
  ),
  'new_lead',
  'live inbound after history import promotes contact to Novo lead'
);

select is(
  (
    select conversation.unread_count
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.wa_jid = '5511998888888@s.whatsapp.net'
  ),
  3,
  'live inbound increments the restored unread count'
);

select is(
  public.apply_history_unread(
    'f7260000-0000-4000-8000-000000000001',
    '[{"jid":"5511998888888@s.whatsapp.net","unreadCount":99}]'::jsonb
  ),
  0,
  'history unread does not overwrite a conversation with live messages'
);

select is(
  (
    select conversation.unread_count
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.wa_jid = '5511998888888@s.whatsapp.net'
  ),
  3,
  'live conversation unread count remains unchanged'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7260000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"history-deferred-reply",
        "chatJid":"5511998888888@s.whatsapp.net",
        "phoneE164":"+5511998888888",
        "fromMe":false,
        "timestamp":"2026-12-12T12:05:00Z",
        "pushName":null,
        "type":"text",
        "body":"Resposta antes da mensagem original",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":"history-deferred-target",
        "reactionTargetId":null,
        "adReferral":null
      }'::jsonb,
      true
    )
  ),
  true,
  'reply is inserted before its quoted target'
);

select is(
  (
    select quoted_message_id
    from public.messages
    where provider_message_id = 'history-deferred-reply'
  ),
  null::uuid,
  'reply remains unresolved before its target arrives'
);

select is(
  (
    select quoted_provider_message_id
    from public.messages
    where provider_message_id = 'history-deferred-reply'
  ),
  'history-deferred-target',
  'reply stores the provider target id'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7260000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"history-deferred-target",
        "chatJid":"5511998888888@s.whatsapp.net",
        "phoneE164":"+5511998888888",
        "fromMe":true,
        "timestamp":"2026-12-12T12:05:01Z",
        "pushName":null,
        "type":"text",
        "body":"Mensagem original",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "reactionTargetId":null,
        "adReferral":null
      }'::jsonb,
      true
    )
  ),
  true,
  'quoted target is later inserted'
);

select is(
  (
    select quoted_message_id
    from public.messages
    where provider_message_id = 'history-deferred-reply'
  ),
  (
    select id
    from public.messages
    where provider_message_id = 'history-deferred-target'
  ),
  'reply is linked when its target arrives'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7260000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"history-deferred-reaction",
        "chatJid":"5511998888888@s.whatsapp.net",
        "phoneE164":"+5511998888888",
        "fromMe":false,
        "timestamp":"2026-12-12T12:05:02Z",
        "pushName":null,
        "type":"reaction",
        "body":null,
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "reactionTargetId":"history-reaction-target",
        "adReferral":null
      }'::jsonb,
      true
    )
  ),
  true,
  'reaction is inserted before its target'
);

select is(
  (
    select quoted_provider_message_id
    from public.messages
    where provider_message_id = 'history-deferred-reaction'
  ),
  'history-reaction-target',
  'reaction stores the target provider id'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      'f7260000-0000-4000-8000-000000000001',
      '{
        "providerMessageId":"history-reaction-target",
        "chatJid":"5511998888888@s.whatsapp.net",
        "phoneE164":"+5511998888888",
        "fromMe":true,
        "timestamp":"2026-12-12T12:05:03Z",
        "pushName":null,
        "type":"text",
        "body":"Alvo da reação",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "reactionTargetId":null,
        "adReferral":null
      }'::jsonb,
      true
    )
  ),
  true,
  'reaction target is later inserted'
);

select is(
  (
    select quoted_message_id
    from public.messages
    where provider_message_id = 'history-deferred-reaction'
  ),
  (
    select id
    from public.messages
    where provider_message_id = 'history-reaction-target'
  ),
  'reaction is linked when its target arrives'
);

select set_config('app.message_import', 'on', true);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  wa_timestamp,
  imported,
  provider_message_id
)
select
  'f7260000-0000-4000-8000-000000000002',
  conversation.id,
  'in',
  'contact',
  'text',
  'Mensagem histórica antiga',
  'received',
  '2000-01-01T00:00:00Z'::timestamptz,
  true,
  'history-old'
from public.conversations as conversation
join public.contacts as contact
  on contact.id = conversation.contact_id
where contact.wa_jid = '5511998888888@s.whatsapp.net';

select set_config('app.message_import', 'off', true);

select is(
  (
    select created_at
    from public.messages
    where provider_message_id = 'history-old'
  ),
  '2000-01-01T00:00:00Z'::timestamptz,
  'imported message keeps its historical WhatsApp timestamp'
);

select * from finish();

rollback;
