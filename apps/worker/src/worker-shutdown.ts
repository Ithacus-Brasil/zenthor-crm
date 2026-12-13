import type { Pool } from 'pg';
import type { Logger } from 'pino';

type ShutdownChannel = {
  stop(options?: { deferStatusWrite?: boolean }): Promise<void>;
  persistStoppedStatus(): Promise<void>;
};

type Stoppable = {
  stop(): Promise<void>;
};

export type WorkerShutdownOptions = {
  channelService: ShutdownChannel;
  automationScheduler: Stoppable;
  runner: Stoppable;
  singleton: () => Stoppable | null;
  health: Stoppable;
  heartbeat: Stoppable;
  pool: Pool;
  logger: Logger;
};

export function createWorkerShutdown({
  channelService,
  automationScheduler,
  runner,
  singleton,
  health,
  heartbeat,
  pool,
  logger,
}: WorkerShutdownOptions): (signal: string) => Promise<void> {
  return async (signal) => {
    logger.info({ signal }, 'Graceful worker shutdown started');
    const actions: [string, () => Promise<void>][] = [
      ['automation scheduler', () => automationScheduler.stop()],
      ['job runner', () => runner.stop()],
      [
        'channel service',
        () => channelService.stop({ deferStatusWrite: true }),
      ],
      ['channel status', () => channelService.persistStoppedStatus()],
      ['singleton lock', () => singleton()?.stop() ?? Promise.resolve()],
      ['health server', () => health.stop()],
      ['heartbeat', () => heartbeat.stop()],
      ['database pool', () => pool.end()],
    ];

    for (const [name, action] of actions) {
      try {
        await action();
      } catch (error) {
        logger.warn({ err: error, component: name }, 'Shutdown step failed');
      }
    }
    logger.info('Worker shutdown complete');
  };
}
