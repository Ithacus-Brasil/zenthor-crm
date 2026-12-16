'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { CurrentUser } from '@/lib/auth/current-user';
import { cn } from '@/lib/utils';
import { ptBR } from '@/lib/i18n/pt-BR';
import { visibleNavItems, type NavItem } from '@/lib/navigation';
import type { NotificationItem } from '@/lib/notifications/types';
import { BrandSymbol } from './brand-symbol';
import { AppUserMenu } from './app-user-menu';

type AppSidebarProps = {
  initialNotifications?: NotificationItem[];
  initialUnreadCount?: number;
  user: CurrentUser;
};

function SidebarLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const Icon = item.icon;
  const isActive =
    pathname === item.href || pathname.startsWith(`${item.href}/`);

  return (
    <Link
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        'relative flex h-12 w-[76px] shrink-0 flex-col items-center justify-center gap-1 rounded-control px-0 text-center text-[11px] font-medium leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-branco',
        isActive
          ? 'bg-branco/12 text-branco'
          : 'text-faixa/75 hover:text-faixa',
      )}
      href={item.href}
    >
      {isActive ? (
        <span
          aria-hidden="true"
          className="absolute left-0 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-r-full bg-verde"
        />
      ) : null}
      <Icon aria-hidden="true" size={20} strokeWidth={2} />
      <span className="max-w-full truncate">{item.label}</span>
    </Link>
  );
}

export function AppSidebar({
  initialNotifications,
  initialUnreadCount,
  user,
}: AppSidebarProps) {
  const pathname = usePathname();
  const items = visibleNavItems(user.permissions);
  const settings = items.find(({ href }) => href === '/ajustes');
  const primaryItems = items.filter(({ href }) => href !== '/ajustes');

  return (
    <aside className="flex h-screen w-[88px] shrink-0 flex-col items-center bg-marinho px-3 py-5">
      <Link
        aria-label="Zenthor EV"
        className="mb-5 flex h-11 w-full shrink-0 items-center justify-center"
        href="/conversas"
      >
        <BrandSymbol height={38} variant="negative" width={40} />
      </Link>
      <nav
        aria-label={ptBR.shell.primaryNavigation}
        className="flex min-h-0 w-full flex-1 flex-col items-center gap-[15px] overflow-y-auto overflow-x-hidden"
      >
        {primaryItems.map((item) => (
          <SidebarLink item={item} key={item.href} pathname={pathname} />
        ))}
      </nav>
      <div className="mt-4 flex w-full shrink-0 flex-col items-center gap-3">
        {settings ? <SidebarLink item={settings} pathname={pathname} /> : null}
        <AppUserMenu
          initialNotifications={initialNotifications}
          initialUnreadCount={initialUnreadCount}
          user={user}
        />
      </div>
    </aside>
  );
}
