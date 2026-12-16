// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Link from 'next/link';
import { LinkRow } from './link-row';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function renderRow() {
  return render(
    <table>
      <tbody>
        <LinkRow href="/contatos/contact-1">
          <td>Nome</td>
          <td>
            <input aria-label="Selecionar contato" type="checkbox" />
            <Link
              href="/contatos/contact-1"
              onClick={(event) => event.preventDefault()}
            >
              Abrir contato
            </Link>
          </td>
        </LinkRow>
      </tbody>
    </table>,
  );
}

describe('LinkRow', () => {
  it('navigates when a non-interactive cell is clicked', () => {
    renderRow();

    fireEvent.click(screen.getByRole('cell', { name: 'Nome' }));

    expect(mocks.push).toHaveBeenCalledWith('/contatos/contact-1');
  });

  it('ignores clicks on checkboxes and links while preserving the name link', () => {
    renderRow();

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Selecionar contato' }),
    );
    fireEvent.click(screen.getByRole('link', { name: 'Abrir contato' }));

    expect(mocks.push).not.toHaveBeenCalled();
    expect(screen.getByRole('row').getAttribute('tabindex')).toBeNull();
  });

  it('opens a new tab for modified and middle clicks', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    renderRow();
    const row = screen.getByRole('row');

    fireEvent.click(row, { metaKey: true });
    fireEvent(row, new MouseEvent('auxclick', { bubbles: true, button: 1 }));

    expect(open).toHaveBeenNthCalledWith(1, '/contatos/contact-1', '_blank');
    expect(open).toHaveBeenNthCalledWith(2, '/contatos/contact-1', '_blank');
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
