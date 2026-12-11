import type { ReactNode } from 'react';
import { AppSidebar } from '@/components/app/app-sidebar';
import { TopBar } from '@/components/app/top-bar';
import { getCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export default async function AppLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const user = await getCurrentUser();

  return (
    <div className="flex min-h-screen bg-neutral-50">
      <AppSidebar permissions={user.permissions} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar user={user} />
        <main className="flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
