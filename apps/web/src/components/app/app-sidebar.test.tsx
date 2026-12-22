// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@/test-utils';
import type { CurrentUser } from '@/lib/auth/current-user';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSidebar } from './app-sidebar';

const mocks = vi.hoisted(() => ({
  appUserMenu: vi.fn(),
  usePathname: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: mocks.usePathname,
}));

vi.mock('./app-user-menu', () => ({
  AppUserMenu: (props: Record<string, unknown>) => {
    mocks.appUserMenu(props);
    return (
      <button aria-label="Menu do usuário" type="button">
        Avatar
      </button>
    );
  },
}));

afterEach(cleanup);

beforeEach(() => {
  mocks.usePathname.mockReturnValue('/conversas');
  mocks.appUserMenu.mockClear();
});

const user: CurrentUser = {
  email: 'admin@example.test',
  fullName: 'Ana Costa',
  id: 'user-1',
  permissions: ['ai.configure', 'settings.edit'],
  roleKey: 'admin',
  roleName: 'Administradora',
};

describe('AppSidebar', () => {
  it('passes the qualified stage id to the account menu', () => {
    render(<AppSidebar qualifiedStageId="qualified-stage-1" user={user} />);

    expect(mocks.appUserMenu).toHaveBeenCalledWith(
      expect.objectContaining({
        qualifiedStageId: 'qualified-stage-1',
        user,
      }),
    );
  });

  it('labels the navigation and keeps its route order and bottom group', () => {
    render(<AppSidebar user={user} />);

    const sidebar = screen.getByRole('complementary');
    const logo = within(sidebar).getByRole('link', { name: 'Zenthor EV' });
    const nav = within(sidebar).getByRole('navigation', {
      name: 'Navegação principal',
    });
    const navLinks = within(nav).getAllByRole('link');

    expect(logo.getAttribute('href')).toBe('/conversas');
    expect(logo.getAttribute('aria-label')).toBe('Zenthor EV');
    expect(navLinks.map((link) => link.textContent?.trim())).toEqual([
      'Conversas',
      'Contatos',
      'Pipeline',
      'Agenda',
      'Tarefas',
      'Estoque',
      'Painel',
      'IA',
    ]);
    expect(navLinks[0]?.getAttribute('aria-current')).toBe('page');

    const settings = within(sidebar).getByRole('link', { name: 'Ajustes' });
    const accountTrigger = within(sidebar).getByRole('button', {
      name: 'Menu do usuário',
    });
    expect(within(nav).queryByRole('link', { name: 'Ajustes' })).toBeNull();
    expect(settings.parentElement?.contains(accountTrigger)).toBe(true);
  });

  it('insets the nav and bottom group instead of padding the aside', () => {
    render(<AppSidebar user={user} />);

    const sidebar = screen.getByRole('complementary');
    const nav = within(sidebar).getByRole('navigation', {
      name: 'Navegação principal',
    });
    const settings = within(sidebar).getByRole('link', { name: 'Ajustes' });
    const bottomGroup = settings.parentElement;

    expect(
      Array.from(sidebar.classList).some((className) =>
        className.startsWith('px-'),
      ),
    ).toBe(false);
    expect(nav.classList.contains('px-2')).toBe(true);
    expect(bottomGroup?.classList.contains('px-2')).toBe(true);
  });

  it('layers the sidebar above pinned form footers', () => {
    render(<AppSidebar user={user} />);

    expect(screen.getByRole('complementary').classList.contains('z-20')).toBe(
      true,
    );
  });

  it('keeps nested route matching for the active item', () => {
    mocks.usePathname.mockReturnValue('/contatos/contato-1');
    render(<AppSidebar user={user} />);

    expect(
      screen
        .getByRole('link', { name: 'Contatos' })
        .getAttribute('aria-current'),
    ).toBe('page');
  });
});
