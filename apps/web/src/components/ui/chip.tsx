import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type ChipProps = Omit<ComponentProps<'button'>, 'aria-pressed'> & {
  selected: boolean;
  onSelectedChange?: (selected: boolean) => void;
};

function Chip({
  className,
  onClick,
  onSelectedChange,
  selected,
  type = 'button',
  ...props
}: ChipProps) {
  return (
    <button
      aria-pressed={selected}
      className={cn(
        'inline-flex min-h-8 items-center justify-center rounded-full border px-3 py-1.5 text-size-label font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho disabled:cursor-not-allowed disabled:opacity-50',
        selected
          ? 'border-marinho bg-marinho text-branco'
          : 'border-fio bg-branco text-marinho hover:bg-fundo',
        className,
      )}
      data-slot="chip"
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) onSelectedChange?.(!selected);
      }}
      type={type}
      {...props}
    />
  );
}

export { Chip };
