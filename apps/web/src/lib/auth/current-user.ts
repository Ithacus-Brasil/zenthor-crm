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

export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('active, email, full_name, role_key')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile?.active) {
    await supabase.auth.signOut();
    redirect('/login?error=inactive');
  }

  const [{ data: role }, { data: rolePermissions }] = await Promise.all([
    supabase
      .from('roles')
      .select('name_pt')
      .eq('key', profile.role_key)
      .maybeSingle(),
    supabase
      .from('role_permissions')
      .select('permission_key')
      .eq('role_key', profile.role_key),
  ]);

  return {
    id: user.id,
    fullName: profile.full_name,
    email: profile.email ?? user.email ?? '',
    roleKey: profile.role_key,
    roleName: role?.name_pt ?? '',
    permissions:
      rolePermissions?.map(({ permission_key }) => permission_key) ?? [],
  };
});
