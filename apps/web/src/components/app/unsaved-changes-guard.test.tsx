// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Link from 'next/link';
import { UnsavedChangesGuard } from './unsaved-changes-guard';

const { router } = vi.hoisted(() => ({
  router: { push: vi.fn() },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/estoque/novo',
  useRouter: () => router,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('UnsavedChangesGuard', () => {
  it('opens the dialog when a same-origin link is clicked while dirty', async () => {
    const user = userEvent.setup();
    render(
      <>
        <UnsavedChangesGuard dirty />
        <Link href="/contatos">Contatos</Link>
      </>,
    );

    await user.click(screen.getByRole('link', { name: 'Contatos' }));

    expect(
      await screen.findByRole('heading', { name: 'Descartar alterações?' }),
    ).toBeTruthy();
    expect(
      screen.getByText('As alterações feitas neste formulário serão perdidas.'),
    ).toBeTruthy();
  });

  it('navigates after the user confirms discarding changes', async () => {
    const user = userEvent.setup();
    render(
      <>
        <UnsavedChangesGuard dirty />
        <Link href="/contatos?origem=novo">Contatos</Link>
      </>,
    );

    await user.click(screen.getByRole('link', { name: 'Contatos' }));
    await user.click(await screen.findByRole('button', { name: 'Descartar' }));

    expect(router.push).toHaveBeenCalledWith('/contatos?origem=novo');
  });

  it('does not open the dialog when the form is clean', async () => {
    const user = userEvent.setup();
    render(
      <>
        <UnsavedChangesGuard dirty={false} />
        <Link href="/contatos" onClick={(event) => event.preventDefault()}>
          Contatos
        </Link>
      </>,
    );

    await user.click(screen.getByRole('link', { name: 'Contatos' }));

    expect(
      screen.queryByRole('heading', { name: 'Descartar alterações?' }),
    ).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('ignores modifier-clicks', async () => {
    render(
      <>
        <UnsavedChangesGuard dirty />
        <Link href="/contatos" onClick={(event) => event.preventDefault()}>
          Contatos
        </Link>
      </>,
    );

    fireEvent.click(screen.getByRole('link', { name: 'Contatos' }), {
      ctrlKey: true,
    });

    expect(
      screen.queryByRole('heading', { name: 'Descartar alterações?' }),
    ).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('warns before unloading while dirty', () => {
    render(<UnsavedChangesGuard dirty />);
    const event = new Event('beforeunload', { cancelable: true });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });
});
