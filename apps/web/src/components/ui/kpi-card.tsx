import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type KpiCardProps = ComponentProps<'article'> & {
  comparison: string;
  label: string;
  value: string | number;
};

function KpiCard({
  className,
  comparison,
  label,
  value,
  ...props
}: KpiCardProps) {
  return (
    <article
      className={cn(
        'flex flex-col gap-1.5 rounded-card border border-fio bg-branco px-kpi-card-inline py-5',
        // Phones fit three small cards per row.
        'max-sm:min-h-0 max-sm:min-w-0 max-sm:gap-0.5 max-sm:px-2.5 max-sm:py-2.5',
        className,
      )}
      data-slot="kpi-card"
      {...props}
    >
      <p className="text-size-label font-medium text-texto2 max-sm:line-clamp-2 max-sm:text-size-caption">
        {label}
      </p>
      <p className="text-kpi tabular-nums text-marinho max-sm:truncate">
        {value}
      </p>
      {comparison ? (
        <p className="text-meta max-sm:line-clamp-2" title={comparison}>
          {comparison}
        </p>
      ) : null}
    </article>
  );
}

export { KpiCard };
