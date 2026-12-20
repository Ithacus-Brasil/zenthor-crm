import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { describe, expect, it, vi } from 'vitest';
import { loadWhatsappChannelStats } from './whatsapp-stats';

function makeSupabase(
  channelResult: {
    data: {
      id: string;
      account_type: string | null;
      history_sync_progress: number | null;
      history_sync_started_at: string | null;
      history_sync_completed_at: string | null;
    } | null;
    error: Error | null;
  },
  eventResult: { count: number | null; error: Error | null } = {
    count: 3,
    error: null,
  },
) {
  const channelQuery = {
    order: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(channelResult),
  };
  channelQuery.order.mockReturnValue(channelQuery);
  channelQuery.limit.mockReturnValue(channelQuery);
  const channelSelect = vi.fn(() => channelQuery);

  const eventQuery = Object.assign(Promise.resolve(eventResult), {
    eq: vi.fn(),
    gte: vi.fn(),
    lte: vi.fn(),
    select: vi.fn(),
  });
  eventQuery.eq.mockReturnValue(eventQuery);
  eventQuery.gte.mockReturnValue(eventQuery);
  eventQuery.lte.mockReturnValue(eventQuery);
  eventQuery.select.mockReturnValue(eventQuery);

  const from = vi.fn((table: string) =>
    table === 'channels'
      ? { select: channelSelect }
      : { select: eventQuery.select },
  );

  return {
    channelQuery,
    channelSelect,
    eventQuery,
    from,
    supabase: { from } as unknown as SupabaseClient<Database>,
  };
}

describe('loadWhatsappChannelStats', () => {
  it('loads the oldest channel and counts its reconnects from the last 24 hours', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));
    const { channelQuery, channelSelect, eventQuery, from, supabase } =
      makeSupabase({
        data: {
          id: 'channel-oldest',
          account_type: 'business',
          history_sync_progress: 64,
          history_sync_started_at: '2026-12-20T10:00:00.000Z',
          history_sync_completed_at: null,
        },
        error: null,
      });

    try {
      await expect(loadWhatsappChannelStats(supabase)).resolves.toEqual({
        reconnectsLast24h: 3,
        accountType: 'business',
        historySync: {
          progress: 64,
          startedAt: '2026-12-20T10:00:00.000Z',
          completedAt: null,
        },
      });
    } finally {
      vi.useRealTimers();
    }

    expect(from.mock.calls.map(([table]) => table)).toEqual([
      'channels',
      'channel_connection_events',
    ]);
    expect(channelSelect).toHaveBeenCalledWith(
      'id, account_type, history_sync_progress, history_sync_started_at, history_sync_completed_at',
    );
    expect(channelQuery.order).toHaveBeenCalledWith('created_at', {
      ascending: true,
    });
    expect(channelQuery.limit).toHaveBeenCalledWith(1);
    expect(eventQuery.select).toHaveBeenCalledWith('id', {
      count: 'exact',
      head: true,
    });
    expect(eventQuery.eq).toHaveBeenNthCalledWith(
      1,
      'channel_id',
      'channel-oldest',
    );
    expect(eventQuery.eq).toHaveBeenNthCalledWith(2, 'kind', 'reconnected');
    expect(eventQuery.gte).toHaveBeenCalledWith(
      'created_at',
      '2026-12-19T12:00:00.000Z',
    );
    expect(eventQuery.lte).toHaveBeenCalledWith(
      'created_at',
      '2026-12-20T12:00:00.000Z',
    );
  });

  it('returns empty stats when no channel exists', async () => {
    const { from, supabase } = makeSupabase({
      data: null,
      error: null,
    });

    await expect(loadWhatsappChannelStats(supabase)).resolves.toEqual({
      reconnectsLast24h: 0,
      accountType: null,
      historySync: {
        progress: null,
        startedAt: null,
        completedAt: null,
      },
    });
    expect(from).toHaveBeenCalledTimes(1);
  });
});
