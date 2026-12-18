import * as Sentry from '@sentry/node';
import { scrubSentryBreadcrumb, scrubSentryEvent } from '@zenthor/core';

type PrivacySafeSentryOptions = Parameters<typeof Sentry.init>[0] & {
  sendDefaultPii: false;
};

const SAFE_OUTBOUND_ERROR_CODES = new Set([
  'missing_provider_message_id',
  'no_recipient',
  'opt_out',
  'provider_error',
  'provider_rejected',
  'unsupported_sender',
  'unsupported_type',
]);

export function normalizeOutboundErrorCode(errorCode: string): string {
  return SAFE_OUTBOUND_ERROR_CODES.has(errorCode)
    ? errorCode
    : 'provider_error';
}

export function initWorkerSentry(): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;

  const options: PrivacySafeSentryOptions = {
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.APP_ENV,
    release: process.env.SENTRY_RELEASE,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    includeLocalVariables: false,
    beforeSend: scrubSentryEvent,
    beforeBreadcrumb: scrubSentryBreadcrumb,
  };
  Sentry.init(options);
}

export function captureFatalConnectionError(
  component: string,
  cause?: Error,
): void {
  Sentry.captureException(
    new Error(
      'Critical worker database connection lost',
      cause ? { cause } : undefined,
    ),
    { tags: { component } },
  );
}

export function captureFinalJobFailure(error: Error, jobType: string): void {
  Sentry.captureException(error, {
    tags: { jobType },
  });
}

export function captureAiReplyFailure(error: Error): void {
  Sentry.captureException(error, {
    tags: { jobType: 'ai.reply' },
  });
}

export function capturePermanentOutboundFailure(
  error: Error,
  errorCode: string,
): void {
  Sentry.captureException(error, {
    tags: { errorCode: normalizeOutboundErrorCode(errorCode) },
  });
}

export async function flushWorkerSentry(timeoutMs: number): Promise<void> {
  await Sentry.flush(timeoutMs);
}
