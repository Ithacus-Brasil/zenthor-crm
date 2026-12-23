// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { ptBR } from '@/lib/i18n/pt-BR';
import { NewUserAction, UsersTable } from './users-forms';

const {
  createUserAction,
  notifyError,
  notifySuccess,
  refresh,
  resetUserPasswordAction,
  updateUserActiveAction,
  updateUserRoleAction,
} = vi.hoisted(() => ({
  createUserAction: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  refresh: vi.fn(),
  resetUserPasswordAction: vi.fn(),
  updateUserActiveAction: vi.fn(),
  updateUserRoleAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
}));
vi.mock('@/lib/notify', () => ({
  notify: { error: notifyError, success: notifySuccess },
}));
vi.mock('@/app/(app)/ajustes/actions', () => ({
  createUserAction,
  resetUserPasswordAction,
  updateUserActiveAction,
  updateUserRoleAction,
}));

const profiles = [
  {
    id: 'current-user',
    full_name: 'Usuário atual',
    email: 'current@example.test',
    role_key: 'manager',
    active: true,
  },
  {
    id: 'active-user',
    full_name: 'Ana Souza',
    email: 'ana@example.test',
    role_key: 'seller',
    active: true,
  },
  {
    id: 'inactive-user',
    full_name: 'Bruno Lima',
    email: 'bruno@example.test',
    role_key: 'admin',
    active: false,
  },
];

const roles = [
  { key: 'manager', name_pt: 'Gerente', is_system: true },
  { key: 'z_custom', name_pt: 'Zelador', is_system: false },
  { key: 'seller', name_pt: 'Vendedor', is_system: true },
  { key: 'admin', name_pt: 'Administrador', is_system: true },
  { key: 'a_custom', name_pt: 'Consultor', is_system: false },
];

const temporaryPassword = 'Ab3x-D7km-P9tq';

function usersTable() {
  return (
    <UsersTable
      currentUserId="current-user"
      profiles={profiles}
      roles={roles}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn(),
  });
  createUserAction.mockResolvedValue({
    ok: true,
    temporaryPassword,
  });
  resetUserPasswordAction.mockResolvedValue({
    ok: true,
    temporaryPassword,
  });
  updateUserActiveAction.mockResolvedValue({ ok: true });
  updateUserRoleAction.mockResolvedValue({ ok: true });
});

afterEach(() => {
  cleanup();
});

