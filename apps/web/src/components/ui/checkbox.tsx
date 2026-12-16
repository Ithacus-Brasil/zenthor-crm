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
        'group peer size-4 shrink-0 rounded-sm border border-fio bg-branco text-branco outline-none transition-colors focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-marinho data-[state=checked]:bg-marinho data-[state=checked]:text-branco data-[state=indeterminate]:border-marinho data-[state=indeterminate]:bg-marinho',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center">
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
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
