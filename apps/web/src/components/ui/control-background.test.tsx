// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@/test-utils';
import { Input } from './input';
import { Select, SelectContent, SelectItem, SelectTrigger } from './select';
import { Textarea } from './textarea';

describe('form control backgrounds', () => {
  it('keeps disabled inputs, selects, and textareas white', () => {
    render(
      <>
        <Input aria-label="Campo de texto" disabled />
        <Input
          aria-label="Campo somente leitura"
          readOnly
          value="Somente leitura"
        />
        <Select disabled value="one">
          <SelectTrigger aria-label="Opção">
            <span>Um</span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="one">Um</SelectItem>
          </SelectContent>
        </Select>
        <Textarea aria-label="Observação" disabled />
        <Textarea
          aria-label="Observação somente leitura"
          readOnly
          value="Somente leitura"
        />
      </>,
    );

    for (const control of [
      screen.getByRole('textbox', { name: 'Campo de texto' }),
      screen.getByRole('textbox', { name: 'Campo somente leitura' }),
      screen.getByRole('combobox', { name: 'Opção' }),
      screen.getByRole('textbox', { name: 'Observação' }),
      screen.getByRole('textbox', { name: 'Observação somente leitura' }),
    ]) {
      expect(control.className).toContain('bg-branco');
      expect(control.className).not.toContain('bg-fundo');
    }
  });
});
