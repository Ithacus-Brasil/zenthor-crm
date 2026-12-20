import { randomUUID } from 'node:crypto';
import { proto } from '@whiskeysockets/baileys';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Pool } from 'pg';
import pino from 'pino';
import { usePostgresAuthState } from '../../src/channel/baileys/auth-state.js';
import { FakeChannelProvider } from '../../src/channel/fake-provider.js';
import { ChannelService } from '../../src/channel/service.js';
import type { HistoryBatch, InboundMessage } from '../../src/channel/types.js';

const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ??
    'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
});
const commandIds: string[] = [];
const testContactJids: string[] = [];
let channelId = '';

async function waitFor(
  predicate: () => Promise<boolean>,
  timeoutMs = 5000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('WhatsApp channel did not reach the expected state.');
}

async function readChannel() {
  const { rows } = await pool.query<{
    status: string;
    qr_code: string | null;
    phone_e164: string | null;
    account_type: 'business' | 'personal' | null;
    history_sync_progress: number | null;
    history_sync_started_at: Date | null;
    history_sync_completed_at: Date | null;
  }>(
    `select
       status::text as status,
       qr_code,
       phone_e164,
       account_type,
       history_sync_progress,
       history_sync_started_at,
       history_sync_completed_at
     from public.channels
     where id = $1`,
    [channelId],
  );
  return rows[0];
}

async function readConnectionEvents() {
  const { rows } = await pool.query<{ kind: string }>(
    `select kind
     from public.channel_connection_events
     where channel_id = $1
     order by id`,
    [channelId],
  );
  return rows.map(({ kind }) => kind);
}

async function enqueueCommand(command: 'connect' | 'reconnect' | 'logout') {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.channel_commands (channel_id, command)
     values ($1, $2)
     returning id`,
    [channelId, command],
  );
  const id = rows[0]!.id;
  commandIds.push(id);
  return id;
}

async function enqueueProcessingCommand() {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.channel_commands (channel_id, command, status)
     values ($1, 'connect', 'processing')
     returning id`,
    [channelId],
  );
  const id = rows[0]!.id;
  commandIds.push(id);
  return id;
}

async function readCommand(id: string) {
  const { rows } = await pool.query<{ status: string; error: string | null }>(
    `select status::text as status, error
     from public.channel_commands
     where id = $1`,
    [id],
  );
  return rows[0];
}

async function readMessageStatus(id: string) {
  const { rows } = await pool.query<{ status: string }>(
    `select status::text as status
     from public.messages
     where id = $1`,
    [id],
  );
  return rows[0]?.status;
}

async function readContactTypingAt(contactId: string) {
  const { rows } = await pool.query<{ contact_typing_at: Date | null }>(
    `select conversation.contact_typing_at
     from public.conversations as conversation
     where conversation.contact_id = $1`,
    [contactId],
  );
  return rows[0]?.contact_typing_at ?? null;
}

function createTestService(fakeConnectDelayMs = 40) {
  return new ChannelService({
    pool,
    providerType: 'fake',
    channelId,
    fakeConnectDelayMs,
    pollIntervalMs: 20,
    logger: pino({ enabled: false }),
    onFatal: async () => undefined,
  });
}

async function connectTestService(service: ChannelService) {
  const connectId = await enqueueCommand('connect');
  await waitFor(
    async () =>
      service.getStatus() === 'connected' &&
      (await readChannel())?.status === 'connected',
  );
  expect((await readCommand(connectId))?.status).toBe('done');
}

function emptyHistoryBatch(
  metadata: Pick<HistoryBatch, 'progress'>,
): HistoryBatch {
  return {
    messages: [],
    contacts: [],
    chats: [],
    ...metadata,
  };
}

beforeAll(async () => {
  await pool.query('select 1');
  const { rows } = await pool.query<{ id: string }>(
    `select id
     from public.channels
     order by created_at, id
     limit 1`,
  );
  if (!rows[0])
    throw new Error('The messaging migration did not seed a channel.');
  channelId = rows[0].id;
});

