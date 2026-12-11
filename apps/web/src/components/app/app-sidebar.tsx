'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ptBR } from '@/lib/i18n/pt-BR';
import { visibleNavItems, type NavItem } from '@/lib/navigation';

type AppSidebarProps = {
  permissions: string[];
};

type NavigationLinksProps = {
  items: NavItem[];
  pathname: string;
  onNavigate?: () => void;
};

function NavigationLinks({
  items,
  pathname,
  onNavigate,
}: NavigationLinksProps) {
  return (
    <nav aria-label={ptBR.shell.primaryNavigation} className="flex-1 p-3">
      <ul className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;

          return (
            <li key={item.href}>
              <Link
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors',
                  isActive
                    ? 'bg-neutral-100 font-medium text-neutral-950'
                    : 'text-neutral-600 hover:bg-neutral-50 hover:text-neutral-950',
                )}
                href={item.href}
                onClick={onNavigate}
              >
                <Icon aria-hidden="true" size={18} />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AppSidebar({ permissions }: AppSidebarProps) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const items = visibleNavItems(permissions);

  return (
    <>
      <aside className="hidden w-64 shrink-0 flex-col border-r border-neutral-200 bg-white md:flex">
        <div className="flex h-16 items-center px-6 text-lg font-semibold text-neutral-950">
          {ptBR.shell.brand}
        </div>
        <NavigationLinks items={items} pathname={pathname} />
      </aside>

      <Button
        aria-controls="mobile-app-sidebar"
        aria-expanded={isOpen}
        aria-label={ptBR.shell.openMenu}
        className="fixed left-3 top-3 z-40 md:hidden"
        onClick={() => setIsOpen(true)}
        size="icon"
        type="button"
        variant="outline"
      >
        <Menu aria-hidden="true" />
      </Button>

      {isOpen ? (
        <div
          aria-label={ptBR.shell.primaryNavigation}
          aria-modal="true"
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
        >
          <button
            aria-label={ptBR.shell.closeMenu}
            className="absolute inset-0 size-full bg-black/30"
            onClick={() => setIsOpen(false)}
            type="button"
          />
          <aside
            className="relative flex h-full w-72 max-w-[calc(100%-3rem)] flex-col border-r border-neutral-200 bg-white shadow-xl"
            id="mobile-app-sidebar"
          >
            <div className="flex h-16 items-center justify-between px-5 text-lg font-semibold text-neutral-950">
              {ptBR.shell.brand}
              <Button
                aria-label={ptBR.shell.closeMenu}
                onClick={() => setIsOpen(false)}
                size="icon"
                type="button"
                variant="ghost"
              >
                <X aria-hidden="true" />
              </Button>
            </div>
            <NavigationLinks
              items={items}
              onNavigate={() => setIsOpen(false)}
              pathname={pathname}
            />
          </aside>
        </div>
      ) : null}
    </>
  );
}
