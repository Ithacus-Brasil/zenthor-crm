// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CurrentUser } from '@/lib/auth/current-user';
import type { NotificationItem } from '@/lib/notifications/types';
import { AccountMenuProvider } from './account-menu-context';
import { MobileTabBar } from './mobile-tab-bar';

const mocks = vi.hoisted(() => {
  const channel = {
    on: vi.fn(),
    subscribe: vi.fn(),
  };
  channel.on.mockReturnValue(channel);
  channel.subscribe.mockReturnValue(channel);

  return {
    channel,
    client: {
      channel: vi.fn(() => channel),
      removeChannel: vi.fn().mockResolvedValue(undefined),
      rpc: vi.fn().mockResolvedValue({ error: null }),
    },
    pathname: '/conversas',
    push: vi.fn(),
  };
});

vi.mock('@/app/actions', () => ({
  changePasswordAction: vi.fn(),
  signOutAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mocks.client,
}));

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pathname = '/conversas';
  mocks.channel.on.mockReturnValue(mocks.channel);
  mocks.channel.subscribe.mockReturnValue(mocks.channel);
  mocks.client.channel.mockReturnValue(mocks.channel);
  mocks.client.rpc.mockResolvedValue({ error: null });
});

const seller: CurrentUser = {
  email: 'ana@example.test',
  fullName: 'Ana Costa',
  id: 'user-1',
  permissions: [],
  roleKey: 'seller',
  roleName: 'Vendedora',
};

const unread: NotificationItem = {
  id: 'notification-1',
  type: 'handoff',
  title: 'Novo lead encaminhado',
  body: 'Paulo está pronto para atendimento.',
  link: '/conversas?conversation_id=conversation-1',
  read_at: null,
  created_at: new Date().toISOString(),
};

function renderBar(
  user: CurrentUser = seller,
  notifications: NotificationItem[] = [],
) {
  return render(
    <AccountMenuProvider
      initialNotifications={notifications}
      initialUnreadCount={notifications.filter((n) => !n.read_at).length}
      user={user}
    >
      <MobileTabBar />
    </AccountMenuProvider>,
  );
}

describe('MobileTabBar', () => {
  it('shows the four main screens and "Mais", marking the current one', () => {
    mocks.pathname = '/pipeline/abc';
    renderBar();

    const nav = screen.getByRole('navigation', {
      name: 'Navegação principal',
    });
    const links = within(nav).getAllByRole('link');

    expect(links.map((link) => link.textContent)).toEqual([
      'Conversas',
      'Pipeline',
      'Contatos',
      'Agenda',
    ]);
    expect(
      within(nav)
        .getByRole('link', { name: 'Pipeline' })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(within(nav).getByRole('button', { name: 'Mais' })).toBeTruthy();
  });

  it('steps aside while a conversation is open', () => {
    mocks.pathname = '/conversas/650b62e7-5579-4ba4-9d9d-a645f8af78ca';
    renderBar();

    expect(
      screen.queryByRole('navigation', { name: 'Navegação principal' }),
    ).toBeNull();
  });

  it('opens "Mais" with the other screens the user can open and the account actions', async () => {
    renderBar({ ...seller, permissions: ['ai.configure'] });

    await userEvent.click(screen.getByRole('button', { name: 'Mais' }));

    const sheet = await screen.findByRole('dialog', { name: 'Mais opções' });
    const screens = within(sheet).getByRole('region', {
      name: 'Outras telas',
    });

    expect(
      within(screens)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Tarefas', 'Estoque', 'Painel', 'IA']);
    expect(within(sheet).getByText('Ana Costa')).toBeTruthy();
    expect(
      within(sheet).getByRole('button', { name: 'Alterar senha' }),
    ).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Sair' })).toBeTruthy();
  });

  it('flags unread notifications on "Mais" and opens one from the sheet', async () => {
    renderBar(seller, [unread]);

    expect(
      screen.getByRole('status', { name: 'Há notificações não lidas' }),
    ).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: /^Mais/ }));
    await userEvent.click(
      await screen.findByRole('button', { name: /Novo lead encaminhado/ }),
    );

    expect(mocks.client.rpc).toHaveBeenCalledWith('mark_notifications_read', {
      p_ids: ['notification-1'],
    });
    expect(mocks.push).toHaveBeenCalledWith(
      '/conversas?conversation_id=conversation-1',
    );
  });
});
