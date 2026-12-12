'use server';

import { redirect } from 'next/navigation';
import { passwordChangeSchema } from '@/lib/auth/password-change-schema';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/server';

export type PasswordChangeActionState = {
  error: string | null;
  success: boolean;
};

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: 'local' });
  redirect('/login');
}

export async function changePasswordAction(
  _previousState: PasswordChangeActionState,
  formData: FormData,
): Promise<PasswordChangeActionState> {
  const result = passwordChangeSchema.safeParse({
    newPassword: formData.get('newPassword'),
    confirmPassword: formData.get('confirmPassword'),
  });

  if (!result.success) {
    return {
      error: result.error.issues[0]?.message ?? ptBR.shell.passwordUpdateError,
      success: false,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    password: result.data.newPassword,
  });

  if (error) {
    return { error: ptBR.shell.passwordUpdateError, success: false };
  }

  return { error: null, success: true };
}
