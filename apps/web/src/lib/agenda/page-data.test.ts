import { describe, expect, it } from 'vitest';
import { openingWindow } from '@zenthor/core';
import { normalizeOpeningTime } from './page-data';

describe('normalizeOpeningTime', () => {
  it('normalizes PostgreSQL time values for opening-hour calculations', () => {
    const hours = [
      {
        weekday: 1 as const,
        opensAt: normalizeOpeningTime('08:00:00'),
        closesAt: normalizeOpeningTime('18:00:00'),
        closed: false,
      },
    ];

    expect(openingWindow('2026-12-14', hours, [])).toEqual({
      opensAt: new Date('2026-12-14T11:00:00.000Z'),
      closesAt: new Date('2026-12-14T21:00:00.000Z'),
    });
  });

  it('preserves closed periods and minute-only values', () => {
    expect(normalizeOpeningTime(null)).toBeNull();
    expect(normalizeOpeningTime('08:30')).toBe('08:30');
  });
});
