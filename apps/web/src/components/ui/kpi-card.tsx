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
        className,
      )}
      data-slot="kpi-card"
      {...props}
    >
      <p className="text-size-label font-medium text-texto2">{label}</p>
      <p className="text-kpi tabular-nums text-marinho">{value}</p>
      <p className="text-meta">{comparison}</p>
    </article>
  );
}

export { KpiCard };
