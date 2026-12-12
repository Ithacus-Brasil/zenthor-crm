import * as Sentry from '@sentry/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  captureFatalConnectionError,
  captureFinalJobFailure,
  capturePermanentOutboundFailure,
  normalizeOutboundErrorCode,
} from './sentry.js';

vi.mock('@sentry/node', () => ({
  captureException: vi.fn(),
  init: vi.fn(),
  flush: vi.fn(),
}));

const captureException = vi.mocked(Sentry.captureException);

beforeEach(() => {
  captureException.mockClear();
});

describe('permanent outbound Sentry errors', () => {
  it('accepts known error codes and drops arbitrary error text', () => {
    expect(normalizeOutboundErrorCode('opt_out')).toBe('opt_out');
    expect(normalizeOutboundErrorCode('+55 62 99999-8888 Maria Teste')).toBe(
      'provider_error',
    );
  });

  it('captures the original permanent outbound error with a normalized tag', () => {
    const error = new Error('+55 62 99999-8888 from provider');

    capturePermanentOutboundFailure(error, '5562999998888');

    expect(captureException).toHaveBeenCalledWith(error, {
      tags: { errorCode: 'provider_error' },
    });
  });
});

describe('worker failure Sentry events', () => {
  it('captures the original final job error and only the job type tag', () => {
    const error = new Error('contact 5562999998888@s.whatsapp.net failed');

    captureFinalJobFailure(error, 'media.download');

    expect(captureException).toHaveBeenCalledWith(error, {
      tags: { jobType: 'media.download' },
    });
  });

  it('attaches fatal connection errors as the synthetic error cause', () => {
    const cause = new Error('connection failed');

    captureFatalConnectionError('singleton lock', cause);

    const [reported, context] = captureException.mock.calls[0]!;
    expect(reported).toBeInstanceOf(Error);
    expect((reported as Error).message).toBe(
      'Critical worker database connection lost',
    );
    expect((reported as Error & { cause?: unknown }).cause).toBe(cause);
    expect(context).toEqual({ tags: { component: 'singleton lock' } });
  });
});
