// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConversationsWorkspace } from './conversations-workspace';
import type { TaskSendDraft } from '@/lib/tasks/types';
import type { ConversationListRow } from '@/lib/conversations/query';
import type { VisitDialogData } from '@/lib/agenda/page-data';
import type { ConversationReplyTarget } from '@/lib/conversations/quote';
import type { ConversationPickerSendItem } from '@/lib/inventory/gallery';
import { start } from '@/lib/lists/assisted-run';
import type {
  AssistedSendCompletion,
  AssistedSendRun,
} from '@/lib/lists/assisted-run';
import { ptBR } from '@/lib/i18n/pt-BR';

const mocks = vi.hoisted(() => {
  const channel = {
    on: vi.fn(),
    subscribe: vi.fn(),
  };
  channel.on.mockReturnValue(channel);
  channel.subscribe.mockReturnValue(channel);

  const messageQuery = {
    insert: vi.fn(),
    select: vi.fn(),
    single: vi.fn().mockResolvedValue({
      data: { id: 'saved-message' },
      error: null,
    }),
    update: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    limit: vi.fn(),
    ilike: vi.fn(),
  };
  messageQuery.insert.mockReturnValue(messageQuery);
  messageQuery.select.mockReturnValue(messageQuery);
  messageQuery.update.mockReturnValue(messageQuery);
  messageQuery.eq.mockReturnValue(messageQuery);
  messageQuery.limit.mockReturnValue(messageQuery);
  messageQuery.ilike.mockReturnValue(messageQuery);

  const supabase = {
    from: vi.fn(() => messageQuery),
    channel: vi.fn(() => channel),
    removeChannel: vi.fn().mockResolvedValue(undefined),
    rpc: vi.fn().mockResolvedValue({ error: null }),
  };

  return {
    completeTask: vi.fn().mockResolvedValue({ ok: true }),
    notifyError: vi.fn(),
    notifySuccess: vi.fn(),
    exposeReplyControls: false,
    search: '?tarefa=task-1',
    pathname: '/conversas',
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    fetchMessage: vi.fn().mockResolvedValue({
      id: 'saved-message',
      seq: 1,
      conversation_id: 'conversation-1',
      direction: 'out',
      sender_kind: 'user',
      sender_user_id: 'seller-1',
      type: 'text',
      status: 'queued',
      created_at: '2026-12-14T15:00:00.000Z',
      client_id: 'client-1',
      media_path: null,
      media_file_name: null,
      media_mime: null,
      media_size: null,
      media_status: 'none',
      media_duration_s: null,
      body: 'Oi, Mariana!',
      caption: null,
      location: null,
      error: null,
      wa_timestamp: null,
      transcript: null,
      quoted_message_id: null,
      quoted_provider_message_id: null,
      source_media_id: null,
      saved_file_id: null,
      provider_message_id: null,
      edited_at: null,
      sender: { id: 'seller-1', full_name: 'Eduardo Ferreira' },
    }),
    messageQuery,
    supabase,
    channel,
  };
});

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({
    push: mocks.push,
    replace: mocks.replace,
    refresh: mocks.refresh,
  }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mocks.supabase,
}));

vi.mock('@/app/(app)/tarefas/actions', () => ({
  completeTaskFromConversationAction: mocks.completeTask,
}));

vi.mock('@/lib/notify', () => ({
  notify: {
    error: mocks.notifyError,
    success: mocks.notifySuccess,
  },
}));

vi.mock('@/lib/conversations/query', () => ({
  fetchConversationById: vi.fn().mockResolvedValue(null),
  fetchConversationMessageById: mocks.fetchMessage,
  fetchConversationMessages: vi.fn().mockResolvedValue({
    rows: [],
    hasMore: false,
    cursor: null,
  }),
  fetchConversationPage: vi.fn().mockResolvedValue({
    rows: [],
    hasMore: false,
    cursor: null,
  }),
  fetchUnreadConversationCount: vi.fn().mockResolvedValue(0),
  signConversationMessageDownloadUrl: vi.fn().mockResolvedValue(null),
  signConversationMessageMedia: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/components/conversations/conversation-filters', () => ({
  ConversationFiltersToolbar: () => null,
}));

