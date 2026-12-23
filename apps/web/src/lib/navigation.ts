import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Box,
  Bot,
  CalendarDays,
  ChartColumn,
  MessageCircle,
  SlidersHorizontal,
  SquareCheck,
  SquareKanban,
  Users,
} from 'lucide-react';
import { ptBR } from '@/lib/i18n/pt-BR';
import { settingsNavGroups } from '@/lib/settings/navigation-data';

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  anyOf?: string[];
};

export type SubNavItem = {
  href: string;
  label: string;
  icon?: ReactNode;
  exact?: boolean;
  wrap?: boolean;
  anyOf?: string[];
  count?: number;
  activeQuery?: Record<string, string>;
  inactiveQuery?: Record<string, string>;
};

export type SubNavGroup = {
  label: string;
  items: SubNavItem[];
  description?: string;
  action?: ReactNode;
};

export const navItems: NavItem[] = [
  { href: '/conversas', label: ptBR.nav.conversas, icon: MessageCircle },
  { href: '/contatos', label: ptBR.nav.contatos, icon: Users },
  { href: '/pipeline', label: ptBR.nav.pipeline, icon: SquareKanban },
  { href: '/agenda', label: ptBR.nav.agenda, icon: CalendarDays },
  { href: '/tarefas', label: ptBR.nav.tarefas, icon: SquareCheck },
  { href: '/estoque', label: ptBR.nav.estoque, icon: Box },
  { href: '/painel', label: ptBR.nav.painel, icon: ChartColumn },
  {
    href: '/ia',
    label: ptBR.nav.ia,
    icon: Bot,
    anyOf: ['ai.configure'],
  },
  {
    href: '/ajustes',
    label: ptBR.nav.ajustes,
    icon: SlidersHorizontal,
    anyOf: [
      ...new Set(
        settingsNavGroups.flatMap(({ items }) =>
          items.flatMap(({ anyOf }) => anyOf ?? []),
        ),
      ),
    ],
  },
];

export function canAccess(
  item: Pick<NavItem, 'anyOf'>,
  permissions: string[],
): boolean {
  return (
    item.anyOf === undefined ||
    item.anyOf.some((permission) => permissions.includes(permission))
  );
}

export function visibleNavItems(permissions: string[]): NavItem[] {
  return navItems.filter((item) => canAccess(item, permissions));
}
