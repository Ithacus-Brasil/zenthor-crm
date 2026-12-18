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
  it('returns a started visit that is still scheduled', async () => {
    const contactId = 'contact-1';
    const startedAt = new Date(Date.now() - 60_000).toISOString();
    const visit = {
      id: 'visit-1',
      contact_id: contactId,
      seller_id: 'seller-1',
      product_id: null,
      starts_at: startedAt,
      duration_min: 30,
      status: 'scheduled',
      confirmed_at: null,
      notes: null,
      send_reminder_m6: true,
      cancel_reason: null,
    };
    const query = (result: { data: unknown; error: null }) => {
      const builder = {
        eq: vi.fn(),
        limit: vi.fn(),
        maybeSingle: vi.fn().mockResolvedValue(result),
        order: vi.fn(),
        select: vi.fn(),
      };
      for (const method of [
        builder.eq,
        builder.limit,
        builder.order,
        builder.select,
      ]) {
        method.mockReturnValue(builder);
      }
      return builder;
    };
    const visits = query({ data: visit, error: null });
    const contacts = query({
      data: {
        id: contactId,
        name: 'Contact',
        phone_e164: null,
        model_interest_id: null,
        assignee_user_id: 'seller-1',
      },
      error: null,
    });
    const profiles = query({ data: { full_name: 'Seller' }, error: null });
    const conversations = query({ data: null, error: null });
    const scheduledMessages = query({ data: [], error: null });
    scheduledMessages.order.mockResolvedValue({ data: [], error: null });
    const tableQueries = new Map([
      ['visits', visits],
      ['contacts', contacts],
      ['profiles', profiles],
      ['conversations', conversations],
      ['scheduled_messages', scheduledMessages],
    ]);
    const supabase = {
      from: vi.fn((table: string) => tableQueries.get(table)),
    };

    const result = await loadNextScheduledVisit(supabase as never, contactId);

    expect(result?.starts_at).toBe(startedAt);
    expect(result?.status).toBe('scheduled');
    expect(visits.eq).toHaveBeenCalledWith('status', 'scheduled');
  });
});
