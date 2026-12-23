import { EventEmitter } from 'node:events';
import type { Pool, PoolClient } from 'pg';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { FakeChannelProvider } from '../channel/fake-provider.js';
import {
  OUTBOUND_RETRY_DELAYS_MS,
  OutboundSender,
  pacedSendDelayMs,
  providerMessageIdFor,
  resolveRecipientJid,
  retryDelayForAttempt,
  typingDurationMs,
} from './sender.js';

describe('outbound sender helpers', () => {
  it('pins deterministic WhatsApp ids to the SQL fixture', () => {
    expect(providerMessageIdFor('f7300000-0000-4000-8000-000000000201')).toBe(
      '3EB0AC136E1FED8A3D1363F3',
    );
  });

  it('clamps composing duration based on Unicode character count', () => {
    expect(typingDurationMs('')).toBe(1500);
    expect(typingDurationMs('🚗')).toBe(1500);
    expect(typingDurationMs('x'.repeat(50))).toBe(2000);
    expect(typingDurationMs('x'.repeat(300))).toBe(8000);
  });

  it('enforces conversation and global pacing floors', () => {
    expect(pacedSendDelayMs(10_000, null, null, 0)).toBe(0);
    expect(pacedSendDelayMs(10_000, 8_000, 9_500, 1_000)).toBe(2_000);
    expect(pacedSendDelayMs(10_000, 9_000, 9_500, 0)).toBe(2_000);
    expect(pacedSendDelayMs(10_000, null, 9_500, 0)).toBe(500);
  });

  it('uses the configured retry backoff by attempt', () => {
    expect(OUTBOUND_RETRY_DELAYS_MS).toEqual([5000, 30000, 120000, 600000]);
    expect(retryDelayForAttempt(1)).toBe(5000);
    expect(retryDelayForAttempt(4)).toBe(600000);
    expect(retryDelayForAttempt(5)).toBeNull();
  });

  it('prefers the WhatsApp JID and falls back to phone digits', () => {
    expect(resolveRecipientJid('55119999@s.whatsapp.net', '+55119999')).toBe(
      '55119999@s.whatsapp.net',
    );
    expect(resolveRecipientJid(null, '+55 (11) 9999-0000')).toBe(
      '551199990000@s.whatsapp.net',
    );
    expect(resolveRecipientJid(null, null)).toBeNull();
  });
});

