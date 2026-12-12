import type { Pool, PoolClient } from 'pg';
import type { Logger } from 'pino';
import type { WorkerConfig } from '../config.js';
import type { ChannelProvider } from '../channel/types.js';
import type { FatalConnectionHandler } from '../fatal-shutdown.js';
import { captureFinalJobFailure } from '../sentry.js';
import { computeBackoff } from './backoff.js';

export type Job = {
  id: string;
  type: string;
  payload: unknown;
  attempts: number;
  max_attempts: number;
};

export type JobContext = {
  logger: Logger;
  pool: Pool;
  provider: ChannelProvider | null;
  config: WorkerConfig | null;
};

export type JobHandlerContext = JobContext;

export type JobHandler = (job: Job, context: JobContext) => Promise<void>;

export type JobRunnerOptions = {
  pool: Pool;
  workerId: string;
  handlers: Record<string, JobHandler>;
  batchSize: number;
  pollIntervalMs: number;
  logger: Logger;
  provider?: () => ChannelProvider | null;
  config?: WorkerConfig;
  onFatal: FatalConnectionHandler;
};

type NotificationMessage = {
  channel?: string;
};

export class JobRunner {
  private readonly jobTypes: string[];
  private listenerClient: PoolClient | null = null;
  private listenerNotificationHandler:
    ((message: NotificationMessage) => void) | null = null;
  private listenerErrorHandler: ((error: Error) => void) | null = null;
  private listenerEndHandler: (() => void) | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private listenerRetryTimer: NodeJS.Timeout | null = null;
  private drainPromise: Promise<void> | null = null;
  private wakePending = false;
  private started = false;
  private stopping = false;

  constructor(private readonly options: JobRunnerOptions) {
    this.jobTypes = Object.keys(options.handlers);
  }

  async start(): Promise<void> {
    if (this.started || this.stopping) return;
    this.started = true;

    await this.connectListener();

    if (this.stopping) return;
    this.pollTimer = setInterval(
      () => this.wake(),
      this.options.pollIntervalMs,
    );
    this.pollTimer.unref();
    this.wake();
  }

  async stop(): Promise<void> {
    if (this.stopping) {
      await this.drainPromise;
      return;
    }

    this.stopping = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.listenerRetryTimer) clearTimeout(this.listenerRetryTimer);
    this.pollTimer = null;
    this.listenerRetryTimer = null;

    const client = this.listenerClient;
    if (client) {
      this.detachListener(client);
      try {
        await client.query('UNLISTEN jobs');
      } catch (error) {
        this.options.logger.warn(
          { err: error },
          'Unable to stop listening for jobs',
        );
      }
      client.release();
    }

