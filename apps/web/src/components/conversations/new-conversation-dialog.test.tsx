// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewConversationDialog } from './new-conversation-dialog';

const { push, startConversation, searchContacts } = vi.hoisted(() => ({
  push: vi.fn(),
  startConversation: vi.fn(),
  searchContacts: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/app/(app)/conversas/start-conversation-action', () => ({
  startConversationAction: startConversation,
}));

vi.mock('@/app/(app)/tarefas/actions', () => ({
  searchTaskContactsAction: searchContacts,
}));

vi.mock('@/app/(app)/agenda/actions', () => ({
  searchVisitContactsAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderDialog(onOpenChange = vi.fn()) {
  render(<NewConversationDialog onOpenChange={onOpenChange} open />);
  return onOpenChange;
}

describe('NewConversationDialog', () => {
  it('starts a conversation with an existing contact and opens it', async () => {
    searchContacts.mockResolvedValue({
      contacts: [
        {
          id: 'contact-1',
          name: 'Cliente Teste',
          phone: '+5562900000000',
          modelInterestId: null,
          assigneeUserId: null,
          assigneeName: null,
        },
      ],
    });
    startConversation.mockResolvedValue({
      ok: true,
      conversationId: 'conversation-1',
    });
    const onOpenChange = renderDialog();
    const user = userEvent.setup();

    await user.type(
      screen.getByRole('combobox', { name: 'Contato' }),
      'Cliente',
    );
    await user.click(
      await screen.findByRole('option', { name: /Cliente Teste/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Abrir conversa' }));

    await waitFor(() =>
      expect(startConversation).toHaveBeenCalledWith({
        contactId: 'contact-1',
      }),
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/conversas/conversation-1'),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('asks for a contact before submitting', async () => {
    renderDialog();

    await userEvent.click(
      screen.getByRole('button', { name: 'Abrir conversa' }),
    );

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Escolha um contato.',
    );
    expect(startConversation).not.toHaveBeenCalled();
  });

  it('starts a conversation with a new number and optional name', async () => {
    startConversation.mockResolvedValue({
      ok: true,
      conversationId: 'conversation-2',
    });
    renderDialog();
    const user = userEvent.setup();

    await user.click(screen.getByRole('radio', { name: 'Novo número' }));
    await user.type(screen.getByLabelText(/WhatsApp/), '62 90000-0000');
    await user.type(screen.getByLabelText('Nome'), '  Cliente Novo ');
    await user.click(screen.getByRole('button', { name: 'Abrir conversa' }));

    await waitFor(() =>
      expect(startConversation).toHaveBeenCalledWith({
        phone: '62 90000-0000',
        name: 'Cliente Novo',
      }),
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/conversas/conversation-2'),
    );
  });

  it('omits an empty name and shows the action error in pt-BR', async () => {
    startConversation.mockResolvedValue({ ok: false, error: 'no_channel' });
    const onOpenChange = renderDialog();
    const user = userEvent.setup();

    await user.click(screen.getByRole('radio', { name: 'Novo número' }));
    await user.type(screen.getByLabelText(/WhatsApp/), '62900000000');
    await user.click(screen.getByRole('button', { name: 'Abrir conversa' }));

    await waitFor(() =>
      expect(startConversation).toHaveBeenCalledWith({
        phone: '62900000000',
      }),
    );
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Nenhum WhatsApp conectado. Peça a um administrador para conectar.',
    );
    expect(push).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('requires a phone number in the new number mode', async () => {
    renderDialog();
    const user = userEvent.setup();

    await user.click(screen.getByRole('radio', { name: 'Novo número' }));
    await user.click(screen.getByRole('button', { name: 'Abrir conversa' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Informe o número com DDD.',
    );
    expect(startConversation).not.toHaveBeenCalled();
  });
});
