import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatAiLastUpdated, loadAiRoundRobinProfiles } from './data';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  eq: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('formatAiLastUpdated', () => {
  it('uses São Paulo time and relative dates', () => {
    const now = new Date('2026-12-15T15:00:00.000Z');

    expect(formatAiLastUpdated('2026-12-15T11:20:00.000Z', 'Ana', now)).toBe(
      'Última alteração: Ana, hoje às 08:20',
    );
    expect(formatAiLastUpdated('2026-12-14T11:20:00.000Z', 'Ana', now)).toBe(
      'Última alteração: Ana, ontem às 08:20',
    );
    expect(formatAiLastUpdated('2026-12-10T11:20:00.000Z', 'Ana', now)).toBe(
      'Última alteração: Ana, 10/12 às 08:20',
    );
  });
});

describe('loadAiRoundRobinProfiles', () => {
  it('loads all active profile roles, including custom roles', async () => {
    const rows = [
      {
        id: 'custom-user',
        full_name: 'Ana',
        role_key: 'custom_sales',
        active: true,
        rr_enabled: true,
        rr_order: 1,
      },
    ];
    const result = Promise.resolve({ data: rows, error: null });
    const query = {
      eq: mocks.eq,
      select: mocks.select,
      then: result.then.bind(result),
    };
    mocks.eq.mockReturnValue(query);
    mocks.select.mockReturnValue(query);
    mocks.from.mockReturnValue(query);
    mocks.createClient.mockResolvedValue({ from: mocks.from });

    await expect(loadAiRoundRobinProfiles()).resolves.toEqual(rows);

    expect(mocks.select).toHaveBeenCalledWith(
      'id, full_name, role_key, active, rr_enabled, rr_order',
    );
    expect(mocks.eq).toHaveBeenCalledWith('active', true);
    expect(mocks.eq).not.toHaveBeenCalledWith('role_key', expect.anything());
  });
});
