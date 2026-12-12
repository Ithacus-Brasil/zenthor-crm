import { describe, expect, it } from 'vitest';
import { normalizeOutboundErrorCode } from './sentry.js';

describe('permanent outbound Sentry errors', () => {
  it('accepts known error codes and drops arbitrary error text', () => {
    expect(normalizeOutboundErrorCode('opt_out')).toBe('opt_out');
    expect(normalizeOutboundErrorCode('+55 62 99999-8888 Maria Teste')).toBe(
      'provider_error',
    );
  });
});
