import { describe, expect, it } from 'vitest';
import { computeBackoff } from './backoff.js';

describe('computeBackoff', () => {
  it('starts at thirty seconds and doubles for each attempt', () => {
    expect(computeBackoff(1)).toBe(30_000);
    expect(computeBackoff(2)).toBe(60_000);
    expect(computeBackoff(3)).toBe(120_000);
  });

  it('caps the delay at one hour', () => {
    expect(computeBackoff(8)).toBe(60 * 60 * 1_000);
    expect(computeBackoff(20)).toBe(60 * 60 * 1_000);
  });

  it('uses the base delay for attempts below one', () => {
    expect(computeBackoff(0)).toBe(30_000);
  });
});
