'use client';

import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';
import { TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

type LinkRowProps = Omit<
  ComponentProps<'tr'>,
  'onAuxClick' | 'onClick' | 'tabIndex'
> & {
  href: string;
};

function ignoredTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    target.closest(
      'a, button, input, label, [role="checkbox"], [data-row-ignore]',
    ) !== null
  );
}

function selectedText() {
  return Boolean(window.getSelection()?.toString());
}

export function LinkRow({ children, className, href, ...props }: LinkRowProps) {
  const router = useRouter();

  return (
    <TableRow
      {...props}
      className={cn('cursor-pointer', className)}
      onAuxClick={(event) => {
        if (
          event.button !== 1 ||
          ignoredTarget(event.target) ||
          selectedText()
        ) {
          return;
        }
        event.preventDefault();
        window.open(href, '_blank');
      }}
      onClick={(event) => {
        if (ignoredTarget(event.target) || selectedText()) return;
        if (event.metaKey || event.ctrlKey) {
          window.open(href, '_blank');
          return;
        }
        router.push(href);
      }}
    >
      {children}
    </TableRow>
  );
}
