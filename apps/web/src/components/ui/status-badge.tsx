import { cn } from '@/lib/utils';

type StatusBadgeProps = {
  active: boolean;
  activeLabel?: string;
  className?: string;
  inactiveLabel?: string;
};

function StatusBadge({
  active,
  activeLabel = 'Ativo',
  className,
  inactiveLabel = 'Inativo',
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-meta font-medium',
        active ? 'bg-verde/8 text-marinho' : 'bg-faixa text-texto2',
        className,
      )}
      data-slot="status-badge"
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-1.5 rounded-full',
          active ? 'bg-verde' : 'bg-texto2',
        )}
      />
      {active ? activeLabel : inactiveLabel}
    </span>
  );
}

export { StatusBadge };
