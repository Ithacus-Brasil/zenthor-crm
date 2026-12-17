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
    <div className="flex h-full min-h-0 min-w-0">
      <aside
        className={cn(
          'h-full min-h-0 shrink-0 overflow-y-auto border-r border-fio bg-branco px-3 py-6',
          width === 'wide'
            ? 'subnav-wide'
            : width === 'ai'
              ? 'subnav-ai'
              : 'subnav-default',
        )}
      >
        <h1
          className={cn(
            'px-3 text-xl font-bold text-marinho',
            Icon && 'flex items-center gap-2',
          )}
        >
          {Icon ? (
            <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
          ) : null}
          {title}
        </h1>
        <nav aria-label={navigationLabel} className="mt-7 space-y-6">
          {groups.map((group) => (
            <section key={group.label}>
              {group.label ? (
                <h2 className="px-3 text-meta font-semibold uppercase tracking-wide text-texto2">
                  {group.label}
                </h2>
              ) : null}
              {group.items.length > 0 ? (
                <ul className={cn('space-y-1', group.label && 'mt-2')}>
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
                      <li key={item.href}>
                        <Link
                          aria-label={
                            item.count !== undefined
                              ? `${item.label} ${numberFormatter.format(item.count)}`
                              : undefined
                          }
                          aria-current={isActive ? 'page' : undefined}
                          className={cn(
                            'flex justify-between gap-2 rounded-control px-2.5 py-2 text-label font-medium text-marinho transition-colors',
                            item.wrap ? 'items-start' : 'items-center',
                            isActive
                              ? 'bg-faixa font-semibold'
                              : 'hover:bg-linha-hover',
                          )}
                          href={item.href}
                        >
                          <span
                            className={cn(
                              'flex min-w-0 gap-2',
                              item.wrap ? 'items-start' : 'items-center',
                            )}
                          >
                            {item.icon}
                            <span
                              className={
                                item.wrap
                                  ? 'line-clamp-2 break-words'
                                  : 'truncate'
                              }
                            >
                              {item.label}
                            </span>
                          </span>
                          {item.count !== undefined ? (
                            <span
                              className={cn(
                                'text-meta font-normal text-texto2',
                                item.wrap && 'self-start',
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
                <p className="mt-2 px-3 text-meta">{group.description}</p>
              ) : null}
              {group.action ? <div className="mt-2">{group.action}</div> : null}
            </section>
          ))}
        </nav>
      </aside>
      <div
        className={cn(
          'h-full min-h-0 min-w-0 flex-1 bg-fundo px-8 pt-6 pb-10',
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
