import { scrubSentryBreadcrumb, scrubSentryEvent } from '@zenthor/core';
import type * as Sentry from '@sentry/nextjs';

type PrivacySafeSentryOptions = Parameters<typeof Sentry.init>[0] & {
  sendDefaultPii: false;
};

export function sentryOptions(dsn: string): PrivacySafeSentryOptions {
  return {
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.APP_ENV,
    release: process.env.SENTRY_RELEASE,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    includeLocalVariables: false,
    beforeSend: scrubSentryEvent,
    beforeBreadcrumb: scrubSentryBreadcrumb,
  };
}
