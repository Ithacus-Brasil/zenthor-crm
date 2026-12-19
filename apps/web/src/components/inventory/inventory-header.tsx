import type { ReactNode } from 'react';
import { NavTabs } from '@/components/ui/nav-tabs';
import { ptBR } from '@/lib/i18n/pt-BR';

type InventoryHeaderProps = {
  actions?: ReactNode;
  activeTab: 'models' | 'files';
};

/**
 * Shared header of the Estoque list pages (Modelos / Arquivos): title and
 * actions on one 40px row, then the section tabs, as in Figma 09 and 11.
 */
export function InventoryHeader({ actions, activeTab }: InventoryHeaderProps) {
  return (
    <div className="mb-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex h-10 items-center text-page-title text-marinho">
          {ptBR.inventory.title}
        </h1>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        ) : null}
      </header>
      <NavTabs
        aria-label={ptBR.inventory.sectionTabs}
        className="mt-2"
        items={[
          {
            href: '/estoque',
            label: ptBR.inventory.modelsTab,
            active: activeTab === 'models',
          },
          {
            href: '/estoque/arquivos',
            label: ptBR.inventory.savedFiles.tab,
            active: activeTab === 'files',
          },
        ]}
      />
    </div>
  );
}
