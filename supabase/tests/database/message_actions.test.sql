begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.channels (id, provider, label)
values (
  '00000000-0000-4000-8000-000000098701',
  'baileys',
  'Message actions'
);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-4000-8000-000000098701',
    'message-actions-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Message Seller"}'
  ),
  (
    '00000000-0000-4000-8000-000000098702',
    'message-actions-other@example.test',
    '{"role":"seller"}',
    '{"full_name":"Other Seller"}'
  ),
  (
    '00000000-0000-4000-8000-000000098703',
    'message-actions-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Message Manager"}'
  ),
  (
    '00000000-0000-4000-8000-000000098704',
    'message-actions-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Message Admin"}'
  );

insert into public.contacts (
  id,
  name,
  wa_jid,
  phone_e164,
  assignee_kind,
  assignee_user_id,
  stage_id
)
values
  (
    '00000000-0000-4000-8000-000000098711',
    'Message Actions Contact',
    '5511990987111@s.whatsapp.net',
    '+5511990987111',
    'user',
    '00000000-0000-4000-8000-000000098701',
    (
      select stage.id
      from public.pipeline_stages as stage
      where stage.system_kind = 'new_lead'
    )
  ),
  (
    '00000000-0000-4000-8000-000000098712',
    'Other Seller Contact',
    '5511990987122@s.whatsapp.net',
    '+5511990987122',
    'user',
    '00000000-0000-4000-8000-000000098702',
    (
      select stage.id
      from public.pipeline_stages as stage
      where stage.system_kind = 'new_lead'
    )
  ),
  (
    '00000000-0000-4000-8000-000000098713',
    'Opt-out Contact',
    '5511990987133@s.whatsapp.net',
    '+5511990987133',
    'user',
    '00000000-0000-4000-8000-000000098701',
    (
      select stage.id
      from public.pipeline_stages as stage
      where stage.system_kind = 'new_lead'
    )
  ),
  (
    '00000000-0000-4000-8000-000000098714',
    'Imported Status Contact',
    '5511990987144@s.whatsapp.net',
    '+5511990987144',
    'user',
    '00000000-0000-4000-8000-000000098701',
    (
      select stage.id
      from public.pipeline_stages as stage
      where stage.system_kind = 'new_lead'
    )
  ),
  (
    '00000000-0000-4000-8000-000000098715',
    'Shared Media Contact',
    '5511990987155@s.whatsapp.net',
    '+5511990987155',
    'user',
    '00000000-0000-4000-8000-000000098701',
    (
      select stage.id
      from public.pipeline_stages as stage
      where stage.system_kind = 'new_lead'
    )
  );

update public.contacts
set opt_out = true
where id = '00000000-0000-4000-8000-000000098713';

insert into public.conversations (id, channel_id, contact_id)
values
  (
    '00000000-0000-4000-8000-000000098721',
    '00000000-0000-4000-8000-000000098701',
    '00000000-0000-4000-8000-000000098711'
  ),
  (
    '00000000-0000-4000-8000-000000098722',
    '00000000-0000-4000-8000-000000098701',
    '00000000-0000-4000-8000-000000098712'
  ),
  (
    '00000000-0000-4000-8000-000000098723',
    '00000000-0000-4000-8000-000000098701',
    '00000000-0000-4000-8000-000000098713'
  ),
  (
    '00000000-0000-4000-8000-000000098724',
    '00000000-0000-4000-8000-000000098701',
    '00000000-0000-4000-8000-000000098714'
  ),
  (
    '00000000-0000-4000-8000-000000098725',
    '00000000-0000-4000-8000-000000098701',
    '00000000-0000-4000-8000-000000098715'
  );

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status,
  provider_message_id,
  created_at
)
values
  (
    '00000000-0000-4000-8000-000000098731',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'user',
    '00000000-0000-4000-8000-000000098701',
    'text',
    'Own message to revoke',
    'sent',
    'msg-own-delete',
    pg_catalog.now() + interval '10 minutes'
  ),
  (
    '00000000-0000-4000-8000-000000098732',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'user',
    '00000000-0000-4000-8000-000000098702',
    'text',
    'Colleague message',
    'sent',
    'msg-colleague-delete',
    pg_catalog.now() - interval '2 minutes'
  ),
  (
    '00000000-0000-4000-8000-000000098733',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'ai',
    null,
    'text',
    'AI message',
    'sent',
    'msg-ai-delete',
    pg_catalog.now() - interval '3 minutes'
  ),
  (
    '00000000-0000-4000-8000-000000098734',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'user',
    '00000000-0000-4000-8000-000000098701',
    'text',
    'Expired message',
    'sent',
    'msg-expired-delete',
    pg_catalog.now() - interval '61 hours'
  ),
  (
    '00000000-0000-4000-8000-000000098735',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'user',
    '00000000-0000-4000-8000-000000098701',
    'text',
    'Before edit',
    'sent',
    'msg-edit-text',
    pg_catalog.now() - interval '1 minute'
  ),
  (
    '00000000-0000-4000-8000-000000098736',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'user',
    '00000000-0000-4000-8000-000000098701',
    'image',
    null,
    'sent',
    'msg-edit-caption',
    pg_catalog.now() - interval '1 minute'
  ),
  (
    '00000000-0000-4000-8000-000000098737',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'ai',
    null,
    'text',
    'AI before edit',
    'sent',
    'msg-edit-ai',
    pg_catalog.now() - interval '1 minute'
  ),
  (
    '00000000-0000-4000-8000-000000098738',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'automation',
    null,
    'text',
    'Timestamp message',
    'sent',
    'msg-timestamps',
    pg_catalog.now()
  ),
  (
    '00000000-0000-4000-8000-000000098739',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'user',
    '00000000-0000-4000-8000-000000098701',
    'text',
    'Reaction target',
    'sent',
    'msg-reaction-target',
    pg_catalog.now() - interval '10 seconds'
  ),
  (
    '00000000-0000-4000-8000-000000098742',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'user',
    '00000000-0000-4000-8000-000000098701',
    'text',
    'Forward this message',
    'sent',
    'msg-forward-source',
    pg_catalog.now()
  ),
  (
    '00000000-0000-4000-8000-000000098743',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'user',
    '00000000-0000-4000-8000-000000098701',
    'text',
    'Deleted source',
    'sent',
    'msg-forward-deleted',
    pg_catalog.now()
  ),
  (
    '00000000-0000-4000-8000-000000098744',
    '00000000-0000-4000-8000-000000098721',
    'in',
    'contact',
    null,
    'text',
    'Inbound revoke source',
    'received',
    'msg-inbound-revoke',
  pg_catalog.now()
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098795',
  '00000000-0000-4000-8000-000000098722',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098702',
  'text',
  'Private source',
  'sent',
  'msg-hidden-source',
  pg_catalog.now()
);