afterEach(async () => {
  if (!channelId) return;
  const contactJids = testContactJids.splice(0);
  if (contactJids.length > 0) {
    await pool.query(
      'delete from public.contacts where wa_jid = any($1::text[])',
      [contactJids],
    );
  }
  await pool.query(
    'delete from public.channel_commands where id = any($1::uuid[])',
    [commandIds.splice(0)],
  );
  await pool.query(
    `delete from public.channel_auth_state
     where channel_id = $1`,
    [channelId],
  );
  await pool.query(
    `delete from public.channel_connection_events
     where channel_id = $1`,
    [channelId],
  );
  await pool.query(
    `update public.channels
     set
       status = 'disconnected',
       qr_code = null,
       qr_expires_at = null,
       phone_e164 = null,
       last_error = null,
       last_connected_at = null,
       account_type = null,
       history_sync_progress = null,
       history_sync_started_at = null,
       history_sync_completed_at = null
     where id = $1`,
    [channelId],
  );
});

afterAll(async () => {
  await pool.end();
});

describe('WhatsApp channel integration', () => {
  it('round-trips Buffer auth values, deletes null keys, and clears state', async () => {
    const auth = await usePostgresAuthState(pool, channelId);
    auth.state.creds.noiseKey.public = Buffer.from([1, 2, 3]);
    auth.state.creds.me = { id: '5511999999999@s.whatsapp.net' };
    auth.state.creds.registered = false;
    expect(await auth.isRegistered()).toBe(true);
    await auth.saveCreds();

    await auth.state.keys.set({
      'pre-key': {
        buffer: {
          public: Buffer.from([4, 5]),
          private: Buffer.from([6, 7]),
        },
      },
      'app-state-sync-key': {
        sync: {
          keyData: Buffer.from([8, 9]),
        },
      },
    });

    const restored = await usePostgresAuthState(pool, channelId);
    expect(Buffer.isBuffer(restored.state.creds.noiseKey.public)).toBe(true);
    expect(restored.state.creds.noiseKey.public).toEqual(
      Buffer.from([1, 2, 3]),
    );
    expect(await restored.isRegistered()).toBe(true);

    const keys = await restored.state.keys.get('pre-key', ['buffer']);
    expect(Buffer.isBuffer(keys.buffer?.public)).toBe(true);
    expect(keys.buffer?.public).toEqual(Buffer.from([4, 5]));

    const appStateKeys = await restored.state.keys.get('app-state-sync-key', [
      'sync',
    ]);
    expect(appStateKeys.sync).toBeInstanceOf(proto.Message.AppStateSyncKeyData);
    expect(Buffer.isBuffer(appStateKeys.sync?.keyData)).toBe(true);

    await restored.state.keys.set({
      'pre-key': { buffer: null },
    });
    expect(await restored.state.keys.get('pre-key', ['buffer'])).toEqual({});

    await restored.clear();
    const { rows } = await pool.query(
      'select key from public.channel_auth_state where channel_id = $1',
      [channelId],
    );
    expect(rows).toEqual([]);
  });

  it('marks stale processing commands as interrupted on startup', async () => {
    const commandId = await enqueueProcessingCommand();
    const service = new ChannelService({
      pool,
      providerType: 'fake',
      channelId,
      fakeConnectDelayMs: 40,
      pollIntervalMs: 20,
      logger: pino({ enabled: false }),
      onFatal: async () => undefined,
    });

    await service.start();

    try {
      expect(await readCommand(commandId)).toEqual({
        status: 'failed',
        error: 'interrompido',
      });
    } finally {
      await service.stop();
    }
  });

  it('processes connect through QR to connected and then logs out', async () => {
    const createService = (fakeConnectDelayMs = 40) =>
      new ChannelService({
        pool,
        providerType: 'fake',
        channelId,
        fakeConnectDelayMs,
        pollIntervalMs: 20,
        logger: pino({ enabled: false }),
        onFatal: async () => undefined,
      });
    let service = createService();
    await service.start();

    try {
      expect(service.getStatus()).toBe('disconnected');
      expect((await readChannel())?.qr_code).toBeNull();
      expect(await readConnectionEvents()).toEqual([]);
      const initialProvider = service.getProvider();
      if (!(initialProvider instanceof FakeChannelProvider)) {
        throw new Error('The fake channel provider was not created.');
      }
      initialProvider.setAccountType('business');

      const connectId = await enqueueCommand('connect');
      await waitFor(async () => (await readChannel())?.status === 'qr_pending');
      expect((await readChannel())?.qr_code).toBe('zenthor-fake-qr');
      expect(await readConnectionEvents()).toEqual([]);

      await waitFor(async () => (await readChannel())?.status === 'connected');
      expect((await readCommand(connectId))?.status).toBe('done');
      expect((await readChannel())?.account_type).toBe('business');
      expect(await readConnectionEvents()).toEqual(['connected']);

      await service.stop();
      expect(await readConnectionEvents()).toEqual([
        'connected',
        'disconnected',
      ]);
      service = createService();
      await service.start();
      expect(service.getStatus()).toBe('connecting');
      await waitFor(async () => (await readChannel())?.status === 'connecting');
      expect(await readConnectionEvents()).toEqual([
        'connected',
        'disconnected',
      ]);
      const reconnectProvider = service.getProvider();
      if (!(reconnectProvider instanceof FakeChannelProvider)) {
        throw new Error('The fake channel provider was not created.');
      }
      reconnectProvider.setAccountType('personal');
      await waitFor(
        async () =>
          service.getStatus() === 'connected' &&
          (await readChannel())?.status === 'connected' &&
          (await readChannel())?.account_type === 'personal',
      );
      expect(await readConnectionEvents()).toEqual([
        'connected',
        'disconnected',
        'reconnected',
      ]);

      await pool.query(
        `update public.channels
         set
           phone_e164 = $2,
           history_sync_progress = 82,
           history_sync_started_at = pg_catalog.now(),
           history_sync_completed_at = pg_catalog.now()
         where id = $1`,
        [channelId, '+5511999999999'],
      );
      const logoutId = await enqueueCommand('logout');
      await waitFor(async () => (await readChannel())?.status === 'logged_out');
      expect(await readChannel()).toMatchObject({
        qr_code: null,
        phone_e164: null,
        account_type: null,
        history_sync_progress: null,
        history_sync_started_at: null,
        history_sync_completed_at: null,
      });
      expect(await readConnectionEvents()).toEqual([
        'connected',
        'disconnected',
        'reconnected',
        'logged_out',
      ]);
      expect((await readCommand(logoutId))?.status).toBe('done');

      expect(service.simulateHistory(emptyHistoryBatch({ progress: 20 }))).toBe(
        true,
      );
      await service.stop();
      expect(await readChannel()).toMatchObject({
        status: 'logged_out',
        history_sync_progress: null,
        history_sync_started_at: null,
        history_sync_completed_at: null,
      });

      service = createService(100);
      await service.start();
      const freshConnectId = await enqueueCommand('connect');
      await waitFor(async () => (await readChannel())?.status === 'qr_pending');
      expect(await readConnectionEvents()).toEqual([
        'connected',
        'disconnected',
        'reconnected',
        'logged_out',
      ]);
      await waitFor(async () => (await readChannel())?.status === 'connecting');
      expect(await readConnectionEvents()).toEqual([
        'connected',
        'disconnected',
        'reconnected',
        'logged_out',
      ]);
      await waitFor(async () => (await readChannel())?.status === 'connected');
      expect((await readCommand(freshConnectId))?.status).toBe('done');
      expect(await readConnectionEvents()).toEqual([
        'connected',
        'disconnected',
        'reconnected',
        'logged_out',
        'connected',
      ]);
    } finally {
      await service.stop();
    }
  });

  it('counts the first pairing after a QR timeout as connected', async () => {
    const service = createTestService(100);
    await service.start();

    try {
      const timedOutConnectId = await enqueueCommand('connect');
      await waitFor(async () => (await readChannel())?.status === 'qr_pending');

      const provider = service.getProvider();
      if (!(provider instanceof FakeChannelProvider)) {
        throw new Error('The fake channel provider was not created.');
      }
      await provider.disconnect();
      await waitFor(
        async () => (await readChannel())?.status === 'disconnected',
      );

      expect((await readCommand(timedOutConnectId))?.status).toBe('done');
      expect(await readConnectionEvents()).toEqual(['disconnected']);

      const connectId = await enqueueCommand('connect');
      await waitFor(async () => (await readChannel())?.status === 'qr_pending');
      await waitFor(async () => (await readChannel())?.status === 'connecting');
      expect(await readConnectionEvents()).toEqual(['disconnected']);

      await waitFor(async () => (await readChannel())?.status === 'connected');
      expect((await readCommand(connectId))?.status).toBe('done');
      expect(await readConnectionEvents()).toEqual([
        'disconnected',
        'connected',
      ]);
    } finally {
      await service.stop();
    }
  });

  it('persists history progress monotonically and completes at 100 percent', async () => {
    const service = createTestService();
    await service.start();

    try {
      await connectTestService(service);
      expect(service.simulateHistory(emptyHistoryBatch({ progress: 47 }))).toBe(
        true,
      );
      service.simulateHistory(emptyHistoryBatch({ progress: 19 }));
      await service.stop();

      const channel = await readChannel();
      expect(channel?.history_sync_progress).toBe(47);
      expect(channel?.history_sync_started_at).toBeInstanceOf(Date);
      expect(channel?.history_sync_completed_at).toBeNull();
    } finally {
      await service.stop();
    }
  });

  it('completes history sync only when progress reaches 100', async () => {
    const service = createTestService();
    await service.start();

    try {
      await connectTestService(service);
      service.simulateHistory(emptyHistoryBatch({ progress: 20 }));
      await waitFor(
        async () => (await readChannel())?.history_sync_progress === 20,
      );

      let channel = await readChannel();
      expect(channel?.history_sync_progress).toBe(20);
      expect(channel?.history_sync_started_at).toBeInstanceOf(Date);
      expect(channel?.history_sync_completed_at).toBeNull();

      service.simulateHistory(emptyHistoryBatch({ progress: 100 }));
      await waitFor(
        async () => (await readChannel())?.history_sync_completed_at !== null,
      );

      channel = await readChannel();
      expect(channel?.history_sync_progress).toBe(100);
      expect(channel?.history_sync_started_at).toBeInstanceOf(Date);
      expect(channel?.history_sync_completed_at).toBeInstanceOf(Date);
    } finally {
      await service.stop();
    }
  });

  it('logs out before reconnecting and requests a fresh QR', async () => {
    const fakeConnectDelayMs = 1000;
    await pool.query(
      `update public.channels
       set
         status = 'connected',
         last_connected_at = pg_catalog.now(),
         phone_e164 = $2
       where id = $1`,
      [channelId, '+5511999999999'],
    );
    const service = new ChannelService({
      pool,
      providerType: 'fake',
      channelId,
      fakeConnectDelayMs,
      pollIntervalMs: 20,
      logger: pino({ enabled: false }),
      onFatal: async () => undefined,
    });

    await service.start();

    try {
      await waitFor(async () => (await readChannel())?.status === 'connected');
      const provider = service.getProvider();
      if (!provider)
        throw new Error('The fake channel provider was not created.');
      expect(await provider.isRegistered()).toBe(true);

      const logoutCreatedAt = new Date();
      const connectCreatedAt = new Date(logoutCreatedAt.getTime() + 1);
      const { rows } = await pool.query<{
        id: string;
        command: 'connect' | 'logout';
      }>(
        `insert into public.channel_commands (channel_id, command, created_at)
         values
           ($1, 'logout', $2),
           ($1, 'connect', $3)
         returning id, command::text as command`,
        [channelId, logoutCreatedAt, connectCreatedAt],
      );
      commandIds.push(...rows.map(({ id }) => id));
      const logoutId = rows.find(({ command }) => command === 'logout')?.id;
      const connectId = rows.find(({ command }) => command === 'connect')?.id;
      if (!logoutId || !connectId) {
        throw new Error('The logout/connect command pair was not inserted.');
      }

      await waitFor(async () => {
        const [channel, logout, connect] = await Promise.all([
          readChannel(),
          readCommand(logoutId),
          readCommand(connectId),
        ]);
        return (
          channel?.status === 'qr_pending' &&
          channel.qr_code === 'zenthor-fake-qr' &&
          logout?.status === 'done' &&
          connect?.status === 'done'
        );
      });

      expect(await provider.isRegistered()).toBe(false);
      expect((await readChannel())?.qr_code).toBe('zenthor-fake-qr');
    } finally {
      await service.stop();
    }
  });

  it('persists contact typing with a five-second throttle and clears it on inbound messages', async () => {
    const digits = `1555${randomUUID().replace(/\D/g, '').slice(0, 8)}`;
    const chatJid = `${digits}@s.whatsapp.net`;
    const contactId = randomUUID();
    const conversationId = randomUUID();
    const inboundMessageId = `presence-${randomUUID()}`;
    testContactJids.push(chatJid);

    await pool.query(
      `insert into public.contacts (id, phone_e164, wa_jid, assignee_kind)
       values ($1, $2, $3, 'none')`,
      [contactId, `+${digits}`, chatJid],
    );
    await pool.query(
      `insert into public.conversations (id, channel_id, contact_id)
       values ($1, $2, $3)`,
      [conversationId, channelId, contactId],
    );

    const service = new ChannelService({
      pool,
      providerType: 'fake',
      channelId,
      fakeConnectDelayMs: 100,
      pollIntervalMs: 20,
      logger: pino({ enabled: false }),
      onFatal: async () => undefined,
    });
    await service.start();

    try {
      expect(
        service.simulatePresence({ chatId: chatJid, state: 'composing' }),
      ).toBe(true);
      await waitFor(
        async () => (await readContactTypingAt(contactId)) !== null,
      );
      const firstTypingAt = await readContactTypingAt(contactId);
      if (!firstTypingAt) throw new Error('Typing was not persisted.');

      service.simulatePresence({ chatId: chatJid, state: 'composing' });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(await readContactTypingAt(contactId)).toEqual(firstTypingAt);

      await pool.query(
        `update public.conversations
         set contact_typing_at = pg_catalog.now() - interval '6 seconds'
         where id = $1`,
        [conversationId],
      );
      const staleTypingAt = await readContactTypingAt(contactId);
      service.simulatePresence({ chatId: chatJid, state: 'composing' });
      await waitFor(async () => {
        const typingAt = await readContactTypingAt(contactId);
        return (
          typingAt !== null &&
          staleTypingAt !== null &&
          typingAt.getTime() > staleTypingAt.getTime() + 5000
        );
      });

      service.simulatePresence({ chatId: chatJid, state: 'paused' });
      await waitFor(
        async () => (await readContactTypingAt(contactId)) === null,
      );

      await pool.query(
        `update public.conversations
         set contact_typing_at = pg_catalog.now()
         where id = $1`,
        [conversationId],
      );
      const inboundMessage: InboundMessage = {
        providerMessageId: inboundMessageId,
        chatJid,
        phoneE164: `+${digits}`,
        fromMe: false,
        timestamp: new Date(),
        pushName: 'Presence test',
        type: 'text',
        body: 'Typing cleared by inbound message',
        caption: null,
        quotedProviderMessageId: null,
        reactionTargetId: null,
        adReferral: null,
      };
      expect(service.simulateInbound(inboundMessage)).toBe(true);

      await waitFor(async () => {
        const { rows } = await pool.query(
          `select id
           from public.messages
           where provider_message_id = $1`,
          [inboundMessageId],
        );
        return (
          rows.length === 1 && (await readContactTypingAt(contactId)) === null
        );
      });
    } finally {
      await service.stop();
    }
  });

  it('starts outbound sending when connected and stops after logout', async () => {
    const digits = `1555${randomUUID().replace(/\D/g, '').slice(0, 8)}`;
    const chatJid = `${digits}@s.whatsapp.net`;
    const contactId = randomUUID();
    const conversationId = randomUUID();
    const createQueuedMessage = async (body: string) => {
      const id = randomUUID();
      await pool.query(
        `insert into public.messages (
           id, channel_id, conversation_id, direction, sender_kind, type, body, status
         )
         values ($1, $2, $3, 'out', 'user', 'text', $4, 'queued')`,
        [id, channelId, conversationId, body],
      );
      return id;
    };
    testContactJids.push(chatJid);
    await pool.query(
      `insert into public.contacts (id, phone_e164, wa_jid, assignee_kind)
       values ($1, $2, $3, 'none')`,
      [contactId, `+${digits}`, chatJid],
    );
    await pool.query(
      `insert into public.conversations (id, channel_id, contact_id)
       values ($1, $2, $3)`,
      [conversationId, channelId, contactId],
    );
    const firstMessageId = await createQueuedMessage('send after connect');
    const service = new ChannelService({
      pool,
      providerType: 'fake',
      channelId,
      fakeConnectDelayMs: 40,
      pollIntervalMs: 20,
      logger: pino({ enabled: false }),
      onFatal: async () => undefined,
    });
    await service.start();

    try {
      expect(await readMessageStatus(firstMessageId)).toBe('queued');
      await enqueueCommand('connect');
      await waitFor(
        async () => (await readMessageStatus(firstMessageId)) === 'sent',
      );

      await enqueueCommand('logout');
      await waitFor(async () => (await readChannel())?.status === 'logged_out');
      const waitingMessageId = await createQueuedMessage(
        'wait while logged out',
      );
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(await readMessageStatus(waitingMessageId)).toBe('queued');
    } finally {
      await service.stop();
    }
  });

  it('aborts without writing channel status', async () => {
    const service = new ChannelService({
      pool,
      providerType: 'fake',
      channelId,
      fakeConnectDelayMs: 40,
      pollIntervalMs: 20,
      logger: pino({ enabled: false }),
      onFatal: async () => undefined,
    });
    await service.start();

    try {
      await enqueueCommand('connect');
      await waitFor(async () => (await readChannel())?.status === 'connected');

      const providerMessageId = `fatal-flush-${Date.now()}`;
      const chatJid = '15559990001@s.whatsapp.net';
      testContactJids.push(chatJid);
      service.simulateInbound({
        providerMessageId,
        chatJid,
        phoneE164: '+15559990001',
        fromMe: false,
        timestamp: new Date(),
        pushName: null,
        type: 'text',
        body: 'Pending fatal flush',
        caption: null,
        quotedProviderMessageId: null,
        reactionTargetId: null,
        adReferral: null,
      });
      const querySpy = vi.spyOn(pool, 'query');
      await service.abort({ flushInbound: true, flushTimeoutMs: 5000 });

      try {
        expect(
          querySpy.mock.calls.filter(([query]) =>
            String(query).includes('update public.channels'),
          ),
        ).toHaveLength(0);
      } finally {
        querySpy.mockRestore();
      }
      expect((await readChannel())?.status).toBe('connected');
      const { rows } = await pool.query<{ count: number }>(
        `select count(*)::integer as count
         from public.messages
         where provider_message_id = $1`,
        [providerMessageId],
      );
      expect(rows[0]?.count).toBe(1);
    } finally {
      await service.abort();
    }
  });
});
