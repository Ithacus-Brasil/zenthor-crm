// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUserMenu } from './app-user-menu';
import { signOutAction } from '@/app/actions';
import type { CurrentUser } from '@/lib/auth/current-user';
import type { NotificationItem } from '@/lib/notifications/types';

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
    push: vi.fn(),
  };
});

vi.mock('@/app/actions', () => ({
  changePasswordAction: vi.fn(),
  signOutAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mocks.client,
}));

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.channel.on.mockReturnValue(mocks.channel);
  mocks.channel.subscribe.mockReturnValue(mocks.channel);
  mocks.client.channel.mockReturnValue(mocks.channel);
  mocks.client.rpc.mockResolvedValue({ error: null });
});

const user: CurrentUser = {
  email: 'ana@example.test',
  fullName: 'Ana Costa',
  id: 'user-1',
  permissions: [],
  roleKey: 'seller',
  roleName: 'Vendedora',
};

function notification(
  overrides: Partial<NotificationItem> = {},
): NotificationItem {
  return {
    id: 'notification-1',
    type: 'handoff',
    title: 'Novo lead encaminhado',
    body: 'Paulo está pronto para atendimento.',
    link: '/conversas?conversation_id=conversation-1',
    created_at: new Date().toISOString(),
    read_at: null,
    ...overrides,
  };
}

