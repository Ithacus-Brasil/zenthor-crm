import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type EmptyStateProps = {
  action?: ReactNode;
  className?: string;
  description: string;
  icon: LucideIcon;
  size?: 'default' | 'compact';
  title: string;
};

function EmptyState({
  action,
  className,
  description,
  icon: Icon,
  size = 'default',
  title,
}: EmptyStateProps) {
  const compact = size === 'compact';

  return (
    <div
      className={cn(
        'flex w-full flex-col items-center justify-center text-center',
        compact ? 'px-4 py-4' : 'px-6 py-12',
        className,
      )}
      data-size={size}
      data-slot="empty-state"
    >
      <Icon
        aria-hidden="true"
        className="text-texto2"
        size={compact ? 20 : 32}
      />
      <h2
        className={cn(
          'text-marinho',
          compact ? 'mt-2 text-label' : 'mt-4 text-section-title',
        )}
      >
        {title}
      </h2>
      <p
        className={cn(
          'max-w-105 text-texto2',
          compact ? 'mt-1 text-meta' : 'mt-2 text-body',
        )}
      >
        {description}
      </p>
      {action ? (
        <div className={compact ? 'mt-3' : 'mt-4'}>{action}</div>
      ) : null}
    </div>
  );
}

export { EmptyState };
