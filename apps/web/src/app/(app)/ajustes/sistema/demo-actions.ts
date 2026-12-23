'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';
import { parseDemoDataCounts, type DemoDataCounts } from '@/lib/demo-data';
import { createClient } from '@/lib/supabase/server';

type RemoveDemoDataResult = { counts: DemoDataCounts } | { error: string };

export async function removeDemoDataAction(
  confirmation: string,
): Promise<RemoveDemoDataResult> {
  const user = await getCurrentUser();
  if (!user.permissions.includes('system.manage')) {
    return { error: ptBR.settings.system.demoData.permissionError };
  }
  if (confirmation !== 'REMOVER') {
    return { error: ptBR.settings.system.demoData.confirmationRequired };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('remove_demo_data');
  const counts = error ? null : parseDemoDataCounts(data);
  if (!counts) {
    return { error: ptBR.settings.system.demoData.removeError };
  }

  revalidatePath('/ajustes/sistema');
  revalidatePath('/painel');
  revalidatePath('/pipeline');
  revalidatePath('/contatos');

  return { counts };
}
