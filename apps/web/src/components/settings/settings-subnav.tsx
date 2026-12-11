import Link from 'next/link';
import { cn } from '@/lib/utils';
import { ptBR } from '@/lib/i18n/pt-BR';

export function SettingsSubnav({
  activeHref,
  showUsers,
}: {
  activeHref: string;
  showUsers: boolean;
}) {
  const links = [
    {
      href: '/configuracoes/loja',
      label: ptBR.settings.nav.store,
    },
    ...(showUsers
      ? [
          {
            href: '/configuracoes/usuarios',
            label: ptBR.settings.nav.users,
          },
        ]
      : []),
  ];

  return (
    <nav
      aria-label={ptBR.settings.nav.subnavLabel}
      className="flex gap-2 border-b border-neutral-200"
    >
      {links.map((link) => {
        const isActive = activeHref === link.href;

        return (
          <Link
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'border-neutral-900 text-neutral-950'
                : 'border-transparent text-neutral-500 hover:text-neutral-900',
            )}
            href={link.href}
            key={link.href}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
