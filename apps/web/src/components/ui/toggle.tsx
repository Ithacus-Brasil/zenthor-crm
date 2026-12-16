'use client';

import * as SwitchPrimitive from '@radix-ui/react-switch';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

function Toggle({
  className,
  ...props
}: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'group relative flex h-8 w-12 shrink-0 items-center rounded-full bg-transparent focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      data-slot="toggle"
      {...props}
    >
      <span
        aria-hidden="true"
        className="absolute left-1.5 top-1/2 h-5 w-9 -translate-y-1/2 rounded-full bg-faixa transition-colors group-data-[state=checked]:bg-marinho"
      />
      <SwitchPrimitive.Thumb className="absolute left-2 top-2 size-4 rounded-full bg-branco transition-transform data-[state=checked]:translate-x-4" />
    </SwitchPrimitive.Root>
  );
}

export { Toggle };
