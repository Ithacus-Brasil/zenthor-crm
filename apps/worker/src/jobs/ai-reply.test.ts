import { runAgentTurn } from '@zenthor/ai';
import type { AgentConfig, LlmProvider, TurnResult } from '@zenthor/ai';
import type { WorkerConfig } from '../config.js';
import type { Pool, PoolClient } from 'pg';
import type { Logger } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { parseConfig } from '../config.js';
import { loadAgentInputs, loadConversationInputs } from '../ai/agent-data.js';
import type { AgentInputs, ConversationInputs } from '../ai/agent-data.js';
import {
  createAiReplyHandler,
  handoffNotificationTimes,
  markQualifiedContact,
} from './ai-reply.js';

vi.mock('@zenthor/ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@zenthor/ai')>();
  return { ...actual, runAgentTurn: vi.fn() };
});

vi.mock('../ai/agent-data.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ai/agent-data.js')>();
  return {
    ...actual,
    loadAgentInputs: vi.fn(),
    loadConversationInputs: vi.fn(),
  };
});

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

const handoffConfig = (handoff_alert_minutes = 10) =>
  ({
    openingHours: [1, 2, 3, 4, 5].map((weekday) => ({
      weekday,
      opens_at: '09:00',
      closes_at: '18:00',
      closed: false,
    })),
    upcomingHolidays: [],
    settings: { handoff_alert_minutes },
  }) as unknown as AgentConfig;

function mockedTurnResult(): TurnResult {
  return {
    messages: ['Resposta pronta.'],
    notes: [],
    plan: null,
    agentVersion: 'v1',
    toolCalls: [],
    handoff: null,
    qualificationComplete: false,
    handoffClosingMessageIndex: null,
    error: null,
    systemPrompt: '',
    inputMessages: [],
    dropped: [],
    slots: {},
    violations: [],
    model: 'gpt-4.1-mini',
    usage: {
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    },
    latencyMs: 0,
    rounds: 1,
  } as unknown as TurnResult;
}

async function runReplyWithNewerInbound(
  newerInbound: boolean,
  deletedPendingMedia = false,
): Promise<{
  poolQuery: ReturnType<typeof vi.fn>;
  transactionClientQuery: ReturnType<typeof vi.fn>;
}> {
  const guardRow = {
    enabled: true,
    ai_paused: false,
    inbox: 'sales',
    assignee_kind: 'none',
    opt_out: false,
    is_demo: false,
    contact_disqualified: false,
  };
  const lockClient = {
    query: vi.fn(async (text: string) =>
      text.includes('pg_try_advisory_lock')
        ? { rows: [{ locked: true }] }
        : { rows: [{ pg_advisory_unlock: true }] },
    ),
    release: vi.fn(),
  } as unknown as PoolClient;
  const transactionClientQuery = vi.fn(async (text: string) => {
    if (text.includes('for update of settings, conversation, contact')) {
      return { rows: [guardRow] };
    }
    if (text.includes('as has_newer')) {
      return { rows: [{ has_newer: newerInbound }] };
    }
    if (text.includes("automatic_stage_id('new_contact')")) {
      return {
        rows: [
          {
            assignee_kind: 'none',
            stage_id: 'new-contact',
            system_kind: 'new_lead',
            new_contact_stage_id: 'new-contact',
          },
        ],
      };
    }
    if (text.includes("automatic_stage_id('ai_start')")) {
      return { rows: [{ id: 'ai-handling' }] };
    }
    return { rows: [] };
  });
  const transactionClient = {
    query: transactionClientQuery,
    release: vi.fn(),
  } as unknown as PoolClient;
  const poolQuery = vi.fn(async (text: string, values?: unknown[]) => {
    if (text.includes('as already_sent')) {
      return { rows: [{ already_sent: false }] };
    }
    if (text.includes('as has_newer')) {
      return { rows: [{ has_newer: false }] };
    }
    if (text.includes('as pending')) {
      return {
        rows: [
          {
            pending:
              deletedPendingMedia &&
              !text.includes('inbound.deleted_at is null'),
          },
        ],
      };
    }
    if (text.includes('contact.is_demo')) {
      return { rows: [guardRow] };
    }
    if (text.includes('insert into public.ai_turns')) {
      return { rows: [{ id: values?.[0] ?? 'turn-1' }] };
    }
    return { rows: [] };
  });
  const pool = {
    connect: vi
      .fn()
      .mockResolvedValueOnce(lockClient)
      .mockResolvedValueOnce(transactionClient),
    query: poolQuery,
  } as unknown as Pool;
  const contact = {
    status: 'lead',
    name: 'Ana',
    city: null,
    modelInterest: null,
    inGoiania: null,
    purchaseType: null,
    paymentInterest: [],
    colorInterest: null,
    usage: null,
    dailyDistanceKm: null,
  };
  const agentInputs = {
    config: {} as AgentInputs['config'],
    inventory: [],
    photoCounts: new Map(),
  };
  const conversationInputs = {
    channelId: 'channel-1',
    contactId: 'contact-1',
    contact,
    history: [],
    previousTurns: [],
  } as unknown as ConversationInputs;
  vi.mocked(loadAgentInputs).mockResolvedValue(agentInputs);
  vi.mocked(loadConversationInputs).mockResolvedValue(conversationInputs);
  vi.mocked(runAgentTurn).mockResolvedValue(mockedTurnResult());

  const provider = {
    chat: vi.fn(),
    transcribe: vi.fn(),
  } as unknown as LlmProvider;
  const handler = createAiReplyHandler({
    createProvider: () => provider,
    now: () => new Date('2026-12-23T14:30:00.000Z'),
  });

  await handler(job, context({ pool }));

  return { poolQuery, transactionClientQuery };
}