update public.messages
set caption = 'Old caption',
    media_path = '00000000-0000-4000-8000-000000098721/caption.jpg',
    media_mime = 'image/jpeg',
    media_status = 'ready'
where id = '00000000-0000-4000-8000-000000098736';

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  status,
  provider_message_id,
  media_path,
  media_mime,
  media_status,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098747',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'image',
  'sent',
  'msg-forward-image',
  '00000000-0000-4000-8000-000000098721/forward.jpg',
  'image/jpeg',
  'ready',
  pg_catalog.now()
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098799',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  null,
  'text',
  'Message from linked phone',
  'sent',
  'msg-linked-phone',
  pg_catalog.now()
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  location,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098790',
  '00000000-0000-4000-8000-000000098721',
  'in',
  'contact',
  'location',
  '{"lat":-16.6869,"lng":-49.2648,"name":"Loja","address":"Rua Central, 10"}'::jsonb,
  'received',
  'msg-forward-location',
  pg_catalog.now()
);

insert into public.products (id, brand, model)
values (
  '00000000-0000-4000-8000-000000098761',
  'Message Actions',
  'Gallery'
);

insert into public.product_media (
  id,
  product_id,
  storage_path,
  mime,
  kind
)
values (
  '00000000-0000-4000-8000-000000098762',
  '00000000-0000-4000-8000-000000098761',
  'products/00000000-0000-4000-8000-000000098761/photo.jpg',
  'image/jpeg',
  'image'
);

insert into public.saved_files (
  id,
  title,
  category,
  kind,
  storage_path,
  mime,
  size_bytes,
  file_name
)
values (
  '00000000-0000-4000-8000-000000098763',
  'Message Actions File',
  'other',
  'file',
  '00000000-0000-4000-8000-000000098763.pdf',
  'application/pdf',
  2048,
  'saved-file.pdf'
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  caption,
  source_media_id,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098750',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'image',
  'Gallery caption',
  '00000000-0000-4000-8000-000000098762',
  'sent',
  'msg-gallery-delete',
  pg_catalog.now()
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  caption,
  saved_file_id,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098751',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'document',
  'Saved file caption',
  '00000000-0000-4000-8000-000000098763',
  'sent',
  'msg-saved-file-delete',
  pg_catalog.now()
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098752',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'text',
  'Preview source',
  'sent',
  'msg-preview-delete',
  pg_catalog.now()
);

update public.messages
set deleted_at = pg_catalog.now(),
    deleted_by_kind = 'user'
where id = '00000000-0000-4000-8000-000000098743';

select throws_ok(
  $$update public.messages
    set deleted_at = pg_catalog.now()
    where id = '00000000-0000-4000-8000-000000098742'$$,
  '23514',
  'new row for relation "messages" violates check constraint "messages_deleted_actor_consistency"',
  'deleted_at cannot be set without a deletion actor kind'
);
select throws_ok(
  $$update public.messages
    set deleted_by_kind = 'user'
    where id = '00000000-0000-4000-8000-000000098742'$$,
  '23514',
  'new row for relation "messages" violates check constraint "messages_deleted_actor_consistency"',
  'deletion actor kind cannot be set without deleted_at'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);

select is(
  public.has_permission('messages.view_deleted'),
  false,
  'seller does not have messages.view_deleted'
);
select is(
  public.has_permission('messages.manage_all'),
  false,
  'seller does not have messages.manage_all'
);
select is(
  public.role_has_permission('manager', 'messages.view_deleted'),
  true,
  'manager has messages.view_deleted'
);
select is(
  public.role_has_permission('manager', 'messages.manage_all'),
  true,
  'manager has messages.manage_all'
);
select ok(
  public.role_has_permission('admin', 'messages.view_deleted')
    and public.role_has_permission('admin', 'messages.manage_all')
    and (
      select count(*)::integer
      from public.role_permissions as role_permission
      where role_permission.role_key = 'admin'
        and role_permission.permission_key in (
          'messages.view_deleted',
          'messages.manage_all'
        )
    ) = 2,
  'admin has explicit message-action permission grants'
);

insert into public.message_reactions (
  message_id,
  actor_kind,
  emoji,
  reacted_by_user_id,
  updated_at
)
values
  (
    '00000000-0000-4000-8000-000000098731',
    'store',
    '👍',
    '00000000-0000-4000-8000-000000098701',
    pg_catalog.now()
  ),
  (
    '00000000-0000-4000-8000-000000098744',
    'contact',
    '❤️',
    null,
    pg_catalog.now()
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);

