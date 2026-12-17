import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createUserAction, resetUserPasswordAction } from './actions';

const {
  adminCreateUser,
  adminUpdateUserById,
  auditInsert,
  createAdminClient,
  getCurrentUser,
  revalidatePath,
} = vi.hoisted(() => {
  const adminCreateUser = vi.fn();
  const adminUpdateUserById = vi.fn();
  const auditInsert = vi.fn();
  const adminClient = {
    auth: {
      admin: {
        createUser: adminCreateUser,
        updateUserById: adminUpdateUserById,
      },
    },
    from: vi.fn(() => ({ insert: auditInsert })),
  };

  return {
    adminCreateUser,
    adminUpdateUserById,
    auditInsert,
    createAdminClient: vi.fn(() => adminClient),
    getCurrentUser: vi.fn(),
    revalidatePath: vi.fn(),
  };
});

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/auth/temporary-password', () => ({
  generateTemporaryPassword: () => 'aB2c-D3ef-Gh4j',
}));

function userForm() {
  const formData = new FormData();
  formData.set('email', 'ana@example.test');
  formData.set('full_name', 'Ana Admin');
  formData.set('role', 'seller');
  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue({
    id: '11111111-1111-4111-8111-111111111111',
    permissions: ['users.manage'],
  });
  adminCreateUser.mockResolvedValue({
    data: { user: { id: '22222222-2222-4222-8222-222222222222' } },
    error: null,
  });
  adminUpdateUserById.mockResolvedValue({
    data: { user: { id: '33333333-3333-4333-8333-333333333333' } },
    error: null,
  });
  auditInsert.mockResolvedValue({ error: null });
});

describe('createUserAction', () => {
  it('generates and returns a temporary password without auditing it', async () => {
    const result = await createUserAction(null, userForm());

    expect(adminCreateUser).toHaveBeenCalledWith({
      email: 'ana@example.test',
      password: 'aB2c-D3ef-Gh4j',
      email_confirm: true,
      app_metadata: {
        role: 'seller',
        created_by: '11111111-1111-4111-8111-111111111111',
      },
      user_metadata: { full_name: 'Ana Admin' },
    });
    expect(result).toEqual({
      ok: true,
      temporaryPassword: 'aB2c-D3ef-Gh4j',
    });
    expect(auditInsert).toHaveBeenCalledWith({
      actor_id: '11111111-1111-4111-8111-111111111111',
      action: 'user_created',
      table_name: 'profiles',
      record_id: '22222222-2222-4222-8222-222222222222',
      old: null,
      new: {
        email: 'ana@example.test',
        full_name: 'Ana Admin',
        role: 'seller',
      },
    });
    expect(JSON.stringify(auditInsert.mock.calls)).not.toContain(
      'aB2c-D3ef-Gh4j',
    );
  });

  it('returns inline field errors without requiring a password field', async () => {
    const result = await createUserAction(null, new FormData());

    expect(result?.fieldErrors).toMatchObject({
      email: expect.any(Array),
      full_name: expect.any(Array),
      role: expect.any(Array),
    });
    expect(adminCreateUser).not.toHaveBeenCalled();
  });
});

describe('resetUserPasswordAction', () => {
  it('requires users.manage permission', async () => {
    getCurrentUser.mockResolvedValue({ id: 'admin', permissions: [] });

    const result = await resetUserPasswordAction('other-user');

    expect(result?.error).toBe(ptBR.settings.users.noManagePermission);
    expect(adminUpdateUserById).not.toHaveBeenCalled();
  });

  it('refuses to reset the current user password', async () => {
    getCurrentUser.mockResolvedValue({
      id: 'current-user',
      permissions: ['users.manage'],
    });

    const result = await resetUserPasswordAction('current-user');

    expect(result?.error).toBe('Use Alterar senha no seu menu.');
    expect(adminUpdateUserById).not.toHaveBeenCalled();
  });

  it('resets another user and audits no password value', async () => {
    const result = await resetUserPasswordAction('other-user');

    expect(adminUpdateUserById).toHaveBeenCalledWith('other-user', {
      password: 'aB2c-D3ef-Gh4j',
    });
    expect(result).toEqual({
      ok: true,
      temporaryPassword: 'aB2c-D3ef-Gh4j',
    });
    expect(auditInsert).toHaveBeenCalledWith({
      actor_id: '11111111-1111-4111-8111-111111111111',
      action: 'user_password_reset',
      table_name: 'profiles',
      record_id: 'other-user',
      old: null,
      new: null,
    });
    expect(JSON.stringify(auditInsert.mock.calls)).not.toContain(
      'aB2c-D3ef-Gh4j',
    );
  });
});
