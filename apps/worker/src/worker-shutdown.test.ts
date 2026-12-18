import type { Logger } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { createFatalConnectionHandler } from './fatal-shutdown.js';
import { createWorkerShutdown } from './worker-shutdown.js';

describe('createWorkerShutdown', () => {
  it('stops jobs before the channel service and releases the lock last', async () => {
    const order: string[] = [];
    const logger = {
      error: vi.fn(),
      fatal: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    } as unknown as Logger;
    const shutdown = createWorkerShutdown({
      channelService: {
        stop: vi.fn(
          async (options: { deferStatusWrite?: boolean } | undefined) => {
            expect(options).toEqual({ deferStatusWrite: true });
            order.push('channel');
          },
        ),
        persistStoppedStatus: vi.fn(async () => {
          order.push('channel-status');
        }),
      },
      automationScheduler: {
        stop: vi.fn(async () => {
          order.push('automation-scheduler');
        }),
      },
      runner: {
        stop: vi.fn(async () => {
          order.push('runner');
        }),
      },
      singleton: () => ({
        stop: async () => {
          order.push('lock');
        },
      }),
      health: {
        stop: vi.fn(async () => {
          order.push('health');
        }),
      },
      heartbeat: {
        stop: vi.fn(async () => {
          order.push('heartbeat');
        }),
      },
      pool: {
        end: vi.fn(async () => {
          order.push('pool');
        }),
      } as never,
      logger,
    });
    const exit = vi.fn();
    const onFatal = createFatalConnectionHandler({
      logger,
      shutdown: () => shutdown('jobs LISTEN connection'),
      lockLoss: async () => {
        order.push('lock-loss');
      },
      exit,
    });

    await onFatal('jobs LISTEN connection');

    expect(order).toEqual([
      'automation-scheduler',
      'runner',
      'channel',
      'channel-status',
      'lock',
      'health',
      'heartbeat',
      'pool',
    ]);
    expect(exit).toHaveBeenCalledWith(1);
  });
});
