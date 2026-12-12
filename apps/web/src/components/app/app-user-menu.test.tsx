// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppUserMenu } from './app-user-menu';
import { signOutAction } from '@/app/actions';
import type { CurrentUser } from '@/lib/auth/current-user';

vi.mock('@/app/actions', () => ({
  changePasswordAction: vi.fn(),
  signOutAction: vi.fn(),
}));

afterEach(cleanup);

const user: CurrentUser = {
  email: 'ana@example.test',
  fullName: 'Ana Costa',
  id: 'user-1',
  permissions: [],
  roleKey: 'seller',
  roleName: 'Vendedora',
};

describe('AppUserMenu', () => {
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

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('closes the menu when selecting notifications', async () => {
    const userEventInstance = userEvent.setup();
    render(<AppUserMenu user={user} />);

    await userEventInstance.click(
      screen.getByRole('button', { name: 'Menu do usuário' }),
    );
    await userEventInstance.click(
      screen.getByRole('menuitem', { name: 'Notificações' }),
    );

    expect(screen.queryByRole('menu')).toBeNull();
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
