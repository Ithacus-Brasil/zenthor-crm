import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle, type LucideIcon } from 'lucide-react';
import { forwardRef } from 'react';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Tooltip } from './tooltip';

const buttonVariants = cva(
  'relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control text-sm font-medium leading-5 transition-button focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed',
  {
    variants: {
      variant: {
        primary:
          'bg-marinho text-branco hover:bg-marinho-hover active:bg-marinho-active disabled:opacity-40',
        secondary:
          'border border-fio bg-branco text-marinho hover:border-texto2 hover:bg-fundo active:bg-fundo-active disabled:border-fio/60 disabled:text-texto2/60',
        ghost:
          'bg-transparent text-marinho hover:bg-fundo active:bg-fundo-active disabled:text-marinho/40',
        destructive:
          'border border-alerta-borda bg-branco text-alerta hover:bg-alerta-fundo active:bg-alerta-fundo-active disabled:opacity-40',
        'destructive-solid':
          'bg-alerta text-branco hover:bg-alerta-hover active:bg-alerta-active disabled:opacity-40',
        link: 'h-auto min-h-8 p-0 text-marinho underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-8 px-3 button-sm',
        md: 'h-10 px-4',
        lg: 'h-11 px-4',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

type ButtonVariants = VariantProps<typeof buttonVariants>;
type ButtonCoreProps = Omit<ComponentProps<'button'>, 'children'> &
  ButtonVariants;

type StandardButtonProps = ButtonCoreProps & {
  asChild?: false;
  children?: ReactNode;
  iconLeft?: LucideIcon;
  iconRight?: LucideIcon;
  iconOnly?: never;
  loading?: boolean;
};

type IconOnlyButtonProps = Omit<
  ButtonCoreProps,
  'aria-label' | 'children' | 'variant'
> & {
  'aria-label': string;
  asChild?: false;
  children?: never;
  iconLeft?: never;
  iconOnly: LucideIcon;
  iconRight?: never;
  loading?: never;
  variant?: Exclude<ButtonVariants['variant'], 'link' | null | undefined>;
};

type AsChildButtonProps = ButtonCoreProps & {
  asChild: true;
  children: ReactElement;
  iconLeft?: never;
  iconOnly?: never;
  iconRight?: never;
  loading?: never;
};

type ButtonProps =
  StandardButtonProps | IconOnlyButtonProps | AsChildButtonProps;

const iconOnlySizeClasses = {
  sm: 'h-8 w-8 p-0',
  md: 'h-10 w-10 p-0',
  lg: 'h-11 w-11 p-0',
} as const;

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(props, ref) {
    const {
      asChild = false,
      children,
      className,
      iconLeft,
      iconOnly,
      iconRight,
      loading = false,
      size,
      variant,
      ...buttonProps
    } = props;
    const buttonClassName = cn(
      buttonVariants({
        size: variant === 'link' ? null : size,
        variant,
      }),
      iconOnly ? iconOnlySizeClasses[size ?? 'md'] : undefined,
      className,
    );

    if (asChild) {
      return (
        <Slot
          {...buttonProps}
          className={buttonClassName}
          data-slot="button"
          ref={ref}
        >
          {children}
        </Slot>
      );
    }

    if (iconOnly) {
      const Icon = iconOnly;
      const iconSize = size === 'lg' ? 18 : 16;

      return (
        <Tooltip content={buttonProps['aria-label'] ?? ''}>
          <button
            {...buttonProps}
            className={buttonClassName}
            data-slot="button"
            ref={ref}
          >
            <Icon aria-hidden="true" size={iconSize} />
          </button>
        </Tooltip>
      );
    }

    const LeftIcon = iconLeft;
    const RightIcon = iconRight;
    const iconSize = size === 'lg' ? 18 : 16;

    return (
      <button
        {...buttonProps}
        aria-busy={loading ? true : buttonProps['aria-busy']}
        className={buttonClassName}
        data-slot="button"
        disabled={buttonProps.disabled || loading}
        ref={ref}
      >
        {LeftIcon ? (
          loading ? (
            <LoaderCircle
              aria-hidden="true"
              className="size-4 animate-spin"
              size={16}
            />
          ) : (
            <LeftIcon aria-hidden="true" size={iconSize} />
          )
        ) : loading ? (
          <LoaderCircle
            aria-hidden="true"
            className="absolute left-1/2 top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 animate-spin"
            size={16}
          />
        ) : null}
        {loading && !LeftIcon ? (
          <span className="text-transparent">{children}</span>
        ) : (
          children
        )}
        {RightIcon ? <RightIcon aria-hidden="true" size={iconSize} /> : null}
      </button>
    );
  },
);

Button.displayName = 'Button';

export { Button, buttonVariants };
