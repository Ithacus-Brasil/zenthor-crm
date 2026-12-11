import { describe, expect, it } from 'vitest';
import { computeReconnectDelay } from './reconnect-backoff.js';

describe('computeReconnectDelay', () => {
  it('doubles from one second and caps at sixty seconds', () => {
    expect([1, 2, 3, 4, 5, 10].map(computeReconnectDelay)).toEqual([
      1000, 2000, 4000, 8000, 16_000, 60_000,
    ]);
  });

  it('uses the first delay for nonpositive attempts', () => {
    expect(computeReconnectDelay(0)).toBe(1000);
  });
});
