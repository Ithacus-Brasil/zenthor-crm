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

const { loadGalleryMock, loadSavedFilesMock } = vi.hoisted(() => ({
  loadGalleryMock: vi.fn(),
  loadSavedFilesMock: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/app/(app)/conversas/gallery-actions', () => ({
  loadConversationGalleryAction: loadGalleryMock,
}));

vi.mock('@/app/(app)/estoque/saved-files-actions', () => ({
  loadConversationSavedFilesAction: loadSavedFilesMock,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  loadGalleryMock.mockReset();
  loadSavedFilesMock.mockReset().mockResolvedValue([]);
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
    expect(screen.getByText('1 selecionado')).not.toBeNull();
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
    const photoButton = await screen.findByRole('button', {
      name: 'ZTX · Geral, foto 1',
    });
    const image = photoButton.querySelector('img');
    expect(image).not.toBeNull();

    fireEvent.error(image!);
    await waitFor(() => expect(loadGalleryMock).toHaveBeenCalledTimes(2));
    await act(async () => {
      finishRefresh?.(library);
      await Promise.resolve();
    });
    fireEvent.error(image!);

    expect(loadGalleryMock).toHaveBeenCalledTimes(2);
  });

  it('keeps Todos files visible when a model filter is selected', async () => {
    loadGalleryMock.mockResolvedValue(library);
    loadSavedFilesMock.mockResolvedValue([
      {
        id: 'all-catalog',
        title: 'Catálogo geral',
        category: 'catalog',
        kind: 'file',
        product_id: null,
        product_label: null,
        storage_path: 'all-catalog.pdf',
        mime: 'application/pdf',
        size_bytes: 1000,
        file_name: 'catalogo.pdf',
        location: null,
        signed_url: 'https://storage.local/catalog',
      },
      {
        id: 'product-sheet',
        title: 'Ficha ZTX',
        category: 'spec_sheet',
        kind: 'file',
        product_id: 'product-1',
        product_label: 'ZTX Premium',
        storage_path: 'product-sheet.pdf',
        mime: 'application/pdf',
        size_bytes: 2000,
        file_name: 'ficha.pdf',
        location: null,
        signed_url: 'https://storage.local/sheet',
      },
      {
        id: 'other-model-sheet',
        title: 'Ficha ZTY',
        category: 'spec_sheet',
        kind: 'file',
        product_id: 'product-2',
        product_label: 'ZTY',
        storage_path: 'other-model.pdf',
        mime: 'application/pdf',
        size_bytes: 3000,
        file_name: 'outra.pdf',
        location: null,
        signed_url: 'https://storage.local/other',
      },
    ]);
    render(
      <InventoryGalleryPicker
        disabled={false}
        onSend={vi.fn().mockResolvedValue(undefined)}
        onToast={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Arquivos salvos' }));

    fireEvent.click(
      await screen.findByRole('tab', { name: 'Catálogos e fichas' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'ZTX Premium' }));

    expect(screen.getByText('Todos os modelos')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: /Catálogo geral/ }),
    ).not.toBeNull();
    expect(screen.getByRole('button', { name: /Ficha ZTX/ })).not.toBeNull();
    expect(screen.queryByRole('button', { name: /Ficha ZTY/ })).toBeNull();
  });

  it('searches saved files by all model-label tokens', async () => {
    loadGalleryMock.mockResolvedValue([]);
    loadSavedFilesMock.mockResolvedValue([
      {
        id: 'product-sheet',
        title: 'Ficha premium',
        category: 'spec_sheet',
        kind: 'file',
        product_id: 'product-1',
        product_label: 'ZTX / Premium',
        storage_path: 'product-sheet.pdf',
        mime: 'application/pdf',
        size_bytes: 2000,
        file_name: 'ficha.pdf',
        location: null,
        signed_url: 'https://storage.local/sheet',
      },
    ]);
    render(
      <InventoryGalleryPicker
        disabled={false}
        onSend={vi.fn().mockResolvedValue(undefined)}
        onToast={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Arquivos salvos' }));
    fireEvent.click(
      await screen.findByRole('tab', { name: 'Catálogos e fichas' }),
    );
    expect(
      await screen.findByRole('button', { name: 'ZTX / Premium' }),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Buscar fotos' }));
    fireEvent.change(
      await screen.findByRole('textbox', { name: 'Buscar modelo ou cor' }),
      { target: { value: 'ZTX Premium' } },
    );

    expect(
      screen.getByRole('button', { name: /Ficha premium/ }),
    ).not.toBeNull();
  });

  it('sends mixed selections in their cross-tab order', async () => {
    loadGalleryMock.mockResolvedValue(library);
    loadSavedFilesMock.mockResolvedValue([
      {
        id: 'saved-catalog',
        title: 'Catálogo geral',
        category: 'catalog',
        kind: 'file',
        product_id: null,
        product_label: null,
        storage_path: 'catalog.pdf',
        mime: 'application/pdf',
        size_bytes: 10,
        file_name: 'catalog.pdf',
        location: null,
        signed_url: 'https://storage.local/catalog',
      },
      {
        id: 'store-location',
        title: 'Loja',
        category: 'location',
        kind: 'location',
        product_id: null,
        product_label: null,
        storage_path: null,
        mime: null,
        size_bytes: null,
        file_name: null,
        location: {
          latitude: -23.55,
          longitude: -46.63,
          name: 'Loja',
          address: 'Rua Centro, Goiânia',
        },
        signed_url: null,
      },
    ]);
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <InventoryGalleryPicker
        disabled={false}
        onSend={onSend}
        onToast={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Arquivos salvos' }));
    fireEvent.click(
      await screen.findByRole('tab', { name: 'Catálogos e fichas' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Catálogo geral, PDF · 10 B/ }),
    );
    expect(screen.getByRole('checkbox')).toHaveProperty('disabled', true);
    fireEvent.click(
      await screen.findByRole('tab', { name: 'Localização e textos' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Loja, Rua Centro, Goiânia' }),
    );
    expect(screen.getByRole('checkbox')).toHaveProperty('disabled', true);
    fireEvent.click(
      await screen.findByRole('tab', { name: 'Fotos dos modelos' }),
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'ZTX · Geral, foto 1' }),
    );

    expect(screen.getByRole('checkbox')).toHaveProperty('disabled', false);
    expect(
      screen.getByRole('button', { name: 'Enviar 3 itens' }),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar 3 itens' }));
    await waitFor(() => expect(onSend).toHaveBeenCalledOnce());
    expect(onSend.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({
        selectionKind: 'saved_file',
        savedFileId: 'saved-catalog',
        type: 'document',
      }),
      expect.objectContaining({
        selectionKind: 'location',
        savedFileId: 'store-location',
        type: 'location',
      }),
      expect.objectContaining({
        selectionKind: 'photo',
        id: 'photo-general',
      }),
    ]);
  });
});
