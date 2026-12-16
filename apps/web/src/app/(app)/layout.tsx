import type { ReactNode } from 'react';
import { AppSidebar } from '@/components/app/app-sidebar';
import { AppContentLayout } from '@/components/app/app-content-layout';
import { WhatsappDisconnectedBanner } from '@/components/app/whatsapp-disconnected-banner';
import { loadAppShellData } from '@/lib/app-shell-data';

export const dynamic = 'force-dynamic';

export default async function AppLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const { initialNotifications, initialUnreadCount, user } =
    await loadAppShellData();

  return (
    <div className="flex h-screen min-w-0 overflow-hidden bg-fundo">
      <AppSidebar
        initialNotifications={initialNotifications}
        initialUnreadCount={initialUnreadCount}
        user={user}
      />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-fundo">
        <WhatsappDisconnectedBanner
          canManageWhatsapp={user.permissions.includes('whatsapp.manage')}
        />
        <AppContentLayout>{children}</AppContentLayout>
      </main>
    </div>
  );
}
