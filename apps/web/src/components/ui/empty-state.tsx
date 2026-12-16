import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type EmptyStateProps = {
  action?: ReactNode;
  className?: string;
  description: string;
  icon: LucideIcon;
  title: string;
};

function EmptyState({
  action,
  className,
  description,
  icon: Icon,
  title,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex w-full flex-col items-center justify-center px-6 py-12 text-center',
        className,
      )}
      data-slot="empty-state"
    >
      <Icon aria-hidden="true" className="text-texto2" size={32} />
      <h2 className="mt-4 text-section-title text-marinho">{title}</h2>
      <p className="mt-2 max-w-105 text-body text-texto2">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export { EmptyState };
