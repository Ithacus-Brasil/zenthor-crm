// @vitest-environment jsdom

import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@/test-utils';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MessageComposer } from './message-composer';
import type { ConversationPickerSendItem } from '@/lib/inventory/gallery';
import type { ConversationReplyTarget } from '@/lib/conversations/quote';

type QuickReplyTestRow = {
  id: string;
  shortcut: string;
  title: string;
  body: string;
  kind: 'quick_reply';
  active: boolean;
  position: number;
};

const quickReplyRows = vi.hoisted(() => ({
  rows: [
    {
      id: 'quick-reply-1',
      shortcut: 'preco',
      title: 'Preço',
      body: 'Olá, {name}! Temos {model}.',
      kind: 'quick_reply' as const,
      active: true,
      position: 0,
    },
  ] as QuickReplyTestRow[],
}));

const { loadGalleryMock, loadSavedFilesMock } = vi.hoisted(() => ({
  loadGalleryMock: vi.fn().mockResolvedValue([]),
  loadSavedFilesMock: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/app/(app)/conversas/gallery-actions', () => ({
  loadConversationGalleryAction: loadGalleryMock,
}));

vi.mock('@/app/(app)/estoque/saved-files-actions', () => ({
  loadConversationSavedFilesAction: loadSavedFilesMock,
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    type QueryBuilder = {
      select: () => QueryBuilder;
      eq: () => QueryBuilder;
      order: () => QueryBuilder;
      then: (
        onfulfilled: (value: {
          data: QuickReplyTestRow[];
          error: null;
        }) => unknown,
        onrejected?: (reason: unknown) => unknown,
      ) => Promise<unknown>;
    };
    const createQuery = (): QueryBuilder => {
      const query: QueryBuilder = {
        select: () => query,
        eq: () => query,
        order: () => query,
        then: (onfulfilled, onrejected) =>
          Promise.resolve({ data: quickReplyRows.rows, error: null }).then(
            onfulfilled,
            onrejected,
          ),
      };
      return query;
    };

    return { from: () => createQuery() };
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const noopSendMedia = vi.fn().mockResolvedValue(undefined);
const replyTarget: ConversationReplyTarget = {
  id: 'quoted-message',
  conversation_id: 'conversation-1',
  direction: 'in',
  sender_kind: 'contact',
  type: 'text',
  body: 'Mensagem original',
  caption: null,
};

function photoItem(id: string): ConversationPickerSendItem {
  return {
    selectionKind: 'photo',
    id,
    caption: '',
    signedUrl: '',
    productBrand: 'Zenthor',
    productModel: 'ZTX',
    productVersion: null,
    color: null,
    outOfStock: false,
    selectionGroup: 'product-1:general',
  } as unknown as ConversationPickerSendItem;
}

function ReplyComposerHarness({
  onSend = vi.fn().mockResolvedValue(true),
}: {
  onSend?: (
    body: string,
    replyTarget?: ConversationReplyTarget | null,
  ) => Promise<boolean | void>;
}) {
  const [target, setTarget] = useState<ConversationReplyTarget | null>(
    replyTarget,
  );

  return (
    <MessageComposer
      conversationId="conversation-1"
      disabled={false}
      onClearReply={(messageId) =>
        setTarget((current) => (current?.id === messageId ? null : current))
      }
      onSend={onSend}
      onSendMedia={noopSendMedia}
      quickReplyContext={{ contactName: 'Mariana' }}
      replyTarget={target}
    />
  );
}

describe('MessageComposer', () => {
  it('shows the reply bar and cancels with its button or Escape', () => {
    const { rerender } = render(<ReplyComposerHarness />);

    expect(screen.getByText('Respondendo a Mariana')).not.toBeNull();
    expect(screen.getByText('Mensagem original')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar resposta' }));
    expect(screen.queryByText('Respondendo a Mariana')).toBeNull();

    rerender(<ReplyComposerHarness key="escape" />);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(screen.queryByText('Respondendo a Mariana')).toBeNull();
  });

  it('includes the reply target and clears the bar after a successful send', async () => {
    const onSend = vi.fn().mockResolvedValue(true);
    render(<ReplyComposerHarness onSend={onSend} />);
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Resposta' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Enviar/ }));

    await waitFor(() => {
      expect(onSend).toHaveBeenCalledWith('Resposta', replyTarget);
      expect(screen.queryByText('Respondendo a Mariana')).toBeNull();
    });
  });

  it('prefills a task message and discards it without sending', () => {
    const onSend = vi.fn().mockResolvedValue(true);
    const onDiscardTask = vi.fn();
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        initialDraft="Oi, Mariana!"
        onDiscardTask={onDiscardTask}
        onSend={onSend}
        onSendMedia={noopSendMedia}
        taskTitle="Enviar mensagem"
      />,
    );

    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'Oi, Mariana!',
    );
    expect(
      screen.getByText(
        'Mensagem da tarefa "Enviar mensagem" — revise antes de enviar.',
      ),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar.' }));

    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('');
    expect(onDiscardTask).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('sends the edited task draft and clears it only after send succeeds', async () => {
    const onSend = vi.fn().mockResolvedValue(true);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        initialDraft="Oi, Mariana!"
        onSend={onSend}
        onSendMedia={noopSendMedia}
        taskTitle="Enviar mensagem"
      />,
    );

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Oi, Mariana! Revisei a mensagem.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Enviar/ }));

    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith('Oi, Mariana! Revisei a mensagem.'),
    );
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('');
  });

  it('keeps the task draft when sending fails', async () => {
    const onSend = vi.fn().mockResolvedValue(false);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        initialDraft="Oi, Mariana!"
        onSend={onSend}
        onSendMedia={noopSendMedia}
        taskTitle="Enviar mensagem"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Enviar/ }));

    await waitFor(() => expect(onSend).toHaveBeenCalledWith('Oi, Mariana!'));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'Oi, Mariana!',
    );
    expect(
      screen.getByText(
        'Mensagem da tarefa "Enviar mensagem" — revise antes de enviar.',
      ),
    ).not.toBeNull();
  });

  it('does not send preloaded task images before the user clicks send', () => {
    const onSend = vi.fn().mockResolvedValue(true);
    const onSendGallery = vi.fn().mockResolvedValue(true);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        initialDraft="Oi, Mariana!"
        initialAttachments={[photoItem('photo-1')]}
        onSend={onSend}
        onSendGallery={onSendGallery}
        onSendMedia={noopSendMedia}
      />,
    );

    expect(onSend).not.toHaveBeenCalled();
    expect(onSendGallery).not.toHaveBeenCalled();
  });

  it('preserves edits for equal image arrays and resets when images change', () => {
    const onSend = vi.fn().mockResolvedValue(true);
    const onSendGallery = vi.fn().mockResolvedValue(true);
    const attachments = [photoItem('photo-1'), photoItem('photo-2')];
    const props = {
      conversationId: 'conversation-1',
      disabled: false,
      onSend,
      onSendGallery,
      onSendMedia: noopSendMedia,
    };
    const { rerender } = render(
      <MessageComposer
        {...props}
        initialDraft="Rascunho inicial"
        initialAttachments={attachments}
      />,
    );
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Texto editado' },
    });
    const firstImageRemoveButton = screen.getAllByRole('button', {
      name: 'Remover imagem',
    })[0];
    if (!firstImageRemoveButton) {
      throw new Error('Expected an image removal button');
    }
    fireEvent.click(firstImageRemoveButton);

    rerender(
      <MessageComposer
        {...props}
        initialDraft="Rascunho inicial"
        initialAttachments={[photoItem('photo-1'), photoItem('photo-2')]}
      />,
    );

    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'Texto editado',
    );
    expect(
      screen.getAllByRole('button', { name: 'Remover imagem' }),
    ).toHaveLength(1);

    rerender(
      <MessageComposer
        {...props}
        initialDraft="Rascunho inicial"
        initialAttachments={[
          photoItem('photo-3'),
          photoItem('photo-4'),
          photoItem('photo-5'),
        ]}
      />,
    );

    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'Rascunho inicial',
    );
    expect(
      screen.getAllByRole('button', { name: 'Remover imagem' }),
    ).toHaveLength(3);
  });

  it('sends task text first and then the remaining images without a quote', async () => {
    const calls: string[] = [];
    const attachments = [photoItem('photo-1'), photoItem('photo-2')];
    const onSend = vi.fn(async () => {
      calls.push('text');
      return true;
    });
    const onSendGallery = vi.fn(async () => {
      calls.push('images');
      return true;
    });
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        initialDraft="Oi, Mariana!"
        initialAttachments={attachments}
        onSend={onSend}
        onSendGallery={onSendGallery}
        onSendMedia={noopSendMedia}
        replyTarget={replyTarget}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensagem' }));

    await waitFor(() => expect(onSendGallery).toHaveBeenCalledOnce());
    expect(calls).toEqual(['text', 'images']);
    expect(onSend).toHaveBeenCalledWith('Oi, Mariana!', replyTarget);
    expect(onSendGallery.mock.calls[0]).toEqual([attachments]);
  });

  it('sends only the task images that were not removed', async () => {
    const attachments = [photoItem('photo-1'), photoItem('photo-2')];
    const onSend = vi.fn().mockResolvedValue(true);
    const onSendGallery = vi.fn().mockResolvedValue(true);
    const onCompleteTask = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        initialAttachments={attachments}
        onCompleteTask={onCompleteTask}
        onSend={onSend}
        onSendGallery={onSendGallery}
        onSendMedia={noopSendMedia}
        taskTitle="Enviar mensagem"
      />,
    );

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Remover imagem' })[0]!,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensagem' }));

    await waitFor(() => expect(onSendGallery).toHaveBeenCalledOnce());
    expect(onSend).not.toHaveBeenCalled();
    expect(onSendGallery.mock.calls[0]).toEqual([[attachments[1]]]);
    expect(onCompleteTask).toHaveBeenCalledOnce();
  });

  it('includes the reply target when sending an image-only reply', async () => {
    const attachments = [photoItem('photo-1')];
    const onSend = vi.fn().mockResolvedValue(true);
    const onSendGallery = vi.fn().mockResolvedValue(true);
    const onClearReply = vi.fn();
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        initialAttachments={attachments}
        onClearReply={onClearReply}
        onSend={onSend}
        onSendGallery={onSendGallery}
        onSendMedia={noopSendMedia}
        replyTarget={replyTarget}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensagem' }));

    await waitFor(() => expect(onSendGallery).toHaveBeenCalledOnce());
    expect(onSend).not.toHaveBeenCalled();
    expect(onSendGallery.mock.calls[0]).toEqual([attachments, replyTarget]);
    expect(onClearReply).toHaveBeenCalledWith(replyTarget.id);
  });

  it('offers only task completion when the opted-out contact cannot receive messages', () => {
    const onSend = vi.fn();
    const onCompleteTask = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled
        initialDraft="Não enviar"
        onCompleteTask={onCompleteTask}
        onSend={onSend}
        onSendMedia={noopSendMedia}
        taskOptedOut
        taskTitle="Enviar mensagem"
      />,
    );

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(
      screen.getByText(/não aceita mensagens pelo WhatsApp/),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Concluir tarefa' }));
    expect(onCompleteTask).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('does not submit Enter while an IME composition is active', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
        onSendMedia={noopSendMedia}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'Mensagem' } });

    fireEvent.keyDown(textarea, {
      code: 'Enter',
      isComposing: true,
      key: 'Enter',
      keyCode: 13,
    });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('does not submit Enter when the IME key code is 229', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
        onSendMedia={noopSendMedia}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'Mensagem' } });

    fireEvent.keyDown(textarea, {
      code: 'Enter',
      isComposing: false,
      key: 'Enter',
      keyCode: 229,
    });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('submits a regular Enter', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
        onSendMedia={noopSendMedia}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'Mensagem' } });

    fireEvent.keyDown(textarea, {
      code: 'Enter',
      isComposing: false,
      key: 'Enter',
      keyCode: 13,
    });

    expect(onSend).toHaveBeenCalledWith('Mensagem');
  });

  it('selects a quick reply with Enter instead of sending the message', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
        onSendMedia={noopSendMedia}
        quickReplyContext={{
          contactName: 'Mariana da Silva',
          model: 'ZTX',
          storeName: 'Zenthor EV',
        }}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, {
      target: { selectionStart: 5, value: '/preç' },
    });

    await screen.findByRole('option', { name: /\/preco/ });
    fireEvent.keyDown(textarea, {
      code: 'Enter',
      key: 'Enter',
      keyCode: 13,
    });

    await waitFor(() =>
      expect((textarea as HTMLTextAreaElement).value).toBe(
        'Olá, Mariana! Temos ZTX.',
      ),
    );
    expect(onSend).not.toHaveBeenCalled();
  });

  it('selects a quick reply with Enter for a decomposed accent token', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    const decomposedSlashToken = '/pre\u0063\u0327o';
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
        onSendMedia={noopSendMedia}
        quickReplyContext={{
          contactName: 'Mariana da Silva',
          model: 'ZTX',
          storeName: 'Zenthor EV',
        }}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, {
      target: {
        selectionStart: decomposedSlashToken.length,
        value: decomposedSlashToken,
      },
    });

    await screen.findByRole('option', { name: /\/preco/ });
    fireEvent.keyDown(textarea, {
      code: 'Enter',
      key: 'Enter',
      keyCode: 13,
    });

    await waitFor(() =>
      expect((textarea as HTMLTextAreaElement).value).toBe(
        'Olá, Mariana! Temos ZTX.',
      ),
    );
    expect(onSend).not.toHaveBeenCalled();
  });

  it('closes the quick-reply popover and leaves Shift+Enter unhandled', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
        onSendMedia={noopSendMedia}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: '/pre' } });
    expect(await screen.findByRole('listbox')).not.toBeNull();

    const event = createEvent.keyDown(textarea, {
      code: 'Enter',
      key: 'Enter',
      keyCode: 13,
      shiftKey: true,
    });
    fireEvent(textarea, event);

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('opens the attachment tray and sends files with one caption', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    const onSendMedia = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
        onSendMedia={onSendMedia}
      />,
    );

    const first = new File(['one'], 'one.jpg', { type: 'image/jpeg' });
    const second = new File(['two'], 'two.png', { type: 'image/png' });
    const picker = document.querySelector('input[type="file"]');
    expect(picker).not.toBeNull();
    fireEvent.change(picker!, { target: { files: [first, second] } });
    fireEvent.change(screen.getByLabelText('Legenda (opcional)'), {
      target: { value: 'Legenda comum' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar 2 fotos' }));

    expect(onSendMedia).toHaveBeenCalledTimes(1);
    expect(onSendMedia).toHaveBeenCalledWith(
      [
        { file: first, type: 'image' },
        { file: second, type: 'image' },
      ],
      'Legenda comum',
      expect.any(AbortSignal),
    );
  });

  it('rejects unsupported formats and oversized files with a toast', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
        onSendMedia={noopSendMedia}
      />,
    );

    const picker = document.querySelector('input[type="file"]');
    fireEvent.change(picker!, {
      target: {
        files: [new File(['gif'], 'animacao.gif', { type: 'image/gif' })],
      },
    });
    expect(screen.getByRole('alert').textContent).toContain(
      'animacao.gif: formato não suportado',
    );

    fireEvent.change(picker!, {
      target: {
        files: [
          new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'grande.jpg', {
            type: 'image/jpeg',
          }),
        ],
      },
    });
    expect(screen.getByRole('alert').textContent).toContain(
      'grande.jpg: maior que 10 MB',
    );
  });

  it('shows the microphone permission toast when access is denied', async () => {
    const mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaDevices',
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi
          .fn()
          .mockRejectedValue(new DOMException('', 'NotAllowedError')),
      },
    });
    class TestMediaRecorder {
      static isTypeSupported = vi.fn(() => false);
    }
    vi.stubGlobal('MediaRecorder', TestMediaRecorder);

    try {
      render(
        <MessageComposer
          conversationId="conversation-1"
          disabled={false}
          onSend={vi.fn().mockResolvedValue(undefined)}
          onSendMedia={noopSendMedia}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Gravar áudio' }));

      expect((await screen.findByRole('alert')).textContent).toBe(
        'Permita o acesso ao microfone para gravar áudio.',
      );
    } finally {
      if (mediaDevicesDescriptor) {
        Object.defineProperty(
          navigator,
          'mediaDevices',
          mediaDevicesDescriptor,
        );
      } else {
        Reflect.deleteProperty(navigator, 'mediaDevices');
      }
    }
  });

  it('records a voice note with the preferred MIME and sends its duration', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    const onSendMedia = vi.fn().mockResolvedValue(undefined);
    const stopTrack = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop: stopTrack }],
    });
    const mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaDevices',
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    let recorderOptions: MediaRecorderOptions | undefined;
    class TestMediaRecorder {
      static isTypeSupported = vi.fn(
        (mimeType: string) => mimeType === 'audio/ogg;codecs=opus',
      );
      state: RecordingState = 'inactive';
      mimeType = 'audio/ogg;codecs=opus';
      ondataavailable: ((event: BlobEvent) => void) | null = null;
      onstop: (() => void) | null = null;

      constructor(_stream: MediaStream, options?: MediaRecorderOptions) {
        recorderOptions = options;
      }

      start() {
        this.state = 'recording';
      }

      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({
          data: new Blob(['voice data'], { type: this.mimeType }),
        } as BlobEvent);
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', TestMediaRecorder);

    try {
      render(
        <MessageComposer
          conversationId="conversation-1"
          disabled={false}
          onSend={onSend}
          onSendMedia={onSendMedia}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Gravar áudio' }));
      await screen.findByText('Gravando áudio');
      expect(getUserMedia).toHaveBeenCalledWith({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      expect(recorderOptions).toEqual({
        audioBitsPerSecond: 32_000,
        mimeType: 'audio/ogg;codecs=opus',
      });

      fireEvent.click(screen.getByRole('button', { name: 'Enviar áudio' }));
      await waitFor(() => expect(onSendMedia).toHaveBeenCalledOnce());
      const [attachments, caption] = onSendMedia.mock.calls[0] as [
        { file: File; type: string; durationS: number }[],
        string,
      ];
      expect(attachments[0]?.type).toBe('audio');
      expect(attachments[0]?.file.type).toBe('audio/ogg;codecs=opus');
      expect(attachments[0]?.durationS).toBeGreaterThanOrEqual(0);
      expect(caption).toBe('');
      expect(stopTrack).toHaveBeenCalledOnce();
    } finally {
      if (mediaDevicesDescriptor) {
        Object.defineProperty(
          navigator,
          'mediaDevices',
          mediaDevicesDescriptor,
        );
      } else {
        Reflect.deleteProperty(navigator, 'mediaDevices');
      }
    }
  });

  it('keeps a five-minute voice note ready until explicitly sent', async () => {
    vi.useFakeTimers();
    const onSendMedia = vi.fn().mockResolvedValue(undefined);
    const mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaDevices',
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }],
        }),
      },
    });

    class TestMediaRecorder {
      static isTypeSupported = vi.fn(() => false);
      state: RecordingState = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((event: BlobEvent) => void) | null = null;
      onstop: (() => void) | null = null;

      constructor() {}

      start() {
        this.state = 'recording';
      }

      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({
          data: new Blob(['voice data'], { type: this.mimeType }),
        } as BlobEvent);
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', TestMediaRecorder);

    try {
      render(
        <MessageComposer
          conversationId="conversation-1"
          disabled={false}
          onSend={vi.fn().mockResolvedValue(undefined)}
          onSendMedia={onSendMedia}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Gravar áudio' }));
      await act(async () => {});
      expect(screen.getByText('Gravando áudio')).not.toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
      });

      expect(screen.getByText('Limite de 5 min atingido')).not.toBeNull();
      expect(screen.getByLabelText('Duração da gravação').textContent).toBe(
        '5:00',
      );
      expect(screen.getByRole('button', { name: 'Cancelar' })).not.toBeNull();
      expect(onSendMedia).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Enviar áudio' }));
      expect(onSendMedia).toHaveBeenCalledOnce();
    } finally {
      if (mediaDevicesDescriptor) {
        Object.defineProperty(
          navigator,
          'mediaDevices',
          mediaDevicesDescriptor,
        );
      } else {
        Reflect.deleteProperty(navigator, 'mediaDevices');
      }
    }
  });

  it('cancels a tray upload without aborting an overlapping voice note', async () => {
    const mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaDevices',
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }],
        }),
      },
    });
    const resolvers: (() => void)[] = [];
    const onSendMedia = vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    class TestMediaRecorder {
      static isTypeSupported = vi.fn(() => false);
      state: RecordingState = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((event: BlobEvent) => void) | null = null;
      onstop: (() => void) | null = null;

      constructor() {}

      start() {
        this.state = 'recording';
      }

      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({
          data: new Blob(['voice data'], { type: this.mimeType }),
        } as BlobEvent);
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', TestMediaRecorder);

    try {
      render(
        <MessageComposer
          conversationId="conversation-1"
          disabled={false}
          onSend={vi.fn().mockResolvedValue(undefined)}
          onSendMedia={onSendMedia}
        />,
      );
      const picker = document.querySelector('input[type="file"]');
      fireEvent.change(picker!, {
        target: {
          files: [
            new File(['document'], 'contract.pdf', { type: 'application/pdf' }),
          ],
        },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Enviar 1 arquivo' }));
      await waitFor(() => expect(onSendMedia).toHaveBeenCalledOnce());
      const traySignal = onSendMedia.mock.calls[0]?.[2] as AbortSignal;

      fireEvent.click(screen.getByRole('button', { name: 'Gravar áudio' }));
      await screen.findByText('Gravando áudio');
      fireEvent.click(screen.getByRole('button', { name: 'Enviar áudio' }));
      await waitFor(() => expect(onSendMedia).toHaveBeenCalledTimes(2));
      const voiceSignal = onSendMedia.mock.calls[1]?.[2] as AbortSignal;

      fireEvent.click(
        within(
          screen.getByRole('region', { name: 'Arquivos para envio' }),
        ).getByRole('button', { name: 'Cancelar' }),
      );

      expect(traySignal.aborted).toBe(true);
      expect(voiceSignal.aborted).toBe(false);
      await act(async () => resolvers[0]?.());
      expect(screen.getByText('Enviando…')).not.toBeNull();

      await act(async () => resolvers[1]?.());
      await waitFor(() => expect(screen.queryByText('Enviando…')).toBeNull());
    } finally {
      if (mediaDevicesDescriptor) {
        Object.defineProperty(
          navigator,
          'mediaDevices',
          mediaDevicesDescriptor,
        );
      } else {
        Reflect.deleteProperty(navigator, 'mediaDevices');
      }
    }
  });

  it('stops a late microphone stream after switching conversations', async () => {
    let resolveStream: ((stream: MediaStream) => void) | undefined;
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((resolve) => {
          resolveStream = resolve;
        }),
    );
    const mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaDevices',
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    const stopTrack = vi.fn();
    let recorderConstructions = 0;
    class TestMediaRecorder {
      static isTypeSupported = vi.fn(() => false);

      constructor() {
        recorderConstructions += 1;
      }
    }
    vi.stubGlobal('MediaRecorder', TestMediaRecorder);

    try {
      const props = {
        disabled: false,
        onSend: vi.fn().mockResolvedValue(undefined),
        onSendMedia: noopSendMedia,
      };
      const view = render(
        <MessageComposer conversationId="conversation-1" {...props} />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Gravar áudio' }));
      await act(async () => {});

      view.rerender(
        <MessageComposer conversationId="conversation-2" {...props} />,
      );
      await act(async () => {
        resolveStream?.({
          getTracks: () => [{ stop: stopTrack }],
        } as unknown as MediaStream);
      });

      expect(stopTrack).toHaveBeenCalledOnce();
      expect(recorderConstructions).toBe(0);
      view.unmount();
    } finally {
      if (mediaDevicesDescriptor) {
        Object.defineProperty(
          navigator,
          'mediaDevices',
          mediaDevicesDescriptor,
        );
      } else {
        Reflect.deleteProperty(navigator, 'mediaDevices');
      }
    }
  });

  it('stops an active recorder and its tracks on unmount', async () => {
    const stopTrack = vi.fn();
    const stream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;
    const mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaDevices',
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    });
    const recorderStop = vi.fn();
    class TestMediaRecorder {
      static isTypeSupported = vi.fn(() => false);
      state: RecordingState = 'inactive';
      ondataavailable: ((event: BlobEvent) => void) | null = null;
      onstop: (() => void) | null = null;

      constructor() {}

      start() {
        this.state = 'recording';
      }

      stop() {
        recorderStop();
        this.state = 'inactive';
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', TestMediaRecorder);

    try {
      const view = render(
        <MessageComposer
          conversationId="conversation-1"
          disabled={false}
          onSend={vi.fn().mockResolvedValue(undefined)}
          onSendMedia={noopSendMedia}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Gravar áudio' }));
      await screen.findByText('Gravando áudio');

      view.unmount();

      expect(recorderStop).toHaveBeenCalledOnce();
      expect(stopTrack).toHaveBeenCalled();
    } finally {
      if (mediaDevicesDescriptor) {
        Object.defineProperty(
          navigator,
          'mediaDevices',
          mediaDevicesDescriptor,
        );
      } else {
        Reflect.deleteProperty(navigator, 'mediaDevices');
      }
    }
  });
});

