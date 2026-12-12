import type { ReactNode } from 'react';
import { SubNavLayout } from '@/components/app/sub-nav-layout';
import { WhatsappDisconnectedBanner } from '@/components/app/whatsapp-disconnected-banner';
import { ptBR } from '@/lib/i18n/pt-BR';
import { visibleSettingsGroups } from '@/lib/settings/navigation';
import { requireAccess } from '@/lib/auth/require-access';

export default async function SettingsLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const user = await requireAccess('/ajustes');

  return (
    <SubNavLayout
      contentHeader={
        <WhatsappDisconnectedBanner
          canManageWhatsapp={user.permissions.includes('whatsapp.manage')}
        />
      }
      groups={visibleSettingsGroups(user.permissions)}
      navigationLabel={ptBR.settings.nav.subnavLabel}
      title={ptBR.nav.ajustes}
    >
      {children}
    </SubNavLayout>
  );
}
