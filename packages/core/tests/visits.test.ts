import { describe, expect, it } from 'vitest';
import { planVisitConfirmations } from '../src/visits.js';

const m5 = { enabled: true, at: '08:00' as const };
const m6 = { minutesBefore: 30 };

describe('planVisitConfirmations', () => {
  it('does not plan M5 for a same-day visit', () => {
    expect(
      planVisitConfirmations({
        startsAt: new Date('2026-12-15T13:00:00.000Z'),
        plannedAt: new Date('2026-12-15T11:00:00.000Z'),
        sendM6: false,
        m5,
        m6,
      }),
    ).toEqual([]);
  });

  it('plans M5 at 08:00 local for a next-day visit', () => {
    expect(
      planVisitConfirmations({
        startsAt: new Date('2026-12-16T13:00:00.000Z'),
        plannedAt: new Date('2026-12-15T11:00:00.000Z'),
        sendM6: false,
        m5,
        m6,
      }),
    ).toEqual([
      { code: 'M5', scheduledFor: new Date('2026-12-16T11:00:00.000Z') },
    ]);
  });

  it('does not plan M6 when the visit toggle is off', () => {
    expect(
      planVisitConfirmations({
        startsAt: new Date('2026-12-15T16:00:00.000Z'),
        plannedAt: new Date('2026-12-15T11:00:00.000Z'),
        sendM6: false,
        m5,
        m6,
      }),
    ).toEqual([]);
  });

  it('plans M6 thirty minutes before a visit at least two hours away', () => {
    expect(
      planVisitConfirmations({
        startsAt: new Date('2026-12-15T16:00:00.000Z'),
        plannedAt: new Date('2026-12-15T11:00:00.000Z'),
        sendM6: true,
        m5,
        m6,
      }),
    ).toEqual([
      { code: 'M6', scheduledFor: new Date('2026-12-15T15:30:00.000Z') },
    ]);
  });

  it('does not plan M6 when the visit is less than two hours away', () => {
    expect(
      planVisitConfirmations({
        startsAt: new Date('2026-12-15T12:30:00.000Z'),
        plannedAt: new Date('2026-12-15T11:00:00.000Z'),
        sendM6: true,
        m5,
        m6,
      }),
    ).toEqual([]);
  });

  it('does not plan M5 when it is disabled', () => {
    expect(
      planVisitConfirmations({
        startsAt: new Date('2026-12-16T13:00:00.000Z'),
        plannedAt: new Date('2026-12-15T11:00:00.000Z'),
        sendM6: false,
        m5: { ...m5, enabled: false },
        m6,
      }),
    ).toEqual([]);
  });
});