vi.mock('@/components/conversations/conversation-list', () => ({
  ConversationList: () => null,
}));

vi.mock('@/components/conversations/contact-panel', () => ({
  ContactPanel: ({
    conversation,
  }: {
    conversation: ConversationListRow | null;
  }) =>
    conversation
      ? createElement('aside', { 'aria-label': 'Dados do contato' })
      : createElement('aside', { 'aria-label': 'Painel de contato vazio' }),
}));

vi.mock('@/components/conversations/conversation-thread', () => ({
  ConversationThread: ({
    onSend,
    onSendGallery,
    onReply,
    replyTarget,
    onDiscardTask,
    taskDraft,
    assistedRun,
    assistedCompletion,
    onAssistedNext,
    onAssistedSkip,
    onEndAssistedRun,
  }: {
    onSend: (
      body: string,
      replyTarget?: ConversationReplyTarget | null,
    ) => Promise<boolean>;
    onSendGallery: (
      items: readonly ConversationPickerSendItem[],
      replyTarget?: ConversationReplyTarget | null,
    ) => Promise<boolean | void>;
    onReply: (target: ConversationReplyTarget) => void;
    replyTarget: ConversationReplyTarget | null;
    onDiscardTask: () => void;
    taskDraft: TaskSendDraft | null;
    assistedRun: AssistedSendRun | null;
    assistedCompletion: AssistedSendCompletion | null;
    onAssistedNext: () => void;
    onAssistedSkip: () => void;
    onEndAssistedRun: () => void;
  }) =>
    createElement(
      'div',
      null,
      taskDraft ? createElement('p', null, taskDraft.body) : null,
      assistedRun
        ? createElement(
            'p',
            null,
            assistedRun.sent.includes(
              assistedRun.items[assistedRun.index]?.contactId ?? '',
            )
              ? 'Enviada ✓'
              : 'Mensagem assistida',
          )
        : null,
      assistedCompletion
        ? createElement(
            'p',
            null,
            ptBR.conversations.assistedSend.completed(
              assistedCompletion.sent,
              assistedCompletion.skipped,
            ),
          )
        : null,
      taskDraft || assistedRun
        ? createElement(
            'button',
            {
              onClick: () => {
                const body = taskDraft?.body ?? 'Oi, Mariana!';
                void onSend(body);
              },
              type: 'button',
            },
            'Enviar rascunho',
          )
        : null,
      assistedRun?.sent.includes(
        assistedRun.items[assistedRun.index]?.contactId ?? '',
      )
        ? createElement(
            'button',
            { onClick: onAssistedNext, type: 'button' },
            'Próximo contato →',
          )
        : assistedRun
          ? createElement(
              'button',
              { onClick: onAssistedSkip, type: 'button' },
              'Pular',
            )
          : null,
      assistedRun
        ? createElement(
            'button',
            { onClick: onEndAssistedRun, type: 'button' },
            'Encerrar',
          )
        : null,
      createElement(
        'button',
        { onClick: onDiscardTask, type: 'button' },
        'Descartar tarefa',
      ),
      mocks.exposeReplyControls
        ? createElement(
            'div',
            null,
            createElement(
              'button',
              {
                onClick: () =>
                  onReply({
                    id: 'quoted-message',
                    conversation_id: 'conversation-1',
                    direction: 'in',
                    sender_kind: 'contact',
                    type: 'text',
                    body: 'Mensagem original',
                    caption: null,
                  }),
                type: 'button',
              },
              'Selecionar resposta',
            ),
            createElement(
              'button',
              {
                onClick: () => void onSend('Resposta', replyTarget),
                type: 'button',
              },
              'Enviar resposta',
            ),
            createElement(
              'button',
              {
                onClick: () => void onSendGallery(galleryItems, replyTarget),
                type: 'button',
              },
              'Enviar galeria',
            ),
            createElement(
              'output',
              { 'data-testid': 'reply-target' },
              replyTarget?.id ?? '',
            ),
          )
        : null,
    ),
}));

