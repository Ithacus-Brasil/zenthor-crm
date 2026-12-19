'use client';

import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

type ComposerIconButtonProps = Omit<
  ComponentProps<'button'>,
  'aria-label' | 'children'
> & {
  active?: boolean;
  icon: LucideIcon;
  label: string;
};

/** Compact 32px icon action used in the message composer toolbar. */
export function ComposerIconButton({
  active = false,
  className,
  icon: Icon,
  label,
  type = 'button',
  ...props
}: ComposerIconButtonProps) {
  return (
    <Tooltip content={label}>
      <button
        {...props}
        aria-label={label}
        className={cn(
          'inline-flex size-8 shrink-0 items-center justify-center rounded-control transition-colors hover:bg-fundo hover:text-marinho focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:text-texto2/40 disabled:hover:bg-transparent',
          active ? 'bg-faixa text-marinho hover:bg-faixa' : 'text-texto2',
          className,
        )}
        data-slot="button"
        type={type}
      >
        <Icon aria-hidden="true" size={20} />
      </button>
    </Tooltip>
  );
}
