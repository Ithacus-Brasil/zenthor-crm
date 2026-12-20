import { describe, expect, it } from 'vitest';
import { planVisitConfirmations } from '../src/visits.js';

const m5 = { enabled: true, at: '08:00' as const };

describe('planVisitConfirmations', () => {
  it('does not plan M5 for a same-day visit', () => {
    expect(
      planVisitConfirmations({
        startsAt: new Date('2026-12-15T13:00:00.000Z'),
        plannedAt: new Date('2026-12-15T11:00:00.000Z'),
        m5,
      }),
    ).toEqual([]);
  });

  it('plans M5 at 08:00 local for a next-day visit', () => {
    expect(
      planVisitConfirmations({
        startsAt: new Date('2026-12-16T13:00:00.000Z'),
        plannedAt: new Date('2026-12-15T11:00:00.000Z'),
        m5,
      }),
    ).toEqual([
      { code: 'M5', scheduledFor: new Date('2026-12-16T11:00:00.000Z') },
    ]);
  });

  it('does not plan M5 when it is disabled', () => {
    expect(
      planVisitConfirmations({
        startsAt: new Date('2026-12-16T13:00:00.000Z'),
        plannedAt: new Date('2026-12-15T11:00:00.000Z'),
        m5: { ...m5, enabled: false },
      }),
    ).toEqual([]);
  });
});
