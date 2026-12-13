import { Pool } from 'pg';
import pino from 'pino';
import { AutomationScheduler } from './automations/scheduler.js';
import { ChannelService } from './channel/service.js';
import { parseConfig } from './config.js';
import { WorkerHeartbeat } from './heartbeat.js';
import { WorkerHealthServer } from './health.js';
import { handlers } from './jobs/handlers.js';
import { JobRunner } from './jobs/runner.js';
import {
  createFatalConnectionHandler,
  type FatalConnectionHandler,
} from './fatal-shutdown.js';
import { WorkerSingleton } from './singleton.js';
import { initWorkerSentry } from './sentry.js';
import { createWorkerShutdown } from './worker-shutdown.js';

async function main(): Promise<void> {
  const config = parseConfig();
  initWorkerSentry();
  const logger = pino({ level: config.LOG_LEVEL });
  let fatalHandler: FatalConnectionHandler = async () => undefined;
  const onFatal: FatalConnectionHandler = (component, error) =>
    fatalHandler(component, error);
  const pool = new Pool({
    connectionString: config.DATABASE_URL,
    connectionTimeoutMillis: 5_000,
  });
  const channelService = new ChannelService({
    pool,
    providerType: config.CHANNEL_PROVIDER,
    channelId: config.CHANNEL_ID,
    waVersion: config.WA_VERSION,
    waSyncFullHistory: config.WA_SYNC_FULL_HISTORY,
    supabaseUrl: config.SUPABASE_URL,
    serviceRoleKey: config.SUPABASE_SERVICE_ROLE_KEY,
    aiDebounceMs: config.AI_DEBOUNCE_MS,
    fakeConnectDelayMs: config.FAKE_CONNECT_DELAY_MS,
    pollIntervalMs: 5000,
    logger,
    onFatal,
  });
  const runner = new JobRunner({
    pool,
    workerId: config.WORKER_ID,
    handlers,
    batchSize: 10,
    pollIntervalMs: config.POLL_INTERVAL_MS,
    logger,
    provider: () => channelService.getProvider(),
    config,
    onFatal,
  });
  const automationScheduler = new AutomationScheduler({
    pool,
    logger,
    channelStatus: () => channelService.getStatus(),
    tickMs: config.AUTOMATION_TICK_MS,
    batchSize: 10,
  });
  let singleton: WorkerSingleton | null = null;
  const heartbeat = new WorkerHeartbeat({
    pool,
    workerId: config.WORKER_ID,
    appEnv: config.APP_ENV,
    intervalMs: config.HEARTBEAT_INTERVAL_MS,
    logger,
    hasLock: () => singleton?.hasLock ?? false,
    channelStatus: () => channelService.getStatus(),
  });
  const health = new WorkerHealthServer({
    pool,
    workerId: config.WORKER_ID,
    port: config.HEALTH_PORT,
    heartbeatIntervalMs: config.HEARTBEAT_INTERVAL_MS,
    appEnv: config.APP_ENV,
    providerType: config.CHANNEL_PROVIDER,
    onDevInbound: (message, mediaBuffer) =>
      channelService.simulateInbound(message, mediaBuffer),
    onDevInboundEdit: (edit) => channelService.simulateInboundEdit(edit),
    onDevHistory: (batch) => channelService.simulateHistory(batch),
    onDevProviderEdits: () => channelService.getDevProviderEdits(),
    state: () => ({
      hasLock: singleton?.hasLock ?? false,
      lastBeatAt: heartbeat.lastBeatAt,
      channelStatus: channelService.getStatus(),
    }),
  });

  let shutdownPromise: Promise<void> | null = null;
  let lockLossPromise: Promise<void> | null = null;
  const gracefulShutdown = createWorkerShutdown({
    channelService,
    automationScheduler,
    runner,
    singleton: () => singleton,
    health,
    heartbeat,
    pool,
    logger,
  });

  singleton = new WorkerSingleton({
    pool,
    workerId: config.WORKER_ID,
    logger,
    retryIntervalMs: 10_000,
    onFatal,
    onAcquired: async () => {
      await channelService.start();
      if (shutdownPromise) {
        await channelService.stop();
        return;
      }

      await runner.start();
      if (shutdownPromise) {
        await runner.stop();
        await channelService.stop();
        return;
      }

      automationScheduler.start();
      if (shutdownPromise) {
        await automationScheduler.stop();
        await runner.stop();
        await channelService.stop();
        return;
      }

      await heartbeat.beatNow();
      if (shutdownPromise) await heartbeat.stop();
    },
  });

  const shutdown = (signal: string): Promise<void> => {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = gracefulShutdown(signal);

    return shutdownPromise;
  };

  const abortAfterLockLoss = (): Promise<void> => {
    if (lockLossPromise) return lockLossPromise;
    lockLossPromise = (async () => {
      logger.info('Fatal worker lock-loss abort started');
      const actions: [string, () => Promise<void> | void][] = [
        ['automation scheduler', () => automationScheduler.abort()],
        [
          'channel service',
          () =>
            channelService.abort({ flushInbound: true, flushTimeoutMs: 5000 }),
        ],
        ['job runner', () => runner.abort()],
        ['singleton lock', () => singleton?.abort()],
        ['health server', () => health.stop()],
        ['heartbeat', () => heartbeat.abort()],
      ];

      await Promise.all(
        actions.map(async ([name, action]) => {
          try {
            await action();
          } catch (error) {
            logger.warn(
              { err: error, component: name },
              'Fatal worker lock-loss abort step failed',
            );
          }
        }),
      );
    })();
    shutdownPromise ??= lockLossPromise;
    return lockLossPromise;
  };

  fatalHandler = createFatalConnectionHandler({
    logger,
    shutdown: () => shutdown('fatal LISTEN connection loss'),
    lockLoss: abortAfterLockLoss,
    exit: (code) => process.exit(code),
  });

  process.once('SIGTERM', () => {
    void shutdown('SIGTERM').then(() => {
      process.exitCode = 0;
    });
  });
  process.once('SIGINT', () => {
    void shutdown('SIGINT').then(() => {
      process.exitCode = 0;
    });
  });

  try {
    await pool.query('select 1');
    await heartbeat.start();
    if (shutdownPromise) {
      await heartbeat.stop();
      return;
    }

    await health.start();
    if (shutdownPromise) {
      await health.stop();
      return;
    }

    await singleton.start();
    if (shutdownPromise) {
      await singleton.stop();
      return;
    }

    logger.info({ workerId: config.WORKER_ID }, 'Worker started');
  } catch (error) {
    logger.fatal({ err: error }, 'Worker startup failed');
    await shutdown('startup failure');
    process.exitCode = 1;
  }
}

void main().catch((error: unknown) => {
  const logger = pino({ level: 'error' });
  logger.fatal(
    { errorName: error instanceof Error ? error.name : 'unknown' },
    'Worker startup failed before initialization',
  );
  process.exitCode = 1;
});
