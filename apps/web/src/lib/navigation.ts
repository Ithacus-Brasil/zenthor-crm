import type { LucideIcon } from 'lucide-react';
import {
  Bot,
  CalendarDays,
  Gauge,
  Kanban,
  List,
  MessageCircle,
  Settings,
  Sun,
  UsersRound,
  Bike,
} from 'lucide-react';
import { ptBR } from '@/lib/i18n/pt-BR';

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  anyOf?: string[];
};

export const navItems: NavItem[] = [
  { href: '/meu-dia', label: ptBR.nav.meuDia, icon: Sun },
  { href: '/conversas', label: ptBR.nav.conversas, icon: MessageCircle },
  { href: '/pipeline', label: ptBR.nav.pipeline, icon: Kanban },
  { href: '/contatos', label: ptBR.nav.contatos, icon: UsersRound },
  { href: '/agenda', label: ptBR.nav.agenda, icon: CalendarDays },
  { href: '/listas', label: ptBR.nav.listas, icon: List },
  { href: '/estoque', label: ptBR.nav.estoque, icon: Bike },
  { href: '/dashboard', label: ptBR.nav.dashboard, icon: Gauge },
  {
    href: '/agente-ia',
    label: ptBR.nav.agenteIa,
    icon: Bot,
    anyOf: ['ai.configure'],
  },
  {
    href: '/configuracoes',
    label: ptBR.nav.configuracoes,
    icon: Settings,
    anyOf: [
      'settings.edit',
      'users.manage',
      'stages.edit',
      'templates.edit',
      'targets.edit',
      'whatsapp.manage',
    ],
  },
];

export function canAccess(item: NavItem, permissions: string[]): boolean {
  return (
    item.anyOf === undefined ||
    item.anyOf.some((permission) => permissions.includes(permission))
  );
}

export function visibleNavItems(permissions: string[]): NavItem[] {
  return navItems.filter((item) => canAccess(item, permissions));
}
