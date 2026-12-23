import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCurrentUser } from './current-user';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  from: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock('react', () => ({ cache: (callback: unknown) => callback }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

function profileQuery(roleKey: string) {
  const query = {
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: {
        active: true,
        email: 'ana@example.test',
        full_name: 'Ana',
        role_key: roleKey,
      },
    }),
    select: vi.fn(),
  };
  query.eq.mockReturnValue(query);
  query.select.mockReturnValue(query);
  return query;
}

function roleQuery() {
  const query = {
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: { name_pt: 'Administrador' },
    }),
    select: vi.fn(),
  };
  query.eq.mockReturnValue(query);
  query.select.mockReturnValue(query);
  return query;
}

function setClient(roleKey: string, permissionKeys: string[]) {
  const profiles = profileQuery(roleKey);
  const roles = roleQuery();
  const permissionsQuery = {
    select: vi.fn().mockResolvedValue({
      data: permissionKeys.map((key) => ({ key })),
    }),
  };
  const rolePermissionsQuery = {
    select: vi.fn(() => ({
      eq: vi.fn().mockResolvedValue({
        data: permissionKeys.map((permission_key) => ({ permission_key })),
      }),
    })),
  };
  mocks.from.mockImplementation((table: string) => {
    if (table === 'profiles') return profiles;
    if (table === 'roles') return roles;
    if (table === 'permissions') return permissionsQuery;
    return rolePermissionsQuery;
  });
  mocks.createClient.mockResolvedValue({
    auth: { getUser: mocks.getUser },
    from: mocks.from,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({
    data: { user: { id: 'user-1', email: 'ana@example.test' } },
  });
});

describe('getCurrentUser permissions', () => {
  it('loads every permission key from permissions for admin', async () => {
    setClient('admin', ['contacts.view_all', 'system.manage']);

    await expect(getCurrentUser()).resolves.toMatchObject({
      roleKey: 'admin',
      permissions: ['contacts.view_all', 'system.manage'],
    });

    expect(mocks.from).toHaveBeenCalledWith('permissions');
    expect(mocks.from).not.toHaveBeenCalledWith('role_permissions');
  });

  it('loads non-admin permissions from role_permissions', async () => {
    setClient('custom_sales', ['contacts.claim']);

    await expect(getCurrentUser()).resolves.toMatchObject({
      roleKey: 'custom_sales',
      permissions: ['contacts.claim'],
    });

    expect(mocks.from).toHaveBeenCalledWith('role_permissions');
    expect(mocks.from).not.toHaveBeenCalledWith('permissions');
  });
});
