import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type InputProps = Omit<ComponentProps<'input'>, 'prefix'> & {
  prefix?: ReactNode;
  suffix?: ReactNode;
  suffixAction?: ReactNode;
};

const inputClasses =
  'input-control h-10 w-full rounded-control border border-fio bg-branco px-3 text-body text-marinho outline-none transition-colors placeholder:text-texto2/80 enabled:hover:border-texto2 focus:border-marinho focus:shadow-focus-input disabled:cursor-not-allowed disabled:bg-branco disabled:text-texto2 read-only:bg-branco read-only:text-texto2 aria-invalid:border-alerta';

function Input({
  className,
  prefix,
  suffix,
  suffixAction,
  type,
  ...props
}: InputProps) {
  const hasPrefix = prefix !== undefined && prefix !== null;
  const hasSuffix = suffix !== undefined && suffix !== null;
  const hasSuffixAction = suffixAction !== undefined && suffixAction !== null;

  if (!hasPrefix && !hasSuffix && !hasSuffixAction) {
    return (
      <input
        data-slot="input"
        type={type}
        className={cn(inputClasses, className)}
        {...props}
      />
    );
  }

  return (
    <div
      data-invalid={
        props['aria-invalid'] === true || props['aria-invalid'] === 'true'
          ? 'true'
          : undefined
      }
      className={cn(
        'input-control flex h-10 w-full items-center gap-2 rounded-control border border-fio bg-branco px-3 transition-colors focus-within:border-marinho focus-within:shadow-focus-input',
        !props.disabled && 'hover:border-texto2',
        (props.disabled || props.readOnly) && 'bg-branco',
        className,
      )}
      data-slot="input-affix"
    >
      {hasPrefix ? (
        <span className="shrink-0 text-body text-texto2">{prefix}</span>
      ) : null}
      <input
        {...props}
        className="h-full min-w-0 w-full flex-1 border-0 bg-transparent p-0 text-body text-marinho outline-none placeholder:text-texto2/80 focus:outline-none disabled:cursor-not-allowed disabled:text-texto2 read-only:text-texto2"
        data-slot="input"
        type={type}
      />
      {hasSuffix ? (
        <span className="shrink-0 text-body text-texto2">{suffix}</span>
      ) : null}
      {hasSuffixAction ? (
        <span className="shrink-0">{suffixAction}</span>
      ) : null}
    </div>
  );
}

export { Input };
export type { InputProps };
