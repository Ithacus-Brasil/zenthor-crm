import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control text-label font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho focus-visible:ring-offset-2 focus-visible:ring-offset-branco disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-marinho text-branco hover:bg-marinho/90',
        default: 'bg-marinho text-branco hover:bg-marinho/90',
        secondary: 'border border-fio bg-branco text-marinho hover:bg-fundo',
        outline: 'border border-fio bg-branco text-marinho hover:bg-fundo',
        ghost: 'text-marinho hover:bg-faixa',
        destructive: 'bg-alerta/8 text-alerta hover:bg-alerta/12',
        link: 'text-marinho underline-offset-4 hover:underline',
      },
      size: {
        default: 'px-4 py-2.5',
        sm: 'px-3 py-1.5 text-[13px]',
        lg: 'px-8 py-3',
        icon: 'size-10 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  },
);

type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  };

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button';

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
