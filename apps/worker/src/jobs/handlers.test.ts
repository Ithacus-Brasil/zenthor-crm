import type { Logger } from 'pino';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { handlers } from './handlers.js';

describe('job handlers', () => {
  it('registers the AI follow-up draft job', () => {
    expect(handlers['ai.follow_up_draft']).toBeTypeOf('function');
  });

  it('registers outbound message action jobs', () => {
    expect(handlers['message.edit']).toBeTypeOf('function');
    expect(handlers['message.revoke']).toBeTypeOf('function');
    expect(handlers['message.react']).toBeTypeOf('function');
  });

  it('processes back-in-stock jobs without logging contact details', async () => {
    const logger = { info: vi.fn() };
    const query = vi.fn().mockResolvedValue({
      rows: [{ counts: { tasks_created: 2, notifications_created: 1 } }],
    });
    const variantId = '11111111-1111-4111-8111-111111111111';

    await handlers['inventory.back_in_stock']!(
      {
        id: '22222222-2222-4222-8222-222222222222',
        type: 'inventory.back_in_stock',
        payload: { variant_id: variantId, contact: 'private' },
        attempts: 0,
        max_attempts: 1,
      },
      {
        logger: logger as unknown as Logger,
        pool: { query } as unknown as Pool,
        provider: null,
        config: null,
      },
    );

    expect(query).toHaveBeenCalledWith(
      'select public.process_back_in_stock($1, $2) as counts',
      [variantId, '22222222-2222-4222-8222-222222222222'],
    );
    expect(logger.info).toHaveBeenCalledWith(
      { counts: { tasks_created: 2, notifications_created: 1 } },
      'inventory.back_in_stock handled',
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('private');
  });

  it('rejects an invalid back-in-stock variant id', async () => {
    await expect(
      handlers['inventory.back_in_stock']!(
        {
          id: 'job-1',
          type: 'inventory.back_in_stock',
          payload: { variant_id: 'not-a-uuid' },
          attempts: 0,
          max_attempts: 1,
        },
        {
          logger: { info: vi.fn() } as unknown as Logger,
          pool: { query: vi.fn() } as unknown as Pool,
          provider: null,
          config: null,
        },
      ),
    ).rejects.toThrow('Invalid inventory.back_in_stock payload.');
  });

  it('does not log the system ping payload', async () => {
    const logger = { info: vi.fn() };

    await handlers['system.ping']!(
      {
        id: 'job-1',
        type: 'system.ping',
        payload: {
          body: 'Private message body',
          phoneE164: '+5511991234567',
        },
        attempts: 0,
        max_attempts: 1,
      },
      {
        logger: logger as unknown as Logger,
        pool: {} as Pool,
        provider: null,
        config: null,
      },
    );

    expect(logger.info).toHaveBeenCalledWith(
      { jobId: 'job-1' },
      'system.ping handled',
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(
      'Private message body',
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(
      '+5511991234567',
    );
  });
});