const conversation = {
  id: 'conversation-1',
  channel_id: 'channel-1',
  contact_id: 'contact-1',
  inbox: 'sales',
  unread_count: 0,
  last_message_at: null,
  last_message_preview: null,
  last_message_direction: null,
  ai_paused: false,
  contact_typing_at: null,
  contact: {
    id: 'contact-1',
    name: 'Mariana Costa',
    phone_e164: '+5511999001008',
    city: null,
    created_at: '2026-12-01T15:00:00.000Z',
    stage_id: 'stage-1',
    stage_entered_at: '2026-12-01T15:00:00.000Z',
    assignee_kind: 'user',
    assignee_user_id: 'seller-1',
    source_type: null,
    model_interest_id: null,
    opt_out: false,
    stage: null,
    assignee: { id: 'seller-1', full_name: 'Eduardo Ferreira' },
    model: null,
  },
} as ConversationListRow;

const taskDraft: TaskSendDraft = {
  attachments: [],
  id: 'task-1',
  title: 'Enviar mensagem',
  contactId: 'contact-1',
  body: 'Oi, Mariana!',
  optedOut: false,
};

const galleryItems = [
  {
    selectionKind: 'photo',
    id: 'gallery-1',
    caption: 'Foto 1',
    storage_path: 'product/gallery-1.jpg',
    mime: 'image/jpeg',
    signedUrl: 'https://example.test/gallery-1.jpg',
  },
  {
    selectionKind: 'photo',
    id: 'gallery-2',
    caption: 'Foto 2',
    storage_path: 'product/gallery-2.jpg',
    mime: 'image/jpeg',
    signedUrl: 'https://example.test/gallery-2.jpg',
  },
] as unknown as ConversationPickerSendItem[];

let clientIdCounter = 0;

function workspaceElement(
  draft: TaskSendDraft | null = taskDraft,
  selectedConversation: ConversationListRow | null = conversation,
  rows: ConversationListRow[] = [conversation],
) {
  return (
    <ConversationsWorkspace
      canReassign={false}
      currentUserId="seller-1"
      currentUserName="Eduardo Ferreira"
      canClaim={false}
      canViewDeletedMessages={false}
      canManageAllMessages={false}
      canManageWhatsApp={false}
      filters={{ f: 'all', inbox: 'sales' }}
      hasMoreMessages={false}
      hasMoreRows={false}
      initialMessageCursor={null}
      initialMessages={[]}
      loadError={false}
      messageLoadError={false}
      otherUnreadCount={0}
      products={[]}
      profiles={[]}
      rowCursor={null}
      rows={rows}
      selectedConversation={selectedConversation}
      selectedVisit={null}
      stages={[]}
      storeName="Zenthor EV"
      tags={[]}
      taskDraft={draft}
      unreadCount={0}
      visitDialogData={{} as VisitDialogData}
      lostReasons={[]}
    />
  );
}

function renderWorkspace(
  draft: TaskSendDraft | null = taskDraft,
  selectedConversation: ConversationListRow | null = conversation,
  rows: ConversationListRow[] = [conversation],
) {
  clientIdCounter = 0;
  vi.stubGlobal('crypto', {
    randomUUID: () => `client-${++clientIdCounter}`,
  });
  return render(workspaceElement(draft, selectedConversation, rows));
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  mocks.search = '?tarefa=task-1';
  mocks.messageQuery.single.mockResolvedValue({
    data: { id: 'saved-message' },
    error: null,
  });
  mocks.exposeReplyControls = false;
});

