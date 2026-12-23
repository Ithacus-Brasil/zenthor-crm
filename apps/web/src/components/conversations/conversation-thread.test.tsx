// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@/test-utils';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ConversationThread,
  type ConversationMessageView,
} from './conversation-thread';
import type {
  ConversationListRow,
  DeletedMessageOriginal,
} from '@/lib/conversations/query';
import type { ConversationPickerSendItem } from '@/lib/inventory/gallery';
import type { TaskSendDraft } from '@/lib/tasks/types';
import type { ConversationReplyTarget } from '@/lib/conversations/quote';
import type {
  AssistedSendCompletion,
  AssistedSendRun,
} from '@/lib/lists/assisted-run';

const { loadGalleryMock, loadSavedFilesMock, transcribeAudioMock } = vi.hoisted(
  () => ({
    loadGalleryMock: vi.fn().mockResolvedValue([]),
    loadSavedFilesMock: vi.fn().mockResolvedValue([]),
    transcribeAudioMock: vi.fn(),
  }),
);

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('@/app/(app)/conversas/gallery-actions', () => ({
  loadConversationGalleryAction: loadGalleryMock,
}));

vi.mock('@/app/(app)/estoque/saved-files-actions', () => ({
  loadConversationSavedFilesAction: loadSavedFilesMock,
}));
vi.mock('@/app/(app)/conversas/transcribe-actions', () => ({
  transcribeAudioAction: transcribeAudioMock,
}));