select lives_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098731'
  )$$,
  'a seller can delete their own eligible message'
);
select is(
  (
    select count(*)::integer
    from public.message_reactions as reaction
    where reaction.message_id = '00000000-0000-4000-8000-000000098731'
  ),
  0,
  'user deletion removes reactions for the deleted message'
);
select lives_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098750'
  )$$,
  'a seller can delete their own gallery-media message'
);
select lives_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098751'
  )$$,
  'a seller can delete their own saved-file message'
);
select lives_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098752'
  )$$,
  'a seller can delete the latest preview message'
);
select throws_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098732'
  )$$,
  '42501',
  'You cannot delete this message',
  'a seller cannot delete a colleague message without manage_all'
);
select throws_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098733'
  )$$,
  '42501',
  'You cannot delete this message',
  'a seller cannot delete an AI message without manage_all'
);
select throws_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098795'
  )$$,
  '42501',
  'Conversation is not visible',
  'a seller cannot delete a message in an invisible conversation'
);
select throws_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098799'
  )$$,
  '42501',
  'You cannot delete this message',
  'a seller cannot delete a linked-phone message without manage_all'
);
select throws_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098734'
  )$$,
  '22023',
  'Message is outside the 60-hour delete window',
  'a seller cannot delete a message older than 60 hours'
);
select ok(
  (
    select message.deleted_at is not null
      and message.deleted_by_kind = 'user'
      and message.deleted_by_user_id = auth.uid()
      and message.body is null
      and message.media_path is null
      and message.edited_body_history = '[]'::jsonb
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098731'
  ),
  'delete stores metadata and removes original message content'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098703","role":"authenticated"}',
  true
);
select is(
  (
    select deleted_content.body
    from public.message_deleted_contents as deleted_content
    where deleted_content.message_id = '00000000-0000-4000-8000-000000098731'
  ),
  'Own message to revoke',
  'a user with messages.view_deleted can read the original content'
);
select is(
  (
    select count(*)::integer
    from public.message_deleted_contents as deleted_content
    where deleted_content.message_id = '00000000-0000-4000-8000-000000098731'
  ),
  1,
  'authorized users can see the deleted-content row'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);
select is(
  (
    select count(*)::integer
    from public.message_deleted_contents as deleted_content
    where deleted_content.message_id = '00000000-0000-4000-8000-000000098731'
  ),
  0,
  'deleted content is hidden without messages.view_deleted'
);
select is(
  (
    select conversation.last_message_preview
    from public.conversations as conversation
    where conversation.id = '00000000-0000-4000-8000-000000098721'
  ),
  'Mensagem apagada',
  'deleting the latest message replaces the denormalized preview'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is(
  (
    select count(*)::integer
    from public.jobs as job
    where job.type = 'message.revoke'
      and job.payload ->> 'message_id'
        = '00000000-0000-4000-8000-000000098731'
  ),
  1,
  'delete enqueues one revoke job'
);
reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$select public.forward_message(
    '00000000-0000-4000-8000-000000098742',
    '00000000-0000-4000-8000-000000098722'
  )$$,
  '42501',
  'Target conversation is not visible',
  'forwarding requires target conversation visibility'
);
select throws_ok(
  $$select public.forward_message(
    '00000000-0000-4000-8000-000000098795',
    '00000000-0000-4000-8000-000000098721'
  )$$,
  '42501',
  'Source conversation is not visible',
  'forwarding requires source conversation visibility'
);
select throws_ok(
  $$select public.forward_message(
    '00000000-0000-4000-8000-000000098743',
    '00000000-0000-4000-8000-000000098721'
  )$$,
  '22023',
  'Deleted messages cannot be forwarded',
  'deleted messages cannot be forwarded'
);
select throws_ok(
  $$select public.forward_message(
    '00000000-0000-4000-8000-000000098742',
    '00000000-0000-4000-8000-000000098723'
  )$$,
  '22023',
  'Target contact has opted out',
  'forwarding is rejected for an opted-out target'
);

select lives_ok(
  $$select public.edit_outbound_message(
    '00000000-0000-4000-8000-000000098735',
    'After edit'
  )$$,
  'a seller can edit their own outbound text'
);
select lives_ok(
  $$select public.edit_outbound_message(
    p_message_id => '00000000-0000-4000-8000-000000098736',
    p_body => null,
    p_caption => 'New caption'
  )$$,
  'a seller can edit their own image caption'
);
select throws_ok(
  $$select public.edit_outbound_message(
    '00000000-0000-4000-8000-000000098799',
    'Changed linked-phone text'
  )$$,
  '42501',
  'Only the message author can edit this message',
  'a seller cannot edit a linked-phone message without manage_all'
);
select throws_ok(
  $$select public.edit_outbound_message(
    '00000000-0000-4000-8000-000000098732',
    'Colleague edit through two-argument RPC'
  )$$,
  '42501',
  'Only the message author can edit this message',
  'a seller cannot edit a colleague message through the two-argument RPC'
);
select throws_ok(
  $$select public.edit_outbound_message(
    '00000000-0000-4000-8000-000000098733',
    'AI edit through two-argument RPC'
  )$$,
  '42501',
  'Only the message author can edit this message',
  'a seller cannot edit an AI message through the two-argument RPC'
);
select throws_ok(
  $$select public.edit_outbound_message(
    '00000000-0000-4000-8000-000000098732',
    'Colleague edit through three-argument RPC',
    null
  )$$,
  '42501',
  'Only the message author can edit this message',
  'a seller cannot edit a colleague message through the three-argument RPC'
);
select throws_ok(
  $$select public.edit_outbound_message(
    '00000000-0000-4000-8000-000000098733',
    'AI edit through three-argument RPC',
    null
  )$$,
  '42501',
  'Only the message author can edit this message',
  'a seller cannot edit an AI message through the three-argument RPC'
);
select is(
  (
    select message.caption
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098736'
  ),
  'New caption',
  'caption edit updates the stored caption'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is(
  (
    select job.payload ->> 'caption'
    from public.jobs as job
    where job.type = 'message.edit'
      and job.payload ->> 'message_id'
        = '00000000-0000-4000-8000-000000098736'
    order by job.created_at desc
    limit 1
  ),
  'New caption',
  'caption edit job contains the new caption'
);
reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$select public.react_to_message(
    '00000000-0000-4000-8000-000000098739',
    '🔥'
  )$$,
  '22023',
  'Unsupported reaction',
  'reaction RPC validates its emoji'
);
select throws_ok(
  $$select public.react_to_message(
    '00000000-0000-4000-8000-000000098795',
    '👍'
  )$$,
  '42501',
  'Conversation is not visible',
  'a seller cannot react to a message in an invisible conversation'
);
select lives_ok(
  $$select public.react_to_message(
    '00000000-0000-4000-8000-000000098739',
    '👍'
  )$$,
  'a seller can react to a visible provider message'
);
select is(
  (
    select reaction.emoji
    from public.message_reactions as reaction
    where reaction.message_id = '00000000-0000-4000-8000-000000098739'
      and reaction.actor_kind = 'store'
  ),
  '👍',
  'store reaction is stored'
);
select lives_ok(
  $$select public.react_to_message(
    '00000000-0000-4000-8000-000000098739',
    ''
  )$$,
  'an empty reaction removes the store reaction'
);
select is(
  (
    select count(*)::integer
    from public.message_reactions as reaction
    where reaction.message_id = '00000000-0000-4000-8000-000000098739'
      and reaction.actor_kind = 'store'
  ),
  0,
  'removing a reaction deletes the store reaction row'
);
select lives_ok(
  $$select public.react_to_message(
    '00000000-0000-4000-8000-000000098739',
    '🙏'
  )$$,
  'store reaction exists before the provider echo'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

update public.conversations
set unread_count = 17,
    last_message_preview = 'Before edit'
where id = '00000000-0000-4000-8000-000000098721';
update public.contacts
set first_inbound_at = pg_catalog.now() - interval '5 minutes',
    first_response_at = null,
    handoff_alert_at = pg_catalog.now() + interval '5 minutes'
where id = '00000000-0000-4000-8000-000000098711';
delete from public.activities
where contact_id = '00000000-0000-4000-8000-000000098711'
  and type = 'ai_paused';

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  quoted_message_id,
  status,
  provider_message_id,
  created_at
)
values
  (
    '00000000-0000-4000-8000-000000098741',
    '00000000-0000-4000-8000-000000098721',
    'in',
    'contact',
    'reaction',
    '❤️',
    '00000000-0000-4000-8000-000000098739',
    'received',
    'msg-inbound-reaction',
    pg_catalog.now()
  );

