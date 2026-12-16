'use client';

import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { Check, Minus } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

function Checkbox({
  className,
  ...props
}: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        'group peer flex size-8 shrink-0 items-center justify-center rounded-control bg-transparent text-branco outline-none transition-colors focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <span className="flex size-4 items-center justify-center rounded-sm border border-fio bg-branco transition-colors group-data-[state=checked]:border-marinho group-data-[state=checked]:bg-marinho group-data-[state=indeterminate]:border-marinho group-data-[state=indeterminate]:bg-marinho">
        <CheckboxPrimitive.Indicator className="flex items-center justify-center text-branco">
          <Minus
            aria-hidden="true"
            className="hidden group-data-[state=indeterminate]:block"
            size={14}
          />
          <Check
            aria-hidden="true"
            className="group-data-[state=indeterminate]:hidden"
            size={14}
          />
        </CheckboxPrimitive.Indicator>
      </span>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