beforeEach(() => {
  transcribeAudioMock.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const conversation = {
  id: 'conversation-1',
  channel_id: 'channel-1',
  contact_id: 'contact-1',
  inbox: 'sales',
  ai_paused: false,
  contact: {
    id: 'contact-1',
    name: 'Mariana',
    phone_e164: '+5511999001008',
    source_type: null,
    stage: null,
    opt_out: false,
  },
} as unknown as ConversationListRow;

function message(
  type: ConversationMessageView['type'],
  overrides: Partial<ConversationMessageView> = {},
): ConversationMessageView {
  return {
    id: `message-${type}`,
    conversation_id: 'conversation-1',
    direction: 'in',
    sender_kind: 'contact',
    sender_user_id: null,
    type,
    status: 'received',
    created_at: '2026-12-12T20:00:00.000Z',
    client_id: null,
    media_path: null,
    media_mime: null,
    media_size: null,
    media_status: 'none',
    media_duration_s: null,
    body: null,
    caption: null,
    location: null,
    ...overrides,
  } as ConversationMessageView;
}

function renderThread(
  messages: ConversationMessageView[],
  onDownloadDocument: (message: ConversationMessageView) => void = vi.fn(),
  onRefreshMedia: (message: ConversationMessageView) => Promise<void> = vi
    .fn()
    .mockResolvedValue(undefined),
  options: {
    conversation?: ConversationListRow;
    currentUserId?: string;
    canViewDeletedMessages?: boolean;
    canManageAllMessages?: boolean;
    onEditMessage?: (
      message: ConversationMessageView,
      body: string,
    ) => Promise<void>;
    onDeleteMessage?: (message: ConversationMessageView) => Promise<void>;
    onReactToMessage?: (
      message: ConversationMessageView,
      emoji: string,
    ) => Promise<void>;
    onForwardMessage?: (
      message: ConversationMessageView,
      targetConversationId: string,
    ) => Promise<void>;
    onSearchForwardTargets?: (search: string) => Promise<ConversationListRow[]>;
    onLoadDeletedOriginal?: (
      messageId: string,
    ) => Promise<DeletedMessageOriginal | null>;
    onSetAiPaused?: (paused: boolean) => Promise<void>;
    onSetInbox?: (inbox: ConversationListRow['inbox']) => Promise<void>;
    onReply?: (target: ConversationReplyTarget) => void;
    taskDraft?: TaskSendDraft | null;
    onDiscardTask?: () => void;
    onCompleteTask?: () => Promise<void>;
    assistedRun?: AssistedSendRun | null;
    assistedCompletion?: AssistedSendCompletion | null;
    assistedSendPending?: boolean;
    onAssistedNext?: () => void;
    onAssistedSkip?: () => void;
    onEndAssistedRun?: () => void;
    onSend?: (body: string) => Promise<boolean | void>;
  } = {},
) {
  return render(
    <ConversationThread
      conversation={options.conversation ?? conversation}
      currentUserId={options.currentUserId ?? 'user-1'}
      canViewDeletedMessages={options.canViewDeletedMessages ?? false}
      canManageAllMessages={options.canManageAllMessages ?? false}
      currentUserName="Vendedor"
      hasMoreMessages={false}
      isReconnecting={false}
      messages={messages}
      newMessagesCount={0}
      now={Date.now()}
      quickReplyContext={{
        contactName: 'Mariana',
        model: null,
        storeName: 'Zenthor EV',
      }}
      onLoadOlder={vi.fn().mockResolvedValue(false)}
      onReachedBottom={vi.fn()}
      onRefreshMedia={onRefreshMedia}
      onDownloadDocument={onDownloadDocument}
      onEditMessage={
        options.onEditMessage ?? vi.fn().mockResolvedValue(undefined)
      }
      onDeleteMessage={
        options.onDeleteMessage ?? vi.fn().mockResolvedValue(undefined)
      }
      onReactToMessage={
        options.onReactToMessage ?? vi.fn().mockResolvedValue(undefined)
      }
      onForwardMessage={
        options.onForwardMessage ?? vi.fn().mockResolvedValue(undefined)
      }
      onSearchForwardTargets={
        options.onSearchForwardTargets ?? vi.fn().mockResolvedValue([])
      }
      onLoadDeletedOriginal={
        options.onLoadDeletedOriginal ?? vi.fn().mockResolvedValue(null)
      }
      onRetry={vi.fn().mockResolvedValue(undefined)}
      onScrollDistanceChange={vi.fn()}
      onSend={options.onSend ?? vi.fn().mockResolvedValue(undefined)}
      onSendMedia={vi.fn().mockResolvedValue(undefined)}
      onSendGallery={vi.fn().mockResolvedValue(undefined)}
      onReply={options.onReply}
      onSetAiPaused={
        options.onSetAiPaused ?? vi.fn().mockResolvedValue(undefined)
      }
      onSetInbox={options.onSetInbox ?? vi.fn().mockResolvedValue(undefined)}
      onDiscardTask={options.onDiscardTask}
      onCompleteTask={options.onCompleteTask}
      assistedRun={options.assistedRun}
      assistedCompletion={options.assistedCompletion}
      assistedSendPending={options.assistedSendPending}
      onAssistedNext={options.onAssistedNext}
      onAssistedSkip={options.onAssistedSkip}
      onEndAssistedRun={options.onEndAssistedRun}
      taskDraft={options.taskDraft}
    />,
  );
}

function conversationWithHandoffReason(
  reason: string,
  systemKind = 'disqualified',
): ConversationListRow {
  return {
    ...conversation,
    contact: {
      ...conversation.contact!,
      handoff_reason: reason,
      stage: {
        id: 'stage-1',
        name: 'Desqualificado',
        phase: 'presales',
        system_kind: systemKind,
      },
    },
  } as unknown as ConversationListRow;
}

describe('ConversationThread task drafts', () => {
  it('prefills the composer and exposes discard', () => {
    const onDiscardTask = vi.fn();
    renderThread([], undefined, undefined, {
      taskDraft: {
        attachments: [],
        id: 'task-1',
        title: 'Enviar mensagem',
        contactId: 'contact-1',
        body: 'Oi, Mariana!',
        optedOut: false,
      },
      onDiscardTask,
    });

    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'Oi, Mariana!',
    );
    expect(
      screen.getByText(
        'Mensagem da tarefa "Enviar mensagem" — revise antes de enviar.',
      ),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar.' }));
    expect(onDiscardTask).toHaveBeenCalledOnce();
  });

  it('shows only task completion for an opted-out contact', () => {
    const onCompleteTask = vi.fn().mockResolvedValue(undefined);
    renderThread([], undefined, undefined, {
      conversation: {
        ...conversation,
        contact: { ...conversation.contact!, opt_out: true },
      } as ConversationListRow,
      taskDraft: {
        attachments: [],
        id: 'task-1',
        title: 'Enviar mensagem',
        contactId: 'contact-1',
        body: 'Oi, Mariana!',
        optedOut: true,
      },
      onCompleteTask,
    });

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Enviar/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Concluir tarefa' }));
    expect(onCompleteTask).toHaveBeenCalledOnce();
  });

  it('does not offer task completion for an opted-out contact without a task', () => {
    renderThread([], undefined, undefined, {
      conversation: {
        ...conversation,
        contact: { ...conversation.contact!, opt_out: true },
      } as ConversationListRow,
    });

    expect(
      screen.queryByRole('button', { name: 'Concluir tarefa' }),
    ).toBeNull();
  });

  it('passes automatic task images into the composer', () => {
    const attachment = {
      selectionKind: 'photo',
      id: 'product-image-1',
      caption: '',
      signedUrl: '',
      productBrand: 'Zenthor',
      productModel: 'ZTX',
      productVersion: null,
      color: null,
      outOfStock: false,
      selectionGroup: 'product-1:general',
    } as unknown as ConversationPickerSendItem;
    renderThread([], undefined, undefined, {
      taskDraft: {
        attachments: [attachment],
        id: 'task-1',
        title: 'Enviar mensagem',
        contactId: 'contact-1',
        body: '',
        optedOut: false,
      },
    });

    expect(screen.getByText('Imagens da mensagem automática')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Remover imagem' }),
    ).not.toBeNull();
  });
});

describe('ConversationThread disqualified banner', () => {
  it('shows the AI disqualification reason and farewell action', () => {
    renderThread([], undefined, undefined, {
      conversation: conversationWithHandoffReason('wrong_number'),
    });

    expect(
      screen.getByText('Desqualificado pela IA: Número errado'),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Mensagem de despedida' }),
    ).not.toBeNull();
  });

  it.each([
    { reason: 'other_city', systemKind: 'disqualified' },
    { reason: 'wrong_number', systemKind: 'ai_handling' },
  ])(
    'does not show for reason $reason in stage $systemKind',
    ({ reason, systemKind }) => {
      renderThread([], undefined, undefined, {
        conversation: conversationWithHandoffReason(reason, systemKind),
      });

      expect(screen.queryByText(/Desqualificado pela IA:/)).toBeNull();
    },
  );

  it('shows spam without a farewell button', () => {
    renderThread([], undefined, undefined, {
      conversation: conversationWithHandoffReason('spam'),
    });

    expect(screen.getByText('Desqualificado pela IA: Spam')).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Mensagem de despedida' }),
    ).toBeNull();
  });

  it('keeps the banner but hides the farewell action for a task draft', () => {
    renderThread([], undefined, undefined, {
      conversation: conversationWithHandoffReason('wrong_number'),
      taskDraft: {
        attachments: [],
        id: 'task-1',
        title: 'Enviar mensagem',
        contactId: 'contact-1',
        body: 'Texto da tarefa',
        optedOut: false,
      },
    });

    expect(
      screen.getByText('Desqualificado pela IA: Número errado'),
    ).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Mensagem de despedida' }),
    ).toBeNull();
  });

  it.each([
    [
      'financing',
      'Entendi! No momento não trabalhamos com financiamento para esses modelos. Se mudar de ideia, é só chamar.',
    ],
    ['wrong_number', 'Tudo bem, desculpe o engano! Tenha um ótimo dia.'],
    ['no_interest', 'Sem problemas! Se mudar de ideia, é só chamar.'],
    ['just_curious', 'Fique à vontade! Quando quiser saber mais, é só chamar.'],
  ])(
    'fills the %s farewell template without sending',
    async (reason, template) => {
      const onSend = vi.fn().mockResolvedValue(true);
      renderThread([], undefined, undefined, {
        conversation: conversationWithHandoffReason(reason),
        onSend,
      });
      const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
      fireEvent.change(textarea, { target: { value: 'Texto atual' } });

      fireEvent.click(
        screen.getByRole('button', { name: 'Mensagem de despedida' }),
      );

      await waitFor(() => expect(textarea.value).toBe(template));
      expect(onSend).not.toHaveBeenCalled();
    },
  );
});