describe('UsersTable', () => {
  it('marks the current user and omits their row actions', () => {
    render(usersTable());

    expect(screen.getByText('Você')).toBeTruthy();
    expect(screen.getByText('Gerente')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Ações para Usuário atual' }),
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Ações para Ana Souza' }),
    ).toBeTruthy();
    expect(screen.getAllByText('Ativo')).toHaveLength(2);
    expect(screen.getByText('Inativo')).toBeTruthy();
  });

  it('uses the database name for a custom profile', () => {
    render(
      <UsersTable
        currentUserId="custom-user"
        profiles={[
          ...profiles,
          {
            id: 'custom-user',
            full_name: 'Carla Costa',
            email: 'carla@example.test',
            role_key: 'a_custom',
            active: true,
          },
        ]}
        roles={roles}
      />,
    );

    expect(screen.getByText('Consultor')).toBeTruthy();
  });

  it('saves a role immediately and shows the success toast', async () => {
    const user = userEvent.setup();
    render(usersTable());

    await user.click(
      screen.getByRole('combobox', { name: 'Perfil: Ana Souza' }),
    );
    await user.click(screen.getByRole('option', { name: 'Administrador' }));

    await waitFor(() => expect(updateUserRoleAction).toHaveBeenCalledOnce());
    expect(updateUserRoleAction.mock.calls[0]?.[0]).toBe('active-user');
    expect(updateUserRoleAction.mock.calls[0]?.[2].get('role')).toBe('admin');
    expect(notifySuccess).toHaveBeenCalledWith(ptBR.settings.users.roleSaved);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('reverts the role when saving fails', async () => {
    const user = userEvent.setup();
    updateUserRoleAction.mockResolvedValueOnce({
      error: ptBR.settings.users.roleError,
    });
    render(usersTable());

    const roleSelect = screen.getByRole('combobox', {
      name: 'Perfil: Ana Souza',
    });
    await user.click(roleSelect);
    await user.click(screen.getByRole('option', { name: 'Administrador' }));

    await waitFor(() => expect(roleSelect.textContent).toContain('Vendedor'));
    expect(notifyError).toHaveBeenCalledWith(ptBR.settings.users.roleError);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('asks before deactivating a user and leaves them unchanged on cancel', async () => {
    const user = userEvent.setup();
    render(usersTable());

    const menuTrigger = screen.getByRole('button', {
      name: 'Ações para Ana Souza',
    });
    await user.click(menuTrigger);
    await user.click(screen.getByRole('menuitem', { name: 'Desativar' }));

    expect(
      screen.getByText('Ana Souza perde o acesso ao CRM imediatamente.'),
    ).toBeTruthy();
    expect(updateUserActiveAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(updateUserActiveAction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(menuTrigger);
  });

  it('reactivates without a confirmation dialog', async () => {
    const user = userEvent.setup();
    render(usersTable());

    await user.click(
      screen.getByRole('button', { name: 'Ações para Bruno Lima' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Reativar' }));

    await waitFor(() =>
      expect(updateUserActiveAction).toHaveBeenCalledWith(
        'inactive-user',
        true,
        null,
        expect.any(FormData),
      ),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(notifySuccess).toHaveBeenCalledWith(
      ptBR.settings.users.userReactivated,
    );
  });

  it('confirms password reset before showing the generated password', async () => {
    const user = userEvent.setup();
    render(usersTable());

    const menuTrigger = screen.getByRole('button', {
      name: 'Ações para Ana Souza',
    });
    await user.click(menuTrigger);
    await user.click(screen.getByRole('menuitem', { name: 'Redefinir senha' }));
    expect(
      screen.getByText(
        'Gerar uma nova senha temporária para Ana Souza? A senha atual deixa de funcionar.',
      ),
    ).toBeTruthy();
    expect(resetUserPasswordAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Redefinir senha' }));
    await waitFor(() =>
      expect(resetUserPasswordAction).toHaveBeenCalledWith('active-user'),
    );
    expect(
      screen.getByRole('heading', { name: 'Senha temporária de Ana Souza' }),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(document.activeElement).toBe(menuTrigger);
  });
});

describe('NewUserAction', () => {
  it('lists database role names in built-in and alphabetical order', async () => {
    const user = userEvent.setup();
    render(<NewUserAction roles={roles} />);

    await user.click(screen.getByRole('button', { name: 'Novo usuário' }));
    await user.click(screen.getByRole('combobox', { name: 'Perfil' }));

    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Administrador', 'Gerente', 'Vendedor', 'Consultor', 'Zelador']);
  });

  it('shows inline errors when the required fields are empty', async () => {
    const user = userEvent.setup();
    createUserAction.mockResolvedValueOnce({
      error: 'Informe os dados do usuário.',
      fieldErrors: {
        full_name: ['Informe o nome.'],
        email: ['Informe um e-mail válido.'],
      },
    });
    render(<NewUserAction roles={roles} />);

    await user.click(screen.getByRole('button', { name: 'Novo usuário' }));
    await user.click(screen.getByRole('button', { name: 'Criar usuário' }));

    await waitFor(() => expect(createUserAction).toHaveBeenCalledOnce());
    expect(screen.getByText('Informe o nome.')).toBeTruthy();
    expect(screen.getByText('Informe um e-mail válido.')).toBeTruthy();
    expect(
      screen
        .getByRole('textbox', { name: /^Nome/ })
        .getAttribute('aria-invalid'),
    ).toBe('true');
    expect(
      screen
        .getByRole('textbox', { name: /^E-mail/ })
        .getAttribute('aria-invalid'),
    ).toBe('true');
  });

  it('reveals the generated password, copies it, and clears it when closed', async () => {
    const user = userEvent.setup();
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    const originalClipboard = Object.getOwnPropertyDescriptor(
      navigator,
      'clipboard',
    );
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: clipboard,
    });
    render(<NewUserAction roles={roles} />);

    await user.click(screen.getByRole('button', { name: 'Novo usuário' }));
    await user.type(
      screen.getByRole('textbox', { name: /^Nome/ }),
      'Ana Costa',
    );
    await user.type(
      screen.getByRole('textbox', { name: /^E-mail/ }),
      'ana.costa@example.test',
    );
    await user.click(screen.getByRole('button', { name: 'Criar usuário' }));

    const passwordField = await screen.findByLabelText('Senha temporária');
    expect((passwordField as HTMLInputElement).value).toBe(temporaryPassword);
    expect(
      screen.getByText(
        'Envie esta senha para a pessoa. Ela não será mostrada de novo. Peça para trocar em Avatar › Alterar senha no primeiro acesso.',
      ),
    ).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(clipboard.writeText).toHaveBeenCalledWith(temporaryPassword);
    expect(notifySuccess).toHaveBeenCalledWith('Senha copiada.');

    await user.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(screen.queryByDisplayValue(temporaryPassword)).toBeNull();

    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', originalClipboard);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('selects the password field when clipboard access fails', async () => {
    const user = userEvent.setup();
    const clipboard = { writeText: vi.fn().mockRejectedValue(new Error()) };
    const originalClipboard = Object.getOwnPropertyDescriptor(
      navigator,
      'clipboard',
    );
    const select = vi
      .spyOn(HTMLInputElement.prototype, 'select')
      .mockImplementation(() => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: clipboard,
    });
    render(<NewUserAction roles={roles} />);

    await user.click(screen.getByRole('button', { name: 'Novo usuário' }));
    await user.type(
      screen.getByRole('textbox', { name: /^Nome/ }),
      'Ana Costa',
    );
    await user.type(
      screen.getByRole('textbox', { name: /^E-mail/ }),
      'ana.costa@example.test',
    );
    await user.click(screen.getByRole('button', { name: 'Criar usuário' }));
    await screen.findByLabelText('Senha temporária');
    await user.click(screen.getByRole('button', { name: 'Copiar' }));

    await waitFor(() => expect(select).toHaveBeenCalledOnce());

    if (originalClipboard) {
      Object.defineProperty(navigator, 'clipboard', originalClipboard);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
    select.mockRestore();
  });
});
