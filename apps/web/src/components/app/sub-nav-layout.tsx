'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SubNavGroup } from '@/lib/navigation';

type SubNavLayoutProps = {
  children: ReactNode;
  contentHeader?: ReactNode;
  contentClassName?: string;
  groups: SubNavGroup[];
  icon?: LucideIcon;
  navigationLabel: string;
  title: string;
  width?: 'ai' | 'default' | 'wide';
};

export function SubNavLayout({
  children,
  contentHeader,
  contentClassName,
  groups,
  icon: Icon,
  navigationLabel,
  title,
  width = 'default',
}: SubNavLayoutProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const numberFormatter = new Intl.NumberFormat('pt-BR');
  const isContactCreate = pathname === '/contatos/novo';

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col sm:flex-row">
      <aside
        className={cn(
          'max-h-16 min-h-0 w-full min-w-0 shrink-0 overflow-x-auto overflow-y-hidden border-b border-fio bg-branco px-3 py-2 sm:h-full sm:max-h-none sm:overflow-x-hidden sm:overflow-y-auto sm:border-b-0 sm:border-r sm:px-3 sm:py-6',
          width === 'wide'
            ? 'sm:subnav-wide'
            : width === 'ai'
              ? 'sm:subnav-ai'
              : 'sm:subnav-default',
        )}
      >
        <h1
          className={cn(
            'hidden px-3 text-xl font-bold text-marinho sm:block',
            Icon && 'sm:flex sm:items-center sm:gap-2',
          )}
        >
          {Icon ? (
            <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
          ) : null}
          {title}
        </h1>
        <nav
          aria-label={navigationLabel}
          className="flex w-max items-center gap-2 sm:mt-7 sm:block sm:w-auto sm:space-y-6"
        >
          {groups.map((group) => (
            <section
              className="flex shrink-0 items-center gap-2 sm:block"
              key={group.label}
            >
              {group.label ? (
                <h2 className="hidden px-3 text-meta font-semibold uppercase tracking-wide text-texto2 sm:block">
                  {group.label}
                </h2>
              ) : null}
              {group.items.length > 0 ? (
                <ul
                  className={cn(
                    'flex items-center gap-1 sm:block sm:space-y-1',
                    group.label && 'sm:mt-2',
                  )}
                >
                  {group.items.map((item) => {
                    const [itemPath] = item.href.split('?');
                    const pathMatches = item.exact
                      ? pathname === itemPath
                      : pathname === itemPath ||
                        pathname.startsWith(`${itemPath}/`);
                    const queryMatches = Object.entries(
                      item.activeQuery ?? {},
                    ).every(([key, value]) => searchParams.get(key) === value);
                    const excludedQueryMatches = Object.entries(
                      item.inactiveQuery ?? {},
                    ).some(([key, value]) => searchParams.get(key) === value);
                    const isActive =
                      pathMatches && queryMatches && !excludedQueryMatches;

                    return (
                      <li className="shrink-0 sm:shrink" key={item.href}>
                        <Link
                          aria-label={
                            item.count !== undefined
                              ? `${item.label} ${numberFormatter.format(item.count)}`
                              : undefined
                          }
                          aria-current={isActive ? 'page' : undefined}
                          className={cn(
                            'flex shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-control px-2.5 py-2 text-label font-medium text-marinho transition-colors sm:shrink sm:whitespace-normal',
                            item.wrap ? 'sm:items-start' : 'sm:items-center',
                            isActive
                              ? 'bg-faixa font-semibold'
                              : 'hover:bg-linha-hover',
                          )}
                          href={item.href}
                        >
                          <span
                            className={cn(
                              'flex min-w-0 gap-2',
                              item.wrap
                                ? 'items-center sm:items-start'
                                : 'items-center',
                            )}
                          >
                            {item.icon}
                            <span
                              className={cn(
                                item.wrap
                                  ? 'sm:line-clamp-2 sm:break-words'
                                  : 'truncate',
                              )}
                            >
                              {item.label}
                            </span>
                          </span>
                          {item.count !== undefined ? (
                            <span
                              className={cn(
                                'text-meta font-normal text-texto2',
                                item.wrap && 'sm:self-start',
                              )}
                            >
                              {numberFormatter.format(item.count)}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              {group.description ? (
                <p className="mt-2 hidden px-3 text-meta sm:block">
                  {group.description}
                </p>
              ) : null}
              {group.action ? (
                <div className="shrink-0 sm:mt-2">{group.action}</div>
              ) : null}
            </section>
          ))}
        </nav>
      </aside>
      <div
        className={cn(
          'min-h-0 min-w-0 w-full flex-1 bg-fundo px-4 pt-4 pb-8 sm:h-full sm:w-auto sm:px-8 sm:pt-6 sm:pb-10',
          isContactCreate ? 'overflow-hidden' : 'overflow-y-auto',
          contentClassName,
        )}
        data-layout-origin
        data-layout-scroll
        data-slot="subnav-content"
      >
        {contentHeader}
        {children}
      </div>
    </div>
  );
}
