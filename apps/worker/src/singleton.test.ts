import { EventEmitter } from 'node:events';
import type { Logger } from 'pino';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { createFatalConnectionHandler } from './fatal-shutdown.js';
import { WorkerSingleton } from './singleton.js';

describe('WorkerSingleton', () => {
  it('shuts down and exits when the lock client is destroyed', async () => {
    const client = Object.assign(new EventEmitter(), {
      query: vi.fn(async (query: string) => {
        if (query.includes('pg_try_advisory_lock')) {
          return { rows: [{ acquired: true }] };
        }
        if (query.includes('requeue_stale_jobs')) {
          return { rows: [{ requeued: 0 }] };
        }
        if (query.includes('pg_advisory_unlock')) {
          throw new Error('connection was destroyed');
        }
        return { rows: [] };
      }),
      release: vi.fn(),
    });
    const pool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pool;
    const logger = {
      fatal: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    } as unknown as Logger;
    const exit = vi.fn();
    const singletonRef: { current?: WorkerSingleton } = {};
    const shutdown = vi.fn(async () => {
      await singletonRef.current?.stop();
    });
    const onFatal = createFatalConnectionHandler({
      logger,
      shutdown,
      exit,
    });
    const singleton = new WorkerSingleton({
      pool,
      workerId: 'lock-destroy-test',
      logger,
      onAcquired: async () => undefined,
      onFatal,
    });
    singletonRef.current = singleton;

    await singleton.start();
    expect(singleton.hasLock).toBe(true);
    client.emit('error', new Error('connection was destroyed'));

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));

    expect(shutdown).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledOnce();
    expect(client.release).toHaveBeenCalledOnce();
    expect(logger.fatal).toHaveBeenCalledWith(
      {
        component: 'singleton lock',
        err: expect.any(Error),
      },
      'Critical worker database connection lost',
    );
    expect(logger.warn).toHaveBeenCalledWith(
      {
        err: expect.any(Error),
        workerId: 'lock-destroy-test',
      },
      'Unable to release worker singleton lock cleanly',
    );
  });

  it('exits after the fatal shutdown timeout when teardown hangs', async () => {
    vi.useFakeTimers();
    const logger = {
      fatal: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    } as unknown as Logger;
    const exit = vi.fn();
    const onFatal = createFatalConnectionHandler({
      logger,
      shutdown: () => new Promise<void>(() => undefined),
      exit,
    });

    void onFatal('hung teardown');
    await vi.advanceTimersByTimeAsync(10_000);

    expect(exit).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledWith(1);
    expect(logger.error).toHaveBeenCalledWith(
      { component: 'hung teardown', timeoutMs: 10_000 },
      'Fatal worker shutdown timed out',
    );
    vi.useRealTimers();
  });

  it('uses lock-loss abort only for the singleton lock connection', async () => {
    const logger = {
      fatal: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    } as unknown as Logger;
    const shutdown = vi.fn().mockResolvedValue(undefined);
    const lockLoss = vi.fn().mockResolvedValue(undefined);
    const exit = vi.fn();
    const onFatal = createFatalConnectionHandler({
      logger,
      shutdown,
      lockLoss,
      exit,
    });

    await onFatal('singleton lock');

    expect(lockLoss).toHaveBeenCalledOnce();
    expect(shutdown).not.toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('uses graceful shutdown when a LISTEN connection is lost', async () => {
    const logger = {
      fatal: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    } as unknown as Logger;
    const shutdown = vi.fn().mockResolvedValue(undefined);
    const lockLoss = vi.fn().mockResolvedValue(undefined);
    const exit = vi.fn();
    const onFatal = createFatalConnectionHandler({
      logger,
      shutdown,
      lockLoss,
      exit,
    });

    await onFatal('jobs LISTEN connection');

    expect(shutdown).toHaveBeenCalledOnce();
    expect(lockLoss).not.toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(1);
  });
});
