import { describe, expect, it } from 'vitest';
import { chunk } from './utils';

describe('chunk', () => {
  it('splits items into chunks of the requested size', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('returns no chunks for an empty list', () => {
    expect(chunk([], 3)).toEqual([]);
  });

  it('rejects non-positive or non-integer sizes', () => {
    expect(() => chunk([1], 0)).toThrow(RangeError);
    expect(() => chunk([1], 1.5)).toThrow(RangeError);
  });
});
