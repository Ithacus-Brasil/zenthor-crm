import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type RadioCardOption = {
  description?: string;
  label: string;
  value: string;
};

type RadioCardProps = Omit<ComponentProps<'fieldset'>, 'onChange' | 'value'> & {
  ariaLabel: string;
  name: string;
  onValueChange: (value: string) => void;
  options: RadioCardOption[];
  required?: boolean;
  value: string;
};

function RadioCard({
  ariaLabel,
  className,
  name,
  onValueChange,
  options,
  required = false,
  value,
  ...props
}: RadioCardProps) {
  return (
    <fieldset
      aria-label={ariaLabel}
      className={cn('grid gap-3 sm:grid-cols-2', className)}
      data-slot="radio-card-group"
      role="radiogroup"
      {...props}
    >
      {options.map((option) => (
        <label className="cursor-pointer" key={option.value}>
          <input
            checked={value === option.value}
            className="peer sr-only"
            name={name}
            onChange={() => onValueChange(option.value)}
            required={required}
            type="radio"
            value={option.value}
          />
          <span className="block rounded-control border border-fio bg-branco p-4 transition-colors peer-checked:border-marinho peer-checked:bg-faixa/45 peer-focus-visible:ring-2 peer-focus-visible:ring-marinho">
            <span className="block text-label">{option.label}</span>
            {option.description ? (
              <span className="mt-1 block text-meta">{option.description}</span>
            ) : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export { RadioCard };
