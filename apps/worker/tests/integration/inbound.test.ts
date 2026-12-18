import { randomInt, randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import pino from 'pino';
import { FakeChannelProvider } from '../../src/channel/fake-provider.js';
import { ChannelService } from '../../src/channel/service.js';
import type { HistoryBatch, InboundMessage } from '../../src/channel/types.js';
import { parseConfig } from '../../src/config.js';
import { JobRunner } from '../../src/jobs/runner.js';
import { handleMediaDownload } from '../../src/jobs/media-download.js';

const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const supabaseUrl = process.env.SUPABASE_URL || undefined;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || undefined;
const config = parseConfig({
  DATABASE_URL: databaseUrl,
  CHANNEL_PROVIDER: 'fake',
  SUPABASE_URL: supabaseUrl,
  SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
});
const pool = new Pool({ connectionString: databaseUrl });
const logger = pino({ level: 'silent' });
const storageEnabled = Boolean(supabaseUrl && serviceRoleKey);

type ContactIdentity = {
  phoneE164: string;
  chatJid: string;
};

type InboundRow = {
  contact_id: string;
  name: string | null;
  phone_e164: string | null;
  wa_jid: string;
  source_type: string | null;
  source_label: string | null;
  assignee_kind: string;
  stage_system_kind: string | null;
  stage_name: string | null;
  ad_referral: unknown;
  conversation_id: string;
  unread_count: number;
  last_message_preview: string | null;
  message_id: string;
  message_type: string;
  media_status: string;
  direction: string;
  sender_kind: string;
  sender_user_id: string | null;
  message_status: string;
  media_error: string | null;
  imported: boolean;
  body: string | null;
  location: unknown;
  quoted_message_id: string | null;
};

const createdJids: string[] = [];
const createdJobKeys: string[] = [];
const storagePaths: string[] = [];
let channelId = '';
let service: ChannelService | null = null;
let runner: JobRunner | null = null;

function newIdentity(): ContactIdentity {
  const digits = `1555${Array.from({ length: 8 }, () => randomInt(10)).join(
    '',
  )}`;
  return {
    phoneE164: `+${digits}`,
    chatJid: `${digits}@s.whatsapp.net`,
  };
}

function newProviderMessageId(label: string): string {
  return `t44-${label}-${randomUUID()}`;
}

function makeMessage(
  label: string,
  identity: Pick<ContactIdentity, 'chatJid'> & {
    phoneE164: string | null;
  },
  overrides: Partial<InboundMessage> = {},
): InboundMessage {
  return {
    providerMessageId: newProviderMessageId(label),
    chatJid: identity.chatJid,
    phoneE164: identity.phoneE164,
    fromMe: false,
    timestamp: new Date(),
    pushName: 'Contato de teste',
    type: 'text',
    body: `Mensagem ${label}`,
    caption: null,
    quotedProviderMessageId: null,
    reactionTargetId: null,
    adReferral: null,
    ...overrides,
  };
}

async function startService(): Promise<ChannelService> {
  const nextService = new ChannelService({
    pool,
    providerType: 'fake',
    channelId,
    fakeConnectDelayMs: 0,
    pollIntervalMs: 20,
    logger,
    onFatal: async () => undefined,
  });
  service = nextService;
  await nextService.start();
  return nextService;
}

async function waitFor(
  predicate: () => Promise<boolean>,
  timeoutMs = 10_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('Inbound pipeline did not reach the expected state.');
}

async function readInbound(
  chatJid: string,
  providerMessageId: string,
): Promise<InboundRow | null> {
  const { rows } = await pool.query<InboundRow>(
    `select
       contact.id as contact_id,
       contact.name,
       contact.phone_e164,
       contact.wa_jid,
       contact.source_type::text as source_type,
       detail.label as source_label,
       contact.assignee_kind::text as assignee_kind,
       stage.system_kind::text as stage_system_kind,
       stage.name as stage_name,
       contact.ad_referral,
       conversation.id as conversation_id,
       conversation.unread_count,
       conversation.last_message_preview,
       message.id as message_id,
       message.type::text as message_type,
       message.media_status::text as media_status,
       message.direction::text as direction,
       message.sender_kind::text as sender_kind,
       message.sender_user_id,
       message.status::text as message_status,
       message.error as media_error,
       message.imported,
       message.body,
       message.location,
       message.quoted_message_id
     from public.contacts as contact
     join public.conversations as conversation
       on conversation.contact_id = contact.id
      and conversation.channel_id = $3
     join public.messages as message
       on message.conversation_id = conversation.id
      and message.provider_message_id = $2
     left join public.pipeline_stages as stage
       on stage.id = contact.stage_id
     left join public.source_details as detail
       on detail.id = contact.source_detail_id
     where contact.wa_jid = $1`,
    [chatJid, providerMessageId, channelId],
  );
  return rows[0] ?? null;
}

beforeEach(async () => {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.channels (label, status)
     values ('T4.4 inbound integration', 'disconnected')
     returning id`,
  );
  channelId = rows[0]!.id;
});

afterEach(async () => {
  await runner?.stop();
  runner = null;
  await service?.stop();
  service = null;

  if (storagePaths.length && supabaseUrl && serviceRoleKey) {
    await fetch(`${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/media`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes: storagePaths.splice(0) }),
    });
  }
  if (createdJobKeys.length) {
    await pool.query(
      'delete from public.jobs where idempotency_key = any($1::text[])',
      [createdJobKeys.splice(0)],
    );
  }
  if (createdJids.length) {
    await pool.query(
      'delete from public.contacts where wa_jid = any($1::text[])',
      [createdJids.splice(0)],
    );
  }
  if (channelId) {
    await pool.query('delete from public.channels where id = $1', [channelId]);
    channelId = '';
  }
});

afterAll(async () => {
  await pool.end();
});

describe('inbound WhatsApp pipeline integration', () => {
  it('applies an edit when the stored JID differs but the phone matches', async () => {
    const activeService = await startService();
    const identity = newIdentity();
    createdJids.push(identity.chatJid);
    const incoming = makeMessage('phone-edit', identity);

    expect(activeService.simulateInbound(incoming)).toBe(true);
    await activeService.flushInbound();
    const { rows: beforeRows } = await pool.query<{
      last_message_preview: string | null;
      last_message_at: string;
      unread_count: number;
    }>(
      `select conversation.last_message_preview,
              conversation.last_message_at::text as last_message_at,
              conversation.unread_count
       from public.messages as message
       join public.conversations as conversation
         on conversation.id = message.conversation_id
       where message.channel_id = $1
         and message.provider_message_id = $2`,
      [channelId, incoming.providerMessageId],
    );
    const beforeEdit = beforeRows[0];
    if (!beforeEdit) throw new Error('Inbound message was not persisted.');
    const alternateJid = `${identity.phoneE164.slice(1)}@lid`;
    createdJids.push(alternateJid);
    const { rows: alternateContacts } = await pool.query<{
      wa_jid: string;
      phone_e164: string;
    }>(
      `update public.contacts as contact
       set wa_jid = $2
       from public.conversations as conversation
       join public.messages as message
         on message.conversation_id = conversation.id
       where contact.id = conversation.contact_id
         and message.channel_id = $1
         and message.provider_message_id = $3
       returning contact.wa_jid, contact.phone_e164`,
      [channelId, alternateJid, incoming.providerMessageId],
    );
    expect(alternateContacts[0]).toEqual({
      wa_jid: alternateJid,
      phone_e164: identity.phoneE164,
    });

    expect(
      activeService.simulateInboundEdit({
        providerMessageId: incoming.providerMessageId,
        chatJid: incoming.chatJid,
        phoneE164: incoming.phoneE164,
        fromMe: false,
        body: 'Mensagem editada no telefone',
        caption: null,
      }),
    ).toBe(true);
    await activeService.flushInbound();

    const { rows } = await pool.query<{
      id: string;
      body: string | null;
      edited_at: Date | null;
      edited_body_history: { body: string | null; caption: string | null }[];
      last_message_preview: string | null;
      last_message_at: string;
      unread_count: number;
    }>(
      `select message.id,
              message.body,
              message.edited_at,
              message.edited_body_history,
              conversation.last_message_preview,
              conversation.last_message_at::text as last_message_at,
              conversation.unread_count
       from public.messages as message
       join public.conversations as conversation
         on conversation.id = message.conversation_id
       where message.channel_id = $1
         and message.provider_message_id = $2`,
      [channelId, incoming.providerMessageId],
    );

    expect(rows[0]).toMatchObject({
      body: 'Mensagem editada no telefone',
      edited_body_history: [
        {
          body: incoming.body,
          caption: null,
          new_body: 'Mensagem editada no telefone',
          source: 'whatsapp',
        },
      ],
      last_message_preview: 'Mensagem editada no telefone',
      last_message_at: beforeEdit.last_message_at,
      unread_count: beforeEdit.unread_count,
    });
    expect(rows[0]?.edited_at).toBeInstanceOf(Date);
  });

  it('preserves the prior caption when applying an inbound caption edit', async () => {
    const activeService = await startService();
    const identity = newIdentity();
    createdJids.push(identity.chatJid);
    const incoming = makeMessage('caption-edit', identity, {
      body: 'Mensagem com imagem',
    });

    expect(activeService.simulateInbound(incoming)).toBe(true);
    await activeService.flushInbound();

    const { rows: targets } = await pool.query<{ id: string }>(
      `select id
       from public.messages
       where channel_id = $1
         and provider_message_id = $2`,
      [channelId, incoming.providerMessageId],
    );
    const target = targets[0];
    if (!target) throw new Error('Caption edit target was not persisted.');
    await pool.query(
      `update public.messages
       set caption = $2
       where id = $1`,
      [target.id, 'Legenda original'],
    );

    expect(
      activeService.simulateInboundEdit({
        providerMessageId: incoming.providerMessageId,
        chatJid: identity.chatJid,
        phoneE164: identity.phoneE164,
        fromMe: false,
        body: null,
        caption: 'Legenda atualizada',
      }),
    ).toBe(true);
    await activeService.flushInbound();

    const { rows } = await pool.query<{
      body: string | null;
      caption: string | null;
      edited_body_history: {
        body: string | null;
        caption: string | null;
      }[];
    }>(
      `select body, caption, edited_body_history
       from public.messages
       where id = $1`,
      [target.id],
    );
    expect(rows[0]).toMatchObject({
      body: incoming.body,
      caption: 'Legenda atualizada',
      edited_body_history: [
        {
          body: incoming.body,
          caption: 'Legenda original',
          new_body: 'Legenda atualizada',
          source: 'whatsapp',
        },
      ],
    });
  });

  it('ignores edits that do not match the target chat or direction', async () => {
    const activeService = await startService();
    const identity = newIdentity();
    createdJids.push(identity.chatJid);
    const fromStore = makeMessage('store-edit-target', identity, {
      body: 'Mensagem da loja',
      fromMe: true,
    });

    expect(activeService.simulateInbound(fromStore)).toBe(true);
    await activeService.flushInbound();

    expect(
      activeService.simulateInboundEdit({
        providerMessageId: fromStore.providerMessageId,
        chatJid: identity.chatJid,
        phoneE164: identity.phoneE164,
        fromMe: false,
        body: 'Edição de cliente indevida',
        caption: null,
      }),
    ).toBe(true);
    expect(
      activeService.simulateInboundEdit({
        providerMessageId: fromStore.providerMessageId,
        chatJid: newIdentity().chatJid,
        phoneE164: null,
        fromMe: true,
        body: 'Edição de outra conversa',
        caption: null,
      }),
    ).toBe(true);
    await activeService.flushInbound();

    expect(
      await readInbound(identity.chatJid, fromStore.providerMessageId),
    ).toMatchObject({ body: 'Mensagem da loja' });

    expect(
      activeService.simulateInboundEdit({
        providerMessageId: fromStore.providerMessageId,
        chatJid: identity.chatJid,
        phoneE164: identity.phoneE164,
        fromMe: true,
        body: 'Mensagem corrigida pela loja',
        caption: null,
      }),
    ).toBe(true);
    await activeService.flushInbound();

    expect(
      await readInbound(identity.chatJid, fromStore.providerMessageId),
    ).toMatchObject({ body: 'Mensagem corrigida pela loja' });
  });

  it('ignores recent CRM echoes but allows phone edits to restore old text', async () => {
    const activeService = await startService();
    const identity = newIdentity();
    createdJids.push(identity.chatJid);
    const fromStore = makeMessage('store-edit-echo', identity, {
      body: 'Texto original da loja',
      fromMe: true,
    });

    expect(activeService.simulateInbound(fromStore)).toBe(true);
    await activeService.flushInbound();

    const { rows: beforeEcho } = await pool.query<{
      id: string;
      body: string | null;
    }>(
      `select id, body
       from public.messages
       where channel_id = $1
         and provider_message_id = $2`,
      [channelId, fromStore.providerMessageId],
    );
    const editedMessage = beforeEcho[0];
    if (!editedMessage) throw new Error('Store message was not persisted.');

    await pool.query(
      `update public.messages as message
       set body = 'Correção B',
           edited_body_history = pg_catalog.jsonb_build_array(
             pg_catalog.jsonb_build_object(
               'body', 'Texto original da loja',
               'caption', null,
               'new_body', 'Correção A',
               'source', 'crm',
               'edited_at', pg_catalog.now() - interval '30 seconds'
             ),
             pg_catalog.jsonb_build_object(
               'body', 'Correção A',
               'caption', null,
               'new_body', 'Correção B',
               'source', 'crm',
               'edited_at', pg_catalog.now()
             )
           )
       where message.id = $1`,
      [editedMessage.id],
    );

    for (const body of ['Correção B', 'Correção A']) {
      expect(
        activeService.simulateInboundEdit({
          providerMessageId: fromStore.providerMessageId,
          chatJid: identity.chatJid,
          phoneE164: identity.phoneE164,
          fromMe: true,
          body,
          caption: null,
        }),
      ).toBe(true);
      await activeService.flushInbound();
    }

    const { rows: afterRecentEcho } = await pool.query<{
      body: string | null;
      edited_body_history: { body: string | null }[];
    }>(
      `select body, edited_body_history
       from public.messages
       where id = $1`,
      [editedMessage.id],
    );
    expect(afterRecentEcho[0]).toMatchObject({
      body: 'Correção B',
      edited_body_history: [
        { new_body: 'Correção A', source: 'crm' },
        { new_body: 'Correção B', source: 'crm' },
      ],
    });

    await pool.query(
      `update public.messages
       set edited_body_history = pg_catalog.jsonb_build_array(
             pg_catalog.jsonb_build_object(
               'body', 'Texto legado',
               'edited_at', pg_catalog.now() - interval '3 minutes'
             ),
             pg_catalog.jsonb_build_object(
               'body', 'Texto original da loja',
               'caption', null,
               'new_body', 'Correção A',
               'source', 'crm',
               'edited_at', pg_catalog.now() - interval '3 minutes'
             ),
             pg_catalog.jsonb_build_object(
               'body', 'Correção A',
               'caption', null,
               'new_body', 'Correção B',
               'source', 'crm',
               'edited_at', pg_catalog.now() - interval '3 minutes'
             )
           )
       where id = $1`,
      [editedMessage.id],
    );

    for (const body of ['Correção A', 'Texto nunca enviado pelo CRM']) {
      expect(
        activeService.simulateInboundEdit({
          providerMessageId: fromStore.providerMessageId,
          chatJid: identity.chatJid,
          phoneE164: identity.phoneE164,
          fromMe: true,
          body,
          caption: null,
        }),
      ).toBe(true);
      await activeService.flushInbound();
    }

    const { rows: afterRestoration } = await pool.query<{
      body: string | null;
      edited_body_history: {
        body: string | null;
        new_body: string | null;
        source: string | null;
      }[];
    }>(
      `select body, edited_body_history
       from public.messages
       where id = $1`,
      [editedMessage.id],
    );
    expect(afterRestoration[0]).toMatchObject({
      body: 'Texto nunca enviado pelo CRM',
      edited_body_history: [
        { body: 'Texto legado' },
        { new_body: 'Correção A', source: 'crm' },
        { new_body: 'Correção B', source: 'crm' },
        { body: 'Correção B', new_body: 'Correção A', source: 'whatsapp' },
        {
          body: 'Correção A',
          new_body: 'Texto nunca enviado pelo CRM',
          source: 'whatsapp',
        },
      ],
    });
  });

  it('drains provider deliveries received while shutting down', async () => {
    const activeService = await startService();
    const identity = newIdentity();
    createdJids.push(identity.chatJid);
    const message = makeMessage('shutdown-race', identity);

    const stopping = activeService.stop();
    const provider = activeService.getProvider();
    if (!(provider instanceof FakeChannelProvider)) {
      throw new Error('Expected the fake channel provider.');
    }
    provider.simulateInbound(message);
    await stopping;

    expect(
      await readInbound(message.chatJid, message.providerMessageId),
    ).toMatchObject({ body: message.body });
  });

  it('imports two individual chats once and ignores groups and history media jobs', async () => {
    const activeService = await startService();
    const firstIdentity = newIdentity();
    const secondIdentity = newIdentity();
    createdJids.push(firstIdentity.chatJid, secondIdentity.chatJid);
    const firstMessage = makeMessage('history-first', firstIdentity, {
      pushName: null,
      body: 'Mensagem histórica 1',
      timestamp: new Date('2026-12-12T12:00:00Z'),
    });
    const mediaRef = { provider: 'fake' as const, id: 'history-image' };
    const secondMessage = makeMessage('history-second', secondIdentity, {
      pushName: null,
      type: 'image',
      body: null,
      timestamp: new Date('2026-12-12T12:01:00Z'),
      media: {
        ref: mediaRef,
        mime: 'image/png',
        size: 8,
        durationS: null,
        fileName: 'historico.png',
      },
    });
    const groupMessage = makeMessage(
      'history-group',
      {
        chatJid: '120363000000000000@g.us',
        phoneE164: null,
      },
      {
        pushName: 'Grupo',
        body: 'Mensagem de grupo',
      },
    );
    const batch: HistoryBatch = {
      messages: [secondMessage, groupMessage, firstMessage],
      contacts: [
        { jid: firstIdentity.chatJid, name: 'Contato histórico 1' },
        { jid: secondIdentity.chatJid, name: 'Contato histórico 2' },
        { jid: groupMessage.chatJid, name: 'Grupo' },
      ],
      chats: [
        { jid: firstIdentity.chatJid, unreadCount: 2 },
        { jid: secondIdentity.chatJid, unreadCount: 3 },
        { jid: groupMessage.chatJid, unreadCount: 4 },
      ],
    };

    expect(activeService.simulateHistory(batch)).toBe(true);
    await activeService.flushInbound();

    const firstRow = await readInbound(
      firstIdentity.chatJid,
      firstMessage.providerMessageId,
    );
    const secondRow = await readInbound(
      secondIdentity.chatJid,
      secondMessage.providerMessageId,
    );
    expect(firstRow).toMatchObject({
      name: 'Contato histórico 1',
      source_type: null,
      source_label: null,
      assignee_kind: 'none',
      stage_system_kind: null,
      unread_count: 2,
      imported: true,
    });
    expect(secondRow).toMatchObject({
      name: 'Contato histórico 2',
      source_type: null,
      assignee_kind: 'none',
      stage_system_kind: null,
      unread_count: 3,
      message_type: 'image',
      media_status: 'failed',
      media_error: 'history',
      imported: true,
    });

    const { rows: initialCount } = await pool.query<{ count: string }>(
      `select count(*)::text as count
       from public.messages
       where channel_id = $1
         and provider_message_id = any($2::text[])`,
      [
        channelId,
        [
          firstMessage.providerMessageId,
          secondMessage.providerMessageId,
          groupMessage.providerMessageId,
        ],
      ],
    );
    const { rows: mediaJobs } = await pool.query<{ count: string }>(
      `select count(*)::text as count
       from public.jobs
       where idempotency_key = $1`,
      [`media:${secondRow!.message_id}`],
    );
    expect(initialCount[0]?.count).toBe('2');
    expect(mediaJobs[0]?.count).toBe('0');

    expect(activeService.simulateHistory(batch)).toBe(true);
    await activeService.flushInbound();
    const { rows: reimportCount } = await pool.query<{ count: string }>(
      `select count(*)::text as count
       from public.messages
       where channel_id = $1
         and provider_message_id = any($2::text[])`,
      [
        channelId,
        [
          firstMessage.providerMessageId,
          secondMessage.providerMessageId,
          groupMessage.providerMessageId,
        ],
      ],
    );
    expect(reimportCount[0]?.count).toBe('2');
  });

  it('creates direct and ad leads, handles duplicates, LIDs, locations, quotes, and other-device messages', async () => {
    const activeService = await startService();
    const directIdentity = newIdentity();
    createdJids.push(directIdentity.chatJid);
    const direct = makeMessage('direct', directIdentity, {
      body: 'Primeiro contato',
    });

    expect(activeService.simulateInbound(direct)).toBe(true);
    await activeService.flushInbound();
    const directRow = await readInbound(
      direct.chatJid,
      direct.providerMessageId,
    );
    expect(directRow).toMatchObject({
      name: 'Contato de teste',
      phone_e164: directIdentity.phoneE164,
      source_type: 'nets',
      source_label: 'WhatsApp direto',
      assignee_kind: 'none',
      stage_system_kind: 'new_lead',
      stage_name: 'Novo lead',
      unread_count: 1,
      last_message_preview: 'Primeiro contato',
      direction: 'in',
      sender_kind: 'contact',
      message_status: 'received',
      body: 'Primeiro contato',
    });

    activeService.simulateInbound(direct);
    await activeService.flushInbound();
    const { rows: duplicateRows } = await pool.query<{ count: string }>(
      `select count(*)::text as count
       from public.messages
       where channel_id = $1 and provider_message_id = $2`,
      [channelId, direct.providerMessageId],
    );
    const { rows: duplicateConversation } = await pool.query<{
      unread_count: number;
    }>(
      `select unread_count
       from public.conversations
       where id = $1`,
      [directRow!.conversation_id],
    );
    expect(duplicateRows[0]?.count).toBe('1');
    expect(duplicateConversation[0]?.unread_count).toBe(1);

    const adIdentity = newIdentity();
    createdJids.push(adIdentity.chatJid);
    const adReferral = {
      title: 'Anúncio',
      body: 'Oferta',
      sourceUrl: 'https://example.test/ad',
      sourceId: 'ad-123',
      sourceType: 'ad',
      ctwaClid: 'click-123',
      mediaUrl: 'https://example.test/image',
    };
    const adMessage = makeMessage('ad', adIdentity, { adReferral });
    activeService.simulateInbound(adMessage);
    await activeService.flushInbound();
    const adRow = await readInbound(
      adMessage.chatJid,
      adMessage.providerMessageId,
    );
    expect(adRow).toMatchObject({
      source_type: 'nets',
      source_label: 'Meta Ads',
      ad_referral: adReferral,
    });

    const historyIdentity = newIdentity();
    createdJids.push(historyIdentity.chatJid);
    await pool.query(
      `insert into public.contacts (
         name, phone_e164, wa_jid, stage_id, status, source_type
       )
       values ('Histórico', $1, $2, null, 'lead', 'nets')`,
      [historyIdentity.phoneE164, historyIdentity.chatJid],
    );
    const historyMessage = makeMessage('history', historyIdentity);
    activeService.simulateInbound(historyMessage);
    await activeService.flushInbound();
    const historyRow = await readInbound(
      historyMessage.chatJid,
      historyMessage.providerMessageId,
    );
    expect(historyRow?.stage_system_kind).toBe('new_lead');

    const lidJid = `${randomUUID().replaceAll('-', '')}@lid`;
    createdJids.push(lidJid);
    const lidMessage = makeMessage(
      'lid',
      { chatJid: lidJid, phoneE164: null },
      { pushName: 'Contato LID' },
    );
    activeService.simulateInbound(lidMessage);
    await activeService.flushInbound();
    const lidRow = await readInbound(lidJid, lidMessage.providerMessageId);
    expect(lidRow).toMatchObject({
      phone_e164: null,
      wa_jid: lidJid,
      name: 'Contato LID',
      source_label: 'WhatsApp direto',
      assignee_kind: 'none',
    });

    const locationMessage = makeMessage('location', directIdentity, {
      type: 'location',
      body: null,
      location: {
        lat: -23.55,
        lng: -46.63,
        name: 'Loja',
        address: 'São Paulo',
      },
    });
    activeService.simulateInbound(locationMessage);
    await activeService.flushInbound();
    const locationRow = await readInbound(
      locationMessage.chatJid,
      locationMessage.providerMessageId,
    );
    expect(locationRow?.location).toEqual({
      lat: -23.55,
      lng: -46.63,
      name: 'Loja',
      address: 'São Paulo',
    });

    const mediaTypesIdentity = newIdentity();
    createdJids.push(mediaTypesIdentity.chatJid);
    const mediaExamples = [
      { type: 'audio' as const, mime: 'audio/ogg' },
      { type: 'video' as const, mime: 'video/mp4' },
      { type: 'document' as const, mime: 'application/pdf' },
    ];
    for (const example of mediaExamples) {
      const mediaTypeMessage = makeMessage(
        `type-${example.type}`,
        mediaTypesIdentity,
        {
          type: example.type,
          body: null,
          media: {
            ref: { provider: 'fake', id: example.type },
            mime: example.mime,
            size: 8,
            durationS: example.type === 'audio' ? 3 : null,
            fileName: example.type === 'document' ? 'file.pdf' : null,
          },
        },
      );
      activeService.simulateInbound(mediaTypeMessage);
      await activeService.flushInbound();
      const mediaTypeRow = await readInbound(
        mediaTypeMessage.chatJid,
        mediaTypeMessage.providerMessageId,
      );
      expect(mediaTypeRow).toMatchObject({
        message_type: example.type,
        media_status: 'pending',
      });
      createdJobKeys.push(`media:${mediaTypeRow!.message_id}`);
    }

    const otherDevice = makeMessage('other-device', directIdentity, {
      fromMe: true,
      body: 'Enviada por outro aparelho',
      quotedProviderMessageId: direct.providerMessageId,
    });
    activeService.simulateInbound(otherDevice);
    await activeService.flushInbound();
    const otherDeviceRow = await readInbound(
      otherDevice.chatJid,
      otherDevice.providerMessageId,
    );
    expect(otherDeviceRow).toMatchObject({
      direction: 'out',
      sender_kind: 'user',
      sender_user_id: null,
      message_status: 'sent',
      quoted_message_id: directRow?.message_id,
    });
    expect(otherDeviceRow?.unread_count).toBe(2);

    const provider = activeService.getProvider();
    if (!(provider instanceof FakeChannelProvider)) {
      throw new Error('Expected the fake channel provider.');
    }
    provider.simulateStatus({
      providerMessageId: otherDevice.providerMessageId,
      status: 'read',
    });
    await activeService.flushInbound();
    provider.simulateStatus({
      providerMessageId: otherDevice.providerMessageId,
      status: 'delivered',
    });
    await activeService.flushInbound();
    const { rows: statusRows } = await pool.query<{ status: string }>(
      `select status::text as status
       from public.messages
       where channel_id = $1 and provider_message_id = $2`,
      [channelId, otherDevice.providerMessageId],
    );
    expect(statusRows[0]?.status).toBe('read');
  });

  it.skipIf(!storageEnabled)(
    'stores image media in Storage and marks the message ready',
    async () => {
      const activeService = await startService();
      const identity = newIdentity();
      createdJids.push(identity.chatJid);
      const mediaMessage = makeMessage('image', identity, {
        type: 'image',
        body: null,
        media: {
          ref: { provider: 'fake', id: 'image-ref' },
          mime: 'image/png',
          size: 10,
          durationS: null,
          fileName: 'image.png',
        },
      });
      const mediaBuffer = Buffer.from('fake image');
      expect(activeService.simulateInbound(mediaMessage, mediaBuffer)).toBe(
        true,
      );
      await activeService.flushInbound();

      const { rows: messageRows } = await pool.query<{
        id: string;
        media_status: string;
        media_path: string | null;
      }>(
        `select id, media_status::text as media_status, media_path
         from public.messages
         where channel_id = $1 and provider_message_id = $2`,
        [channelId, mediaMessage.providerMessageId],
      );
      expect(messageRows[0]?.media_status).toBe('pending');
      const messageId = messageRows[0]!.id;
      const jobKey = `media:${messageId}`;
      createdJobKeys.push(jobKey);
      const inboundRow = await readInbound(
        mediaMessage.chatJid,
        mediaMessage.providerMessageId,
      );
      const expectedPath = `${inboundRow!.conversation_id}/${messageId}.png`;
      storagePaths.push(expectedPath);

      const { rows: jobRows } = await pool.query<{ payload: unknown }>(
        `select payload
         from public.jobs
         where idempotency_key = $1`,
        [jobKey],
      );
      expect(jobRows[0]?.payload).toMatchObject({
        messageId,
        ref: mediaMessage.media?.ref,
        mime: 'image/png',
      });
      expect(
        (jobRows[0]?.payload as Record<string, unknown>)?.mediaBase64,
      ).toBeUndefined();
      const { rows: messageRefRows } = await pool.query<{
        has_ref: boolean;
        has_media_ref: boolean;
      }>(
        `select
           to_jsonb(message) ? 'ref' as has_ref,
           to_jsonb(message) ? 'media_ref' as has_media_ref
         from public.messages as message
         where id = $1`,
        [messageId],
      );
      expect(messageRefRows[0]).toEqual({
        has_ref: false,
        has_media_ref: false,
      });

      runner = new JobRunner({
        pool,
        workerId: `t4-4-media-${randomUUID()}`,
        handlers: { 'media.download': handleMediaDownload },
        batchSize: 5,
        pollIntervalMs: 20,
        logger,
        provider: () => activeService.getProvider(),
        config,
        onFatal: async () => undefined,
      });
      await runner.start();
      await waitFor(async () => {
        const { rows } = await pool.query<{ media_status: string }>(
          `select media_status::text as media_status
           from public.messages
           where id = $1`,
          [messageId],
        );
        return rows[0]?.media_status === 'ready';
      });

      const { rows: readyRows } = await pool.query<{
        media_status: string;
        media_path: string;
        media_size: string;
      }>(
        `select media_status::text as media_status, media_path, media_size::text
         from public.messages
         where id = $1`,
        [messageId],
      );
      expect(readyRows[0]).toEqual({
        media_status: 'ready',
        media_path: expectedPath,
        media_size: String(mediaBuffer.length),
      });
      const path = readyRows[0]!.media_path;
      const { rows: objects } = await pool.query<{ name: string }>(
        `select name
         from storage.objects
         where bucket_id = 'media' and name = $1`,
        [path],
      );
      expect(objects).toEqual([{ name: path }]);
    },
  );
});
