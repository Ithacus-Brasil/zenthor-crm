import pino from 'pino';
import type { Logger } from 'pino';
import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { InboundProcessor } from './processor.js';
import type {
  HistoryBatch,
  InboundMessage,
  InboundMessageRevoke,
  StatusUpdate,
} from '../channel/types.js';

const channelId = 'f7200000-0000-4000-8000-000000000001';

function message(providerMessageId: string, withMedia = false): InboundMessage {
  return {
    providerMessageId,
    chatJid: '5511991234567@s.whatsapp.net',
    phoneE164: '+5511991234567',
    fromMe: false,
    timestamp: new Date('2026-12-12T12:00:00Z'),
    pushName: 'Lead',
    type: withMedia ? 'image' : 'text',
    body: withMedia ? null : 'Oi',
    caption: null,
    ...(withMedia
      ? {
          media: {
            ref: { provider: 'fake', id: 'image-1' },
            mime: 'image/png',
            size: null,
            durationS: null,
            fileName: null,
          },
        }
      : {}),
    quotedProviderMessageId: null,
    reactionTargetId: null,
    adReferral: null,
  };
}

function fakeClient(
  query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }>,
  aiEligible = false,
) {
  const queryMock = vi.fn((text: string, values?: unknown[]) =>
    text.includes('settings.enabled')
      ? Promise.resolve({ rows: [{ eligible: aiEligible }] })
      : query(text, values),
  );
  const client = {
    query: queryMock,
    release: vi.fn(),
  } as unknown as PoolClient;
  const poolQuery = vi.fn();
  const pool = {
    connect: vi.fn().mockResolvedValue(client),
    query: poolQuery,
  } as unknown as Pool;
  return { pool, client, queryMock, poolQuery };
}

