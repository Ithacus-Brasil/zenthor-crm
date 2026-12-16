// @vitest-environment jsdom

import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FlashToast } from './flash-toast';

const mocks = vi.hoisted(() => ({
  pathname: { value: '/contatos/33333333-3333-4333-8333-333333333333' },
  replace: vi.fn(),
  search: { value: 'aviso=criado&tab=activity' },
  success: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname.value,
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams(mocks.search.value),
}));

vi.mock('@/lib/notify', () => ({
  notify: { success: mocks.success },
}));

beforeEach(() => {
  mocks.pathname.value = '/contatos/33333333-3333-4333-8333-333333333333';
  mocks.search.value = 'aviso=criado&tab=activity';
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('FlashToast', () => {
  it('shows a notice once and removes only the aviso parameter', async () => {
    const props = { messages: { criado: 'Contato criado.' } };
    const { rerender } = render(<FlashToast {...props} />);

    await waitFor(() => {
      expect(mocks.success).toHaveBeenCalledWith('Contato criado.');
      expect(mocks.replace).toHaveBeenCalledWith(
        `${mocks.pathname.value}?tab=activity`,
        { scroll: false },
      );
    });

    rerender(<FlashToast {...props} />);

    expect(mocks.success).toHaveBeenCalledOnce();
    expect(mocks.replace).toHaveBeenCalledOnce();
  });

  it('leaves unrecognized notices for existing inline handling', () => {
    mocks.search.value = 'aviso=etiquetas';

    render(<FlashToast messages={{ criado: 'Contato criado.' }} />);

    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
