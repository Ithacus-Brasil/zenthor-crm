import {
  canAccess,
  navItems,
  type SubNavGroup,
  type SubNavItem,
} from '@/lib/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export const settingsNavGroups: SubNavGroup[] = [
  {
    label: ptBR.settings.nav.general,
    items: [
      {
        href: '/ajustes/whatsapp',
        label: ptBR.settings.nav.whatsapp,
        anyOf: ['whatsapp.manage'],
      },
      {
        href: '/ajustes/loja',
        label: ptBR.settings.nav.store,
      },
      {
        href: '/ajustes/usuarios',
        label: ptBR.settings.nav.users,
        anyOf: ['users.manage'],
      },
    ],
  },
  {
    label: ptBR.settings.nav.sales,
    items: [
      {
        href: '/ajustes/pipeline',
        label: ptBR.settings.nav.pipeline,
        anyOf: ['stages.edit', 'settings.edit'],
      },
      {
        href: '/ajustes/motivos-de-perda',
        label: ptBR.settings.nav.lostReasons,
        anyOf: ['settings.edit'],
      },
      {
        href: '/ajustes/etiquetas',
        label: ptBR.settings.nav.tags,
        anyOf: ['templates.edit'],
      },
      {
        href: '/ajustes/respostas-rapidas',
        label: ptBR.settings.nav.quickReplies,
        anyOf: ['templates.edit'],
      },
      {
        href: '/ajustes/mensagens-automaticas',
        label: ptBR.settings.nav.automations,
        anyOf: ['templates.edit'],
      },
      {
        href: '/ajustes/origens',
        label: ptBR.settings.nav.sources,
        anyOf: ['settings.edit'],
      },
    ],
  },
  {
    label: ptBR.settings.nav.system,
    items: [
      {
        href: '/ajustes/sistema',
        label: ptBR.settings.nav.systemPage,
        anyOf: ['whatsapp.manage'],
      },
      {
        href: '/ajustes/custos',
        label: ptBR.settings.nav.costs,
        anyOf: ['costs.manage'],
      },
    ],
  },
];

const settingsItems = settingsNavGroups.flatMap(({ items }) => items);
const settingsEntry = navItems.find(({ href }) => href === '/ajustes');

export function canAccessSettingsTab(
  href: string,
  permissions: string[],
): boolean {
  const tab = settingsItems.find((item) => item.href === href);

  return tab !== undefined && canAccess(tab, permissions);
}

export function visibleSettingsGroups(permissions: string[]): SubNavGroup[] {
  if (!settingsEntry || !canAccess(settingsEntry, permissions)) return [];

  return settingsNavGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccess(item, permissions)),
    }))
    .filter(({ items }) => items.length > 0);
}

export function visibleSettingsTabs(permissions: string[]): SubNavItem[] {
  return visibleSettingsGroups(permissions).flatMap(({ items }) => items);
}
