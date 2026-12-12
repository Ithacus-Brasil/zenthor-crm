import type { Pool, PoolClient } from 'pg';
import type { Logger } from 'pino';
import type { FatalConnectionHandler } from './fatal-shutdown.js';

export type WorkerSingletonOptions = {
  pool: Pool;
  workerId: string;
  logger: Logger;
  retryIntervalMs?: number;
  onAcquired: () => Promise<void>;
  onFatal: FatalConnectionHandler;
};

export class WorkerSingleton {
  private lockClient: PoolClient | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private acquiring = false;
  private stopped = false;
  private lockErrorHandler: ((error: Error) => void) | null = null;
  private lockEndHandler: (() => void) | null = null;
  private fatalPromise: Promise<void> | null = null;

  constructor(private readonly options: WorkerSingletonOptions) {}

  get hasLock(): boolean {
    return this.lockClient !== null;
  }

  async start(): Promise<void> {
    if (this.stopped) return;
    await this.tryAcquire();
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;

    const client = this.lockClient;
    if (!client) return;

    this.detachLockClient(client);
    try {
      await client.query(
        "select pg_advisory_unlock(hashtext('zenthor-worker'))",
      );
    } catch (error) {
      this.options.logger.warn(
        { err: error, workerId: this.options.workerId },
        'Unable to release worker singleton lock cleanly',
      );
    } finally {
      client.release();
    }
  }

  abort(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;

    const client = this.lockClient;
    if (!client) return;
    this.detachLockClient(client);
    try {
      client.release(new Error('Worker abort after fatal connection loss'));
    } catch (error) {
      this.options.logger.warn(
        { err: error, workerId: this.options.workerId },
        'Unable to release worker lock connection during fatal abort',
      );
    }
  }

  private async tryAcquire(): Promise<void> {
    if (this.stopped || this.lockClient || this.acquiring) return;
    this.acquiring = true;

    let client: PoolClient | null = null;
    try {
      client = await this.options.pool.connect();
      if (this.stopped) {
        client.release();
        return;
      }

      const { rows } = await client.query<{ acquired: boolean }>(
        "select pg_try_advisory_lock(hashtext('zenthor-worker')) as acquired",
      );
      if (this.stopped) {
        if (rows[0]?.acquired) {
          await client.query(
            "select pg_advisory_unlock(hashtext('zenthor-worker'))",
          );
        }
        client.release();
        return;
      }

      if (!rows[0]?.acquired) {
        client.release();
        this.options.logger.info(
          { workerId: this.options.workerId },
          'standby',
        );
        this.scheduleRetry();
        return;
      }

      this.lockClient = client;
      this.attachLockClient(client);
      const { rows: staleRows } = await client.query<{ requeued: number }>(
        'select public.requeue_stale_jobs(pg_catalog.now()) as requeued',
      );
      this.options.logger.info(
        {
          workerId: this.options.workerId,
          requeuedJobs: staleRows[0]?.requeued ?? 0,
        },
        'Worker singleton lock acquired',
      );
      await this.options.onAcquired();
    } catch (error) {
      if (client && this.lockClient === client) {
        await this.reportFatal(
          'singleton lock startup',
          error instanceof Error ? error : new Error(String(error)),
        );
        return;
      }

      if (client) {
        try {
          client.release(
            error instanceof Error ? error : new Error(String(error)),
          );
        } catch {
          this.options.logger.warn(
            { workerId: this.options.workerId },
            'Unable to release an unsuccessful lock connection',
          );
        }
      }
      this.options.logger.warn(
        { err: error, workerId: this.options.workerId },
        'Unable to acquire worker singleton lock; retrying',
      );
      this.scheduleRetry();
    } finally {
      this.acquiring = false;
    }
  }

  private attachLockClient(client: PoolClient): void {
    const errorHandler = (error: Error) => {
      if (this.lockClient !== client) return;
      void this.reportFatal('singleton lock', error);
    };
    const endHandler = () => {
      if (this.lockClient !== client) return;
      void this.reportFatal('singleton lock');
    };

    this.lockErrorHandler = errorHandler;
    this.lockEndHandler = endHandler;
    client.on('error', errorHandler);
    client.on('end', endHandler);
  }

  private reportFatal(component: string, error?: Error): Promise<void> {
    if (this.fatalPromise) return this.fatalPromise;
    this.fatalPromise = this.options
      .onFatal(component, error)
      .catch((fatalError: unknown) => {
        this.options.logger.error(
          { err: fatalError, workerId: this.options.workerId },
          'Unable to run fatal worker shutdown',
        );
      });
    return this.fatalPromise;
  }

  private detachLockClient(client: PoolClient): void {
    if (this.lockErrorHandler) {
      client.removeListener('error', this.lockErrorHandler);
    }
    if (this.lockEndHandler) {
      client.removeListener('end', this.lockEndHandler);
    }
    this.lockClient = null;
    this.lockErrorHandler = null;
    this.lockEndHandler = null;
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.tryAcquire();
    }, this.options.retryIntervalMs ?? 10_000);
    this.retryTimer.unref();
  }
}
