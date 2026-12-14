'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { WhatsappDisconnectedBanner } from '@/components/app/whatsapp-disconnected-banner';

type AppContentLayoutProps = {
  canManageWhatsapp: boolean;
  children: ReactNode;
};

export function AppContentLayout({
  canManageWhatsapp,
  children,
}: AppContentLayoutProps) {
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
      <div className="h-full min-h-0 min-w-0 w-full flex-1 overflow-hidden">
        {children}
      </div>
    );
  }

  if (hasSubNavigation) {
    return (
      <div className="h-full min-h-0 min-w-0 w-full flex-1">{children}</div>
    );
  }

  return (
    <div className="h-full min-h-0 min-w-0 w-full flex-1 overflow-y-auto bg-fundo px-8 py-6">
      <WhatsappDisconnectedBanner canManageWhatsapp={canManageWhatsapp} />
      <div className="w-full min-w-0">{children}</div>
    </div>
  );
}
