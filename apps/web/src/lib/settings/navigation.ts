import {
  CircleX,
  Kanban,
  Megaphone,
  MessageCircle,
  Store,
  Tags,
  UsersRound,
} from 'lucide-react';
import { canAccess, type NavItem } from '@/lib/navigation';
import { ptBR } from '@/lib/i18n/pt-BR';

export const settingsTabs: NavItem[] = [
  {
    href: '/configuracoes/loja',
    label: ptBR.settings.nav.store,
    icon: Store,
  },
  {
    href: '/configuracoes/usuarios',
    label: ptBR.settings.nav.users,
    icon: UsersRound,
    anyOf: ['users.manage'],
  },
  {
    href: '/configuracoes/pipeline',
    label: ptBR.settings.nav.pipeline,
    icon: Kanban,
    anyOf: ['stages.edit', 'settings.edit'],
  },
  {
    href: '/configuracoes/motivos-de-perda',
    label: ptBR.settings.nav.lostReasons,
    icon: CircleX,
    anyOf: ['settings.edit'],
  },
  {
    href: '/configuracoes/etiquetas',
    label: ptBR.settings.nav.tags,
    icon: Tags,
    anyOf: ['templates.edit'],
  },
  {
    href: '/configuracoes/origens',
    label: ptBR.settings.nav.sources,
    icon: Megaphone,
    anyOf: ['settings.edit'],
  },
  {
    href: '/configuracoes/whatsapp',
    label: ptBR.settings.nav.whatsapp,
    icon: MessageCircle,
    anyOf: ['whatsapp.manage'],
  },
];

export function canAccessSettingsTab(
  href: string,
  permissions: string[],
): boolean {
  const tab = settingsTabs.find((item) => item.href === href);

  return tab !== undefined && canAccess(tab, permissions);
}

export function visibleSettingsTabs(permissions: string[]): NavItem[] {
  return settingsTabs.filter((tab) => canAccess(tab, permissions));
}
