import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

function Tag({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-tag bg-faixa px-2 py-compact text-size-caption font-medium leading-tight text-marinho',
        className,
      )}
      data-slot="tag"
      {...props}
    />
  );
}

export { Tag };
