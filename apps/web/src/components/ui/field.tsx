import { cloneElement, useId } from 'react';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Label } from './label';

type FieldControlProps = {
  id?: string;
  required?: boolean;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
};

type FieldProps = {
  children: ReactElement<FieldControlProps>;
  className?: string;
  error?: ReactNode;
  helper?: ReactNode;
  label: ReactNode;
  layout?: 'stacked' | 'inline';
  nativeRequired?: boolean;
  required?: boolean;
};

function Field({
  children,
  className,
  error,
  helper,
  label,
  layout = 'stacked',
  nativeRequired,
  required = false,
}: FieldProps) {
  const generatedId = useId();
  const id = children.props.id ?? `field-${generatedId}`;
  const helperId = helper ? `${id}-helper` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const inputRequired = nativeRequired ?? required;
  const describedBy =
    [children.props['aria-describedby'], helperId, errorId]
      .filter(Boolean)
      .join(' ') || undefined;

  const control = cloneElement(children, {
    id,
    required: inputRequired || children.props.required,
    'aria-invalid': error ? true : children.props['aria-invalid'],
    'aria-describedby': describedBy,
  });
  const labelContent = (
    <>
      {label}
      {required ? (
        <span aria-hidden="true" className="text-alerta">
          {' '}
          *
        </span>
      ) : null}
    </>
  );
  const messages =
    helper || error ? (
      <div
        className={cn(
          layout === 'inline' ? 'ml-10 mt-2 space-y-1' : 'mt-1 space-y-1',
        )}
      >
        {helper ? (
          <p className="text-meta" id={helperId}>
            {helper}
          </p>
        ) : null}
        {error ? (
          <p className="text-meta text-alerta" id={errorId} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    ) : null;

  return (
    <div className={cn('flex flex-col', className)}>
      {layout === 'inline' ? (
        <div className="flex items-center gap-2">
          {control}
          <Label className="cursor-pointer" htmlFor={id}>
            {labelContent}
          </Label>
        </div>
      ) : (
        <>
          <Label className="mb-1.5" htmlFor={id}>
            {labelContent}
          </Label>
          {control}
        </>
      )}
      {messages}
    </div>
  );
}

function FormGrid({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('form-grid', className)} {...props} />;
}

export { Field, FormGrid };
