// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteContactAction } from '@/app/(app)/contatos/actions';
import { ptBR } from '@/lib/i18n/pt-BR';
import { DeleteContactDialog } from './delete-contact-dialog';

const { push, refresh, notifyError, notifySuccess } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
}));
vi.mock('@/app/(app)/contatos/actions', () => ({
  deleteContactAction: vi.fn(),
}));
vi.mock('@/lib/notify', () => ({
  notify: {
    error: notifyError,
    success: notifySuccess,
  },
}));

const contactId = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(deleteContactAction).mockResolvedValue({ ok: true });
});

afterEach(() => {
  cleanup();
});

describe('DeleteContactDialog', () => {
  it('keeps confirmation disabled until APAGAR is entered', async () => {
    const user = userEvent.setup();
    render(<DeleteContactDialog contactId={contactId} open />);

    const confirm = screen.getByRole('button', { name: 'Apagar' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);

    await user.type(
      screen.getByRole('textbox', {
        name: 'Digite APAGAR para confirmar',
      }),
      'APAGAR',
    );
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
  });

  it('notifies success and redirects to the contacts list', async () => {
    const user = userEvent.setup();
    render(<DeleteContactDialog contactId={contactId} open />);

    await user.type(
      screen.getByRole('textbox', {
        name: 'Digite APAGAR para confirmar',
      }),
      'APAGAR',
    );
    await user.click(screen.getByRole('button', { name: 'Apagar' }));

    await waitFor(() => {
      expect(deleteContactAction).toHaveBeenCalledWith(contactId, 'APAGAR');
      expect(notifySuccess).toHaveBeenCalledWith(ptBR.contacts.delete.success);
      expect(push).toHaveBeenCalledWith('/contatos');
      expect(refresh).toHaveBeenCalled();
    });
    expect(notifyError).not.toHaveBeenCalled();
  });
});
