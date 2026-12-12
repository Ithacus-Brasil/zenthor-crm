import Link from 'next/link';
import { cn } from '@/lib/utils';
import { ptBR } from '@/lib/i18n/pt-BR';
import { visibleSettingsTabs } from '@/lib/settings/navigation';

export function SettingsSubnav({
  activeHref,
  permissions,
}: {
  activeHref: string;
  permissions: string[];
}) {
  const links = visibleSettingsTabs(permissions);

  return (
    <nav
      aria-label={ptBR.settings.nav.subnavLabel}
      className="flex gap-2 border-b border-fio"
    >
      {links.map((link) => {
        const isActive = activeHref === link.href;

        return (
          <Link
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'border-marinho text-marinho'
                : 'border-transparent text-texto2 hover:text-marinho',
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
