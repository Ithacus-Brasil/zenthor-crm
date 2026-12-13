// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InventoryGalleryPicker } from './inventory-gallery-picker';
import type { MediaLibrary } from '@/lib/inventory/media';

const { loadGalleryMock } = vi.hoisted(() => ({
  loadGalleryMock: vi.fn(),
}));

vi.mock('@/app/(app)/conversas/gallery-actions', () => ({
  loadConversationGalleryAction: loadGalleryMock,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

const library: MediaLibrary = [
  {
    id: 'product-1',
    brand: 'Zenthor',
    model: 'ZTX',
    version: 'Premium',
    variants: [
      {
        id: 'variant-black',
        color: 'Preta',
        color_hex: '#000000',
        quantity: 0,
      },
    ],
    media: [
      {
        id: 'photo-general',
        product_id: 'product-1',
        variant_id: null,
        storage_path: 'products/product-1/general.jpg',
        mime: 'image/jpeg',
        kind: 'image',
        position: 0,
        created_at: '2026-12-13T00:00:00.000Z',
        signedUrl: 'https://storage.local/general',
      },
      {
        id: 'photo-black',
        product_id: 'product-1',
        variant_id: 'variant-black',
        storage_path: 'products/product-1/black.jpg',
        mime: 'image/jpeg',
        kind: 'image',
        position: 0,
        created_at: '2026-12-13T00:00:00.000Z',
        signedUrl: 'https://storage.local/black',
      },
    ],
  },
];

describe('InventoryGalleryPicker', () => {
  it('loads its image library lazily and groups general and variant photos', async () => {
    loadGalleryMock.mockResolvedValue(library);
    render(
      <InventoryGalleryPicker
        disabled={false}
        onSend={vi.fn().mockResolvedValue(undefined)}
        onToast={vi.fn()}
      />,
    );

    expect(loadGalleryMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Arquivos salvos' }));

    expect(await screen.findByText('Fotos dos modelos')).not.toBeNull();
    expect(loadGalleryMock).toHaveBeenCalledOnce();
    expect(
      screen.getByRole('button', {
        name: 'ZTX · Geral, foto 1',
      }),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', {
        name: 'ZTX · Preta, foto 1',
      }),
    ).not.toBeNull();
  });

  it('shows the selection count and confirms an out-of-stock send', async () => {
    loadGalleryMock.mockResolvedValue(library);
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <InventoryGalleryPicker
        disabled={false}
        onSend={onSend}
        onToast={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Arquivos salvos' }));
    const photo = await screen.findByRole('button', {
      name: 'ZTX · Preta, foto 1',
    });
    expect(
      screen
        .getByRole('button', { name: 'Enviar 0 fotos' })
        .hasAttribute('disabled'),
    ).toBe(true);

    fireEvent.click(photo);
    expect(screen.getByText('1 selecionada')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar 1 foto' }));

    expect(screen.getByRole('dialog')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(onSend).toHaveBeenCalledOnce());
    expect(onSend).toHaveBeenCalledWith([
      expect.objectContaining({
        id: 'photo-black',
        caption: 'Zenthor ZTX Premium · Preta',
      }),
    ]);
  });

  it('reloads the library when reopened after more than 50 minutes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T12:00:00.000Z'));
    loadGalleryMock.mockResolvedValue(library);
    render(
      <InventoryGalleryPicker
        disabled={false}
        onSend={vi.fn().mockResolvedValue(undefined)}
        onToast={vi.fn()}
      />,
    );
    const openButton = screen.getByRole('button', {
      name: 'Arquivos salvos',
    });

    fireEvent.click(openButton);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(loadGalleryMock).toHaveBeenCalledOnce();
    expect(screen.getByText('Fotos dos modelos')).not.toBeNull();

    fireEvent.click(openButton);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50 * 60 * 1000 + 1);
    });
    fireEvent.click(openButton);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(loadGalleryMock).toHaveBeenCalledTimes(2);
  });

  it('reloads once when a gallery thumbnail fails', async () => {
    let finishRefresh: ((value: MediaLibrary) => void) | null = null;
    loadGalleryMock.mockResolvedValueOnce(library).mockImplementationOnce(
      () =>
        new Promise<MediaLibrary>((resolve) => {
          finishRefresh = resolve;
        }),
    );
    const { container } = render(
      <InventoryGalleryPicker
        disabled={false}
        onSend={vi.fn().mockResolvedValue(undefined)}
        onToast={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Arquivos salvos' }));
    await screen.findByText('Fotos dos modelos');
    expect(container.querySelector('img')).not.toBeNull();

    fireEvent.error(container.querySelector('img')!);
    await waitFor(() => expect(loadGalleryMock).toHaveBeenCalledTimes(2));
    await act(async () => {
      finishRefresh?.(library);
      await Promise.resolve();
    });
    fireEvent.error(container.querySelector('img')!);

    expect(loadGalleryMock).toHaveBeenCalledTimes(2);
  });
});