describe('ConversationsWorkspace quoted replies', () => {
  it('persists the selected quote on the next text message', async () => {
    const user = userEvent.setup();
    mocks.exposeReplyControls = true;
    renderWorkspace(null);

    await user.click(
      screen.getByRole('button', { name: 'Selecionar resposta' }),
    );
    await user.click(screen.getByRole('button', { name: 'Enviar resposta' }));

    await waitFor(() =>
      expect(mocks.messageQuery.insert).toHaveBeenCalledWith(
        expect.objectContaining({ quoted_message_id: 'quoted-message' }),
      ),
    );
  });

  it('quotes only the first message in a gallery send', async () => {
    const user = userEvent.setup();
    mocks.exposeReplyControls = true;
    renderWorkspace(null);

    await user.click(
      screen.getByRole('button', { name: 'Selecionar resposta' }),
    );
    await user.click(screen.getByRole('button', { name: 'Enviar galeria' }));

    await waitFor(() =>
      expect(mocks.messageQuery.insert).toHaveBeenCalledTimes(2),
    );
    expect(mocks.messageQuery.insert).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ quoted_message_id: 'quoted-message' }),
    );
    expect(mocks.messageQuery.insert).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ quoted_message_id: null }),
    );
  });

  it('clears the selected quote when the active conversation changes', async () => {
    const user = userEvent.setup();
    mocks.exposeReplyControls = true;
    const view = renderWorkspace(null);

    await user.click(
      screen.getByRole('button', { name: 'Selecionar resposta' }),
    );
    expect(screen.getByTestId('reply-target').textContent).toBe(
      'quoted-message',
    );

    const nextConversation = {
      ...conversation,
      id: 'conversation-2',
      contact_id: 'contact-2',
      contact: { ...conversation.contact!, id: 'contact-2' },
    };
    view.rerender(workspaceElement(null, nextConversation, [nextConversation]));

    await waitFor(() =>
      expect(screen.getByTestId('reply-target').textContent).toBe(''),
    );
  });
});

