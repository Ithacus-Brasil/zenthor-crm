import { PlaceholderPage } from '@/components/app/placeholder-page';
import { ptBR } from '@/lib/i18n/pt-BR';
import { requireAccess } from '@/lib/auth/require-access';

export default async function ConfiguracoesPage() {
  await requireAccess('/configuracoes');

  return <PlaceholderPage title={ptBR.nav.configuracoes} />;
}