describe('handoff notification timing', () => {
  it('notifies immediately during opening hours', () => {
    const now = new Date('2026-12-14T13:00:00.000Z');

    expect(handoffNotificationTimes(now, handoffConfig(), false)).toEqual({
      notifyAt: now,
      alertAt: new Date('2026-12-14T13:10:00.000Z'),
    });
  });

  it('defers notification and alert until opening after hours', () => {
    const now = new Date('2026-12-14T21:00:00.000Z');

    expect(handoffNotificationTimes(now, handoffConfig(), false)).toEqual({
      notifyAt: new Date('2026-12-15T12:00:00.000Z'),
      alertAt: new Date('2026-12-15T12:10:00.000Z'),
    });
  });

  it('moves an alert that crosses closing to the next opening', () => {
    const now = new Date('2026-12-14T20:50:00.000Z');

    expect(handoffNotificationTimes(now, handoffConfig(20), false)).toEqual({
      notifyAt: now,
      alertAt: new Date('2026-12-15T12:00:00.000Z'),
    });
  });

  it('does not schedule a response alert for workshop handoffs', () => {
    const now = new Date('2026-12-14T13:00:00.000Z');

    expect(handoffNotificationTimes(now, handoffConfig(), true)).toEqual({
      notifyAt: now,
      alertAt: null,
    });
  });

  it('falls back to an immediate notification when every day is closed', () => {
    const now = new Date('2026-12-14T21:00:00.000Z');
    const config = {
      ...handoffConfig(),
      openingHours: Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        opens_at: null,
        closes_at: null,
        closed: true,
      })),
    } as unknown as AgentConfig;

    expect(handoffNotificationTimes(now, config, false)).toEqual({
      notifyAt: now,
      alertAt: null,
    });
  });
});

