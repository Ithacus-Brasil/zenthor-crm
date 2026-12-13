import { describe, expect, it } from 'vitest';
import {
  type Holiday,
  type OpeningHours,
  isWithinOpeningHours,
  nextOpeningTime,
  openingWindow,
} from '../src/opening-hours.js';

const hours: OpeningHours = [
  { weekday: 0, opensAt: null, closesAt: null, closed: true },
  { weekday: 1, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 2, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 3, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 4, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 5, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 6, opensAt: '08:00', closesAt: '12:00', closed: false },
];

describe('openingWindow', () => {
  it('returns local weekday windows in São Paulo time', () => {
    expect(openingWindow('2026-12-16', hours, [])).toEqual({
      opensAt: new Date('2026-12-16T11:00:00.000Z'),
      closesAt: new Date('2026-12-16T21:00:00.000Z'),
    });
  });

  it('closes Saturday at 12:00 local', () => {
    expect(openingWindow('2026-12-19', hours, [])).toEqual({
      opensAt: new Date('2026-12-19T11:00:00.000Z'),
      closesAt: new Date('2026-12-19T15:00:00.000Z'),
    });
  });

  it('returns no window on Sunday', () => {
    expect(openingWindow('2026-12-20', hours, [])).toBeNull();
  });

  it('returns no window on a holiday', () => {
    const holidays: Holiday[] = [{ date: '2026-12-17' }];

    expect(openingWindow('2026-12-17', hours, holidays)).toBeNull();
  });
});

describe('isWithinOpeningHours', () => {
  it('requires the whole interval to fit before closing', () => {
    expect(
      isWithinOpeningHours(
        new Date('2026-12-16T20:30:00.000Z'),
        new Date('2026-12-16T21:01:00.000Z'),
        hours,
        [],
      ),
    ).toBe(false);
  });
});

describe('nextOpeningTime', () => {
  it('skips Sunday and a holiday to find the next open day', () => {
    const holidays: Holiday[] = [{ date: '2026-12-21' }];

    expect(
      nextOpeningTime(new Date('2026-12-19T16:00:00.000Z'), hours, holidays),
    ).toEqual(new Date('2026-12-22T11:00:00.000Z'));
  });

  it('uses São Paulo local time without daylight-saving offsets', () => {
    const window = openingWindow('2026-12-16', hours, []);

    expect(window?.opensAt.toISOString()).toBe('2026-12-16T11:00:00.000Z');
    expect(window?.closesAt.toISOString()).toBe('2026-12-16T21:00:00.000Z');
  });
});
