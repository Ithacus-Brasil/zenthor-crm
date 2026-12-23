import type { ReactNode } from 'react';
import { AccountMenuProvider } from '@/components/app/account-menu-context';
import { AppSidebar } from '@/components/app/app-sidebar';
import { AppContentLayout } from '@/components/app/app-content-layout';
import { MobileTabBar } from '@/components/app/mobile-tab-bar';
import { WhatsappDisconnectedBanner } from '@/components/app/whatsapp-disconnected-banner';
import { loadAppShellData } from '@/lib/app-shell-data';

export const dynamic = 'force-dynamic';

export default async function AppLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const {
    initialNotifications,
    initialUnreadCount,
    initialWhatsAppStatus,
    qualifiedStageId,
    user,
  } = await loadAppShellData();

  return (
    <AccountMenuProvider
      initialNotifications={initialNotifications}
      initialUnreadCount={initialUnreadCount}
      qualifiedStageId={qualifiedStageId}
      user={user}
    >
      <div className="fixed inset-0 flex h-dvh min-w-0 overflow-hidden bg-fundo">
        <AppSidebar
          initialNotifications={initialNotifications}
          initialUnreadCount={initialUnreadCount}
          qualifiedStageId={qualifiedStageId}
          user={user}
        />
        <main className="mobile-tabbar-offset flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-fundo md:pb-0">
          <WhatsappDisconnectedBanner
            canManageWhatsapp={user.permissions.includes('whatsapp.manage')}
            initialStatus={initialWhatsAppStatus}
          />
          <AppContentLayout>{children}</AppContentLayout>
        </main>
        <MobileTabBar />
      </div>
    </AccountMenuProvider>
  );
}
