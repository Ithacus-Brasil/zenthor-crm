import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  createRoleAction,
  deleteRoleAction,
  renameRoleAction,
  setRolePermissionAction,
} from './role-actions';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({
    permissions: ['users.manage'],
  });
  mocks.rpc.mockResolvedValue({ data: 'perfil_123456789abc', error: null });
  mocks.createClient.mockResolvedValue({ rpc: mocks.rpc });
});

describe('role actions', () => {
  it('creates a trimmed custom role through the RPC', async () => {
    await expect(createRoleAction('  Atendimento  ')).resolves.toEqual({
      ok: true,
      roleKey: 'perfil_123456789abc',
    });
    expect(mocks.rpc).toHaveBeenCalledWith('create_role', {
      p_name: 'Atendimento',
    });
  });

  it('maps duplicate-name errors to the specific message', async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: '23505', message: 'duplicate key' },
    });

    await expect(createRoleAction('Atendimento')).resolves.toEqual({
      error: ptBR.settings.profiles.duplicateName,
    });
  });

  it('maps role-in-use errors to the specific message', async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: '23503', message: 'role_in_use' },
    });

    await expect(deleteRoleAction('perfil_123')).resolves.toEqual({
      error: ptBR.settings.profiles.roleInUse,
    });
  });

  it('maps authorization errors to the generic permission message', async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'Permission denied' },
    });

    await expect(renameRoleAction('seller', 'Equipe')).resolves.toEqual({
      error: ptBR.settings.profiles.permissionError,
    });
  });

  it('requires users.manage before calling the database', async () => {
    mocks.getCurrentUser.mockResolvedValueOnce({ permissions: [] });

    await expect(
      setRolePermissionAction('seller', 'ai.configure', true),
    ).resolves.toEqual({
      error: ptBR.settings.profiles.permissionError,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('sets a permission through the RPC', async () => {
    await expect(
      setRolePermissionAction('seller', 'ai.configure', true),
    ).resolves.toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith('set_role_permission', {
      p_role: 'seller',
      p_permission: 'ai.configure',
      p_enabled: true,
    });
  });
});
