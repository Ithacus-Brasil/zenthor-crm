import type { ReactNode } from 'react';
import { AppSidebar } from '@/components/app/app-sidebar';
import { WhatsappDisconnectedBanner } from '@/components/app/whatsapp-disconnected-banner';
import { getCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export default async function AppLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const user = await getCurrentUser();

  return (
    <div className="flex h-screen min-w-0 overflow-hidden bg-fundo">
      <AppSidebar user={user} />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-fundo">
        <WhatsappDisconnectedBanner
          canManageWhatsapp={user.permissions.includes('whatsapp.manage')}
        />
        <div className="min-w-0 flex-1 px-8 py-6">{children}</div>
      </main>
    </div>
  );
}
