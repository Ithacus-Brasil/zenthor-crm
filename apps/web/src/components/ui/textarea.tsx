import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(
        'input-control min-h-22 w-full resize-y rounded-control border border-fio bg-branco px-3 py-2.5 text-body text-marinho outline-none placeholder:text-texto2/80 enabled:hover:border-texto2 focus:border-marinho focus:shadow-focus-input disabled:cursor-not-allowed disabled:bg-branco disabled:text-texto2 read-only:bg-branco read-only:text-texto2 aria-invalid:border-alerta',
        className,
      )}
      data-slot="textarea"
      {...props}
    />
  );
}

export { Textarea };