select is(
  (
    select reaction.emoji
    from public.message_reactions as reaction
    where reaction.message_id = '00000000-0000-4000-8000-000000098739'
      and reaction.actor_kind = 'contact'
  ),
  '❤️',
  'inbound reaction messages populate the contact reaction'
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  quoted_message_id,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098748',
  '00000000-0000-4000-8000-000000098721',
  'in',
  'contact',
  'reaction',
  null,
  '00000000-0000-4000-8000-000000098739',
  'received',
  'msg-inbound-reaction-remove',
  pg_catalog.now()
);

select is(
  (
    select count(*)::integer
    from public.message_reactions as reaction
    where reaction.message_id = '00000000-0000-4000-8000-000000098739'
      and reaction.actor_kind = 'contact'
  ),
  0,
  'empty inbound reaction removes the contact reaction'
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  quoted_message_id,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098745',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  null,
  'reaction',
  '😂',
  '00000000-0000-4000-8000-000000098739',
  'queued',
  'msg-outbound-reaction-echo',
  pg_catalog.now()
);

update public.messages
set status = 'sent'
where id = '00000000-0000-4000-8000-000000098745';

select is(
  (
    select count(*)::integer
    from public.message_reactions as reaction
    where reaction.message_id = '00000000-0000-4000-8000-000000098739'
      and reaction.actor_kind = 'store'
  ),
  1,
  'outbound reaction echo updates the store reaction'
);
select is(
  (
    select reaction.reacted_by_user_id
    from public.message_reactions as reaction
    where reaction.message_id = '00000000-0000-4000-8000-000000098739'
      and reaction.actor_kind = 'store'
  ),
  '00000000-0000-4000-8000-000000098701'::uuid,
  'outbound provider echoes preserve the initiating store user'
);
select is(
  (
    select conversation.unread_count
    from public.conversations as conversation
    where conversation.id = '00000000-0000-4000-8000-000000098721'
  ),
  17,
  'reaction messages do not bump unread count'
);
select ok(
  not exists (
    select 1
    from public.activities as activity
    where activity.contact_id = '00000000-0000-4000-8000-000000098711'
      and activity.type = 'ai_paused'
  ),
  'reaction echoes do not pause the AI'
);
select is(
  (
    select conversation.last_message_preview
    from public.conversations as conversation
    where conversation.id = '00000000-0000-4000-8000-000000098721'
  ),
  'Before edit',
  'reaction messages do not replace the latest-message preview'
);
select ok(
  (
    select contact.first_response_at is null
      and contact.handoff_alert_at is not null
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000098711'
  ),
  'reaction echoes do not count as a reply or clear handoff alerts'
);
update public.contacts
set first_inbound_at = pg_catalog.now() - interval '5 minutes',
    first_response_at = null
where id = '00000000-0000-4000-8000-000000098714';

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status,
  provider_message_id,
  imported,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098796',
  '00000000-0000-4000-8000-000000098724',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'text',
  'Imported outbound message',
  'queued',
  'msg-imported-outbound-status',
  true,
  pg_catalog.now()
);

update public.messages
set status = 'sent'
where id = '00000000-0000-4000-8000-000000098796';

select is(
  (
    select contact.first_response_at
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000098714'
  ),
  null::timestamptz,
  'an imported outbound status update does not set first_response_at'
);
select is(
  (
    select stage.system_kind::text
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-4000-8000-000000098711'
  ),
  'new_lead',
  'reaction echoes do not move the pipeline stage'
);
insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098746',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'automation',
  'text',
  'No status timestamp backfill',
  'sent',
  'msg-timestamp-no-backfill',
  pg_catalog.now()
);

select is(
  (
    select message.sent_at
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098746'
  ),
  null::timestamptz,
  'status timestamps are not backfilled on insert'
);

update public.messages
set status = 'delivered'
where id = '00000000-0000-4000-8000-000000098738';

select ok(
  (
    select message.sent_at is not null
      and message.delivered_at is not null
      and message.read_at is null
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098738'
  ),
  'delivery fills sent_at and delivered_at'
);

update public.messages
set status = 'read'
where id = '00000000-0000-4000-8000-000000098738';

select ok(
  (
    select message.sent_at is not null
      and message.delivered_at is not null
      and message.read_at is not null
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098738'
  ),
  'read fills missing preceding delivery timestamps and read_at'
);