describe('ConversationThread assisted send', () => {
  const assistedRun: AssistedSendRun = {
    runId: 'run-1',
    ownerId: 'user-1',
    listId: 'list-1',
    listName: 'Perdidos por preço',
    templateBody: 'Oi, {name}!',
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
    index: 0,
    sent: [],
    skipped: [],
  };

  it('keeps the disqualified banner but hides farewell during an assisted run', () => {
    renderThread([], undefined, undefined, {
      conversation: conversationWithHandoffReason('wrong_number'),
      assistedRun,
    });

    expect(
      screen.getByText('Desqualificado pela IA: Número errado'),
    ).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Mensagem de despedida' }),
    ).toBeNull();
  });

  it('prefills the current conversation without sending automatically', () => {
    const onSend = vi.fn().mockResolvedValue(true);
    const onAssistedSkip = vi.fn();
    const onEndAssistedRun = vi.fn();
    renderThread([], undefined, undefined, {
      assistedRun,
      onAssistedSkip,
      onEndAssistedRun,
      onSend,
    });

    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'Oi, Mariana!',
    );
    expect(
      screen.getByText(
        'Mensagem assistida · Perdidos por preço · 1 de 2 — revise antes de enviar.',
      ),
    ).not.toBeNull();
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Pular' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Encerrar' })).not.toBeNull();
    expect(onAssistedSkip).not.toHaveBeenCalled();
    expect(onEndAssistedRun).not.toHaveBeenCalled();
  });

  it('does not show or prefill a run for a different conversation', () => {
    renderThread([], undefined, undefined, {
      assistedRun,
      conversation: {
        ...conversation,
        id: 'conversation-other',
        contact_id: 'contact-other',
      } as ConversationListRow,
    });

    expect(screen.queryByText(/Mensagem assistida ·/)).toBeNull();
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('');
  });

  it('shows only Pular for an opted-out run contact', () => {
    renderThread([], undefined, undefined, {
      assistedRun,
      conversation: {
        ...conversation,
        contact: { ...conversation.contact!, opt_out: true },
      } as ConversationListRow,
    });

    expect(
      screen.getByText('Contato não quer receber mensagens'),
    ).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Pular' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Encerrar' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Próximo contato →' }),
    ).toBeNull();
  });

  it('shows sent status and the next-contact action after a successful send', () => {
    renderThread([], undefined, undefined, {
      assistedRun: { ...assistedRun, sent: ['contact-1'] },
    });

    expect(screen.getByText('Enviada ✓')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Próximo contato →' }),
    ).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Pular' })).toBeNull();
  });

  it('disables run navigation while the message is being persisted', () => {
    renderThread([], undefined, undefined, {
      assistedRun,
      assistedSendPending: true,
    });

    expect(
      (screen.getByRole('button', { name: 'Pular' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Encerrar' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('lets a task draft take precedence and shows completion totals', () => {
    const taskDraft: TaskSendDraft = {
      attachments: [],
      id: 'task-1',
      title: 'Enviar mensagem',
      contactId: 'contact-1',
      body: 'Rascunho da tarefa',
      optedOut: false,
    };
    const view = renderThread([], undefined, undefined, {
      assistedRun,
      taskDraft,
    });

    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      taskDraft.body,
    );
    expect(screen.queryByText(/Mensagem assistida ·/)).toBeNull();

    view.rerender(
      <ConversationThread
        conversation={conversation}
        currentUserId="user-1"
        currentUserName="Vendedor"
        canViewDeletedMessages={false}
        canManageAllMessages={false}
        hasMoreMessages={false}
        isReconnecting={false}
        messages={[]}
        newMessagesCount={0}
        now={Date.now()}
        quickReplyContext={{
          contactName: 'Mariana',
          model: null,
          storeName: 'Zenthor EV',
        }}
        onLoadOlder={vi.fn().mockResolvedValue(false)}
        onReachedBottom={vi.fn()}
        onRefreshMedia={vi.fn().mockResolvedValue(undefined)}
        onDownloadDocument={vi.fn()}
        onEditMessage={vi.fn().mockResolvedValue(undefined)}
        onDeleteMessage={vi.fn().mockResolvedValue(undefined)}
        onReactToMessage={vi.fn().mockResolvedValue(undefined)}
        onForwardMessage={vi.fn().mockResolvedValue(undefined)}
        onSearchForwardTargets={vi.fn().mockResolvedValue([])}
        onLoadDeletedOriginal={vi.fn().mockResolvedValue(null)}
        onRetry={vi.fn().mockResolvedValue(undefined)}
        onScrollDistanceChange={vi.fn()}
        onSend={vi.fn().mockResolvedValue(undefined)}
        onSendMedia={vi.fn().mockResolvedValue(undefined)}
        onSendGallery={vi.fn().mockResolvedValue(undefined)}
        onSetAiPaused={vi.fn().mockResolvedValue(undefined)}
        onSetInbox={vi.fn().mockResolvedValue(undefined)}
        assistedCompletion={{
          conversationId: 'conversation-1',
          listId: 'list-1',
          listName: 'Perdidos por preço',
          sent: 2,
          skipped: 1,
        }}
      />,
    );

    expect(
      screen.getByText(
        'Envio concluído: 2 mensagens enviadas e 1 contato pulado.',
      ),
    ).not.toBeNull();
    expect(
      screen.getByRole('link', { name: 'Voltar à lista' }).getAttribute('href'),
    ).toBe('/contatos/listas/list-1');
  });
});

describe('ConversationThread header', () => {
  it('omits empty stage and source values', () => {
    const { container } = renderThread([]);

    expect(screen.getByText('(11) 99900-1008')).not.toBeNull();
    expect(screen.queryByText('—')).toBeNull();
    expect(container.querySelector('header [data-slot="tag"]')).toBeNull();
  });

  it('pauses and resumes AI from the conversation header', async () => {
    const onSetAiPaused = vi.fn().mockResolvedValue(undefined);
    renderThread([], undefined, undefined, { onSetAiPaused });

    fireEvent.click(
      screen.getByRole('button', { name: 'Mais ações da conversa' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Pausar IA' }));
    await waitFor(() => expect(onSetAiPaused).toHaveBeenCalledWith(true));

    cleanup();
    renderThread([], undefined, undefined, {
      conversation: { ...conversation, ai_paused: true },
      onSetAiPaused,
    });
    expect(screen.getByText('IA pausada')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Devolver à IA' }));
    await waitFor(() => expect(onSetAiPaused).toHaveBeenCalledWith(false));
  });

  it('moves the selected conversation to the other inbox from the menu', async () => {
    const onSetInbox = vi.fn().mockResolvedValue(undefined);
    renderThread([], undefined, undefined, { onSetInbox });

    fireEvent.click(
      screen.getByRole('button', { name: 'Mais ações da conversa' }),
    );
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Mover para Outros' }),
    );
    await waitFor(() => expect(onSetInbox).toHaveBeenCalledWith('other'));
  });
});

describe('ConversationThread message editing', () => {
  it('offers Responder for inbound messages and focuses the composer', () => {
    const onReply = vi.fn();
    const target = message('text', {
      id: 'inbound-quoted',
      direction: 'in',
      sender_kind: 'contact',
      status: 'received',
      provider_message_id: 'provider-inbound',
      body: 'Mensagem original',
    });
    renderThread([target], undefined, undefined, { onReply });

    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    const replyItem = screen.getByRole('menuitem', { name: 'Responder' });
    expect(replyItem.querySelector('svg')).not.toBeNull();
    fireEvent.click(replyItem);

    expect(onReply).toHaveBeenCalledWith({
      id: 'inbound-quoted',
      conversation_id: 'conversation-1',
      direction: 'in',
      sender_kind: 'contact',
      type: 'text',
      body: 'Mensagem original',
      caption: null,
    });
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
  });

  it('keeps message info but hides Responder when the composer cannot send', () => {
    renderThread(
      [
        message('text', {
          direction: 'in',
          status: 'received',
          provider_message_id: 'provider-inbound',
        }),
      ],
      undefined,
      undefined,
      {
        conversation: {
          ...conversation,
          contact: { ...conversation.contact!, opt_out: true },
        } as ConversationListRow,
      },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    expect(screen.queryByRole('menuitem', { name: 'Responder' })).toBeNull();
    expect(
      screen.getByRole('menuitem', { name: 'Dados da mensagem' }),
    ).not.toBeNull();
  });

  it('keeps message info but hides Responder for an anonymized contact', () => {
    renderThread(
      [
        message('text', {
          direction: 'in',
          status: 'received',
          provider_message_id: 'provider-inbound',
        }),
      ],
      undefined,
      undefined,
      {
        conversation: {
          ...conversation,
          contact: {
            ...conversation.contact!,
            anonymized_at: '2026-12-22T00:00:00.000Z',
          },
        } as ConversationListRow,
      },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    expect(screen.queryByRole('menuitem', { name: 'Responder' })).toBeNull();
    expect(
      screen.getByRole('menuitem', { name: 'Dados da mensagem' }),
    ).not.toBeNull();
  });

  it('opens the edit menu and saves with Enter', async () => {
    const onEditMessage = vi.fn().mockResolvedValue(undefined);
    renderThread(
      [
        message('text', {
          created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
          direction: 'out',
          sender_kind: 'user',
          sender_user_id: 'user-1',
          status: 'sent',
          provider_message_id: 'provider-1',
          body: 'Olá',
        }),
      ],
      undefined,
      undefined,
      { onEditMessage },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    expect(screen.getByRole('menuitem', { name: 'Responder' })).not.toBeNull();
    const editItem = screen.getByRole('menuitem', { name: 'Editar' });
    expect(editItem.querySelector('svg')).not.toBeNull();
    fireEvent.click(editItem);
    const editor = screen.getByRole('textbox', { name: 'Editar' });
    fireEvent.change(editor, { target: { value: 'Olá, tudo bem?' } });
    fireEvent.keyDown(editor, { key: 'Enter' });

    await waitFor(() =>
      expect(onEditMessage).toHaveBeenCalledWith(
        expect.objectContaining({ body: 'Olá' }),
        'Olá, tudo bem?',
      ),
    );
    expect(screen.queryByRole('textbox', { name: 'Editar' })).toBeNull();
  });

  it('leaves Shift+Enter in the editor for a newline', () => {
    const onEditMessage = vi.fn().mockResolvedValue(undefined);
    renderThread(
      [
        message('text', {
          created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
          direction: 'out',
          sender_kind: 'user',
          sender_user_id: 'user-1',
          status: 'sent',
          provider_message_id: 'provider-1',
          body: 'Olá',
        }),
      ],
      undefined,
      undefined,
      { onEditMessage },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const editor = screen.getByRole('textbox', { name: 'Editar' });
    fireEvent.keyDown(editor, { key: 'Enter', shiftKey: true });

    expect(onEditMessage).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Editar' })).not.toBeNull();
  });

  it.each([
    ['composition state', { isComposing: true, keyCode: 13 }],
    ['IME key code', { isComposing: false, keyCode: 229 }],
  ])('ignores Enter during %s in the editor', (_name, keyboardEvent) => {
    const onEditMessage = vi.fn().mockResolvedValue(undefined);
    renderThread(
      [
        message('text', {
          created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
          direction: 'out',
          sender_kind: 'user',
          sender_user_id: 'user-1',
          status: 'sent',
          provider_message_id: 'provider-1',
          body: 'Olá',
        }),
      ],
      undefined,
      undefined,
      { onEditMessage },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const editor = screen.getByRole('textbox', { name: 'Editar' });
    fireEvent.change(editor, { target: { value: 'Olá, em edição' } });
    fireEvent.keyDown(editor, { key: 'Enter', ...keyboardEvent });

    expect(onEditMessage).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Editar' })).not.toBeNull();
  });

  it('shows edit metadata and a failed WhatsApp edit warning', () => {
    renderThread([
      message('text', {
        created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
        direction: 'out',
        sender_kind: 'user',
        sender_user_id: 'user-1',
        status: 'sent',
        provider_message_id: 'provider-1',
        edited_at: new Date().toISOString(),
        error: 'edit_failed',
        body: 'Mensagem editada',
      }),
    ]);

    expect(screen.getByText('Editada').getAttribute('title')).toBeTruthy();
    expect(screen.getByText('Edição não enviada ao WhatsApp')).not.toBeNull();
  });

  it('shows an error toast and keeps the editor open after an RPC failure', async () => {
    const onEditMessage = vi.fn().mockRejectedValue(new Error('RPC failed'));
    renderThread(
      [
        message('text', {
          created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
          direction: 'out',
          sender_kind: 'user',
          sender_user_id: 'user-1',
          status: 'sent',
          provider_message_id: 'provider-1',
          body: 'Olá',
        }),
      ],
      undefined,
      undefined,
      { onEditMessage },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const editor = screen.getByRole('textbox', { name: 'Editar' });
    fireEvent.change(editor, { target: { value: 'Olá novamente' } });
    fireEvent.keyDown(editor, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(
        'Não foi possível editar a mensagem.',
      );
      expect(screen.getByRole('textbox', { name: 'Editar' })).not.toBeNull();
    });
  });
});

describe('ConversationThread message actions', () => {
  it('shows reactions, copies text, and formats message info in São Paulo time', async () => {
    const clipboard = vi.fn().mockResolvedValue(undefined);
    const previousClipboard = Object.getOwnPropertyDescriptor(
      navigator,
      'clipboard',
    );
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: clipboard },
    });
    const onReactToMessage = vi.fn().mockResolvedValue(undefined);
    const target = message('text', {
      id: 'message-actions-info',
      direction: 'out',
      sender_kind: 'user',
      sender_user_id: 'user-1',
      status: 'sent',
      created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      provider_message_id: 'provider-info',
      body: 'Texto para copiar',
      sent_at: '2026-12-23T15:00:00.000Z',
      delivered_at: null,
      read_at: null,
      reactions: [
        {
          actor_kind: 'contact',
          reacted_by_user_id: null,
          emoji: '👍',
        },
        {
          actor_kind: 'contact',
          reacted_by_user_id: null,
          emoji: '🤯',
        },
      ],
    });
    renderThread([target], undefined, undefined, { onReactToMessage });

    fireEvent.click(screen.getByRole('button', { name: '👍 1' }));
    expect(onReactToMessage).toHaveBeenCalledWith(target, '👍');
    const customReaction = screen.getByLabelText('🤯 1');
    expect(customReaction.tagName).toBe('SPAN');
    expect(screen.queryByRole('button', { name: '🤯 1' })).toBeNull();
    fireEvent.click(customReaction);
    expect(onReactToMessage).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    const reactionGroup = screen.getByRole('group', { name: 'Reações' });
    expect(reactionGroup.className).toContain('flex-nowrap');
    expect(reactionGroup.className).toContain('justify-between');
    expect(reactionGroup.className).not.toContain('flex-wrap');
    const reactionItems = screen
      .getAllByRole('menuitem')
      .filter((item) =>
        item.getAttribute('aria-label')?.startsWith('Reagir com'),
      );
    expect(reactionItems).toHaveLength(6);
    expect(
      reactionItems.every((item) => item.className.includes('size-10')),
    ).toBe(true);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copiar' }));
    await waitFor(() =>
      expect(clipboard).toHaveBeenCalledWith('Texto para copiar'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Dados da mensagem' }),
    );
    expect(screen.getByText(/23\/12\/2026.*12:00/)).not.toBeNull();

    if (previousClipboard) {
      Object.defineProperty(navigator, 'clipboard', previousClipboard);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('shows only message info for a deleted message and loads its original for authorized users', async () => {
    const original: DeletedMessageOriginal = {
      body: 'Conteúdo original protegido',
      caption: null,
      transcript: null,
      location: null,
      media_path: 'conversation-1/original.jpg',
      source_media_id: null,
      saved_file_id: null,
      media_mime: 'image/jpeg',
      media_file_name: 'original.jpg',
      media_size: 1024,
      media_duration_s: null,
      edited_body_history: [],
      source_media: null,
      saved_file: null,
      media_signed_url: 'https://storage.example/signed',
    };
    const onLoadDeletedOriginal = vi.fn().mockResolvedValue(original);
    const deleted = message('text', {
      id: 'message-deleted',
      direction: 'out',
      sender_kind: 'user',
      sender_user_id: 'user-1',
      status: 'sent',
      provider_message_id: 'provider-deleted',
      deleted_at: '2026-12-23T15:00:00.000Z',
      deleted_by_kind: 'user',
      deleted_by: { id: 'user-1', full_name: 'Vendedor Teste' },
      body: null,
    });
    renderThread([deleted], undefined, undefined, {
      canViewDeletedMessages: true,
      onLoadDeletedOriginal,
    });

    expect(
      screen.getByText('Mensagem apagada por Vendedor Teste'),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    expect(
      screen.getByRole('menuitem', { name: 'Dados da mensagem' }),
    ).not.toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Copiar' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Responder' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Editar' })).toBeNull();
    expect(
      screen.queryByRole('menuitem', { name: 'Apagar para todos' }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Dados da mensagem' }),
    );
    expect(screen.getByRole('button', { name: 'Ver original' })).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ver original' }));
    await waitFor(() =>
      expect(screen.getByText('Conteúdo original protegido')).not.toBeNull(),
    );
    expect(onLoadDeletedOriginal).toHaveBeenCalledWith('message-deleted');
    expect(
      screen
        .getByRole('link', { name: 'Abrir mídia original' })
        .getAttribute('href'),
    ).toBe('https://storage.example/signed');
  });

  it('requires messages.manage_all to edit and delete another sender’s message', () => {
    const target = message('text', {
      id: 'message-ai-action',
      direction: 'out',
      sender_kind: 'ai',
      sender_user_id: null,
      status: 'sent',
      created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      provider_message_id: 'provider-ai',
      body: 'Resposta da IA',
    });
    const { unmount } = renderThread([target]);
    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    expect(screen.queryByRole('menuitem', { name: 'Editar' })).toBeNull();
    expect(
      screen.queryByRole('menuitem', { name: 'Apagar para todos' }),
    ).toBeNull();
    unmount();

    renderThread([target], undefined, undefined, {
      canManageAllMessages: true,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    expect(screen.getByRole('menuitem', { name: 'Editar' })).not.toBeNull();
    expect(
      screen.getByRole('menuitem', { name: 'Apagar para todos' }),
    ).not.toBeNull();
  });

  it('confirms forwarding to a searchable visible conversation without navigating', async () => {
    const targetConversation = {
      ...conversation,
      id: 'conversation-2',
      contact: { ...conversation.contact!, name: 'Cliente Teste' },
    } as ConversationListRow;
    const onForwardMessage = vi.fn().mockResolvedValue(undefined);
    const onSearchForwardTargets = vi
      .fn()
      .mockResolvedValue([targetConversation]);
    const source = message('text', {
      id: 'message-forward',
      direction: 'in',
      sender_kind: 'contact',
      status: 'received',
      provider_message_id: 'provider-forward',
      body: 'Encaminhar este texto',
    });
    renderThread([source], undefined, undefined, {
      onForwardMessage,
      onSearchForwardTargets,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Encaminhar' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar conversa' }), {
      target: { value: 'Cliente Teste' },
    });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Cliente Teste' }),
      ).not.toBeNull(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cliente Teste' }));
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Encaminhar para esta conversa',
      }),
    );

    await waitFor(() =>
      expect(onForwardMessage).toHaveBeenCalledWith(source, 'conversation-2'),
    );
  });

  it('opens the menu on touch long press and cancels it when the touch moves', async () => {
    vi.useFakeTimers();
    const target = message('text', {
      id: 'message-long-press',
      provider_message_id: 'provider-long-press',
      body: 'Toque longo',
    });
    renderThread([target]);
    const article = document.querySelector(
      '[data-message-id="message-long-press"]',
    );
    expect(article).not.toBeNull();

    fireEvent.touchStart(article!, {
      touches: [{ clientX: 10, clientY: 10 }],
    });
    fireEvent.touchMove(article!, {
      touches: [{ clientX: 24, clientY: 10 }],
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.touchStart(article!, {
      touches: [{ clientX: 10, clientY: 10 }],
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByRole('menu')).not.toBeNull();
  });
});

describe('ConversationThread media', () => {
  it('renders an image caption and opens a closable lightbox', () => {
    renderThread([
      message('image', {
        caption: 'Foto do veículo',
        media_path: 'conversation-1/photo.jpg',
        media_mime: 'image/jpeg',
        media_size: 1024,
        media_status: 'ready',
        media_signed_url: 'https://storage.local/signed-photo',
      }),
    ]);

    expect(
      screen.getByRole('img', { name: 'Foto do veículo' }).getAttribute('src'),
    ).toBe('https://storage.local/signed-photo');
    expect(screen.getByText('Foto do veículo')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir imagem' }));
    expect(screen.getByRole('dialog')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Baixar' })).not.toBeNull();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders an inventory gallery image from its signed source-media URL', () => {
    renderThread([
      message('image', {
        caption: 'Zenthor ZTX Premium · Preta',
        source_media_id: 'inventory-photo',
        source_media: {
          storage_path: 'products/product-1/photo.jpg',
          mime: 'image/jpeg',
        },
        media_path: null,
        media_mime: 'image/jpeg',
        media_status: 'ready',
        media_signed_url: 'https://storage.local/inventory-photo',
      }),
    ]);

    expect(
      screen
        .getByRole('img', {
          name: 'Zenthor ZTX Premium · Preta',
        })
        .getAttribute('src'),
    ).toBe('https://storage.local/inventory-photo');
  });

  it('requests a fresh URL when a legacy gallery image fails to load', () => {
    const onRefreshMedia = vi.fn().mockResolvedValue(undefined);
    const galleryImage = message('image', {
      caption: 'Zenthor ZTX Premium · Preta',
      source_media_id: 'inventory-photo',
      source_media: {
        storage_path: 'products/product-1/photo.jpg',
        mime: 'image/jpeg',
      },
      media_path: null,
      media_mime: 'image/jpeg',
      media_status: 'ready',
      media_signed_url: 'https://storage.local/expired-inventory-photo',
    });
    renderThread([galleryImage], undefined, onRefreshMedia);

    fireEvent.error(
      screen.getByRole('img', {
        name: 'Zenthor ZTX Premium · Preta',
      }),
    );

    expect(onRefreshMedia).toHaveBeenCalledWith(galleryImage);
  });

  it('renders pending and failed media states', () => {
    renderThread([
      message('image', {
        id: 'pending-image',
        media_status: 'pending',
      }),
      message('video', {
        id: 'failed-video',
        media_status: 'failed',
      }),
    ]);

    expect(screen.getByRole('status').textContent).toContain('Baixando mídia…');
    expect(screen.getByText('Mídia indisponível')).not.toBeNull();
  });

  it('labels superseded AI messages without offering a retry', () => {
    renderThread([
      message('text', {
        id: 'superseded-ai-message',
        direction: 'out',
        sender_kind: 'ai',
        status: 'failed',
        error: 'superseded',
        body: 'Resposta anterior',
      }),
    ]);

    expect(screen.getByText('Não enviada · conversa assumida')).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: /Tentar novamente/ }),
    ).toBeNull();
  });

  it('renders document details and a location map link', () => {
    const onDownloadDocument = vi.fn();
    renderThread(
      [
        message('document', {
          id: 'document-message',
          caption: 'Confira a cláusula 2',
          media_path: 'conversation-1/uuid.pdf',
          media_file_name: 'Contrato original.pdf',
          media_mime: 'application/pdf',
          media_size: 1024,
          media_status: 'ready',
          media_signed_url: 'https://storage.local/signed-document',
        }),
        message('location', {
          id: 'location-message',
          location: {
            lat: -23.55,
            lng: -46.63,
            name: 'Loja',
            address: 'Rua Central, 10',
          },
        }),
      ],
      onDownloadDocument,
    );

    expect(screen.getByText('Contrato original.pdf')).not.toBeNull();
    expect(screen.getByText('Confira a cláusula 2')).not.toBeNull();
    expect(screen.getByText('1 KB')).not.toBeNull();
    const download = screen.getByRole('link', { name: 'Baixar' });
    expect(download.getAttribute('href')).toBe(
      'https://storage.local/signed-document',
    );
    expect(download.getAttribute('download')).toBe('Contrato original.pdf');
    fireEvent.click(download);
    expect(onDownloadDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        media_file_name: 'Contrato original.pdf',
      }),
    );
    expect(screen.getByText('Loja')).not.toBeNull();
    expect(screen.getByText('Rua Central, 10')).not.toBeNull();
    expect(
      screen.getByRole('link', { name: 'Abrir no mapa' }).getAttribute('href'),
    ).toBe('https://www.google.com/maps?q=-23.55%2C-46.63');
  });

  it('uses the document path basename instead of its caption when unnamed', () => {
    renderThread([
      message('document', {
        id: 'unnamed-document',
        caption: 'Legenda independente',
        media_file_name: null,
        media_path: 'conversation-1/file-id.pdf',
        media_mime: 'application/pdf',
        media_size: 1024,
        media_status: 'ready',
        media_signed_url: 'https://storage.local/signed-unnamed-document',
      }),
    ]);

    expect(screen.getByText('file-id.pdf')).not.toBeNull();
    expect(screen.getByText('Legenda independente')).not.toBeNull();
  });

  it('renders the audio waveform and controls', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    const { container } = renderThread([
      message('audio', {
        media_path: 'conversation-1/voice.ogg',
        media_mime: 'audio/ogg',
        media_status: 'ready',
        media_duration_s: 3,
        media_signed_url: 'https://storage.local/signed-audio',
      }),
    ]);

    expect(
      screen.getByRole('button', { name: 'Reproduzir áudio' }),
    ).not.toBeNull();
    expect(
      container.querySelectorAll('[aria-hidden="true"] span'),
    ).toHaveLength(16);
    expect(container.querySelector('audio')?.getAttribute('src')).toBe(
      'https://storage.local/signed-audio',
    );
  });

  it('transcribes ready inbound audio and replaces the button with transcript', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    transcribeAudioMock.mockResolvedValue({
      ok: true,
      transcript: 'Gostaria de saber mais.',
      cached: false,
    });
    const audioMessage = message('audio', {
      id: 'transcribe-audio',
      media_path: 'conversation-1/voice.ogg',
      media_mime: 'audio/ogg',
      media_status: 'ready',
      media_signed_url: 'https://storage.local/signed-audio',
    });
    renderThread([audioMessage]);

    fireEvent.click(screen.getByRole('button', { name: 'Transcrever áudio' }));

    expect(transcribeAudioMock).toHaveBeenCalledWith('transcribe-audio');
    expect(await screen.findByText('Gostaria de saber mais.')).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Transcrever áudio' }),
    ).toBeNull();
  });

  it('disables the transcription control while loading and shows inline errors', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    let resolveAction!: (value: { ok: false; error: 'rate_limited' }) => void;
    transcribeAudioMock.mockReturnValue(
      new Promise((resolve) => {
        resolveAction = resolve;
      }),
    );
    renderThread([
      message('audio', {
        id: 'rate-limited-audio',
        media_path: 'conversation-1/voice.ogg',
        media_mime: 'audio/ogg',
        media_status: 'ready',
        media_signed_url: 'https://storage.local/signed-audio',
      }),
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Transcrever áudio' }));

    const loadingButton = screen.getByRole('button', {
      name: 'Transcrevendo…',
    }) as HTMLButtonElement;
    expect(loadingButton.disabled).toBe(true);
    resolveAction({ ok: false, error: 'rate_limited' });
    expect(
      await screen.findByText(
        'Você atingiu o limite de transcrições. Tente novamente mais tarde.',
      ),
    ).not.toBeNull();
  });
});

describe('ConversationThread quoted replies', () => {
  it('shows the quoted photo and jumps to it', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    renderThread([
      message('image', {
        id: 'photo-1',
        direction: 'out',
        sender_kind: 'user',
        status: 'read',
        caption: 'ZTR azul',
        media_status: 'ready',
        media_signed_url: 'https://storage.local/ztr-azul',
      }),
      message('text', {
        id: 'reply-1',
        body: 'Gostei dessa',
        quoted_message_id: 'photo-1',
        quoted: {
          id: 'photo-1',
          direction: 'out',
          sender_kind: 'user',
          type: 'image',
          body: null,
          caption: 'ZTR azul',
        },
      }),
    ]);

    const quote = screen.getByRole('button', {
      name: 'Ir para a mensagem respondida',
    });
    expect(quote.textContent).toContain('Loja');
    expect(quote.textContent).toContain('ZTR azul');
    expect(quote.querySelector('img')?.getAttribute('src')).toBe(
      'https://storage.local/ztr-azul',
    );
    fireEvent.click(quote);
    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'center',
    });
  });

  it('explains when the quoted message is not in the CRM', () => {
    renderThread([
      message('text', {
        id: 'reply-2',
        body: 'Essa mesma',
        quoted_message_id: null,
        quoted_provider_message_id: 'WA-OLD-1',
        quoted: null,
      }),
    ]);

    expect(
      screen.getByText('Respondeu a uma mensagem que não está no CRM'),
    ).not.toBeNull();
  });
});
