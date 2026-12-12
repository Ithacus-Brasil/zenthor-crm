import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type ProgressBarProps = Omit<ComponentProps<'div'>, 'role'> & {
  label: string;
  tone?: 'default' | 'sales';
  value: number;
};

function ProgressBar({
  className,
  label,
  tone = 'default',
  value,
  ...props
}: ProgressBarProps) {
  const clampedValue = Math.min(100, Math.max(0, value));

  return (
    <div
      aria-label={label}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={clampedValue}
      className={cn(
        'h-2 w-full overflow-hidden rounded-full bg-faixa',
        className,
      )}
      data-slot="progress-bar"
      role="progressbar"
      {...props}
    >
      <div
        aria-hidden="true"
        className={cn(
          'h-full rounded-full transition-[width] duration-300',
          tone === 'sales' ? 'bg-verde' : 'bg-marinho',
        )}
        style={{ width: `${clampedValue}%` }}
      />
    </div>
  );
}

export { ProgressBar };
