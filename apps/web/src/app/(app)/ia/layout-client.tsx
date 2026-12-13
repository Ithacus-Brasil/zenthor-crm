'use client';

import type { ReactNode } from 'react';
import { Bot } from 'lucide-react';
import { SubNavLayout } from '@/components/app/sub-nav-layout';
import { ptBR } from '@/lib/i18n/pt-BR';
import { aiNavGroups } from '@/lib/ai/navigation';

export function AiLayoutClient({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <SubNavLayout
      groups={aiNavGroups}
      icon={Bot}
      navigationLabel={ptBR.aiSettings.navigation.ariaLabel}
      title={ptBR.aiSettings.navigation.title}
    >
      {children}
    </SubNavLayout>
  );
}
