import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip } from '@/components/ui/tooltip';

type SidebarItemProps = {
  active?: boolean;
  href: string;
  icon: LucideIcon;
  label: string;
};

export function SidebarItem({
  active = false,
  href,
  icon: Icon,
  label,
}: SidebarItemProps) {
  return (
    <Tooltip content={label} side="right" sideOffset={8}>
      <Link
        aria-current={active ? 'page' : undefined}
        className={cn(
          'relative flex w-18 min-h-14 shrink-0 flex-col items-center justify-center gap-1 rounded-sidebar-item px-1 py-2 text-center text-nav transition-sidebar-item focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-branco short:min-h-12 short:gap-0.5 short:py-1 compact:min-h-10 compact:py-0',
          active
            ? 'bg-branco/12 text-branco'
            : 'text-faixa/75 hover:bg-branco/6 hover:text-branco',
        )}
        href={href}
      >
        {active ? (
          <span
            aria-hidden="true"
            className="sidebar-active-indicator absolute -left-2 top-1/2 -translate-y-1/2 bg-verde"
          />
        ) : null}
        <Icon aria-hidden="true" size={22} strokeWidth={1.75} />
        <span
          className={cn(
            'whitespace-nowrap compact:sr-only',
            active && 'font-semibold',
          )}
        >
          {label}
        </span>
      </Link>
    </Tooltip>
  );
}
