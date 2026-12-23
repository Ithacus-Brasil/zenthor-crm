'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

type AppContentLayoutProps = {
  children: ReactNode;
};

export function AppContentLayout({ children }: AppContentLayoutProps) {
  const pathname = usePathname();
  const isConversations =
    pathname === '/conversas' || pathname.startsWith('/conversas/');
  const hasSubNavigation =
    pathname === '/ajustes' ||
    pathname.startsWith('/ajustes/') ||
    pathname === '/ia' ||
    pathname.startsWith('/ia/') ||
    pathname === '/contatos' ||
    pathname === '/contatos/listas' ||
    pathname.startsWith('/contatos/listas/') ||
    pathname === '/contatos/novo';

  if (isConversations) {
    return (
      <div
        className="min-h-0 min-w-0 w-full flex-1 overflow-hidden"
        data-layout-scroll
      >
        {children}
      </div>
    );
  }

  if (hasSubNavigation) {
    return (
      <div className="min-h-0 min-w-0 w-full flex-1 overflow-hidden">
        {children}
      </div>
    );
  }

  return (
    <div
      className="min-h-0 min-w-0 w-full flex-1 overflow-y-auto bg-fundo px-4 pt-4 pb-8 sm:px-8 sm:pt-6 sm:pb-10"
      data-layout-origin
      data-layout-scroll
    >
      <div className="h-full min-h-0 w-full min-w-0">{children}</div>
    </div>
  );
}