describe('InboundProcessor', () => {
  it('stores a provider filename on the inbound message', async () => {
    const incoming = message('named-document', true);
    incoming.type = 'document';
    incoming.media = {
      ...incoming.media!,
      mime: 'application/pdf',
      fileName: '  contrato-original.pdf  ',
    };
    const { pool, queryMock } = fakeClient(async (text) => {
      if (text === 'begin' || text === 'commit' || text === 'rollback') {
        return { rows: [] };
      }
      if (text.includes('ingest_inbound_message')) {
        return {
          rows: [
            {
              message_id: 'id-named-document',
              conversation_id: 'conversation-1',
              contact_id: 'contact-1',
              inserted: true,
            },
          ],
        };
      }
      if (text.includes('set media_file_name')) return { rows: [] };
      if (text.includes('public.enqueue_job'))
        return { rows: [{ id: 'job-1' }] };
      throw new Error(`Unexpected query: ${text}`);
    });
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: pino({ enabled: false }),
    });

    await processor.handle(incoming);

    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining('set media_file_name'),
      ['id-named-document', 'contrato-original.pdf'],
    );
  });

  it('enqueues an eligible inbound message with the configured debounce', async () => {
    const incoming = message('ai-reply');
    const before = Date.now();
    const { pool, queryMock } = fakeClient(async (text) => {
      if (text === 'begin' || text === 'commit' || text === 'rollback') {
        return { rows: [] };
      }
      if (text.includes('ingest_inbound_message')) {
        return {
          rows: [
            {
              message_id: 'message-ai-reply',
              conversation_id: 'conversation-ai-reply',
              contact_id: 'contact-ai-reply',
              inserted: true,
            },
          ],
        };
      }
      if (text.includes('public.enqueue_job')) {
        return { rows: [{ id: 'job-ai-reply' }] };
      }
      throw new Error(`Unexpected query: ${text}`);
    }, true);
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: pino({ enabled: false }),
      aiDebounceMs: 1200,
    });

    await processor.handle(incoming);

    const precheck = queryMock.mock.calls.find(([text]) =>
      text.includes('settings.enabled'),
    );
    expect(precheck?.[0]).toContain(
      "conversation.inbox = 'sales'::public.inbox_kind",
    );
    expect(precheck?.[0]).toContain(
      "contact.assignee_kind <> 'user'::public.assignee_kind",
    );
    expect(precheck?.[0]).toContain('not contact.opt_out');
    expect(precheck?.[1]).toEqual(['conversation-ai-reply']);

    const enqueue = queryMock.mock.calls.find(
      ([text, values]) =>
        text.includes('public.enqueue_job') && values?.[0] === 'ai.reply',
    );
    expect(enqueue?.[1]).toMatchObject([
      'ai.reply',
      JSON.stringify({
        conversationId: 'conversation-ai-reply',
        messageId: 'message-ai-reply',
      }),
      expect.any(Date),
      'ai-reply:message-ai-reply',
    ]);
    const runAt = enqueue?.[1]?.[2] as Date;
    expect(runAt.getTime()).toBeGreaterThanOrEqual(before + 1200);
  });

  it('does not enqueue AI replies for ineligible, duplicate, imported or outgoing messages', async () => {
    const { pool, queryMock } = fakeClient(async (text, values) => {
      if (text === 'begin' || text === 'commit' || text === 'rollback') {
        return { rows: [] };
      }
      if (text.includes('ingest_inbound_message')) {
        const messageValue = JSON.parse(String(values?.[1])) as InboundMessage;
        return {
          rows: [
            {
              message_id: `message-${messageValue.providerMessageId}`,
              conversation_id: 'conversation-1',
              contact_id: 'contact-1',
              inserted: messageValue.providerMessageId !== 'duplicate',
            },
          ],
        };
      }
      return { rows: [] };
    });
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: pino({ enabled: false }),
      retryDelaysMs: [],
    });

    await processor.handle(message('ineligible'));
    await processor.handle(message('duplicate'));
    const outgoing = message('outgoing');
    outgoing.fromMe = true;
    await processor.handle(outgoing);
    const unsupported = message('reaction');
    unsupported.type = 'reaction';
    await processor.handle(unsupported);
    await processor.handleHistory({
      messages: [message('imported')],
      contacts: [],
      chats: [],
    });

    const replyJobs = queryMock.mock.calls.filter(
      ([text, values]) =>
        text.includes('public.enqueue_job') && values?.[0] === 'ai.reply',
    );
    expect(replyJobs).toEqual([]);
    expect(
      queryMock.mock.calls.filter(([text]) =>
        text.includes('settings.enabled'),
      ),
    ).toHaveLength(1);
  });

  it('updates a matching message for an inbound edit and logs unknown targets by id only', async () => {
    const { pool, poolQuery } = fakeClient(async () => ({ rows: [] }));
    poolQuery
      .mockResolvedValueOnce({ rows: [{ id: 'edited-message-row' }] })
      .mockResolvedValueOnce({ rows: [] });
    const logger = {
      debug: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    };
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: logger as unknown as Logger,
      retryDelaysMs: [],
    });

    await processor.handleEdit({
      providerMessageId: 'target-message',
      chatJid: '5511991234567@s.whatsapp.net',
      phoneE164: '+5511991234567',
      fromMe: false,
      body: 'Novo texto privado',
      caption: null,
    });
    await processor.handleEdit({
      providerMessageId: 'missing-message',
      chatJid: '5511991234567@s.whatsapp.net',
      phoneE164: '+5511991234567',
      fromMe: false,
      body: 'Texto que não deve ser registrado',
      caption: null,
    });

    expect(poolQuery).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('contact.phone_e164 = $4'),
      [
        channelId,
        'target-message',
        '5511991234567@s.whatsapp.net',
        '+5511991234567',
        false,
        'Novo texto privado',
        null,
      ],
    );
    expect(poolQuery.mock.calls[0]?.[0]).toContain('contact.wa_jid = $3');
    expect(poolQuery.mock.calls[0]?.[0]).toContain(
      'when $6::text is null then message.body',
    );
    expect(poolQuery.mock.calls[0]?.[0]).toContain(
      'when $7::text is null then message.caption',
    );
    expect(logger.debug).toHaveBeenCalledWith(
      {
        channelId,
        providerMessageId: 'missing-message',
      },
      'Ignoring unmatched WhatsApp message edit',
    );
    expect(JSON.stringify(logger.debug.mock.calls)).not.toContain(
      'Texto que não deve ser registrado',
    );
  });

  it('normalizes inbound revoke events through the database RPC', async () => {
    const { pool, poolQuery } = fakeClient(async () => ({ rows: [] }));
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: pino({ enabled: false }),
      retryDelaysMs: [],
    });
    const revoke: InboundMessageRevoke = {
      providerMessageId: 'revoked-message',
      chatJid: '5511991234567@s.whatsapp.net',
      phoneE164: '+5511991234567',
      fromMe: true,
    };

    await processor.handleRevoke(revoke);

    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('public.apply_whatsapp_message_revoke'),
      [
        channelId,
        'revoked-message',
        '5511991234567@s.whatsapp.net',
        '+5511991234567',
        true,
      ],
    );
  });

  it('serializes arrival order and enqueues media refs with an idempotency key', async () => {
    const order: string[] = [];
    let resolveFirstStarted: () => void = () => undefined;
    let releaseFirst: () => void = () => undefined;
    const firstStarted = new Promise<void>((resolve) => {
      resolveFirstStarted = resolve;
    });
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const { pool, queryMock } = fakeClient(async (text, values) => {
      if (text === 'begin' || text === 'commit' || text === 'rollback') {
        return { rows: [] };
      }
      if (text.includes('ingest_inbound_message')) {
        const payload = JSON.parse(String(values?.[1])) as InboundMessage;
        order.push(`ingest:${payload.providerMessageId}`);
        if (payload.providerMessageId === 'first') {
          resolveFirstStarted();
          await firstGate;
        }
        return {
          rows: [
            { message_id: `id-${payload.providerMessageId}`, inserted: true },
          ],
        };
      }
      if (text.includes('public.enqueue_job')) {
        order.push(`enqueue:${values?.[0]}`);
        return { rows: [{ id: 'job-1' }] };
      }
      throw new Error(`Unexpected query: ${text}`);
    });
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: pino({ enabled: false }),
    });

    const first = processor.handle(message('first', true));
    await firstStarted;
    const second = processor.handle(message('second'));
    releaseFirst();
    await Promise.all([first, second]);

    expect(order).toEqual([
      'ingest:first',
      'enqueue:media.download',
      'ingest:second',
    ]);
    const enqueue = queryMock.mock.calls.find(([text]) =>
      String(text).includes('public.enqueue_job'),
    );
    const payload = JSON.parse(String(enqueue?.[1]?.[1])) as {
      messageId: string;
      ref: unknown;
      mime: string;
    };
    expect(payload).toEqual({
      messageId: 'id-first',
      ref: { provider: 'fake', id: 'image-1' },
      mime: 'image/png',
    });
    expect(enqueue?.[1]?.[3]).toBe('media:id-first');
  });

  it('serializes and deduplicates history before returning to live messages', async () => {
    const operations: string[] = [];
    const logger = {
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    };
    const { pool, queryMock, poolQuery } = fakeClient(async (text, values) => {
      if (text === 'begin' || text === 'commit' || text === 'rollback') {
        return { rows: [] };
      }
      if (text.includes('ingest_inbound_message')) {
        const payload = JSON.parse(String(values?.[1])) as InboundMessage;
        operations.push(`ingest:${payload.providerMessageId}`);
        if (values?.[2] !== true) {
          throw new Error('history ingest must set p_import');
        }
        if (payload.providerMessageId === 'failed') {
          throw new Error('temporary database error');
        }
        return {
          rows: [
            {
              message_id: `id-${payload.providerMessageId}`,
              conversation_id: 'conversation-1',
              contact_id: 'contact-1',
              inserted: payload.providerMessageId !== 'duplicate',
            },
          ],
        };
      }
      throw new Error(`Unexpected query: ${text}`);
    });
    poolQuery.mockImplementation(async (text: string) => {
      if (text.includes('apply_history_contacts')) {
        operations.push('apply-contacts');
      } else if (text.includes('apply_history_unread')) {
        operations.push('apply-unread');
      }
      return { rows: [] };
    });
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: logger as unknown as Logger,
      retryDelaysMs: [],
      sleep: vi.fn().mockResolvedValue(undefined),
    });
    const earlier = message('earlier', true);
    earlier.timestamp = new Date('2026-12-12T12:00:00Z');
    const later = message('later');
    later.timestamp = new Date('2026-12-12T12:01:00Z');
    const duplicate = message('duplicate');
    duplicate.timestamp = new Date('2026-12-12T12:02:00Z');
    const failed = message('failed', true);
    failed.timestamp = new Date('2026-12-12T12:03:00Z');
    const batch: HistoryBatch = {
      messages: [later, failed, duplicate, earlier],
      contacts: [{ jid: earlier.chatJid, name: 'Contato' }],
      chats: [{ jid: earlier.chatJid, unreadCount: 2 }],
    };

    const history = processor.handleHistory(batch);
    const live = processor.handle(message('live'));
    await Promise.all([history, live]);

    expect(operations).toEqual([
      'ingest:earlier',
      'ingest:later',
      'ingest:duplicate',
      'ingest:failed',
      'apply-contacts',
      'apply-unread',
      'ingest:live',
    ]);
    const ingestCalls = queryMock.mock.calls.filter(([text]) =>
      String(text).includes('ingest_inbound_message'),
    );
    expect(
      ingestCalls.slice(0, 4).every(([, values]) => values?.[2] === true),
    ).toBe(true);
    expect(ingestCalls.at(-1)?.[1]?.[2]).toBe(false);
    expect(queryMock).not.toHaveBeenCalledWith(
      expect.stringContaining('public.enqueue_job'),
      expect.anything(),
    );
    expect(logger.info).toHaveBeenCalledWith(
      { imported: 2, duplicates: 1, skipped: 1 },
      'WhatsApp history batch processed',
    );
    expect(poolQuery).toHaveBeenNthCalledWith(
      1,
      'select public.apply_history_contacts($1::uuid, $2::jsonb)',
      [channelId, JSON.stringify(batch.contacts)],
    );
    expect(poolQuery).toHaveBeenNthCalledWith(
      2,
      'select public.apply_history_unread($1::uuid, $2::jsonb)',
      [channelId, JSON.stringify(batch.chats)],
    );
  });

  it('retries database errors with exponential delays and logs the full message', async () => {
    const messageValue = message('retry-me');
    const errorLogger = { error: vi.fn(), warn: vi.fn() };
    let ingestAttempts = 0;
    const sleep = vi.fn().mockResolvedValue(undefined);
    const { pool } = fakeClient(async (text) => {
      if (text === 'begin' || text === 'rollback' || text === 'commit') {
        return { rows: [] };
      }
      if (text.includes('ingest_inbound_message')) {
        ingestAttempts += 1;
        if (ingestAttempts <= 5) throw new Error('temporary database error');
        return { rows: [{ message_id: 'message-1', inserted: true }] };
      }
      throw new Error(`Unexpected query: ${text}`);
    });
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: errorLogger as unknown as Logger,
      sleep,
    });

    await processor.handle(messageValue);

    expect(ingestAttempts).toBe(6);
    expect(sleep.mock.calls.map(([delay]) => delay)).toEqual([
      1000, 2000, 4000, 8000, 16000,
    ]);
    expect(errorLogger.error).not.toHaveBeenCalled();
  });

  it('logs allowlisted metadata after exhausting inbound retries', async () => {
    const messageValue = message('exhausted', true);
    messageValue.body = 'Private message body';
    messageValue.caption = 'Private caption';
    messageValue.pushName = 'Private push name';
    messageValue.media = {
      ...messageValue.media!,
      size: 2048,
      fileName: 'private-file.png',
    };
    messageValue.location = {
      lat: 37.7749,
      lng: -122.4194,
      name: 'Private location',
      address: 'Private address',
    };
    messageValue.quotedProviderMessageId = 'private-quoted-message-id';
    messageValue.reactionTargetId = 'private-reaction-target-id';
    messageValue.adReferral = {
      title: 'Private referral title',
      body: 'Private referral body',
      sourceUrl: 'https://private.example.test',
      ctwaClid: 'private-click-id',
    };
    const errorLogger = { error: vi.fn(), warn: vi.fn() };
    const { pool } = fakeClient(async (text) => {
      if (text === 'begin' || text === 'rollback') return { rows: [] };
      if (text.includes('ingest_inbound_message')) {
        throw new Error('database unavailable');
      }
      throw new Error(`Unexpected query: ${text}`);
    });
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: errorLogger as unknown as Logger,
      retryDelaysMs: [1, 2],
      sleep: vi.fn().mockResolvedValue(undefined),
    });

    await processor.handle(messageValue);

    expect(errorLogger.error).toHaveBeenCalledWith(
      {
        err: expect.any(Error),
        message: {
          providerMessageId: 'exhausted',
          type: 'image',
          fromMe: false,
          timestamp: '2026-12-12T12:00:00.000Z',
          media: { mime: 'image/png', size: 2048 },
        },
      },
      'Unable to process inbound WhatsApp event after retries',
    );
  });

  it('logs only provider id and status for failed status updates', async () => {
    const errorLogger = { error: vi.fn(), warn: vi.fn() };
    const { pool, poolQuery } = fakeClient(async () => ({ rows: [] }));
    poolQuery.mockRejectedValue(new Error('database unavailable'));
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: errorLogger as unknown as Logger,
      retryDelaysMs: [],
    });

    const update: StatusUpdate = {
      providerMessageId: 'status-1',
      status: 'delivered',
    };
    await processor.handleStatusUpdate(update);

    expect(errorLogger.error).toHaveBeenCalledWith(
      {
        err: expect.any(Error),
        message: {
          providerMessageId: 'status-1',
          status: 'delivered',
        },
      },
      'Unable to process inbound WhatsApp event after retries',
    );
  });

  it('drops queued events when aborted and ignores later events', async () => {
    let resolveClient: (client: PoolClient) => void = () => undefined;
    const clientPromise = new Promise<PoolClient>((resolve) => {
      resolveClient = resolve;
    });
    const clientQuery = vi.fn(async (text: string) => {
      if (text.includes('ingest_inbound_message')) {
        return {
          rows: [
            {
              message_id: 'message-1',
              conversation_id: 'conversation-1',
              contact_id: 'contact-1',
              inserted: true,
            },
          ],
        };
      }
      return { rows: [] };
    });
    const client = {
      query: clientQuery,
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn(() => clientPromise),
      query: vi.fn(),
    } as unknown as Pool;
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: pino({ enabled: false }),
    });

    const active = processor.handle(message('active'));
    await vi.waitFor(() => expect(pool.connect).toHaveBeenCalledOnce());
    const queued = processor.handle(message('queued'));

    expect(processor.abort()).toBe(1);
    expect(processor.abort()).toBe(0);
    await processor.handle(message('after-abort'));

    resolveClient(client);
    await Promise.all([active, queued]);

    expect(
      clientQuery.mock.calls.filter(([text]) =>
        text.includes('ingest_inbound_message'),
      ),
    ).toHaveLength(1);
  });

  it('flushes pending inbound work once without retrying', async () => {
    let ingestAttempts = 0;
    const sleep = vi.fn().mockResolvedValue(undefined);
    const { pool } = fakeClient(async (text) => {
      if (text === 'begin' || text === 'rollback') return { rows: [] };
      if (text.includes('ingest_inbound_message')) {
        ingestAttempts += 1;
        throw new Error('database unavailable');
      }
      throw new Error(`Unexpected query: ${text}`);
    });
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: pino({ enabled: false }),
      sleep,
    });

    const pending = processor.handle(message('fatal-flush'));
    await expect(processor.flushOnce(5000)).resolves.toBe(true);
    await pending;

    expect(ingestAttempts).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('cancels a scheduled retry when the bounded flush begins', async () => {
    let ingestAttempts = 0;
    let releaseSleep: (() => void) | undefined;
    const sleep = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          releaseSleep = resolve;
        }),
    );
    const { pool } = fakeClient(async (text) => {
      if (text === 'begin' || text === 'rollback') return { rows: [] };
      if (text.includes('ingest_inbound_message')) {
        ingestAttempts += 1;
        throw new Error('database unavailable');
      }
      throw new Error(`Unexpected query: ${text}`);
    });
    const processor = new InboundProcessor({
      pool,
      channelId,
      logger: pino({ enabled: false }),
      sleep,
    });

    const pending = processor.handle(message('fatal-cancel-retry'));
    await vi.waitFor(() => expect(sleep).toHaveBeenCalledOnce());
    await expect(processor.flushOnce(5000)).resolves.toBe(true);
    await pending;
    releaseSleep?.();

    expect(ingestAttempts).toBe(1);
  });

  it('applies delivery status updates through the database function', async () => {
    const status: StatusUpdate = {
      providerMessageId: 'out-1',
      status: 'read',
    };
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const processor = new InboundProcessor({
      pool: { query } as unknown as Pool,
      channelId,
      logger: pino({ enabled: false }),
    });

    await processor.handleStatusUpdate(status);

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('public.apply_message_status'),
      [channelId, 'out-1', 'read'],
    );
  });

  it('marks provider error acknowledgements as failed', async () => {
    const status: StatusUpdate = {
      providerMessageId: 'out-rejected',
      status: 'error',
    };
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const processor = new InboundProcessor({
      pool: { query } as unknown as Pool,
      channelId,
      logger: pino({ enabled: false }),
    });

    await processor.handleStatusUpdate(status);

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('public.fail_outbound_ack'),
      [channelId, 'out-rejected'],
    );
  });
});
