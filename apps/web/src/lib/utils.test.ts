import { describe, expect, it } from 'vitest';
import { chunk, cn } from './utils';

describe('cn', () => {
  it('keeps semantic font-size tokens alongside text colors', () => {
    expect(cn('text-size-caption text-marinho')).toBe(
      'text-size-caption text-marinho',
    );
    expect(cn('text-size-body text-marinho')).toBe(
      'text-size-body text-marinho',
    );
  });
});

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
