'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Bot } from 'lucide-react';
import { AiTestChatPanel } from '@/components/ai/ai-test-chat-panel';
import { SubNavLayout } from '@/components/app/sub-nav-layout';
import { ptBR } from '@/lib/i18n/pt-BR';
import { aiNavGroups } from '@/lib/ai/navigation';
import type { SubNavGroup } from '@/lib/navigation';

const navGroups: SubNavGroup[] = [
  {
    label: '',
    items: [
      { href: '/ia', label: ptBR.aiSettings.navigation.overview, exact: true },
    ],
  },
  ...aiNavGroups,
];

export function AiLayoutClient({
  children,
  enabled,
}: Readonly<{ children: ReactNode; enabled: boolean }>) {
  const pathname = usePathname();

  return (
    <SubNavLayout
      contentClassName="overflow-hidden bg-fundo px-0 py-0"
      groups={navGroups}
      icon={Bot}
      navigationLabel={ptBR.aiSettings.navigation.ariaLabel}
      title={ptBR.aiSettings.navigation.title}
      width="ai"
    >
      <div className="flex h-full min-h-0 min-w-0">
        <main
          className="h-full min-h-0 min-w-0 flex-1 overflow-y-auto bg-fundo px-4 pt-4 pb-8 sm:px-8 sm:pt-6 sm:pb-10"
          data-layout-origin
          data-layout-scroll
        >
          {children}
        </main>
        <AiTestChatPanel
          enabled={enabled}
          visible={pathname !== '/ia/registros'}
        />
      </div>
    </SubNavLayout>
  );
}