describe('MessageComposer hold-to-record', () => {
  const mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'mediaDevices',
  );
  const stopTrack = vi.fn();

  function installRecorder() {
    stopTrack.mockClear();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrack }],
        }),
      },
    });
    class TestMediaRecorder {
      static isTypeSupported = vi.fn(() => false);
      state: RecordingState = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((event: BlobEvent) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({
          data: new Blob(['voice'], { type: this.mimeType }),
        } as BlobEvent);
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', TestMediaRecorder);
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (mediaDevicesDescriptor) {
      Object.defineProperty(navigator, 'mediaDevices', mediaDevicesDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });

  function renderComposer(onSendMedia = vi.fn().mockResolvedValue(undefined)) {
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={vi.fn().mockResolvedValue(undefined)}
        onSendMedia={onSendMedia}
      />,
    );
    return onSendMedia;
  }

  const touch = {
    pointerId: 7,
    pointerType: 'touch',
    clientX: 300,
    clientY: 700,
  };

  async function holdMic() {
    const mic = screen.getByRole('button', { name: 'Gravar áudio' });
    fireEvent.pointerDown(mic, touch);
    await screen.findByText('Deslize para cancelar');
    await act(async () => {});
    return mic;
  }

  it('swaps the microphone for the send button once there is text', () => {
    renderComposer();
    expect(screen.getByRole('button', { name: 'Gravar áudio' })).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Enviar mensagem' }),
    ).toBeNull();

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Oi' },
    });

    expect(
      screen.getByRole('button', { name: 'Enviar mensagem' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Gravar áudio' })).toBeNull();
  });

  it('records while the mic is held and sends on release', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    installRecorder();
    const onSendMedia = renderComposer();

    const mic = await holdMic();
    vi.setSystemTime(Date.now() + 1500);
    fireEvent.pointerUp(mic, touch);

    await waitFor(() => expect(onSendMedia).toHaveBeenCalledOnce());
    const [attachments] = onSendMedia.mock.calls[0] as [{ type: string }[]];
    expect(attachments[0]?.type).toBe('audio');
  });

  it('cancels with the trash animation when the finger slides left', async () => {
    installRecorder();
    const onSendMedia = renderComposer();

    const mic = await holdMic();
    fireEvent.pointerMove(mic, { ...touch, clientX: touch.clientX - 150 });

    expect(screen.queryByText('Deslize para cancelar')).toBeNull();
    expect(stopTrack).toHaveBeenCalled();
    await waitFor(
      () =>
        expect(
          screen.getByRole('button', { name: 'Gravar áudio' }),
        ).toBeTruthy(),
      { timeout: 2000 },
    );
    expect(onSendMedia).not.toHaveBeenCalled();
  });

  it('locks when the finger slides up and keeps recording after release', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    installRecorder();
    const onSendMedia = renderComposer();

    const mic = await holdMic();
    fireEvent.pointerMove(mic, { ...touch, clientY: touch.clientY - 100 });
    fireEvent.pointerUp(mic, { ...touch, clientY: touch.clientY - 100 });

    expect(screen.getByText('Gravando áudio')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
    expect(onSendMedia).not.toHaveBeenCalled();

    vi.setSystemTime(Date.now() + 2000);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar áudio' }));
    await waitFor(() => expect(onSendMedia).toHaveBeenCalledOnce());
  });

  it('treats a quick tap as a tap and explains how to record', async () => {
    installRecorder();
    const onSendMedia = renderComposer();

    const mic = screen.getByRole('button', { name: 'Gravar áudio' });
    fireEvent.pointerDown(mic, touch);
    fireEvent.pointerUp(mic, touch);
    fireEvent.click(mic);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Segure para gravar e solte para enviar.',
    );
    await act(async () => {});
    expect(screen.queryByText('Gravando áudio')).toBeNull();
    expect(onSendMedia).not.toHaveBeenCalled();
  });
});

describe('MessageComposer actions menu', () => {
  it('keeps files and quick replies behind the round + button', () => {
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={vi.fn().mockResolvedValue(undefined)}
        onSendMedia={noopSendMedia}
      />,
    );

    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Anexos e atalhos' }));
    const menu = screen.getByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Foto ou arquivo do aparelho',
      'Arquivos salvos',
      'Respostas rápidas',
    ]);

    fireEvent.click(
      within(menu).getByRole('menuitem', { name: 'Respostas rápidas' }),
    );

    expect(screen.queryByRole('menu')).toBeNull();
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      '/',
    );
  });
});
