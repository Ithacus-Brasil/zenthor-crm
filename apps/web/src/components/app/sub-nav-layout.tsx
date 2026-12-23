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
    <div className="flex h-full min-h-0 min-w-0 flex-col lg:flex-row">
      <aside
        className={cn(
          'max-h-16 min-h-0 w-full min-w-0 shrink-0 overflow-x-auto overflow-y-hidden border-b border-fio bg-branco px-3 py-2 lg:h-full lg:max-h-none lg:overflow-x-hidden lg:overflow-y-auto lg:border-b-0 lg:border-r lg:px-3 lg:py-6',
          width === 'wide'
            ? 'lg:subnav-wide'
            : width === 'ai'
              ? 'lg:subnav-ai'
              : 'lg:subnav-default',
        )}
      >
        <h1
          className={cn(
            'hidden px-3 text-xl font-bold text-marinho lg:block',
            Icon && 'lg:flex lg:items-center lg:gap-2',
          )}
        >
          {Icon ? (
            <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
          ) : null}
          {title}
        </h1>
        <nav
          aria-label={navigationLabel}
          className="flex w-max items-center gap-2 lg:mt-7 lg:block lg:w-auto lg:space-y-6"
        >
          {groups.map((group) => (
            <section
              className="flex shrink-0 items-center gap-2 lg:block"
              key={group.label}
            >
              {group.label ? (
                <h2 className="hidden px-3 text-meta font-semibold uppercase tracking-wide text-texto2 lg:block">
                  {group.label}
                </h2>
              ) : null}
              {group.items.length > 0 ? (
                <ul
                  className={cn(
                    'flex items-center gap-1 lg:block lg:space-y-1',
                    group.label && 'lg:mt-2',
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
                      <li className="shrink-0 lg:shrink" key={item.href}>
                        <Link
                          aria-label={
                            item.count !== undefined
                              ? `${item.label} ${numberFormatter.format(item.count)}`
                              : undefined
                          }
                          aria-current={isActive ? 'page' : undefined}
                          className={cn(
                            'flex shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-control px-2.5 py-2 text-label font-medium text-marinho transition-colors lg:shrink lg:whitespace-normal',
                            item.wrap ? 'lg:items-start' : 'lg:items-center',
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
                                ? 'items-center lg:items-start'
                                : 'items-center',
                            )}
                          >
                            {item.icon}
                            <span
                              className={cn(
                                item.wrap
                                  ? 'lg:line-clamp-2 lg:break-words'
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
                                item.wrap && 'lg:self-start',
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
                <p className="mt-2 hidden px-3 text-meta lg:block">
                  {group.description}
                </p>
              ) : null}
              {group.action ? (
                <div className="shrink-0 lg:mt-2">{group.action}</div>
              ) : null}
            </section>
          ))}
        </nav>
      </aside>
      <div
        className={cn(
          'min-h-0 min-w-0 w-full flex-1 bg-fundo px-4 pt-4 pb-8 lg:h-full lg:w-auto sm:px-8 sm:pt-6 sm:pb-10',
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
