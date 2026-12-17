// @vitest-environment jsdom

import { MoreHorizontal } from 'lucide-react';
import { cleanup, render, screen } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DropdownMenu, DropdownMenuItem } from './dropdown-menu';

afterEach(cleanup);

describe('DropdownMenu', () => {
  it('opens from its labelled trigger and closes after selecting an item', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();

    render(
      <DropdownMenu
        label="Ações para Ana"
        trigger={<MoreHorizontal aria-hidden="true" size={16} />}
      >
        <DropdownMenuItem onClick={onSelect}>Redefinir senha</DropdownMenuItem>
      </DropdownMenu>,
    );

    const trigger = screen.getByRole('button', { name: 'Ações para Ana' });
    await user.click(trigger);

    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(screen.getByRole('menu')).toBeTruthy();
    await user.click(screen.getByRole('menuitem', { name: 'Redefinir senha' }));

    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes on Escape and returns focus to its trigger', async () => {
    const user = userEvent.setup();

    render(
      <DropdownMenu
        label="Ações para Ana"
        trigger={<MoreHorizontal aria-hidden="true" size={16} />}
      >
        <DropdownMenuItem>Desativar</DropdownMenuItem>
      </DropdownMenu>,
    );

    const trigger = screen.getByRole('button', { name: 'Ações para Ana' });
    await user.click(trigger);
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
