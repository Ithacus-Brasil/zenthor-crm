import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export type CurrentUser = {
  id: string;
  fullName: string;
  email: string;
  roleKey: string;
  roleName: string;
  permissions: string[];
};

type CurrentUserLookup =
  | { status: 'authenticated'; user: CurrentUser }
  | { status: 'anonymous'; user: null }
  | { status: 'inactive'; user: null };

const lookupCurrentUser = cache(async (): Promise<CurrentUserLookup> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: 'anonymous', user: null };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('active, email, full_name, role_key')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile?.active) {
    await supabase.auth.signOut();
    return { status: 'inactive', user: null };
  }

  const permissionKeysPromise =
    profile.role_key === 'admin'
      ? supabase
          .from('permissions')
          .select('key')
          .then(({ data }) => (data ?? []).map(({ key }) => key))
      : supabase
          .from('role_permissions')
          .select('permission_key')
          .eq('role_key', profile.role_key)
          .then(({ data }) =>
            (data ?? []).map(({ permission_key }) => permission_key),
          );

  const [{ data: role }, permissions] = await Promise.all([
    supabase
      .from('roles')
      .select('name_pt')
      .eq('key', profile.role_key)
      .maybeSingle(),
    permissionKeysPromise,
  ]);

  return {
    status: 'authenticated',
    user: {
      id: user.id,
      fullName: profile.full_name,
      email: profile.email ?? user.email ?? '',
      roleKey: profile.role_key,
      roleName: role?.name_pt ?? '',
      permissions,
    },
  };
});

export const getOptionalCurrentUser = cache(async () => {
  const { user } = await lookupCurrentUser();
  return user;
});

export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const result = await lookupCurrentUser();

  if (result.status === 'anonymous') {
    redirect('/login');
  }
  if (result.status === 'inactive') {
    redirect('/login?error=inactive');
  }

  return result.user;
});