    await this.drainPromise;
  }

  abort(): void {
    this.stopping = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.listenerRetryTimer) clearTimeout(this.listenerRetryTimer);
    this.pollTimer = null;
    this.listenerRetryTimer = null;

    const client = this.listenerClient;
    if (!client) return;
    this.detachListener(client);
    try {
      client.release(new Error('Worker abort after fatal connection loss'));
    } catch (error) {
      this.options.logger.warn(
        { err: error },
        'Unable to release job listener during fatal abort',
      );
    }
  }

  private async connectListener(): Promise<void> {
    if (this.stopping || this.listenerClient) return;

    let client: PoolClient | null = null;
    try {
      client = await this.options.pool.connect();
      if (this.stopping) {
        client.release();
        return;
      }

      const listeningClient = client;
      const notificationHandler = (message: NotificationMessage) => {
        if (message.channel === 'jobs') this.wake();
      };
      const errorHandler = (error: Error) => {
        if (this.listenerClient !== listeningClient) return;
        this.failListener(listeningClient, error);
      };
      const endHandler = () => {
        if (this.listenerClient !== listeningClient) return;
        this.failListener(
          listeningClient,
          new Error('Job notification connection ended'),
        );
      };

      this.listenerClient = listeningClient;
      this.listenerNotificationHandler = notificationHandler;
      this.listenerErrorHandler = errorHandler;
      this.listenerEndHandler = endHandler;
      listeningClient.on('notification', notificationHandler);
      listeningClient.on('error', errorHandler);
      listeningClient.on('end', endHandler);
      await client.query('LISTEN jobs');
      if (this.stopping && this.listenerClient === client) {
        this.detachListener(client);
        client.release();
      }
    } catch (error) {
      if (client && this.listenerClient === client) {
        this.failListener(
          client,
          error instanceof Error ? error : new Error(String(error)),
        );
        return;
      }
      if (this.stopping || client) return;
      this.options.logger.warn(
        { err: error },
        'Unable to listen for jobs; polling continues',
      );
      this.scheduleListenerRetry();
    }
  }

  private detachListener(client: PoolClient): void {
    if (this.listenerClient !== client) return;
    if (this.listenerNotificationHandler) {
      client.removeListener('notification', this.listenerNotificationHandler);
    }
    if (this.listenerErrorHandler) {
      client.removeListener('error', this.listenerErrorHandler);
    }
    if (this.listenerEndHandler) {
      client.removeListener('end', this.listenerEndHandler);
    }
    this.listenerClient = null;
    this.listenerNotificationHandler = null;
    this.listenerErrorHandler = null;
    this.listenerEndHandler = null;
  }

  private failListener(client: PoolClient, error: Error): void {
    if (this.listenerClient !== client) return;
    this.detachListener(client);
    try {
      client.release(error);
    } catch (releaseError) {
      this.options.logger.warn(
        { err: releaseError },
        'Unable to release the failed job listener connection',
      );
    }
    void this.options
      .onFatal('jobs LISTEN connection', error)
      .catch((fatalError: unknown) => {
        this.options.logger.error(
          { err: fatalError },
          'Unable to run fatal worker shutdown',
        );
      });
  }

  private scheduleListenerRetry(): void {
    if (this.stopping || this.listenerRetryTimer) return;
    this.listenerRetryTimer = setTimeout(() => {
      this.listenerRetryTimer = null;
      void this.connectListener();
    }, this.options.pollIntervalMs);
    this.listenerRetryTimer.unref();
  }

  private wake(): void {
    if (this.stopping) return;
    if (this.drainPromise) {
      this.wakePending = true;
      return;
    }

    this.drainPromise = this.drain()
      .catch((error: unknown) => {
        this.options.logger.error({ err: error }, 'Job polling failed');
      })
      .finally(() => {
        this.drainPromise = null;
        if (this.wakePending && !this.stopping) {
          this.wakePending = false;
          this.wake();
        }
      });
  }

  private async drain(): Promise<void> {
    while (!this.stopping && this.jobTypes.length > 0) {
      await this.options.pool.query('select public.requeue_worker_jobs($1)', [
        this.options.workerId,
      ]);
      if (this.stopping) return;

      const { rows } = await this.options.pool.query<Job>(
        'select * from public.claim_jobs($1, $2::text[], $3)',
        [this.options.workerId, this.jobTypes, this.options.batchSize],
      );
      if (rows.length === 0) return;

      for (const [index, job] of rows.entries()) {
        if (this.stopping) {
          await this.releaseUnstartedJobs(rows.slice(index));
          return;
        }
        await this.processJob(job);
      }
    }
  }

  private async releaseUnstartedJobs(jobs: Job[]): Promise<void> {
    for (const job of jobs) {
      try {
        await this.options.pool.query('select public.release_job($1)', [
          job.id,
        ]);
      } catch (error) {
        this.options.logger.error(
          { err: error, jobId: job.id, type: job.type },
          'Unable to release unstarted job',
        );
      }
    }
  }

  private async processJob(job: Job): Promise<void> {
    try {
      const handler = this.options.handlers[job.type];
      if (!handler) throw new Error(`No handler registered for ${job.type}`);

      await handler(job, {
        logger: this.options.logger,
        pool: this.options.pool,
        provider: this.options.provider?.() ?? null,
        config: this.options.config ?? null,
      });
      await this.options.pool.query('select public.complete_job($1)', [job.id]);
      this.options.logger.info(
        { jobId: job.id, type: job.type },
        'Job completed',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const retryDelayMs = computeBackoff(job.attempts);

      try {
        await this.options.pool.query(
          'select public.fail_job($1, $2, $3::interval)',
          [job.id, message, `${retryDelayMs} milliseconds`],
        );
        if (job.attempts >= job.max_attempts) {
          captureFinalJobFailure(
            error instanceof Error ? error : new Error(message),
            job.type,
          );
        }
        this.options.logger.error(
          {
            err: error,
            jobId: job.id,
            type: job.type,
            retryDelayMs,
          },
          'Job handler failed',
        );
      } catch (failureError) {
        this.options.logger.error(
          { err: failureError, jobId: job.id, type: job.type },
          'Unable to record job failure',
        );
      }
    }
  }
}
