import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { ptBR } from '@/lib/i18n/pt-BR';

type TablePaginationProps = {
  nextHref: string;
  page: number;
  previousHref: string;
  showingLabel: string;
  totalPages: number;
};

export function TablePagination({
  nextHref,
  page,
  previousHref,
  showingLabel,
  totalPages,
}: TablePaginationProps) {
  const previousLabel = ptBR.contacts.pagination.previousPage;
  const nextLabel = ptBR.contacts.pagination.nextPage;

  return (
    <footer className="flex items-center justify-between gap-3 border-t border-fio px-3 py-2.5">
      <p className="text-meta">{showingLabel}</p>
      {totalPages > 1 || page > 1 ? (
        <nav
          aria-label={ptBR.contacts.pagination.page}
          className="flex items-center gap-2"
        >
          {page > 1 ? (
            <Tooltip content={previousLabel}>
              <Button
                aria-label={previousLabel}
                asChild
                className="h-8 w-8 p-0"
                size="sm"
                variant="secondary"
              >
                <Link href={previousHref}>
                  <ChevronLeft aria-hidden="true" size={16} />
                </Link>
              </Button>
            </Tooltip>
          ) : (
            <Tooltip content={previousLabel}>
              <span className="inline-flex">
                <Button
                  aria-label={previousLabel}
                  className="h-8 w-8 p-0"
                  disabled
                  size="sm"
                  variant="secondary"
                >
                  <ChevronLeft aria-hidden="true" size={16} />
                </Button>
              </span>
            </Tooltip>
          )}
          {page < totalPages ? (
            <Tooltip content={nextLabel}>
              <Button
                aria-label={nextLabel}
                asChild
                className="h-8 w-8 p-0"
                size="sm"
                variant="secondary"
              >
                <Link href={nextHref}>
                  <ChevronRight aria-hidden="true" size={16} />
                </Link>
              </Button>
            </Tooltip>
          ) : (
            <Tooltip content={nextLabel}>
              <span className="inline-flex">
                <Button
                  aria-label={nextLabel}
                  className="h-8 w-8 p-0"
                  disabled
                  size="sm"
                  variant="secondary"
                >
                  <ChevronRight aria-hidden="true" size={16} />
                </Button>
              </span>
            </Tooltip>
          )}
        </nav>
      ) : null}
    </footer>
  );
}
