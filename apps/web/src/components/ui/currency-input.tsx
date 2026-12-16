import { parseBRL } from '@zenthor/core';
import { Input } from './input';
import type { InputProps } from './input';

type CurrencyInputProps = Omit<
  InputProps,
  'inputMode' | 'onChange' | 'prefix' | 'suffix' | 'type' | 'value'
> & {
  onValueChange: (value: string) => void;
  value: string;
};

const numberFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

function CurrencyInput({
  onBlur,
  onValueChange,
  value,
  ...props
}: CurrencyInputProps) {
  return (
    <Input
      {...props}
      inputMode="decimal"
      onBlur={(event) => {
        if (value !== '') {
          const parsed = parseBRL(value);
          if (parsed !== null) onValueChange(numberFormatter.format(parsed));
        }
        onBlur?.(event);
      }}
      onChange={(event) =>
        onValueChange(event.target.value.replace(/[^\d.,]/g, ''))
      }
      prefix="R$"
      type="text"
      value={value}
    />
  );
}

export { CurrencyInput };
