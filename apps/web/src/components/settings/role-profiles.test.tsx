// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  groupPermissionsByArea,
  RoleProfiles,
  type ProfilePermission,
} from './role-profiles';

const mocks = vi.hoisted(() => ({
  createRoleAction: vi.fn(),
  deleteRoleAction: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  refresh: vi.fn(),
  renameRoleAction: vi.fn(),
  setRolePermissionAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock('@/lib/notify', () => ({
  notify: { error: mocks.notifyError, success: mocks.notifySuccess },
}));
vi.mock('@/app/(app)/ajustes/role-actions', () => ({
  createRoleAction: mocks.createRoleAction,
  deleteRoleAction: mocks.deleteRoleAction,
  renameRoleAction: mocks.renameRoleAction,
  setRolePermissionAction: mocks.setRolePermissionAction,
}));

const roles = [
  { key: 'seller', name_pt: 'Vendedor', is_system: true },
  { key: 'admin', name_pt: 'Administrador', is_system: true },
  { key: 'custom_role', name_pt: 'Equipe', is_system: false },
];

const permissions: ProfilePermission[] = [
  {
    key: 'contacts.view_all',
    area: 'contacts',
    label_pt: 'Ver todos os contatos',
    description_pt: 'Vê contatos de todos os vendedores.',
    position: 1,
    requires: [],
  },
  {
    key: 'inventory.edit',
    area: 'inventory',
    label_pt: 'Editar estoque',
    description_pt: 'Edita informações e estoque.',
    position: 1,
    requires: [],
  },
  {
    key: 'prices.edit',
    area: 'inventory',
    label_pt: 'Editar preços',
    description_pt: 'Edita preços de produtos.',
    position: 2,
    requires: ['inventory.edit'],
  },
  {
    key: 'system.manage',
    area: 'system',
    label_pt: 'Gerenciar sistema',
    description_pt: 'Acessa os dados do sistema.',
    position: 2,
    requires: [],
  },
];

function renderRoleProfiles() {
  return render(
    <RoleProfiles
      permissions={permissions}
      rolePermissions={[]}
      roles={roles}
      userCounts={{ admin: 1, seller: 1, custom_role: 2 }}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createRoleAction.mockResolvedValue({
    ok: true,
    roleKey: 'perfil_novo123456',
  });
  mocks.deleteRoleAction.mockResolvedValue({ ok: true });
  mocks.renameRoleAction.mockResolvedValue({ ok: true });
  mocks.setRolePermissionAction.mockResolvedValue({ ok: true });
});

afterEach(() => cleanup());

describe('RoleProfiles', () => {
  it('locks every admin permission on and explains the admin behavior', () => {
    renderRoleProfiles();

    expect(screen.getByText(ptBR.settings.profiles.adminNotice)).toBeTruthy();
    for (const toggle of screen.getAllByRole('switch')) {
      expect(toggle.getAttribute('aria-checked')).toBe('true');
      expect(toggle.hasAttribute('disabled')).toBe(true);
    }
  });

  it('rolls back an optimistic permission toggle when saving fails', async () => {
    const user = userEvent.setup();
    mocks.setRolePermissionAction.mockResolvedValueOnce({
      error: ptBR.settings.profiles.permissionSaveError,
    });
    renderRoleProfiles();

    await user.click(screen.getByRole('button', { name: 'Vendedor' }));
    const toggle = screen.getByRole('switch', {
      name: 'Ver todos os contatos',
    });
    await user.click(toggle);

    await waitFor(() =>
      expect(toggle.getAttribute('aria-checked')).toBe('false'),
    );
    expect(mocks.setRolePermissionAction).toHaveBeenCalledWith(
      'seller',
      'contacts.view_all',
      true,
    );
    expect(mocks.notifyError).toHaveBeenCalledWith(
      ptBR.settings.profiles.permissionSaveError,
    );
  });

  it('shows the included permission and refreshes grants after a toggle', async () => {
    const user = userEvent.setup();
    mocks.setRolePermissionAction.mockResolvedValueOnce({
      ok: true,
      rolePermissions: [
        { role_key: 'seller', permission_key: 'prices.edit' },
        { role_key: 'seller', permission_key: 'inventory.edit' },
      ],
    });
    renderRoleProfiles();

    await user.click(screen.getByRole('button', { name: 'Vendedor' }));
    expect(screen.getByText('Inclui: Editar estoque')).not.toBeNull();

    await user.click(screen.getByRole('switch', { name: 'Editar preços' }));

    await waitFor(() => {
      expect(
        screen
          .getByRole('switch', { name: 'Editar preços' })
          .getAttribute('aria-checked'),
      ).toBe('true');
      expect(
        screen
          .getByRole('switch', { name: 'Editar estoque' })
          .getAttribute('aria-checked'),
      ).toBe('true');
    });
  });

  it('disables deletion and exposes the in-use tooltip', async () => {
    const user = userEvent.setup();
    renderRoleProfiles();

    await user.click(screen.getByRole('button', { name: 'Equipe' }));
    const deleteButton = screen.getByRole('button', {
      name: ptBR.settings.profiles.delete,
    });

    expect(deleteButton.hasAttribute('disabled')).toBe(true);
    expect(
      document.querySelector(
        `[title="${ptBR.settings.profiles.deleteDisabled}"]`,
      ),
    ).not.toBeNull();
    expect(mocks.deleteRoleAction).not.toHaveBeenCalled();
  });

  it('groups unknown permission areas under Outros', () => {
    const groups = groupPermissionsByArea([
      {
        key: 'future.permission',
        area: 'future_area',
        label_pt: 'Permissão futura',
        description_pt: 'Uma permissão de uma área ainda desconhecida.',
        position: 1,
        requires: [],
      },
    ]);

    expect(groups).toEqual([
      {
        area: 'other',
        label: 'Outros',
        permissions: [expect.objectContaining({ key: 'future.permission' })],
      },
    ]);
  });
});
