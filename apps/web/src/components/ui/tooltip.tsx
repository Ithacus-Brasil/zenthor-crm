'use client';

import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import type { ReactElement, ReactNode } from 'react';

type TooltipProps = {
  children: ReactElement;
  content: ReactNode;
  open?: boolean;
  side?: 'bottom' | 'left' | 'right' | 'top';
  sideOffset?: number;
};

function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={400}>
      {children}
    </TooltipPrimitive.Provider>
  );
}

function Tooltip({
  children,
  content,
  open,
  side = 'top',
  sideOffset = 8,
}: TooltipProps) {
  return (
    <TooltipPrimitive.Root open={open}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          className="tooltip-content z-50 rounded-tag bg-marinho px-2 py-1"
          side={side}
          sideOffset={sideOffset}
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

export { Tooltip, TooltipProvider };
