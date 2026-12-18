import type { LlmProvider } from '@zenthor/ai';
import type { WorkerConfig } from '../config.js';
import type { Pool, PoolClient } from 'pg';
import type { Logger } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { parseConfig } from '../config.js';
import { createAiReplyHandler } from './ai-reply.js';

const databaseUrl = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

function context({
  pool,
  config = parseConfig({ DATABASE_URL: databaseUrl, OPENAI_API_KEY: 'test' }),
}: {
  pool: Pool;
  config?: WorkerConfig;
}) {
  return {
    logger: {
      debug: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    } as unknown as Logger,
    pool,
    provider: null,
    config,
  };
}

const job = {
  id: 'job-1',
  type: 'ai.reply',
  payload: {
    conversationId: 'conversation-1',
    messageId: 'message-1',
  },
  attempts: 1,
  max_attempts: 5,
};

describe('ai.reply job handler', () => {
  it('warns once and does no database or provider work without an API key', async () => {
    const client = {
      query: vi.fn(),
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
      query: vi.fn(),
    } as unknown as Pool;
    const jobContext = context({
      pool,
      config: parseConfig({ DATABASE_URL: databaseUrl }),
    });
    const createProvider = vi.fn(() => null);
    const handler = createAiReplyHandler({ createProvider });

    await handler(job, jobContext);
    await handler(job, jobContext);

    expect(jobContext.logger.warn).toHaveBeenCalledOnce();
    expect(pool.connect).not.toHaveBeenCalled();
    expect(createProvider).not.toHaveBeenCalled();
  });

  it('reschedules a failed lock attempt with a bounded idempotency key', async () => {
    const client = {
      query: vi.fn(async () => ({ rows: [{ locked: false }] })),
      release: vi.fn(),
    } as unknown as PoolClient;
    const poolQuery = vi.fn(async (text: string, values?: unknown[]) => {
      void values;
      return text.includes('public.enqueue_job')
        ? { rows: [{ id: 'retry-1' }] }
        : { rows: [] };
    });
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
      query: poolQuery,
    } as unknown as Pool;
    const provider = {
      chat: vi.fn(),
      transcribe: vi.fn(),
    } as unknown as LlmProvider;
    const handler = createAiReplyHandler({
      createProvider: () => provider,
    });

    await handler(job, context({ pool }));

    const enqueueCall = poolQuery.mock.calls.find(([text]) =>
      text.includes('public.enqueue_job'),
    );
    expect(enqueueCall?.[1]).toMatchObject([
      'ai.reply',
      JSON.stringify({
        conversationId: 'conversation-1',
        messageId: 'message-1',
        lockAttempt: 1,
      }),
      expect.any(Date),
      'ai-reply:message-1:locked:1',
    ]);
    expect(client.release).toHaveBeenCalledOnce();
    expect(provider.chat).not.toHaveBeenCalled();
  });

  it('skips stale jobs and releases the conversation lock', async () => {
    const clientQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ locked: true }] })
      .mockResolvedValueOnce({ rows: [{ pg_advisory_unlock: true }] });
    const client = {
      query: clientQuery,
      release: vi.fn(),
    } as unknown as PoolClient;
    const poolQuery = vi.fn(async (text: string, values?: unknown[]) => {
      void values;
      return text.includes('as has_newer')
        ? { rows: [{ has_newer: true }] }
        : { rows: [] };
    });
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
      query: poolQuery,
    } as unknown as Pool;
    const provider = {
      chat: vi.fn(),
      transcribe: vi.fn(),
    } as unknown as LlmProvider;
    const handler = createAiReplyHandler({
      createProvider: () => provider,
    });

    await handler(job, context({ pool }));

    const staleCheck = poolQuery.mock.calls.find(([query]) =>
      query.includes('as has_newer'),
    );
    expect(staleCheck?.[0]).toContain(
      'newer.type = any($3::public.message_type[])',
    );
    expect(staleCheck?.[1]).toEqual([
      'conversation-1',
      'message-1',
      ['text', 'image', 'audio', 'video', 'document', 'location'],
    ]);
    expect(clientQuery.mock.calls.map(([query]) => query)).toEqual([
      expect.stringContaining('pg_try_advisory_lock'),
      expect.stringContaining('pg_advisory_unlock'),
    ]);
    expect(client.release).toHaveBeenCalledOnce();
    expect(provider.chat).not.toHaveBeenCalled();
  });

  it('loads the demo flag and skips the AI provider for demo contacts', async () => {
    const clientQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ locked: true }] })
      .mockResolvedValueOnce({ rows: [{ pg_advisory_unlock: true }] });
    const client = {
      query: clientQuery,
      release: vi.fn(),
    } as unknown as PoolClient;
    const poolQuery = vi.fn(async (query: string) => {
      if (query.includes('as has_newer')) {
        return { rows: [{ has_newer: false }] };
      }
      if (query.includes('contact.is_demo')) {
        return {
          rows: [
            {
              enabled: true,
              ai_paused: false,
              inbox: 'sales',
              assignee_kind: 'none',
              opt_out: false,
              is_demo: true,
            },
          ],
        };
      }
      return { rows: [] };
    });
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
      query: poolQuery,
    } as unknown as Pool;
    const provider = {
      chat: vi.fn(),
      transcribe: vi.fn(),
    } as unknown as LlmProvider;
    const handler = createAiReplyHandler({
      createProvider: () => provider,
    });

    await handler(job, context({ pool }));

    const guardQuery = poolQuery.mock.calls.find(([query]) =>
      query.includes('contact.is_demo'),
    );
    expect(guardQuery?.[0]).toContain('contact.is_demo');
    expect(provider.chat).not.toHaveBeenCalled();
    expect(provider.transcribe).not.toHaveBeenCalled();
    expect(client.release).toHaveBeenCalledOnce();
  });
});
