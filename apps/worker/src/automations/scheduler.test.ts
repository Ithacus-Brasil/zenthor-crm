import type { Pool, PoolClient } from 'pg';
import type { Logger } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { AutomationScheduler } from './scheduler.js';

function createPool() {
  const queries: { query: string; values?: unknown[] }[] = [];
  const client = {
    query: vi.fn(async (query: string, values?: unknown[]) => {
      queries.push({ query, values });
      if (query.includes('from public.scheduled_messages as scheduled')) {
        return { rows: [] };
      }
      if (query === 'select public.process_follow_ups($1) as counts') {
        return { rows: [{ counts: { follow_ups_created: 1 } }] };
      }
      if (query === 'select public.process_handoff_alerts($1) as processed') {
        return { rows: [{ processed: 1 }] };
      }
      if (query === 'select public.process_recovery($1) as counts') {
        return { rows: [{ counts: { recovery_created: 2 } }] };
      }
      return { rows: [] };
    }),
    release: vi.fn(),
  };
  const pool = {
    connect: vi.fn().mockResolvedValue(client),
  };
  return {
    queries,
    pool: pool as unknown as Pool,
    client: client as unknown as PoolClient,
  };
}

describe('AutomationScheduler recovery processing', () => {
  it('runs recovery after follow-ups in a separate transaction', async () => {
    const { client, pool, queries } = createPool();
    const logger = {
      debug: vi.fn(),
      info: vi.fn(),
      error: vi.fn(),
    };
    const now = new Date('2026-12-12T15:00:00.000Z');
    const scheduler = new AutomationScheduler({
      pool,
      logger: logger as unknown as Logger,
      channelStatus: () => 'connected',
      tickMs: 30_000,
      batchSize: 10,
      now: () => now,
    });

    await scheduler.runOnce();

    const scheduledClaim = queries.find(({ query }) =>
      query.includes('from public.scheduled_messages as scheduled'),
    );
    expect(scheduledClaim?.query).toContain('contact.is_demo = false');
    expect(scheduledClaim?.query).toContain(
      "scheduled.code = 'M5'::public.automation_code",
    );
    expect(scheduledClaim?.query).not.toContain("'M6'::public.automation_code");

    const followUpIndex = queries.findIndex(({ query }) =>
      query.startsWith('select public.process_follow_ups'),
    );
    const handoffAlertIndex = queries.findIndex(({ query }) =>
      query.startsWith('select public.process_handoff_alerts'),
    );
    const recoveryIndex = queries.findIndex(({ query }) =>
      query.startsWith('select public.process_recovery'),
    );
    expect(followUpIndex).toBeGreaterThanOrEqual(0);
    expect(handoffAlertIndex).toBeGreaterThan(followUpIndex);
    expect(recoveryIndex).toBeGreaterThan(handoffAlertIndex);
    expect(queries[handoffAlertIndex]).toEqual({
      query: 'select public.process_handoff_alerts($1) as processed',
      values: [now],
    });
    expect(queries[recoveryIndex]).toEqual({
      query: 'select public.process_recovery($1) as counts',
      values: [now],
    });
    expect(
      queries
        .slice(followUpIndex - 1, followUpIndex + 2)
        .map(({ query }) => query),
    ).toEqual([
      'begin',
      'select public.process_follow_ups($1) as counts',
      'commit',
    ]);
    expect(
      queries
        .slice(handoffAlertIndex - 1, handoffAlertIndex + 2)
        .map(({ query }) => query),
    ).toEqual([
      'begin',
      'select public.process_handoff_alerts($1) as processed',
      'commit',
    ]);
    expect(
      queries
        .slice(recoveryIndex - 1, recoveryIndex + 2)
        .map(({ query }) => query),
    ).toEqual([
      'begin',
      'select public.process_recovery($1) as counts',
      'commit',
    ]);
    expect(logger.info).toHaveBeenCalledWith(
      {
        component: 'automation_scheduler',
        recoveryCounts: { recovery_created: 2 },
      },
      'Recovery work created',
    );
    expect(client.release).toHaveBeenCalledTimes(4);
  });
});

describe('AutomationScheduler disqualified-stage guard', () => {
  it('skips due M5 messages before queueing them', async () => {
    const now = new Date('2026-12-22T15:00:00.000Z');
    const scheduledId = '00000000-0000-4000-8000-000000009301';
    const contactId = '00000000-0000-4000-8000-000000009302';
    const queries: { query: string; values?: unknown[] }[] = [];
    let claimed = false;
    const client = {
      query: vi.fn(async (query: string, values?: unknown[]) => {
        queries.push({ query, values });
        if (query.includes('select scheduled.id, scheduled.contact_id')) {
          if (claimed) return { rows: [] };
          claimed = true;
          return { rows: [{ id: scheduledId, contact_id: contactId }] };
        }
        if (query.includes('from public.contacts as contact')) {
          return {
            rows: [
              {
                id: contactId,
                name: null,
                model_interest_id: null,
                opt_out: false,
                automations_paused: false,
                last_inbound_at: null,
                is_demo: false,
                stage_system_kind: 'disqualified',
              },
            ],
          };
        }
        if (query === 'select public.process_follow_ups($1) as counts') {
          return { rows: [{ counts: {} }] };
        }
        if (query === 'select public.process_handoff_alerts($1) as processed') {
          return { rows: [{ processed: 0 }] };
        }
        if (query === 'select public.process_recovery($1) as counts') {
          return { rows: [{ counts: {} }] };
        }
        return { rows: [] };
      }),
      release: vi.fn(),
    };
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    };
    const scheduler = new AutomationScheduler({
      pool: pool as unknown as Pool,
      logger: {
        debug: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
      } as unknown as Logger,
      channelStatus: () => 'connected',
      tickMs: 30_000,
      batchSize: 10,
      now: () => now,
    });

    await scheduler.runOnce();

    expect(
      queries.some(
        ({ query, values }) =>
          query.includes('update public.scheduled_messages') &&
          values?.[0] === scheduledId &&
          values?.[1] === 'disqualified_stage',
      ),
    ).toBe(true);
    expect(
      queries.some(({ query }) =>
        query.includes('insert into public.messages'),
      ),
    ).toBe(false);
  });
});
