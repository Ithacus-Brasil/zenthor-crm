// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen } from '@/test-utils';
import { MultiSelect } from './multi-select';

afterEach(cleanup);

describe('MultiSelect', () => {
  it('updates selections without closing the options list', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <MultiSelect
        aria-label="Valores selecionados"
        emptyLabel="Selecione valores"
        onValueChange={onValueChange}
        options={[
          { value: 'one', label: 'Um' },
          { value: 'two', label: 'Dois' },
        ]}
        value={[]}
      />,
    );

    await user.click(
      screen.getByRole('button', {
        name: 'Valores selecionados: Selecione valores',
      }),
    );
    const option = screen.getByRole('option', { name: 'Um' });
    await user.click(option);

    expect(onValueChange).toHaveBeenCalledWith(['one']);
    expect(screen.getByRole('listbox')).toBeTruthy();
  });

  it('closes on Escape and restores focus to the trigger', async () => {
    const user = userEvent.setup();

    render(
      <MultiSelect
        aria-label="Valores selecionados"
        emptyLabel="Selecione valores"
        onValueChange={() => undefined}
        options={[{ value: 'one', label: 'Um' }]}
        value={[]}
      />,
    );

    const trigger = screen.getByRole('button', {
      name: 'Valores selecionados: Selecione valores',
    });
    await user.click(trigger);
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
