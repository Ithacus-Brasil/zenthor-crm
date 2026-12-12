import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(
        'min-h-24 w-full rounded-control border border-fio bg-fundo px-3 py-2 text-body text-marinho outline-none placeholder:text-texto2 focus-visible:border-marinho focus-visible:ring-2 focus-visible:ring-marinho disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      data-slot="textarea"
      {...props}
    />
  );
}

export { Textarea };
