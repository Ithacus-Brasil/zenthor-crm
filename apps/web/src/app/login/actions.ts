'use server';

import { redirect } from 'next/navigation';
import { safeNextPath } from '@/lib/auth/redirect';
import { createClient } from '@/lib/supabase/server';

export type LoginActionState = {
  error: 'invalid' | 'inactive' | null;
  email: string;
};

export async function loginAction(
  _previousState: LoginActionState,
  formData: FormData,
): Promise<LoginActionState> {
  const email = formData.get('email');
  const password = formData.get('password');
  const next = formData.get('next');

  if (typeof email !== 'string' || typeof password !== 'string') {
    return { error: 'invalid', email: typeof email === 'string' ? email : '' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: 'invalid', email };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: 'invalid', email };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('active')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile?.active) {
    await supabase.auth.signOut();
    return { error: 'inactive', email };
  }

  redirect(safeNextPath(typeof next === 'string' ? next : null));
}
