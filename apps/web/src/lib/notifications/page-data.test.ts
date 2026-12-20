import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadNotifications } from './page-data';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  from: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

function notificationQuery(response: unknown) {
  const query = {
    eq: vi.fn(),
    is: vi.fn(),
    limit: vi.fn(),
    lte: vi.fn(),
    order: vi.fn(),
    select: vi.fn(),
  };
  query.eq.mockReturnValue(query);
  query.is.mockReturnValue(query);
  query.order.mockReturnValue(query);
  query.select.mockReturnValue(query);
  query.limit.mockResolvedValue(response);
  query.lte.mockResolvedValue(response);
  return query;
}

describe('loadNotifications', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T12:00:00.000Z'));
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('orders available notifications and excludes future unread rows', async () => {
    const visibleQuery = notificationQuery({ data: [], error: null });
    const unreadQuery = notificationQuery({ count: 3, error: null });
    mocks.from
      .mockReturnValueOnce({ select: visibleQuery.select })
      .mockReturnValueOnce({ select: unreadQuery.select });
    mocks.createClient.mockResolvedValue({ from: mocks.from });

    await expect(loadNotifications('user-1')).resolves.toEqual({
      notifications: [],
      unreadCount: 3,
    });

    expect(visibleQuery.order).toHaveBeenCalledWith('available_at', {
      ascending: false,
    });
    expect(unreadQuery.lte).toHaveBeenCalledWith(
      'available_at',
      '2026-12-17T12:00:00.000Z',
    );
  });
});
