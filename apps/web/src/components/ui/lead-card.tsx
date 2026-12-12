import { Clock3 } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Tag } from '@/components/ui/tag';
import { cn } from '@/lib/utils';

type LeadCardProps = {
  assigneeName: string;
  className?: string;
  model: string;
  name: string;
  nextAction: string;
  source: string;
  stagnantDays?: number;
};

function LeadCard({
  assigneeName,
  className,
  model,
  name,
  nextAction,
  source,
  stagnantDays,
}: LeadCardProps) {
  return (
    <article
      className={cn(
        'rounded-leadcard border border-fio bg-branco p-[14px]',
        className,
      )}
      data-slot="lead-card"
    >
      <header className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 truncate text-label">{name}</h3>
        <Avatar name={assigneeName} size={26} />
      </header>
      <div className="mt-2 flex min-w-0 items-center gap-2">
        <Tag>{model}</Tag>
        <span className="truncate text-meta">{source}</span>
      </div>
      <p className="mt-3 flex items-center gap-2 text-[13px] text-marinho">
        <Clock3 aria-hidden="true" size={14} strokeWidth={2} />
        <span>{nextAction}</span>
      </p>
      {stagnantDays !== undefined ? (
        <p className="mt-2 inline-flex rounded-tag bg-alerta/8 px-2 py-1 text-[11px] font-medium text-alerta">
          {stagnantDays} dias parado
        </p>
      ) : null}
    </article>
  );
}

export { LeadCard };