select is(
  public.apply_whatsapp_message_revoke(
    '00000000-0000-4000-8000-000000098701',
    'msg-inbound-revoke',
    '5511990987111@s.whatsapp.net',
    '+5511990987111',
    false
  ),
  true,
  'the first customer revoke marks the inbound message deleted'
);
select is(
  (
    select count(*)::integer
    from public.message_reactions as reaction
    where reaction.message_id = '00000000-0000-4000-8000-000000098744'
  ),
  0,
  'contact deletion removes reactions for the deleted message'
);
select is(
  public.apply_whatsapp_message_revoke(
    '00000000-0000-4000-8000-000000098701',
    'msg-inbound-revoke',
    '5511990987111@s.whatsapp.net',
    '+5511990987111',
    false
  ),
  false,
  'a repeated customer revoke is idempotent'
);
select is(
  public.apply_whatsapp_message_revoke(
    '00000000-0000-4000-8000-000000098701',
    'unknown-revoke',
    '5511990987111@s.whatsapp.net',
    '+5511990987111',
    false
  ),
  false,
  'unknown provider message revokes are ignored'
);
select ok(
  (
    select message.deleted_at is not null
      and message.deleted_by_kind = 'contact'
      and message.body is null
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098744'
  ),
  'inbound revoke moves content aside and marks the contact actor'
);

select ok(
  not exists (
    select 1
    from public.audit_log as audit
    where audit.table_name = 'messages'
      and audit.record_id = '00000000-0000-4000-8000-000000098731'
      and (
        coalesce(audit.old, '{}'::jsonb) ?| array[
          'body',
          'caption',
          'transcript',
          'location',
          'media_path'
        ]
        or coalesce(audit.new, '{}'::jsonb) ?| array[
          'body',
          'caption',
          'transcript',
          'location',
          'media_path'
        ]
      )
  ),
  'delete audit rows contain no original message content'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098703","role":"authenticated"}',
  true
);
select is(
  (
    select count(*)::integer
    from public.message_deleted_contents as deleted_content
    where deleted_content.message_id = '00000000-0000-4000-8000-000000098731'
  ),
  1,
  'manager with messages.view_deleted can read original content'
);
select lives_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098732'
  )$$,
  'manager with messages.manage_all can delete a colleague message'
);
select lives_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098733'
  )$$,
  'manager with messages.manage_all can delete an AI message'
);
select lives_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098736'
  )$$,
  'manager with messages.manage_all can delete media messages'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
update public.messages
set body = 'Restored body',
    caption = 'Restored caption',
    transcript = 'Restored transcript',
    location = '{"lat":1,"lng":2}'::jsonb,
    media_path = '00000000-0000-4000-8000-000000098721/restored.jpg',
    source_media_id = '00000000-0000-4000-8000-000000098762',
    saved_file_id = '00000000-0000-4000-8000-000000098763',
    media_file_name = 'restored.jpg',
    media_size = 100,
    media_duration_s = 1,
    edited_body_history = '["restored"]'::jsonb,
    status = 'delivered'
where id = '00000000-0000-4000-8000-000000098736';
select ok(
  (
    select message.body is null
      and message.caption is null
      and message.transcript is null
      and message.location is null
      and message.media_path is null
      and message.source_media_id is null
      and message.saved_file_id is null
      and message.media_file_name is null
      and message.media_size is null
      and message.media_duration_s is null
      and message.edited_body_history = '[]'::jsonb
      and message.status = 'delivered'
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098736'
  ),
  'deleted message content stays cleared while status updates remain allowed'
);
select is(
  (
    select job.payload
    from public.jobs as job
    where job.type = 'message.edit'
      and job.payload ->> 'message_id'
        = '00000000-0000-4000-8000-000000098736'
    order by job.created_at desc
    limit 1
  ),
  '{"message_id":"00000000-0000-4000-8000-000000098736"}'::jsonb,
  'deletion removes message text from pending edit job payloads'
);
reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098703","role":"authenticated"}',
  true
);
set local role authenticated;
select is(
  (
    select deleted_content.source_media_id
    from public.message_deleted_contents as deleted_content
    where deleted_content.message_id = '00000000-0000-4000-8000-000000098750'
  ),
  '00000000-0000-4000-8000-000000098762'::uuid,
  'gallery media reference is preserved in the protected side table'
);
select is(
  (
    select message.source_media_id
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098750'
  ),
  null::uuid,
  'gallery media reference is removed from the visible message row'
);
select is(
  (
    select deleted_content.saved_file_id
    from public.message_deleted_contents as deleted_content
    where deleted_content.message_id = '00000000-0000-4000-8000-000000098751'
  ),
  '00000000-0000-4000-8000-000000098763'::uuid,
  'saved-file media reference is preserved in the protected side table'
);
select is(
  (
    select message.saved_file_id
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098751'
  ),
  null::uuid,
  'saved-file media reference is removed from the visible message row'
);
select is(
  (
    select deleted_content.media_path
    from public.message_deleted_contents as deleted_content
    where deleted_content.message_id = '00000000-0000-4000-8000-000000098736'
  ),
  '00000000-0000-4000-8000-000000098721/caption.jpg',
  'deleted media path is retained in the protected side table'
);
select is(
  (
    select message.media_path
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098736'
  ),
  null::text,
  'deleted media path is removed from the visible message row'
);
select is(
  (
    select message.type::text || '|' || message.media_mime
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098736'
  ),
  'image|image/jpeg',
  'deleted media rows keep their type and MIME for the placeholder'
);
select ok(
  public.can_read_message_media_path(
    '00000000-0000-4000-8000-000000098721/caption.jpg'
  ),
  'authorized deleted-media viewers can read retained objects'
);
select ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'public.is_message_media_path_referenced(text)',
    'execute'
  )
    and not pg_catalog.has_function_privilege(
      'authenticated',
      'public.can_see_message_media_folder(text)',
      'execute'
    ),
  'authenticated users cannot query media path references or folder visibility'
);
reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);
set local role authenticated;
select ok(
  not has_table_privilege('authenticated', 'public.messages', 'INSERT'),
  'authenticated sellers cannot insert messages directly'
);
reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);
set local role service_role;
select throws_ok(
  $$insert into public.messages (
    id,
    conversation_id,
    direction,
    sender_kind,
    sender_user_id,
    type,
    status,
    media_path,
    media_mime,
    media_status
  )
  values (
    '00000000-0000-4000-8000-000000098798',
    '00000000-0000-4000-8000-000000098721',
    'out',
    'user',
    auth.uid(),
    'image',
    'queued',
    '00000000-0000-4000-8000-000000098721/caption.jpg',
    'image/jpeg',
    'ready'
  )$$,
  '42501',
  'Deleted message media cannot be reused',
  'the message trigger rejects deleted media references for a seller identity'
);
reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);
set local role authenticated;
select is(
  (
    select count(*)::integer
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098798'
  ),
  0,
  'a rejected deleted-media reference does not create a live message'
);
select is(
  public.can_read_message_media_path(
    '00000000-0000-4000-8000-000000098721/caption.jpg'
  ),
  false,
  'a seller cannot read a deleted media object after re-reference is rejected'
);
reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098703","role":"authenticated"}',
  true
);
set local role authenticated;
select lives_ok(
  $$select public.edit_outbound_message(
    '00000000-0000-4000-8000-000000098737',
    'AI after edit'
  )$$,
  'manager with messages.manage_all can edit an AI message'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098703","role":"authenticated"}',
  true
);

