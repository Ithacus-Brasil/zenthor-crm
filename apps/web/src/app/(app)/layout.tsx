import type { ReactNode } from 'react';
import { AppSidebar } from '@/components/app/app-sidebar';
import { AppContentLayout } from '@/components/app/app-content-layout';
import { getCurrentUser } from '@/lib/auth/current-user';
import { loadNotifications } from '@/lib/notifications/page-data';

export const dynamic = 'force-dynamic';

export default async function AppLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const user = await getCurrentUser();
  const notifications = await loadNotifications(user.id);

  return (
    <div className="flex h-screen min-w-0 overflow-hidden bg-fundo">
      <AppSidebar
        initialNotifications={notifications.notifications}
        initialUnreadCount={notifications.unreadCount}
        user={user}
      />
      <main className="flex min-h-0 min-w-0 flex-1 bg-fundo">
        <AppContentLayout
          canManageWhatsapp={user.permissions.includes('whatsapp.manage')}
        >
          {children}
        </AppContentLayout>
      </main>
    </div>
  );
}
