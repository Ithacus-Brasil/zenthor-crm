import type { Logger } from 'pino';

export type FatalConnectionHandler = (
  component: string,
  error?: Error,
) => Promise<void>;

export type FatalConnectionHandlerOptions = {
  logger: Logger;
  shutdown: () => Promise<void>;
  exit: (code: number) => void;
};

export function createFatalConnectionHandler({
  logger,
  shutdown,
  exit,
}: FatalConnectionHandlerOptions): FatalConnectionHandler {
  let shutdownPromise: Promise<void> | null = null;

  return (component, error) => {
    if (shutdownPromise) return shutdownPromise;

    logger.fatal(
      error ? { component, err: error } : { component },
      'Critical worker database connection lost',
    );
    shutdownPromise = (async () => {
      try {
        await shutdown();
      } catch (shutdownError) {
        logger.error(
          { component, err: shutdownError },
          'Best-effort worker shutdown failed',
        );
      }
      exit(1);
    })();

    return shutdownPromise;
  };
}
