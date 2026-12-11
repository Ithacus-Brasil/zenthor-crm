import { requireAccess } from '@/lib/auth/require-access';
import { redirect } from 'next/navigation';

export default async function ConfiguracoesPage() {
  await requireAccess('/configuracoes');
  redirect('/configuracoes/loja');
}
