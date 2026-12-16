import type { ReactNode } from 'react';
import { SubNavLayout } from '@/components/app/sub-nav-layout';
import { PageContainer } from '@/components/app/page-container';
import { ptBR } from '@/lib/i18n/pt-BR';
import { visibleSettingsGroups } from '@/lib/settings/navigation';
import { requireAccess } from '@/lib/auth/require-access';

export default async function SettingsLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const user = await requireAccess('/ajustes');

  return (
    <SubNavLayout
      contentClassName="settings-content"
      groups={visibleSettingsGroups(user.permissions)}
      navigationLabel={ptBR.settings.nav.subnavLabel}
      title={ptBR.nav.ajustes}
    >
      <PageContainer width="form">{children}</PageContainer>
    </SubNavLayout>
  );
}
