'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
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
  className?: string;
};

function NavigationLinks({
  items,
  pathname,
  onNavigate,
  className,
}: NavigationLinksProps) {
  return (
    <nav
      aria-label={ptBR.shell.primaryNavigation}
      className={cn('flex-1 p-3', className)}
    >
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

  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  return (
    <>
      <aside className="hidden w-64 shrink-0 flex-col border-r border-neutral-200 bg-white md:flex">
        <div className="flex h-16 items-center px-6 text-lg font-semibold text-neutral-950">
          {ptBR.shell.brand}
        </div>
        <NavigationLinks items={items} pathname={pathname} />
      </aside>

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetTrigger asChild>
          <Button
            aria-label={ptBR.shell.openMenu}
            className="fixed left-3 top-3 z-30 md:hidden"
            size="icon"
            type="button"
            variant="outline"
          >
            <Menu aria-hidden="true" />
          </Button>
        </SheetTrigger>
        <SheetContent
          closeLabel={ptBR.shell.closeMenu}
          className="flex min-h-0 flex-col gap-0 p-0"
          side="left"
        >
          <div className="flex h-16 shrink-0 items-center px-5">
            <SheetTitle>{ptBR.shell.brand}</SheetTitle>
          </div>
          <NavigationLinks
            className="min-h-0 overflow-y-auto"
            items={items}
            onNavigate={() => setIsOpen(false)}
            pathname={pathname}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