select lives_ok(
  $$select public.forward_message(
    '00000000-0000-4000-8000-000000098742',
    '00000000-0000-4000-8000-000000098721'
  )$$,
  'visible source messages can be forwarded'
);
select lives_ok(
  $$select public.forward_message(
    '00000000-0000-4000-8000-000000098790',
    '00000000-0000-4000-8000-000000098722'
  )$$,
  'inbound locations can be forwarded'
);
select is(
  (
    select message.location
    from public.messages as message
    where message.conversation_id = '00000000-0000-4000-8000-000000098722'
      and message.type = 'location'
      and message.sender_kind = 'user'
    order by message.created_at desc, message.seq desc
    limit 1
  ),
  '{"latitude":-16.6869,"longitude":-49.2648,"name":"Loja","address":"Rua Central, 10"}'::jsonb,
  'forwarded inbound locations use outbound coordinate keys'
);
select is(
  (
    select count(*)::integer
    from public.messages as message
    where message.conversation_id = '00000000-0000-4000-8000-000000098721'
      and message.direction = 'out'
      and message.sender_kind = 'user'
      and message.body = 'Forward this message'
      and message.status = 'queued'
  ),
  1,
  'forward inserts a queued outbound user message'
);
select lives_ok(
  $$select public.forward_message(
    '00000000-0000-4000-8000-000000098747',
    '00000000-0000-4000-8000-000000098722'
  )$$,
  'manager can forward ready media to another visible conversation'
);
select throws_ok(
  $$select public.react_to_message(
    '00000000-0000-4000-8000-000000098745',
    '👍'
  )$$,
  '22023',
  'Message cannot be reacted to',
  'reaction messages cannot be reaction targets'
);
select is(
  (
    select message.media_path
    from public.messages as message
    where message.conversation_id = '00000000-0000-4000-8000-000000098722'
      and message.type = 'image'
      and message.sender_kind = 'user'
      and message.body is null
    order by message.created_at desc, message.seq desc
    limit 1
  ),
  '00000000-0000-4000-8000-000000098721/forward.jpg',
  'forward reuses the source media object path across conversations'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);
set local role authenticated;
select is(
  public.can_read_message_media_path(
    '00000000-0000-4000-8000-000000098721/caption.jpg'
  ),
  false,
  'users without messages.view_deleted cannot read deleted media paths'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098702","role":"authenticated"}',
  true
);
select is(
  public.can_read_message_media_path(
    '00000000-0000-4000-8000-000000098721/forward.jpg'
  ),
  true,
  'media reused by a forward is readable through the visible target message'
);

reset role;
delete from public.messages
where id = '00000000-0000-4000-8000-000000098731';
select is(
  (
    select count(*)::integer
    from public.jobs as job
    where job.type = 'message.revoke'
      and job.payload ->> 'message_id'
        = '00000000-0000-4000-8000-000000098731'
  ),
  0,
  'hard-deleting a message cleans up its revoke job'
);

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  caption,
  media_path,
  media_mime,
  media_file_name,
  media_size,
  media_status,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098797',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'image',
  'Shared forward image',
  '00000000-0000-4000-8000-000000098721/shared-forward.jpg',
  'image/jpeg',
  'shared-forward.jpg',
  100,
  'ready',
  'sent',
  'msg-shared-forward-source',
  pg_catalog.now()
);
insert into storage.objects (bucket_id, name, owner_id, owner, metadata)
values (
  'media',
  '00000000-0000-4000-8000-000000098721/shared-forward.jpg',
  '00000000-0000-4000-8000-000000098701',
  '00000000-0000-4000-8000-000000098701',
  '{}'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);
