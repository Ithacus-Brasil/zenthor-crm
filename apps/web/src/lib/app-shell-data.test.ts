import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CurrentUser } from '@/lib/auth/current-user';
import { loadAppShellData } from './app-shell-data';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  loadNotifications: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/notifications/page-data', () => ({
  loadNotifications: mocks.loadNotifications,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('loadAppShellData', () => {
  it('loads the initial WhatsApp status for the app shell', async () => {
    const channelQuery = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { status: 'disconnected' },
        error: null,
      }),
    };
    const qualifiedStageQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: 'qualified-stage-1' },
        error: null,
      }),
    };
    const supabase = {
      from: vi.fn((table: string) =>
        table === 'pipeline_stages' ? qualifiedStageQuery : channelQuery,
      ),
    };
    mocks.createClient.mockResolvedValue(supabase);
    mocks.loadNotifications.mockResolvedValue({
      notifications: [],
      unreadCount: 0,
    });

    const user = {
      id: 'admin-1',
      email: 'local-admin@zenthor.test',
      fullName: 'Admin',
      permissions: [],
      roleKey: 'admin',
      roleName: 'Administradora',
    } satisfies CurrentUser;

    const result = await loadAppShellData(user);

    expect(supabase.from).toHaveBeenCalledWith('channels_public');
    expect(supabase.from).toHaveBeenCalledWith('pipeline_stages');
    expect(channelQuery.select).toHaveBeenCalledWith('status');
    expect(qualifiedStageQuery.select).toHaveBeenCalledWith('id');
    expect(qualifiedStageQuery.eq).toHaveBeenNthCalledWith(
      1,
      'system_kind',
      'qualified',
    );
    expect(qualifiedStageQuery.eq).toHaveBeenNthCalledWith(2, 'active', true);
    expect(qualifiedStageQuery.order).toHaveBeenNthCalledWith(1, 'position');
    expect(qualifiedStageQuery.order).toHaveBeenNthCalledWith(2, 'id');
    expect(result.initialWhatsAppStatus).toBe('disconnected');
    expect(result.qualifiedStageId).toBe('qualified-stage-1');
  });
});
