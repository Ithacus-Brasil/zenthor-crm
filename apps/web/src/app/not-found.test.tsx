// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import type { CurrentUser } from '@/lib/auth/current-user';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NotFound from './not-found';

const mocks = vi.hoisted(() => ({
  getOptionalCurrentUser: vi.fn(),
  loadAppShellData: vi.fn(),
}));

vi.mock('@/lib/auth/current-user', () => ({
  getOptionalCurrentUser: mocks.getOptionalCurrentUser,
}));

vi.mock('@/lib/app-shell-data', () => ({
  loadAppShellData: mocks.loadAppShellData,
}));

vi.mock('@/components/app/app-sidebar', () => ({
  AppSidebar: () => <aside aria-label="Navegação principal" />,
}));

vi.mock('@/components/app/whatsapp-disconnected-banner', () => ({
  WhatsappDisconnectedBanner: () => null,
}));

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
});

const user: CurrentUser = {
  email: 'admin@example.test',
  fullName: 'Ana Costa',
  id: 'user-1',
  permissions: [],
  roleKey: 'admin',
  roleName: 'Administradora',
};

describe('NotFound', () => {
  it('shows the color logo and login link without a session', async () => {
    mocks.getOptionalCurrentUser.mockResolvedValue(null);

    render(await NotFound());

    const publicPage = screen.getByRole('main');
    expect(publicPage.className).toContain('min-h-dvh');
    expect(publicPage.className).not.toContain('overflow-hidden');
    expect(screen.getByRole('img', { name: 'Zenthor EV' })).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Página não encontrada' }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'Ir para o login' })
        .getAttribute('href'),
    ).toBe('/login');
    expect(mocks.loadAppShellData).not.toHaveBeenCalled();
  });

  it('renders the same empty state alongside the sidebar for a session', async () => {
    mocks.getOptionalCurrentUser.mockResolvedValue(user);
    mocks.loadAppShellData.mockResolvedValue({
      initialNotifications: [],
      initialUnreadCount: 0,
      initialWhatsAppStatus: 'disconnected',
      qualifiedStageId: null,
      user,
    });

    render(await NotFound());

    expect(
      screen.getByRole('complementary', { name: 'Navegação principal' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Página não encontrada' }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'Ir para Conversas' })
        .getAttribute('href'),
    ).toBe('/conversas');
    expect(mocks.loadAppShellData).toHaveBeenCalledWith(user);
  });
});
