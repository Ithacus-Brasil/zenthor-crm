import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Crumb = {
  label: string;
  href?: string;
};

type PageHeaderProps = {
  actions?: ReactNode;
  breadcrumbs?: Crumb[];
  className?: string;
  subtitle?: string;
  title: ReactNode;
};

export function PageHeader({
  actions,
  breadcrumbs,
  className,
  subtitle,
  title,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        // Phones get a tighter gap; a caller's own bottom margin wins everywhere.
        !/(^|\s)mb-/.test(className ?? '') && 'mb-6 max-sm:mb-4',
        className,
      )}
    >
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <nav aria-label="Trilha" className="mb-2">
          <ol className="flex flex-wrap items-center gap-2 text-section-subtitle">
            {breadcrumbs.map((crumb, index) => {
              const isCurrentPage = index === breadcrumbs.length - 1;

              return (
                <li
                  className="flex items-center gap-2"
                  key={`${crumb.label}-${index}`}
                >
                  {crumb.href ? (
                    <Link
                      aria-current={isCurrentPage ? 'page' : undefined}
                      className="rounded-sm hover:underline focus-visible:outline-none focus-visible:shadow-focus"
                      href={crumb.href}
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span aria-current={isCurrentPage ? 'page' : undefined}>
                      {crumb.label}
                    </span>
                  )}
                  {!isCurrentPage ? <span aria-hidden="true">/</span> : null}
                </li>
              );
            })}
          </ol>
        </nav>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-page-title">{title}</h1>
          {subtitle ? <p className="text-page-subtitle">{subtitle}</p> : null}
        </div>
        {actions ? (
          <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2 max-sm:shrink">
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
}