set local role authenticated;
select set_config(
  'test.message_actions.shared_media_copy',
  (
    public.forward_message(
      '00000000-0000-4000-8000-000000098797',
      '00000000-0000-4000-8000-000000098725'
    )
  ).id::text,
  true
);
select lives_ok(
  $$select public.delete_message_for_everyone(
    '00000000-0000-4000-8000-000000098797'
  )$$,
  'deleting one copy preserves the other live forward copy'
);
select lives_ok(
  $$select public.forward_message(
    current_setting('test.message_actions.shared_media_copy')::uuid,
    '00000000-0000-4000-8000-000000098721'
  )$$,
  'the remaining copy can be forwarded after the original is deleted'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
delete from public.message_deleted_contents
where message_id = '00000000-0000-4000-8000-000000098797';
select is(
  (
    select count(*)::integer
    from public.jobs as job
    where job.type = 'media.purge'
      and job.payload -> 'paths'
        @> '["00000000-0000-4000-8000-000000098721/shared-forward.jpg"]'::jsonb
  ),
  0,
  'shared live media is not queued for purge when deleted contents expire'
);
select is(
  public.is_message_media_path_referenced(
    '00000000-0000-4000-8000-000000098721/shared-forward.jpg'
  ),
  true,
  'live forward copies keep the media path referenced'
);
select is(
  (
    select count(*)::integer
    from storage.objects
    where bucket_id = 'media'
      and name = '00000000-0000-4000-8000-000000098721/shared-forward.jpg'
  ),
  1,
  'the forwarded media object survives deletion and retention cleanup'
);
select is(
  (
    select count(*)::integer
    from public.messages as message
    where message.id =
      current_setting('test.message_actions.shared_media_copy')::uuid
      and message.deleted_at is null
      and message.media_path =
        '00000000-0000-4000-8000-000000098721/shared-forward.jpg'
  ),
  1,
  'the remaining copy stays live after the original is deleted'
);
select is(
  (
    select count(*)::integer
    from public.messages as message
    where message.conversation_id =
      '00000000-0000-4000-8000-000000098721'
      and message.deleted_at is null
      and message.media_path =
        '00000000-0000-4000-8000-000000098721/shared-forward.jpg'
  ),
  1,
  'the second forward creates a live copy in the original conversation'
);

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
insert into public.contacts (
  id,
  name,
  wa_jid,
  phone_e164,
  assignee_kind,
  assignee_user_id,
  stage_id
)
values (
  '00000000-0000-4000-8000-000000098716',
  'Restore Fixture Contact',
  '5511990987166@s.whatsapp.net',
  '+5511990987166',
  'user',
  '00000000-0000-4000-8000-000000098701',
  (
    select stage.id
    from public.pipeline_stages as stage
    where stage.system_kind = 'new_lead'
  )
);

insert into public.conversations (id, channel_id, contact_id)
values (
  '00000000-0000-4000-8000-000000098726',
  '00000000-0000-4000-8000-000000098701',
  '00000000-0000-4000-8000-000000098716'
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  caption,
  transcript,
  location,
  media_path,
  media_mime,
  media_file_name,
  media_size,
  media_duration_s,
  edited_body_history,
  media_status,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098800',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'image',
  'Restore body',
  'Restore caption',
  'Restore transcript',
  '{"lat":-16.6869,"lng":-49.2648,"name":"Store","address":"Main Street"}',
  '00000000-0000-4000-8000-000000098721/failed-revoke.jpg',
  'image/jpeg',
  'failed-revoke.jpg',
  123,
  4.5,
  '[{"body":"Earlier body"}]'::jsonb,
  'ready',
  'sent',
  'msg-restore-after-failed-revoke',
  pg_catalog.now() + interval '1 hour'
),
(
  '00000000-0000-4000-8000-000000098801',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'text',
  'Not deleted',
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  '[]'::jsonb,
  'none',
  'sent',
  'msg-not-deleted',
  pg_catalog.now()
),
(
  '00000000-0000-4000-8000-000000098802',
  '00000000-0000-4000-8000-000000098721',
  'in',
  'contact',
  null,
  'text',
  'Contact-deleted message',
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  '[]'::jsonb,
  'none',
  'received',
  'msg-contact-deleted',
  pg_catalog.now()
),
(
  '00000000-0000-4000-8000-000000098803',
  '00000000-0000-4000-8000-000000098726',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'text',
  'Anonymized conversation message',
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  '[]'::jsonb,
  'none',
  'sent',
  'msg-anonymized-contact',
  pg_catalog.now()
),
(
  '00000000-0000-4000-8000-000000098804',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'text',
  'Missing deleted content',
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  '[]'::jsonb,
  'none',
  'sent',
  'msg-missing-deleted-content',
  pg_catalog.now()
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  source_media_id,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098806',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'image',
  '00000000-0000-4000-8000-000000098762',
  'sent',
  'msg-restore-source-media',
  pg_catalog.now() - interval '10 minutes'
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  caption,
  saved_file_id,
  status,
  provider_message_id,
  created_at
)
values (
  '00000000-0000-4000-8000-000000098807',
  '00000000-0000-4000-8000-000000098721',
  'out',
  'user',
  '00000000-0000-4000-8000-000000098701',
  'document',
  'Saved file caption',
  '00000000-0000-4000-8000-000000098763',
  'sent',
  'msg-restore-saved-file',
  pg_catalog.now() - interval '10 minutes'
);

insert into storage.objects (bucket_id, name, owner_id, owner, metadata)
values (
  'media',
  '00000000-0000-4000-8000-000000098721/failed-revoke.jpg',
  '00000000-0000-4000-8000-000000098701',
  '00000000-0000-4000-8000-000000098701',
  '{}'
);

insert into public.message_reactions (
  message_id,
  actor_kind,
  emoji,
  reacted_by_user_id
)
values (
  '00000000-0000-4000-8000-000000098800',
  'store',
  '👍',
  '00000000-0000-4000-8000-000000098701'
);

select public.move_message_to_deleted(
  '00000000-0000-4000-8000-000000098802',
  'contact',
  null
);
select public.move_message_to_deleted(
  '00000000-0000-4000-8000-000000098803',
  'user',
  '00000000-0000-4000-8000-000000098701'
);
select public.move_message_to_deleted(
  '00000000-0000-4000-8000-000000098804',
  'user',
  '00000000-0000-4000-8000-000000098701'
);
select public.move_message_to_deleted(
  '00000000-0000-4000-8000-000000098806',
  'user',
  '00000000-0000-4000-8000-000000098701'
);
select public.move_message_to_deleted(
  '00000000-0000-4000-8000-000000098807',
  'user',
  '00000000-0000-4000-8000-000000098701'
);
delete from public.message_deleted_contents
where message_id = '00000000-0000-4000-8000-000000098804';

select set_config(
  'app.anonymizing_contact',
  '00000000-0000-4000-8000-000000098716',
  true
);
update public.contacts
set anonymized_at = pg_catalog.now()
where id = '00000000-0000-4000-8000-000000098716';

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);
set local role authenticated;
select public.delete_message_for_everyone(
  '00000000-0000-4000-8000-000000098800'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
update public.messages
set error = 'delete_failed'
where id = '00000000-0000-4000-8000-000000098800';
update public.messages
set
  body = 'Unauthorized body',
  caption = 'Unauthorized caption',
  transcript = 'Unauthorized transcript',
  location = '{"lat":0,"lng":0}'::jsonb,
  media_path = 'unauthorized/path.jpg',
  status = 'delivered'
where id = '00000000-0000-4000-8000-000000098800';

select is(
  (
    select message.body is null
      and message.caption is null
      and message.transcript is null
      and message.location is null
      and message.media_path is null
      and message.status = 'delivered'
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098800'
  ),
  true,
  'deleted-message content stays blocked outside the restore function'
);

select is(
  public.restore_message_after_failed_revoke(
    '00000000-0000-4000-8000-000000098800'
  ),
  true,
  'a user-deleted message with retained content can be restored'
);
select is(
  (
    select pg_catalog.jsonb_build_object(
      'body', message.body,
      'caption', message.caption,
      'transcript', message.transcript,
      'location', message.location,
      'media_path', message.media_path,
      'media_mime', message.media_mime,
      'media_file_name', message.media_file_name,
      'media_size', message.media_size,
      'media_duration_s', message.media_duration_s,
      'edited_body_history', message.edited_body_history,
      'deleted_at', message.deleted_at,
      'deleted_by_kind', message.deleted_by_kind,
      'deleted_by_user_id', message.deleted_by_user_id,
      'error', message.error
    )
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098800'
  ),
  pg_catalog.jsonb_build_object(
    'body', 'Restore body',
    'caption', 'Restore caption',
    'transcript', 'Restore transcript',
    'location',
    '{"lat":-16.6869,"lng":-49.2648,"name":"Store","address":"Main Street"}'::jsonb,
    'media_path',
    '00000000-0000-4000-8000-000000098721/failed-revoke.jpg',
    'media_mime', 'image/jpeg',
    'media_file_name', 'failed-revoke.jpg',
    'media_size', 123,
    'media_duration_s', 4.5,
    'edited_body_history', '[{"body":"Earlier body"}]'::jsonb,
    'deleted_at', null,
    'deleted_by_kind', null,
    'deleted_by_user_id', null,
    'error', null
  ),
  'restoration returns the retained message content and clears deletion state'
);
select is(
  (
    select count(*)::integer
    from public.message_deleted_contents as deleted
    where deleted.message_id = '00000000-0000-4000-8000-000000098800'
  ),
  0,
  'restoration removes the retained-content side row'
);
select is(
  (
    select count(*)::integer
    from public.jobs as job
    where job.type = 'media.purge'
      and job.payload -> 'paths'
        @> '["00000000-0000-4000-8000-000000098721/failed-revoke.jpg"]'::jsonb
  ),
  0,
  'restoring a media path does not enqueue media purge'
);
select is(
  (
    select count(*)::integer
    from public.audit_log as audit
    where audit.table_name = 'messages'
      and audit.record_id = '00000000-0000-4000-8000-000000098800'
      and audit.action = 'delete_for_everyone_failed'
      and audit.old ? 'deleted_by_user_id'
      and audit.old ? 'deleted_at'
      and not (audit.old ? 'body')
      and audit.new ? 'restored_at'
      and audit.new - 'restored_at' = '{}'::jsonb
  ),
  1,
  'the restore audit records only deletion actor, time, and restoration time'
);
select is(
  (
    select conversation.last_message_preview
    from public.conversations as conversation
    where conversation.id = '00000000-0000-4000-8000-000000098721'
  ),
  'Restore body',
  'restoring the latest message restores its preview'
);
select is(
  (
    select conversation.last_message_direction::text
    from public.conversations as conversation
    where conversation.id = '00000000-0000-4000-8000-000000098721'
  ),
  'out',
  'restoring the latest message restores its direction'
);
select is(
  (
    select count(*)::integer
    from public.message_reactions as reaction
    where reaction.message_id = '00000000-0000-4000-8000-000000098800'
  ),
  0,
  'reactions removed by deletion are not restored'
);
select is(
  public.restore_message_after_failed_revoke(
    '00000000-0000-4000-8000-000000098806'
  ),
  true,
  'restoration succeeds for a gallery-backed message'
);
select is(
  (
    select message.source_media_id
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098806'
  ),
  '00000000-0000-4000-8000-000000098762'::uuid,
  'restoration brings back a gallery source media reference'
);
select is(
  public.restore_message_after_failed_revoke(
    '00000000-0000-4000-8000-000000098807'
  ),
  true,
  'restoration succeeds for a saved-file message'
);
select is(
  (
    select message.saved_file_id
    from public.messages as message
    where message.id = '00000000-0000-4000-8000-000000098807'
  ),
  '00000000-0000-4000-8000-000000098763'::uuid,
  'restoration brings back a saved-file reference'
);
select is(
  public.restore_message_after_failed_revoke(
    '00000000-0000-4000-8000-000000098801'
  ),
  false,
  'restoration returns false for a message that is not deleted'
);
select is(
  public.restore_message_after_failed_revoke(
    '00000000-0000-4000-8000-000000098802'
  ),
  false,
  'restoration returns false for a contact-deleted message'
);
select is(
  public.restore_message_after_failed_revoke(
    '00000000-0000-4000-8000-000000098803'
  ),
  false,
  'restoration returns false for an anonymized contact'
);
select is(
  public.restore_message_after_failed_revoke(
    '00000000-0000-4000-8000-000000098804'
  ),
  false,
  'restoration returns false when retained content is missing'
);
select is(
  public.restore_message_after_failed_revoke(
    '00000000-0000-4000-8000-000000098805'
  ),
  false,
  'restoration returns false for a missing message'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000098701","role":"authenticated"}',
  true
);
set local role authenticated;
select throws_ok(
  $$select public.restore_message_after_failed_revoke(
    '00000000-0000-4000-8000-000000098800'
  )$$,
  '42501',
  'permission denied for function restore_message_after_failed_revoke',
  'authenticated users cannot execute the restore function'
);

select * from finish();
rollback;
