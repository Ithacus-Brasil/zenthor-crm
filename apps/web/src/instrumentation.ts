import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from './sentry-options';

export const onRequestError = Sentry.captureRequestError;

export async function register(): Promise<void> {
  const dsn = process.env.SENTRY_DSN;
  const runtime = process.env.NEXT_RUNTIME;
  if (!dsn || (runtime !== 'nodejs' && runtime !== 'edge')) return;

  Sentry.init(sentryOptions(dsn));
}