describe('qualification stage marking', () => {
  it('marks a complete qualification when there is no handoff', async () => {
    const client = { query: vi.fn() } as unknown as PoolClient;

    await markQualifiedContact(client, 'conversation-1', {
      handoff: null,
      qualificationComplete: true,
    });

    expect(client.query).toHaveBeenCalledWith(
      'select public.ai_mark_qualified($1)',
      ['conversation-1'],
    );
  });

  it('does not mark a contact when the turn includes a handoff', async () => {
    const client = { query: vi.fn() } as unknown as PoolClient;
    const handoff: TurnResult['handoff'] = {
      reason: 'qualified',
      qualificationComplete: true,
      question: null,
      source: 'forced_qualified',
    };

    await markQualifiedContact(client, 'conversation-1', {
      handoff,
      qualificationComplete: true,
    });

    expect(client.query).not.toHaveBeenCalled();
  });
});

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
    expect(staleCheck?.[0]).toContain('newer.deleted_at is null');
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

  it('logs and completes deleted-trigger jobs without retrying unanswered work', async () => {
    const clientQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ locked: true }] })
      .mockResolvedValueOnce({ rows: [{ pg_advisory_unlock: true }] });
    const client = {
      query: clientQuery,
      release: vi.fn(),
    } as unknown as PoolClient;
    const poolQuery = vi.fn(async (text: string) => {
      if (text.includes('as already_sent')) {
        return { rows: [{ already_sent: false }] };
      }
      if (text.includes('as has_newer')) {
        return {
          rows: [
            {
              trigger_deleted: true,
              has_newer: false,
              has_unanswered_inbound: false,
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
    const jobContext = context({ pool });

    await expect(handler(job, jobContext)).resolves.toBeUndefined();

    expect(jobContext.logger.debug).toHaveBeenCalledWith(
      { conversationId: 'conversation-1', messageId: 'message-1' },
      'Skipping AI reply job for deleted trigger message',
    );
    expect(
      poolQuery.mock.calls.some(([query]) => query.includes('enqueue_job')),
    ).toBe(false);
    expect(provider.chat).not.toHaveBeenCalled();
    expect(clientQuery.mock.calls.map(([query]) => query)).toEqual([
      expect.stringContaining('pg_try_advisory_lock'),
      expect.stringContaining('pg_advisory_unlock'),
    ]);
  });

  it('marks the turn superseded when a newer inbound arrives before insertion', async () => {
    const { poolQuery, transactionClientQuery } =
      await runReplyWithNewerInbound(true);
    const transactionQueries = transactionClientQuery.mock.calls.map(
      ([query]) => query,
    );
    const turnInsert = poolQuery.mock.calls.find(([query]) =>
      query.includes('insert into public.ai_turns'),
    );
    const turnId = turnInsert?.[1]?.[0];
    const errorUpdate = poolQuery.mock.calls.find(([query]) =>
      query.includes('update public.ai_turns set error'),
    );
    const transactionStaleCheck = transactionQueries.find((query) =>
      query.includes('as has_newer'),
    );

    expect(transactionQueries).toContain('rollback');
    expect(transactionStaleCheck).toContain('newer.seq > target.seq');
    expect(transactionStaleCheck).toContain("newer.direction = 'in'");
    expect(transactionStaleCheck).toContain('not newer.imported');
    expect(transactionStaleCheck).toContain(
      'newer.type = any($3::public.message_type[])',
    );
    expect(
      transactionQueries.findIndex((query) =>
        query.includes('for update of settings, conversation, contact'),
      ),
    ).toBeLessThan(
      transactionQueries.findIndex((query) => query.includes('as has_newer')),
    );
    expect(
      transactionClientQuery.mock.calls.some(([query]) =>
        query.includes('insert into public.messages'),
      ),
    ).toBe(false);
    expect(errorUpdate?.[1]).toEqual([turnId, 'superseded']);
  });

  it('inserts the reply when no newer inbound arrives before insertion', async () => {
    const { poolQuery, transactionClientQuery } =
      await runReplyWithNewerInbound(false);

    expect(
      transactionClientQuery.mock.calls.some(([query]) =>
        query.includes('insert into public.messages'),
      ),
    ).toBe(true);
    expect(transactionClientQuery.mock.calls.map(([query]) => query)).toContain(
      'commit',
    );
    expect(
      poolQuery.mock.calls.some(([query]) =>
        query.includes('update public.ai_turns set error'),
      ),
    ).toBe(false);
  });

  it('does not delay a reply for revoked pending media', async () => {
    const { poolQuery, transactionClientQuery } =
      await runReplyWithNewerInbound(false, true);
    const pendingCheck = poolQuery.mock.calls.find(([query]) =>
      query.includes('as pending'),
    );

    expect(pendingCheck?.[0]).toContain('inbound.deleted_at is null');
    expect(
      poolQuery.mock.calls.some(([query]) => query.includes('enqueue_job')),
    ).toBe(false);
    expect(
      transactionClientQuery.mock.calls.some(([query]) =>
        query.includes('insert into public.messages'),
      ),
    ).toBe(true);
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
