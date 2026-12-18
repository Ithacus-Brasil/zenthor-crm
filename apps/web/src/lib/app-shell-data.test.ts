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
    const query = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { status: 'disconnected' },
        error: null,
      }),
    };
    const supabase = { from: vi.fn(() => query) };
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
    expect(query.select).toHaveBeenCalledWith('status');
    expect(result.initialWhatsAppStatus).toBe('disconnected');
  });
});
