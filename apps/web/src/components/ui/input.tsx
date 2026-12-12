import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return (
    <input
      data-slot="input"
      type={type}
      className={cn(
        'flex h-10 w-full rounded-control border border-fio bg-fundo px-3 py-2 text-body text-marinho outline-none transition-colors placeholder:text-texto2 focus-visible:border-marinho focus-visible:ring-2 focus-visible:ring-marinho disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
