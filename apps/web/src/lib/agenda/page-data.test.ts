import { describe, expect, it, vi } from 'vitest';
import { openingWindow } from '@zenthor/core';
import { loadNextScheduledVisit, normalizeOpeningTime } from './page-data';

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

describe('loadNextScheduledVisit', () => {
  it('queries only scheduled visits that start after now', async () => {
    const query = {
      eq: vi.fn(),
      gt: vi.fn(),
      limit: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      order: vi.fn(),
      select: vi.fn(),
    };
    for (const method of [
      query.eq,
      query.gt,
      query.limit,
      query.order,
      query.select,
    ]) {
      method.mockReturnValue(query);
    }
    const supabase = { from: vi.fn(() => query) };
    const now = new Date('2026-12-12T13:00:00.000Z');

    await loadNextScheduledVisit(supabase as never, 'contact-1', now);

    expect(query.eq).toHaveBeenCalledWith('contact_id', 'contact-1');
    expect(query.eq).toHaveBeenCalledWith('status', 'scheduled');
    expect(query.gt).toHaveBeenCalledWith('starts_at', now.toISOString());
    expect(query.maybeSingle).toHaveBeenCalledOnce();
  });
});