describe('AppUserMenu', () => {
  it('shows the name, email, and role in order with the full email as its title', async () => {
    const userEventInstance = userEvent.setup();
    render(<AppUserMenu user={user} />);
    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );

    const name = screen.getByText('Ana Costa');
    const email = screen.getByText('ana@example.test');
    const role = screen.getByText('Vendedora');
    expect(
      name.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      email.compareDocumentPosition(role) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(email.getAttribute('title')).toBe('ana@example.test');
  });

  it('shows an empty full name as a single email line', async () => {
    const userEventInstance = userEvent.setup();
    render(<AppUserMenu user={{ ...user, fullName: '' }} />);
    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );

    expect(screen.getAllByText('ana@example.test')).toHaveLength(1);
    expect(screen.getByText('Vendedora')).toBeTruthy();
  });

  it('places Sair last with a separator before it', async () => {
    const userEventInstance = userEvent.setup();
    render(<AppUserMenu user={user} />);
    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );

    const menuItems = screen.getAllByRole('menuitem');
    const signOut = screen.getByRole('menuitem', { name: 'Sair' });
    const changePassword = screen.getByRole('menuitem', {
      name: 'Alterar senha',
    });
    const separator = screen.getByRole('separator');
    expect(menuItems.at(-1)).toBe(signOut);
    expect(changePassword.className).toContain('h-9');
    expect(changePassword.className).toContain('px-2');
    expect(changePassword.className).toContain('text-body');
    expect(
      changePassword.compareDocumentPosition(separator) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      separator.compareDocumentPosition(signOut) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('closes the menu when opening the password dialog', async () => {
    const userEventInstance = userEvent.setup();
    render(<AppUserMenu user={user} />);

    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );
    await userEventInstance.click(
      screen.getByRole('menuitem', { name: 'Alterar senha' }),
    );

    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByRole('dialog')).not.toBeNull();
  });

  it('returns focus to the avatar trigger after closing the password dialog', async () => {
    const userEventInstance = userEvent.setup();
    render(<AppUserMenu user={user} />);
    const trigger = screen.getByRole('button', { name: 'Menu do usuário' });

    await userEventInstance.click(trigger);
    await userEventInstance.click(
      screen.getByRole('menuitem', { name: 'Alterar senha' }),
    );
    await screen.findByRole('dialog');
    await userEventInstance.keyboard('{Escape}');
    await userEventInstance.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('shows an unread dot and recent notifications, then marks and opens one', async () => {
    const userEventInstance = userEvent.setup();
    const items = [
      notification(),
      notification({
        id: 'notification-2',
        title: 'Tarefa de hoje',
        read_at: new Date().toISOString(),
      }),
    ];
    render(
      <AppUserMenu
        initialNotifications={items}
        initialUnreadCount={1}
        user={user}
      />,
    );

    expect(
      screen.getByRole('status', { name: 'Há notificações não lidas' }),
    ).toBeTruthy();

    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );
    expect(screen.getByRole('menu').className).toContain(
      'max-h-dialog-viewport',
    );
    expect(screen.getByRole('menu').className).toContain('overflow-y-auto');
    expect(screen.getByRole('list').className).toContain('max-h-64');
    expect(screen.getByRole('heading', { name: 'Notificações' })).toBeTruthy();
    expect(screen.getByText('Novo lead encaminhado').className).toContain(
      'font-semibold',
    );
    expect(screen.getByText('Tarefa de hoje').className).toContain(
      'font-medium',
    );
    expect(screen.getAllByText('agora')).toHaveLength(2);
    await userEventInstance.click(
      screen.getByRole('menuitem', { name: /Novo lead encaminhado/ }),
    );

    await waitFor(() =>
      expect(mocks.client.rpc).toHaveBeenCalledWith('mark_notifications_read', {
        p_ids: ['notification-1'],
      }),
    );
    expect(mocks.push).toHaveBeenCalledWith(
      '/conversas?conversation_id=conversation-1',
    );
    expect(screen.queryByRole('menu')).toBeNull();
    expect(
      screen.queryByRole('status', { name: 'Há notificações não lidas' }),
    ).toBeNull();
  });

  it('renders AI budget alerts and opens the dashboard link', async () => {
    const userEventInstance = userEvent.setup();
    const item = notification({
      id: '00000000-0000-4000-8000-000000000501',
      type: 'ai_budget',
      title: 'IA usou 80% do limite mensal',
      body: 'US$ 24,10 de US$ 30,00',
      link: '/painel',
    });

    render(
      <AppUserMenu
        initialNotifications={[item]}
        initialUnreadCount={1}
        user={user}
      />,
    );

    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );
    expect(
      screen.getByRole('menuitem', {
        name: /IA usou 80% do limite mensal/,
      }),
    ).toBeTruthy();
    expect(screen.getByText('US$ 24,10 de US$ 30,00')).toBeTruthy();
    await userEventInstance.click(
      screen.getByRole('menuitem', {
        name: /IA usou 80% do limite mensal/,
      }),
    );

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/painel'));
  });

  it('shows worker and WhatsApp alerts with the same icon', async () => {
    const userEventInstance = userEvent.setup();
    const { container } = render(
      <AppUserMenu
        initialNotifications={[
          notification({
            id: '00000000-0000-4000-8000-000000000503',
            type: 'worker_down',
            title: 'Servidor de mensagens parado',
            body: 'Sem sinal do servidor desde 11:30 (horário da loja).',
            link: '/ajustes/sistema',
          }),
          notification({
            id: '00000000-0000-4000-8000-000000000504',
            type: 'whatsapp_down',
            title: 'WhatsApp desconectado há mais de 5 minutos',
            body: 'Mensagens não estão sendo recebidas.',
            link: '/ajustes/whatsapp',
          }),
        ]}
        initialUnreadCount={2}
        user={user}
      />,
    );

    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );

    expect(
      screen.getByRole('menuitem', { name: /Servidor de mensagens parado/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole('menuitem', {
        name: /WhatsApp desconectado há mais de 5 minutos/,
      }),
    ).toBeTruthy();
    expect(container.querySelectorAll('svg.lucide-circle-alert')).toHaveLength(
      2,
    );
    await userEventInstance.click(
      screen.getByRole('menuitem', { name: /Servidor de mensagens parado/ }),
    );

    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith('/ajustes/sistema'),
    );
  });

  it('marks all notifications as read', async () => {
    const userEventInstance = userEvent.setup();
    render(
      <AppUserMenu
        initialNotifications={[notification()]}
        initialUnreadCount={1}
        user={user}
      />,
    );

    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );
    await userEventInstance.click(
      screen.getByRole('menuitem', { name: 'Marcar todas como lidas' }),
    );

    await waitFor(() =>
      expect(mocks.client.rpc).toHaveBeenCalledWith('mark_notifications_read'),
    );
    expect(
      screen.queryByRole('status', { name: 'Há notificações não lidas' }),
    ).toBeNull();
    expect(screen.getByText('Novo lead encaminhado').className).toContain(
      'font-medium',
    );
  });

  it('shows the empty notification state', async () => {
    const userEventInstance = userEvent.setup();
    render(<AppUserMenu user={user} />);

    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );

    expect(screen.getByText('Nenhuma notificação')).toBeTruthy();
  });

  it('subscribes to inserts for this user and adds them to the menu', async () => {
    const userEventInstance = userEvent.setup();
    const item = notification({
      id: '00000000-0000-4000-8000-000000000502',
      type: 'ai_budget',
      title: 'IA usou 80% do limite mensal',
      link: '/painel',
    });
    render(<AppUserMenu user={user} />);

    expect(mocks.client.channel).toHaveBeenCalledWith('notifications:user-1');
    const insertSubscription = mocks.channel.on.mock.calls.find(
      ([event, filter]) =>
        event === 'postgres_changes' && filter.table === 'notifications',
    );
    expect(insertSubscription?.[1]).toEqual({
      event: 'INSERT',
      schema: 'public',
      table: 'notifications',
      filter: 'user_id=eq.user-1',
    });
    const callback = insertSubscription?.[2] as
      ((payload: { new: NotificationItem }) => void) | undefined;
    expect(callback).toBeDefined();

    act(() => callback?.({ new: item }));
    expect(
      screen.getByRole('status', { name: 'Há notificações não lidas' }),
    ).toBeTruthy();
    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );
    expect(screen.getByText('IA usou 80% do limite mensal')).toBeTruthy();
  });

  it('submits the sign-out action when selecting Sair', async () => {
    const userEventInstance = userEvent.setup();
    render(<AppUserMenu user={user} />);

    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );
    await userEventInstance.click(
      screen.getByRole('menuitem', { name: 'Sair' }),
    );

    expect(signOutAction).toHaveBeenCalledOnce();
  });
});
