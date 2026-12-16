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

function maskCurrencyInput(input: string) {
  const digits = input.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return '';

  const padded = digits.padStart(3, '0');
  const integer = padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  return `${integer},${padded.slice(-2)}`;
}

function formatCurrencyValue(value: string) {
  if (!value) return '';

  const parsed = parseBRL(value);
  return parsed === null ? value : numberFormatter.format(parsed);
}

function CurrencyInput({ onValueChange, value, ...props }: CurrencyInputProps) {
  return (
    <Input
      {...props}
      inputMode="decimal"
      onChange={(event) => onValueChange(maskCurrencyInput(event.target.value))}
      prefix="R$"
      type="text"
      value={formatCurrencyValue(value)}
    />
  );
}

export { CurrencyInput };
