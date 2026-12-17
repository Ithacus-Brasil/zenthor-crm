// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssistedSendDialog } from './assisted-send-dialog';

const mocks = vi.hoisted(() => ({
  prepare: vi.fn(),
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('@/app/(app)/contatos/listas/actions', () => ({
  prepareAssistedSendAction: mocks.prepare,
}));

const prepared = {
  listName: 'Perdidos por preço',
  templateBody: 'Olá, {name}! Que tal a {model} na {store_name}?',
  items: [
    {
      contactId: 'contact-1',
      conversationId: 'conversation-1',
      name: 'Ana',
      model: 'ZTX',
    },
  ],
  skippedNoConversation: 3,
  skippedDemo: 1,
};
const templates = [
  {
    key: 'automation:M10',
    label: 'Retomada de perdido',
    template: { kind: 'automation' as const, code: 'M10' as const },
  },
  {
    key: 'quick_reply:reply-1',
    label: 'Apresentação',
    template: { kind: 'quick_reply' as const, id: 'reply-1' },
  },
];
const originalScrollIntoView = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'scrollIntoView',
);

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn(),
  });
  vi.clearAllMocks();
  mocks.prepare.mockResolvedValue(prepared);
});

afterEach(() => {
  cleanup();
  if (originalScrollIntoView) {
    Object.defineProperty(
      HTMLElement.prototype,
      'scrollIntoView',
      originalScrollIntoView,
    );
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('AssistedSendDialog', () => {
  it('prepares and previews the selected scope and starts a session run', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'run-123' });
    const onOpenChange = vi.fn();
    render(
      <AssistedSendDialog
        contactIds={['contact-1', 'contact-2']}
        listCount={40}
        listId="list-1"
        ownerId="user-1"
        onOpenChange={onOpenChange}
        open
        storeName="Zenthor"
        templates={templates}
      />,
    );

    expect(
      await screen.findByText('Olá, Ana! Que tal a ZTX na Zenthor?'),
    ).toBeTruthy();
    expect(screen.getByText('Para 2 contatos selecionados')).toBeTruthy();
    expect(
      screen.getByText('3 contatos sem conversa no WhatsApp serão pulados.'),
    ).toBeTruthy();
    expect(
      screen.getByText('1 contato de demonstração será ignorado.'),
    ).toBeTruthy();
    expect(mocks.prepare).toHaveBeenCalledWith({
      listId: 'list-1',
      contactIds: ['contact-1', 'contact-2'],
      template: { kind: 'automation', code: 'M10' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Começar (1)' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(mocks.push).toHaveBeenCalledWith(
      '/conversas/conversation-1?envio=run-123',
    );
    expect(
      JSON.parse(
        window.sessionStorage.getItem('zenthor:assisted-run:run-123') ?? '{}',
      ),
    ).toMatchObject({
      runId: 'run-123',
      ownerId: 'user-1',
      listId: 'list-1',
      index: 0,
      sent: [],
      skipped: [],
    });
  });

  it('loads the chosen active quick reply and all-list scope', async () => {
    render(
      <AssistedSendDialog
        listCount={40}
        listId="list-1"
        ownerId="user-1"
        onOpenChange={vi.fn()}
        open
        storeName="Zenthor"
        templates={templates}
      />,
    );
    await screen.findByText('Olá, Ana! Que tal a ZTX na Zenthor?');

    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(
      await screen.findByRole('option', { name: 'Apresentação' }),
    );

    await waitFor(() => {
      expect(mocks.prepare).toHaveBeenCalledWith({
        listId: 'list-1',
        contactIds: undefined,
        template: { kind: 'quick_reply', id: 'reply-1' },
      });
    });
    expect(screen.getByText('Para todos os 40 contatos da lista')).toBeTruthy();
  });
});