describe('OutboundSender demo protection', () => {
  it('fails demo messages without calling the provider', async () => {
    const message = {
      id: 'f7300000-0000-4000-8000-000000000201',
      conversation_id: 'f7320000-0000-4000-8000-000000000001',
      sender_kind: 'user',
      type: 'text',
      body: 'Hello',
      caption: null,
      location: null,
      media_path: null,
      source_media_id: null,
      saved_file_id: null,
      media_file_name: null,
      media_mime: null,
      media_size: null,
      media_duration_s: null,
      quoted_message_id: null,
      attempts: 1,
      provider_message_id: '3EB0DEMO',
    };
    const listener = Object.assign(new EventEmitter(), {
      query: vi.fn(async () => ({ rows: [] })),
      release: vi.fn(),
    });
    let claimed = false;
    const queries: string[] = [];
    const pool = {
      connect: vi.fn(async () => listener as unknown as PoolClient),
      query: vi.fn(async (query: string) => {
        queries.push(query);
        if (query.includes('requeue_stale_sending')) {
          return { rows: [{ requeued: 0 }] };
        }
        if (query.includes('claim_outbound_messages')) {
          if (claimed) return { rows: [] };
          claimed = true;
          return { rows: [message] };
        }
        if (query.includes('from public.messages as message')) {
          return {
            rows: [
              {
                contact_id: 'contact-demo',
                wa_jid: null,
                phone_e164: '+5562900000001',
                opt_out: false,
                is_demo: true,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
    const provider = new FakeChannelProvider();
    const sender = new OutboundSender({
      pool,
      channelId: 'f7300000-0000-4000-8000-000000000001',
      provider,
      logger: pino({ enabled: false }),
      isConnected: () => true,
      onFatal: async () => undefined,
      pollIntervalMs: 60_000,
      staleSweepIntervalMs: 60_000,
    });

    await sender.start();
    await sender.stop();

    expect(provider.sentMessages).toHaveLength(0);
    expect(
      queries.some((query) => query.includes('public.fail_outbound')),
    ).toBe(true);
  });
});

describe('OutboundSender scheduled visit protection', () => {
  it('fails queued M6 messages without calling the provider', async () => {
    const now = Date.UTC(2026, 11, 19, 12);
    const message = {
      id: 'f7300000-0000-4000-8000-000000000301',
      conversation_id: 'f7320000-0000-4000-8000-000000000301',
      sender_kind: 'automation',
      type: 'text',
      body: 'Visit reminder',
      caption: null,
      location: null,
      media_path: null,
      source_media_id: null,
      saved_file_id: null,
      media_file_name: null,
      media_mime: null,
      media_size: null,
      media_duration_s: null,
      quoted_message_id: null,
      attempts: 1,
      provider_message_id: '3EB0M6',
    };
    const listener = Object.assign(new EventEmitter(), {
      query: vi.fn(async () => ({ rows: [] })),
      release: vi.fn(),
    });
    let claimed = false;
    const queries: Array<{ query: string; values?: unknown[] }> = [];
    const pool = {
      connect: vi.fn(async () => listener as unknown as PoolClient),
      query: vi.fn(async (query: string, values?: unknown[]) => {
        queries.push({ query, values });
        if (query.includes('requeue_stale_sending')) {
          return { rows: [{ requeued: 0 }] };
        }
        if (query.includes('claim_outbound_messages')) {
          if (claimed) return { rows: [] };
          claimed = true;
          return { rows: [message] };
        }
        if (query.includes('from public.scheduled_messages as scheduled')) {
          return {
            rows: [
              {
                scheduled_message_id: 'f7310000-0000-4000-8000-000000000301',
                code: 'M6',
                visit_status: 'scheduled',
                starts_at: new Date(now + 60 * 60 * 1000).toISOString(),
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
    const provider = new FakeChannelProvider();
    const sender = new OutboundSender({
      pool,
      channelId: 'f7300000-0000-4000-8000-000000000001',
      provider,
      logger: pino({ enabled: false }),
      isConnected: () => true,
      onFatal: async () => undefined,
      now: () => now,
      pollIntervalMs: 60_000,
      staleSweepIntervalMs: 60_000,
    });

    await sender.start();
    await sender.stop();

    expect(provider.sentMessages).toHaveLength(0);
    expect(
      queries.some(
        ({ query, values }) =>
          query.includes('public.fail_outbound') &&
          values?.[1] === 'm6_removed' &&
          values?.[2] === null,
      ),
    ).toBe(true);
    expect(
      queries.some(({ query }) =>
        query.includes('update public.scheduled_messages'),
      ),
    ).toBe(false);
  });

  it('fails queued automation messages for disqualified contacts', async () => {
    const message = {
      id: 'f7300000-0000-4000-8000-000000000302',
      conversation_id: 'f7320000-0000-4000-8000-000000000302',
      sender_kind: 'automation',
      type: 'text',
      body: 'Scheduled message',
      caption: null,
      location: null,
      media_path: null,
      source_media_id: null,
      saved_file_id: null,
      media_file_name: null,
      media_mime: null,
      media_size: null,
      media_duration_s: null,
      quoted_message_id: null,
      attempts: 1,
      provider_message_id: '3EB0M5',
    };
    const listener = Object.assign(new EventEmitter(), {
      query: vi.fn(async () => ({ rows: [] })),
      release: vi.fn(),
    });
    let claimed = false;
    const queries: Array<{ query: string; values?: unknown[] }> = [];
    const pool = {
      connect: vi.fn(async () => listener as unknown as PoolClient),
      query: vi.fn(async (query: string, values?: unknown[]) => {
        queries.push({ query, values });
        if (query.includes('requeue_stale_sending')) {
          return { rows: [{ requeued: 0 }] };
        }
        if (query.includes('claim_outbound_messages')) {
          if (claimed) return { rows: [] };
          claimed = true;
          return { rows: [message] };
        }
        if (query.includes('from public.scheduled_messages as scheduled')) {
          return {
            rows: [
              {
                scheduled_message_id: 'f7310000-0000-4000-8000-000000000302',
                code: 'M5',
                visit_status: null,
                starts_at: null,
                stage_system_kind: 'disqualified',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
    const provider = new FakeChannelProvider();
    const sender = new OutboundSender({
      pool,
      channelId: 'f7300000-0000-4000-8000-000000000001',
      provider,
      logger: pino({ enabled: false }),
      isConnected: () => true,
      onFatal: async () => undefined,
      pollIntervalMs: 60_000,
      staleSweepIntervalMs: 60_000,
    });

    await sender.start();
    await sender.stop();

    expect(provider.sentMessages).toHaveLength(0);
    expect(
      queries.some(
        ({ query, values }) =>
          query.includes('public.fail_outbound') &&
          values?.[1] === 'disqualified_stage',
      ),
    ).toBe(true);
    expect(
      queries.some(
        ({ query, values }) =>
          query.includes('update public.scheduled_messages') &&
          query.includes("'skipped'::public.scheduled_message_status") &&
          values?.[0] === 'f7310000-0000-4000-8000-000000000302',
      ),
    ).toBe(true);
    expect(
      queries.some(({ query }) =>
        query.includes('from public.messages as message'),
      ),
    ).toBe(false);
  });

  it('fails queued AI messages for disqualified contacts before sending', async () => {
    const message = {
      id: 'f7300000-0000-4000-8000-000000000303',
      conversation_id: 'f7320000-0000-4000-8000-000000000303',
      sender_kind: 'ai',
      type: 'text',
      body: 'AI reply',
      caption: null,
      location: null,
      media_path: null,
      source_media_id: null,
      saved_file_id: null,
      media_file_name: null,
      media_mime: null,
      media_size: null,
      media_duration_s: null,
      quoted_message_id: null,
      attempts: 1,
      provider_message_id: 'test-message',
    };
    const listener = Object.assign(new EventEmitter(), {
      query: vi.fn(async () => ({ rows: [] })),
      release: vi.fn(),
    });
    let claimed = false;
    const queries: Array<{ query: string; values?: unknown[] }> = [];
    const pool = {
      connect: vi.fn(async () => listener as unknown as PoolClient),
      query: vi.fn(async (query: string, values?: unknown[]) => {
        queries.push({ query, values });
        if (query.includes('requeue_stale_sending')) {
          return { rows: [{ requeued: 0 }] };
        }
        if (query.includes('claim_outbound_messages')) {
          if (claimed) return { rows: [] };
          claimed = true;
          return { rows: [message] };
        }
        if (query.includes('from public.messages as message')) {
          return {
            rows: [
              {
                contact_id: 'f7330000-0000-4000-8000-000000000303',
                wa_jid: '00000000000@s.whatsapp.net',
                phone_e164: null,
                opt_out: false,
                is_demo: false,
                quoted_provider_message_id: null,
                quoted_direction: null,
                quoted_body: null,
                quoted_caption: null,
                source_media_storage_path: null,
                source_media_mime: null,
                saved_file_storage_path: null,
                saved_file_mime: null,
                saved_file_name: null,
              },
            ],
          };
        }
        if (query.includes('as disqualified')) {
          return { rows: [{ disqualified: true }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
    const provider = new FakeChannelProvider();
    const sender = new OutboundSender({
      pool,
      channelId: 'f7300000-0000-4000-8000-000000000001',
      provider,
      logger: pino({ enabled: false }),
      isConnected: () => true,
      onFatal: async () => undefined,
      pollIntervalMs: 60_000,
      staleSweepIntervalMs: 60_000,
    });

    await sender.start();
    await sender.stop();

    expect(provider.sentMessages).toHaveLength(0);
    expect(
      queries.some(
        ({ query, values }) =>
          query.includes('public.fail_outbound') &&
          values?.[1] === 'disqualified_stage',
      ),
    ).toBe(true);
  });
});

describe('OutboundSender forwarded media', () => {
  it('sends media from its original conversation storage path', async () => {
    const message = {
      id: 'f7300000-0000-4000-8000-000000000401',
      conversation_id: 'f7320000-0000-4000-8000-000000000401',
      sender_kind: 'user',
      type: 'image',
      body: null,
      caption: 'Imagem encaminhada',
      location: null,
      media_path: 'f7320000-0000-4000-8000-000000000402/original.jpg',
      source_media_id: null,
      saved_file_id: null,
      media_file_name: 'original.jpg',
      media_mime: 'image/jpeg',
      media_size: 11,
      media_duration_s: null,
      quoted_message_id: null,
      attempts: 1,
      provider_message_id: 'provider-forwarded-image',
    };
    const listener = Object.assign(new EventEmitter(), {
      query: vi.fn(async () => ({ rows: [] })),
      release: vi.fn(),
    });
    let claimed = false;
    const queries: string[] = [];
    const pool = {
      connect: vi.fn(async () => listener as unknown as PoolClient),
      query: vi.fn(async (query: string) => {
        queries.push(query);
        if (query.includes('requeue_stale_sending')) {
          return { rows: [{ requeued: 0 }] };
        }
        if (query.includes('claim_outbound_messages')) {
          if (claimed) return { rows: [] };
          claimed = true;
          return { rows: [message] };
        }
        if (query.includes('from public.messages as message')) {
          return {
            rows: [
              {
                contact_id: 'f7330000-0000-4000-8000-000000000401',
                wa_jid: '5511991234567@s.whatsapp.net',
                phone_e164: null,
                opt_out: false,
                is_demo: false,
                quoted_provider_message_id: null,
                quoted_direction: null,
                quoted_body: null,
                quoted_caption: null,
                source_media_storage_path: null,
                source_media_mime: null,
                saved_file_storage_path: null,
                saved_file_mime: null,
                saved_file_name: null,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
    const provider = new FakeChannelProvider();
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new Uint8Array([1, 2, 3])));
    const sender = new OutboundSender({
      pool,
      channelId: 'f7300000-0000-4000-8000-000000000001',
      provider,
      logger: pino({ enabled: false }),
      isConnected: () => true,
      onFatal: async () => undefined,
      pollIntervalMs: 60_000,
      staleSweepIntervalMs: 60_000,
      supabaseUrl: 'http://127.0.0.1:54321',
      serviceRoleKey: 'service-role-token',
    });

    try {
      await sender.start();
      await sender.stop();
      expect(fetch).toHaveBeenCalledWith(
        'http://127.0.0.1:54321/storage/v1/object/media/f7320000-0000-4000-8000-000000000402/original.jpg',
        {
          headers: {
            Authorization: 'Bearer service-role-token',
            apikey: 'service-role-token',
          },
        },
      );
    } finally {
      fetch.mockRestore();
    }

    expect(queries).toContain(
      'select * from public.claim_outbound_messages($1, $2)',
    );
    expect(queries).toContain('select public.complete_outbound($1)');
    expect(provider.sentMessages[0]?.content).toMatchObject({
      type: 'image',
      caption: 'Imagem encaminhada',
      media: {
        mimeType: 'image/jpeg',
        buffer: Buffer.from([1, 2, 3]),
      },
    });
  });
});

describe('OutboundSender forwarded locations', () => {
  it('sends latitude and longitude coordinates to the provider', async () => {
    const message = {
      id: 'f7300000-0000-4000-8000-000000000501',
      conversation_id: 'f7320000-0000-4000-8000-000000000501',
      sender_kind: 'user',
      type: 'location',
      body: null,
      caption: null,
      location: {
        latitude: -16.6869,
        longitude: -49.2648,
        name: 'Loja',
        address: 'Rua Central, 10',
      },
      media_path: null,
      source_media_id: null,
      saved_file_id: null,
      media_file_name: null,
      media_mime: null,
      media_size: null,
      media_duration_s: null,
      quoted_message_id: null,
      attempts: 1,
      provider_message_id: 'provider-forwarded-location',
    };
    const listener = Object.assign(new EventEmitter(), {
      query: vi.fn(async () => ({ rows: [] })),
      release: vi.fn(),
    });
    let claimed = false;
    const pool = {
      connect: vi.fn(async () => listener as unknown as PoolClient),
      query: vi.fn(async (query: string) => {
        if (query.includes('requeue_stale_sending')) {
          return { rows: [{ requeued: 0 }] };
        }
        if (query.includes('claim_outbound_messages')) {
          if (claimed) return { rows: [] };
          claimed = true;
          return { rows: [message] };
        }
        if (query.includes('from public.messages as message')) {
          return {
            rows: [
              {
                contact_id: 'f7330000-0000-4000-8000-000000000501',
                wa_jid: '5511991234567@s.whatsapp.net',
                phone_e164: null,
                opt_out: false,
                is_demo: false,
                quoted_provider_message_id: null,
                quoted_direction: null,
                quoted_body: null,
                quoted_caption: null,
                source_media_storage_path: null,
                source_media_mime: null,
                saved_file_storage_path: null,
                saved_file_mime: null,
                saved_file_name: null,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;
    const provider = new FakeChannelProvider();
    const sender = new OutboundSender({
      pool,
      channelId: 'f7300000-0000-4000-8000-000000000001',
      provider,
      logger: pino({ enabled: false }),
      isConnected: () => true,
      onFatal: async () => undefined,
      pollIntervalMs: 60_000,
      staleSweepIntervalMs: 60_000,
    });

    await sender.start();
    await sender.stop();

    expect(provider.sentMessages[0]?.content).toMatchObject({
      type: 'location',
      latitude: -16.6869,
      longitude: -49.2648,
      name: 'Loja',
      address: 'Rua Central, 10',
    });
  });
});
