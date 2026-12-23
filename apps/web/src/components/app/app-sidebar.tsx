'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { CurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';
import { visibleNavItems } from '@/lib/navigation';
import type { NotificationItem } from '@/lib/notifications/types';
import { BrandSymbol } from './brand-symbol';
import { SidebarItem } from './sidebar-item';
import { AppUserMenu } from './app-user-menu';

type AppSidebarProps = {
  initialNotifications?: NotificationItem[];
  initialUnreadCount?: number;
  qualifiedStageId?: string | null;
  user: CurrentUser;
};

export function AppSidebar({
  initialNotifications,
  initialUnreadCount,
  qualifiedStageId,
  user,
}: AppSidebarProps) {
  const pathname = usePathname();
  const items = visibleNavItems(user.permissions);
  const settings = items.find(({ href }) => href === '/ajustes');
  const primaryItems = items.filter(({ href }) => href !== '/ajustes');

  return (
    <aside className="sidebar-shell sticky top-0 z-20 hidden h-dvh md:flex shrink-0 flex-col items-center bg-marinho pt-5 pb-4 compact:pt-3">
      <Link
        aria-label="Zenthor EV"
        className="sidebar-logo-size mb-6 flex short:mb-4 compact:mb-3 shrink-0 items-center justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-branco"
        href="/conversas"
      >
        <BrandSymbol height={38} variant="negative" width={40} />
      </Link>
      <nav
        aria-label={ptBR.shell.primaryNavigation}
        className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 sidebar-scroll overflow-x-hidden overflow-y-auto px-2"
      >
        {primaryItems.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <SidebarItem
              active={active}
              href={item.href}
              icon={item.icon}
              key={item.href}
              label={item.label}
            />
          );
        })}
      </nav>
      <div className="mt-auto flex w-full shrink-0 flex-col items-center gap-3 px-2 compact:gap-2">
        {settings ? (
          <SidebarItem
            active={
              pathname === settings.href ||
              pathname.startsWith(`${settings.href}/`)
            }
            href={settings.href}
            icon={settings.icon}
            label={settings.label}
          />
        ) : null}
        <AppUserMenu
          initialNotifications={initialNotifications}
          initialUnreadCount={initialUnreadCount}
          qualifiedStageId={qualifiedStageId ?? null}
          user={user}
        />
      </div>
    </aside>
  );
}
