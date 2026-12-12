import type { Logger } from 'pino';

export type FatalConnectionHandler = (
  component: string,
  error?: Error,
) => Promise<void>;

export type FatalConnectionHandlerOptions = {
  logger: Logger;
  shutdown: () => Promise<void>;
  lockLoss?: () => Promise<void>;
  exit: (code: number) => void;
};

export const FATAL_SHUTDOWN_TIMEOUT_MS = 10_000;

export function createFatalConnectionHandler({
  logger,
  shutdown,
  lockLoss,
  exit,
}: FatalConnectionHandlerOptions): FatalConnectionHandler {
  let shutdownPromise: Promise<void> | null = null;

  return (component, error) => {
    if (shutdownPromise) return shutdownPromise;

    logger.fatal(
      error ? { component, err: error } : { component },
      'Critical worker database connection lost',
    );
    let exited = false;
    const exitOnce = () => {
      if (exited) return;
      exited = true;
      clearTimeout(timeout);
      exit(1);
    };
    const timeout = setTimeout(() => {
      logger.error(
        { component, timeoutMs: FATAL_SHUTDOWN_TIMEOUT_MS },
        'Fatal worker shutdown timed out',
      );
      exitOnce();
    }, FATAL_SHUTDOWN_TIMEOUT_MS);

    shutdownPromise = (async () => {
      try {
        if (component === 'singleton lock' && lockLoss) {
          await lockLoss();
        } else {
          await shutdown();
        }
      } catch (shutdownError) {
        logger.error(
          { component, err: shutdownError },
          'Best-effort worker shutdown failed',
        );
      } finally {
        exitOnce();
      }
    })();

    return shutdownPromise;
  };
}
