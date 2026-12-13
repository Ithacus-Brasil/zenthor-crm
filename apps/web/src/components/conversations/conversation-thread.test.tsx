// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ConversationThread,
  type ConversationMessageView,
} from './conversation-thread';
import type { ConversationListRow } from '@/lib/conversations/query';

const { loadGalleryMock } = vi.hoisted(() => ({
  loadGalleryMock: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/app/(app)/conversas/gallery-actions', () => ({
  loadConversationGalleryAction: loadGalleryMock,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const conversation = {
  id: 'conversation-1',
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
) {
  return render(
    <ConversationThread
      conversation={conversation}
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
      onRetry={vi.fn().mockResolvedValue(undefined)}
      onScrollDistanceChange={vi.fn()}
      onSend={vi.fn().mockResolvedValue(undefined)}
      onSendMedia={vi.fn().mockResolvedValue(undefined)}
      onSendGallery={vi.fn().mockResolvedValue(undefined)}
    />,
  );
}

describe('ConversationThread header', () => {
  it('omits empty stage and source values', () => {
    const { container } = renderThread([]);

    expect(screen.getByText('(11) 99900-1008')).not.toBeNull();
    expect(screen.queryByText('—')).toBeNull();
    expect(container.querySelector('header [data-slot="tag"]')).toBeNull();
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
    ).toHaveLength(28);
    expect(container.querySelector('audio')?.getAttribute('src')).toBe(
      'https://storage.local/signed-audio',
    );
  });
});