describe('ConversationsWorkspace assisted task send', () => {
  it('shows the middle empty state and hides the right panel without a selection', () => {
    const { container } = renderWorkspace(null, null);

    expect(
      screen.getByRole('heading', {
        name: ptBR.conversations.selectConversation,
      }),
    ).not.toBeNull();
    expect(
      screen.getByText(ptBR.conversations.selectConversationDescription),
    ).not.toBeNull();
    expect(
      screen.queryByRole('complementary', { name: 'Dados do contato' }),
    ).toBeNull();
    expect(container.firstElementChild?.className).toContain(
      'grid-cols-conversation-list',
    );
    expect(container.firstElementChild?.className).not.toContain('300px');
  });

  it('shows the right panel when a conversation is selected', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    try {
      const { container } = renderWorkspace(null);

      expect(
        screen.getByRole('complementary', { name: 'Dados do contato' }),
      ).not.toBeNull();
      expect(container.firstElementChild?.className).toContain(
        'grid-cols-conversation-thread',
      );
    } finally {
      window.matchMedia = original;
    }
  });

  it('keeps the contact panel in a sheet and hides the list below xl', () => {
    const { container } = renderWorkspace(null);

    expect(
      screen.queryByRole('complementary', { name: 'Dados do contato' }),
    ).toBeNull();
    const list = container.querySelector(
      'aside[aria-label="Conversas"]',
    ) as HTMLElement | null;
    expect(list?.className).toContain('max-md:hidden');
    expect(
      document.documentElement.hasAttribute('data-conversation-open'),
    ).toBe(true);
  });

  it('marks a run item sent only after persistence and advances on a click', async () => {
    const user = userEvent.setup();
    mocks.search = '?envio=run-1';
    start(
      {
        runId: 'run-1',
        ownerId: 'seller-1',
        listId: 'list-1',
        listName: 'Perdidos por preço',
        templateBody: 'Oi, Mariana!',
        items: [
          {
            contactId: 'contact-1',
            conversationId: 'conversation-1',
            name: 'Mariana',
            model: null,
          },
          {
            contactId: 'contact-2',
            conversationId: 'conversation-2',
            name: 'Paula',
            model: 'ZTX',
          },
        ],
      },
      window.sessionStorage,
    );
    renderWorkspace(null);

    await waitFor(() =>
      expect(screen.getByText('Mensagem assistida')).not.toBeNull(),
    );
    expect(mocks.messageQuery.insert).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Enviar rascunho' }));

    await waitFor(() => {
      expect(mocks.messageQuery.insert).toHaveBeenCalledOnce();
      expect(
        JSON.parse(
          window.sessionStorage.getItem('zenthor:assisted-run:run-1') ?? '{}',
        ),
      ).toMatchObject({ index: 0, sent: ['contact-1'], skipped: [] });
      expect(screen.getByText('Enviada ✓')).not.toBeNull();
    });

    await user.click(screen.getByRole('button', { name: 'Próximo contato →' }));
    expect(mocks.push).toHaveBeenCalledWith(
      '/conversas/conversation-2?envio=run-1',
    );
    expect(
      JSON.parse(
        window.sessionStorage.getItem('zenthor:assisted-run:run-1') ?? '{}',
      ),
    ).toMatchObject({ index: 1, sent: ['contact-1'] });
  });

  it('does not mark a run item sent when persistence fails', async () => {
    const user = userEvent.setup();
    mocks.search = '?envio=run-1';
    mocks.messageQuery.single.mockResolvedValueOnce({
      data: null,
      error: { code: 'XX' },
    });
    start(
      {
        runId: 'run-1',
        ownerId: 'seller-1',
        listId: 'list-1',
        listName: 'Perdidos por preço',
        templateBody: 'Oi, Mariana!',
        items: [
          {
            contactId: 'contact-1',
            conversationId: 'conversation-1',
            name: 'Mariana',
            model: null,
          },
        ],
      },
      window.sessionStorage,
    );
    renderWorkspace(null);

    await waitFor(() =>
      expect(screen.getByText('Mensagem assistida')).not.toBeNull(),
    );
    await user.click(screen.getByRole('button', { name: 'Enviar rascunho' }));

    await waitFor(() =>
      expect(mocks.messageQuery.maybeSingle).toHaveBeenCalled(),
    );
    expect(
      JSON.parse(
        window.sessionStorage.getItem('zenthor:assisted-run:run-1') ?? '{}',
      ),
    ).toMatchObject({ index: 0, sent: [], skipped: [] });
    expect(screen.queryByText('Enviada ✓')).toBeNull();
  });

  it('clears a run owned by another user and removes envio from the URL', async () => {
    mocks.search = '?envio=run-foreign';
    start(
      {
        runId: 'run-foreign',
        ownerId: 'former-user',
        listId: 'private-list',
        listName: 'Lista privada',
        templateBody: 'Oi, Mariana!',
        items: [
          {
            contactId: 'contact-1',
            conversationId: 'conversation-1',
            name: 'Mariana',
            model: null,
          },
        ],
      },
      window.sessionStorage,
    );
    renderWorkspace(null);

    await waitFor(() => {
      expect(
        window.sessionStorage.getItem('zenthor:assisted-run:run-foreign'),
      ).toBeNull();
      expect(mocks.replace).toHaveBeenCalledWith('/conversas', {
        scroll: false,
      });
    });
    expect(screen.queryByText('Mensagem assistida')).toBeNull();
    expect(screen.queryByText('Lista privada')).toBeNull();
  });

  it('clears a finished run and shows its totals', async () => {
    const user = userEvent.setup();
    mocks.search = '?envio=run-1';
    start(
      {
        runId: 'run-1',
        ownerId: 'seller-1',
        listId: 'list-1',
        listName: 'Perdidos por preço',
        templateBody: 'Oi, Mariana!',
        items: [
          {
            contactId: 'contact-1',
            conversationId: 'conversation-1',
            name: 'Mariana',
            model: null,
          },
        ],
      },
      window.sessionStorage,
    );
    renderWorkspace(null);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Pular' })).not.toBeNull(),
    );
    await user.click(screen.getByRole('button', { name: 'Pular' }));

    await waitFor(() =>
      expect(
        screen.getByText(
          'Envio concluído: 0 mensagens enviadas e 1 contato pulado.',
        ),
      ).not.toBeNull(),
    );
    expect(
      window.sessionStorage.getItem('zenthor:assisted-run:run-1'),
    ).toBeNull();
  });

  it('clears the run and shows totals after the final message is saved', async () => {
    const user = userEvent.setup();
    mocks.search = '?envio=run-1';
    start(
      {
        runId: 'run-1',
        ownerId: 'seller-1',
        listId: 'list-1',
        listName: 'Perdidos por preço',
        templateBody: 'Oi, Mariana!',
        items: [
          {
            contactId: 'contact-1',
            conversationId: 'conversation-1',
            name: 'Mariana',
            model: null,
          },
        ],
      },
      window.sessionStorage,
    );
    renderWorkspace(null);

    await waitFor(() =>
      expect(screen.getByText('Mensagem assistida')).not.toBeNull(),
    );
    await user.click(screen.getByRole('button', { name: 'Enviar rascunho' }));

    await waitFor(() =>
      expect(
        screen.getByText(
          'Envio concluído: 1 mensagem enviada e 0 contatos pulados.',
        ),
      ).not.toBeNull(),
    );
    expect(
      window.sessionStorage.getItem('zenthor:assisted-run:run-1'),
    ).toBeNull();
  });

  it('ends a run and removes envio from the URL', async () => {
    const user = userEvent.setup();
    mocks.search = '?envio=run-1';
    start(
      {
        runId: 'run-1',
        ownerId: 'seller-1',
        listId: 'list-1',
        listName: 'Perdidos por preço',
        templateBody: 'Oi, Mariana!',
        items: [
          {
            contactId: 'contact-1',
            conversationId: 'conversation-1',
            name: 'Mariana',
            model: null,
          },
        ],
      },
      window.sessionStorage,
    );
    renderWorkspace(null);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Encerrar' })).not.toBeNull(),
    );
    await user.click(screen.getByRole('button', { name: 'Encerrar' }));

    expect(
      window.sessionStorage.getItem('zenthor:assisted-run:run-1'),
    ).toBeNull();
    expect(mocks.replace).toHaveBeenCalledWith('/conversas', {
      scroll: false,
    });
  });

  it('keeps a task draft when tarefa and envio are both present', async () => {
    mocks.search = '?tarefa=task-1&envio=run-1';
    start(
      {
        runId: 'run-1',
        ownerId: 'seller-1',
        listId: 'list-1',
        listName: 'Perdidos por preço',
        templateBody: 'Mensagem assistida',
        items: [
          {
            contactId: 'contact-1',
            conversationId: 'conversation-1',
            name: 'Mariana',
            model: null,
          },
        ],
      },
      window.sessionStorage,
    );
    renderWorkspace();

    expect(screen.getByText(taskDraft.body)).not.toBeNull();
    expect(screen.queryByText('Mensagem assistida')).toBeNull();
    expect(
      window.sessionStorage.getItem('zenthor:assisted-run:run-1'),
    ).not.toBeNull();
  });

  it('discards the draft without sending or completing the task', async () => {
    const user = userEvent.setup();
    renderWorkspace();

    expect(screen.getByText(taskDraft.body)).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Descartar tarefa' }));

    expect(screen.queryByText(taskDraft.body)).toBeNull();
    expect(mocks.messageQuery.single).not.toHaveBeenCalled();
    expect(mocks.completeTask).not.toHaveBeenCalled();
    expect(mocks.replace).toHaveBeenCalledWith('/conversas', { scroll: false });
  });

  it('completes the task only after its outbound message is persisted', async () => {
    const user = userEvent.setup();
    renderWorkspace();

    expect(mocks.messageQuery.single).not.toHaveBeenCalled();
    expect(mocks.completeTask).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Enviar rascunho' }));

    await waitFor(() => {
      expect(mocks.messageQuery.single).toHaveBeenCalledOnce();
      expect(mocks.messageQuery.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          body: taskDraft.body,
          conversation_id: conversation.id,
          status: 'queued',
        }),
      );
      expect(mocks.completeTask).toHaveBeenCalledWith(
        taskDraft.id,
        conversation.id,
      );
      expect(mocks.notifySuccess).toHaveBeenCalledWith('Tarefa concluída.');
    });
    expect(mocks.messageQuery.single.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.completeTask.mock.invocationCallOrder[0]!,
    );
    expect(mocks.replace).toHaveBeenCalledWith('/conversas', { scroll: false });
  });

  it('sends and completes a back-in-stock task draft for its contact', async () => {
    const user = userEvent.setup();
    const backInStockDraft: TaskSendDraft = {
      attachments: [],
      id: 'restock-task-1',
      title: 'ZTX Branca voltou ao estoque',
      contactId: 'contact-1',
      body: 'Oi, Mariana! A ZTX Branca chegou na Zenthor EV.',
      optedOut: false,
    };
    renderWorkspace(backInStockDraft);

    expect(screen.getByText(backInStockDraft.body)).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Enviar rascunho' }));

    await waitFor(() => {
      expect(mocks.messageQuery.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          body: backInStockDraft.body,
          conversation_id: conversation.id,
          status: 'queued',
        }),
      );
      expect(mocks.completeTask).toHaveBeenCalledWith(
        backInStockDraft.id,
        conversation.id,
      );
    });
  });
});
