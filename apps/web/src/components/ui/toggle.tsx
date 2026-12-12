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
        'relative h-5 w-[34px] shrink-0 rounded-full bg-faixa transition-colors data-[state=checked]:bg-marinho focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      data-slot="toggle"
      {...props}
    >
      <SwitchPrimitive.Thumb className="absolute left-[3px] top-[3px] size-3.5 rounded-full bg-branco transition-transform data-[state=checked]:translate-x-3.5" />
    </SwitchPrimitive.Root>
  );
}

export { Toggle };
