import { describe, expect, it } from 'vitest';
import type { MediaLibrary } from './media';
import {
  buildGalleryCaptions,
  filterSavedFilesForPicker,
  groupSavedFilesForPicker,
  groupGalleryMedia,
  maxGallerySelection,
  matchesPickerSearch,
  pickerSelectionCountLabel,
  pickerSendButtonLabel,
  savedFileMessageType,
  shouldConfirmGallerySend,
  toggleGallerySelection,
} from './gallery';
import type { SavedFilePickerItem } from './saved-files';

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
        id: 'photo-later',
        product_id: 'product-1',
        variant_id: 'variant-black',
        storage_path: 'products/product-1/later.jpg',
        mime: 'image/jpeg',
        kind: 'image',
        position: 2,
        created_at: '2026-12-13T00:00:00.000Z',
        signedUrl: 'https://storage.local/later',
      },
      {
        id: 'video',
        product_id: 'product-1',
        variant_id: 'variant-black',
        storage_path: 'products/product-1/video.mp4',
        mime: 'video/mp4',
        kind: 'video',
        position: 0,
        created_at: '2026-12-13T00:00:00.000Z',
        signedUrl: 'https://storage.local/video',
      },
      {
        id: 'photo-first',
        product_id: 'product-1',
        variant_id: 'variant-black',
        storage_path: 'products/product-1/first.jpg',
        mime: 'image/jpeg',
        kind: 'image',
        position: 1,
        created_at: '2026-12-13T00:00:00.000Z',
        signedUrl: 'https://storage.local/first',
      },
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
    ],
  },
];

describe('gallery media', () => {
  it('matches every normalized search token across item labels and types', () => {
    expect(
      matchesPickerSearch(
        'ZTX Premium',
        'Ficha ZTX / Premium Texto',
      ),
    ).toBe(true);
    expect(matchesPickerSearch('PREMÍUM texto', 'ZTX / Premium Texto')).toBe(
      true,
    );
    expect(matchesPickerSearch('ZTX PDF', 'ZTX / Premium Texto')).toBe(false);
  });

  it('groups only images by model and variant in media position order', () => {
    const groups = groupGalleryMedia(library);

    expect(groups.map(({ label }) => label)).toEqual([
      'ZTX · Geral',
      'ZTX · Preta',
    ]);
    expect(groups[0]?.items.map(({ id }) => id)).toEqual(['photo-general']);
    expect(groups[1]?.items.map(({ id }) => id)).toEqual([
      'photo-first',
      'photo-later',
    ]);
    expect(groups[1]?.quantity).toBe(0);
    expect(groups[1]?.outOfStock).toBe(true);
  });

  it('adds one model caption per product and variant group', () => {
    const groups = groupGalleryMedia(library);
    const selected = [
      groups[1]!.items[0]!,
      groups[1]!.items[1]!,
      groups[0]!.items[0]!,
    ];

    expect(buildGalleryCaptions(selected, true)).toEqual([
      'Zenthor ZTX Premium · Preta',
      '',
      'Zenthor ZTX Premium',
    ]);
    expect(buildGalleryCaptions(selected, false)).toEqual(['', '', '']);
  });

  it('limits selection to ten and allows removing a selected item', () => {
    const selected = Array.from(
      { length: maxGallerySelection },
      (_, index) => `media-${index}`,
    );

    expect(toggleGallerySelection(selected, 'overflow').limitReached).toBe(
      true,
    );
    expect(toggleGallerySelection(selected, 'media-0')).toEqual({
      selectedIds: selected.slice(1),
      limitReached: false,
    });
  });

  it('requires confirmation only when a selected image is out of stock', () => {
    const groups = groupGalleryMedia(library);

    expect(shouldConfirmGallerySend(['photo-first'], groups)).toBe(true);
    expect(shouldConfirmGallerySend(['photo-general'], groups)).toBe(false);
    expect(shouldConfirmGallerySend([], groups)).toBe(false);
  });

  it('filters file tabs while keeping Todos items visible for a model', () => {
    const files: SavedFilePickerItem[] = [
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
        id: 'model-sheet',
        title: 'Ficha ZTX',
        category: 'spec_sheet',
        kind: 'file',
        product_id: 'product-1',
        product_label: 'ZTX Premium',
        storage_path: 'ficha.pdf',
        mime: 'application/pdf',
        size_bytes: 2000,
        file_name: 'ficha.pdf',
        location: null,
        signed_url: 'https://storage.local/sheet',
      },
      {
        id: 'other-model-video',
        title: 'Vídeo',
        category: 'video',
        kind: 'file',
        product_id: 'product-2',
        product_label: 'ZTY',
        storage_path: 'video.mp4',
        mime: 'video/mp4',
        size_bytes: 3000,
        file_name: 'video.mp4',
        location: null,
        signed_url: 'https://storage.local/video',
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
          address: 'Centro',
        },
        signed_url: null,
      },
    ];

    expect(
      filterSavedFilesForPicker(files, 'documents', 'product-1').map(
        ({ id }) => id,
      ),
    ).toEqual(['all-catalog', 'model-sheet']);
    expect(
      filterSavedFilesForPicker(files, 'videos', 'product-1'),
    ).toHaveLength(0);
    expect(
      filterSavedFilesForPicker(files, 'locations', 'product-2').map(
        ({ id }) => id,
      ),
    ).toEqual(['store-location']);
    expect(
      groupSavedFilesForPicker(
        files.slice(0, 2),
        new Map<string, string>([['product-1', 'ZTX Premium']]),
      ).map(({ label }) => label),
    ).toEqual(['Todos os modelos', 'ZTX Premium']);
    expect(savedFileMessageType(files[3]!)).toBe('location');
  });

  it('keeps cross-tab selection order and caps the total at ten', () => {
    const selected = ['photo:one', 'file:two', 'location:three'];
    expect(toggleGallerySelection(selected, 'video:four').selectedIds).toEqual([
      ...selected,
      'video:four',
    ]);
    const fullSelection = Array.from({ length: maxGallerySelection }, (_, i) =>
      i === 0 ? 'photo:first' : `file:${i}`,
    );
    expect(
      toggleGallerySelection(fullSelection, 'location:overflow').limitReached,
    ).toBe(true);
  });

  it('labels mixed selection counts and send buttons', () => {
    expect(pickerSelectionCountLabel(1)).toBe('1 selecionado');
    expect(pickerSelectionCountLabel(3)).toBe('3 selecionados');
    expect(pickerSendButtonLabel([])).toBe('Enviar 0 fotos');
    expect(
      pickerSendButtonLabel([
        { selectionKind: 'photo' },
        { selectionKind: 'photo' },
      ]),
    ).toBe('Enviar 2 fotos');
    expect(
      pickerSendButtonLabel([
        { selectionKind: 'photo' },
        { selectionKind: 'saved_file' },
      ]),
    ).toBe('Enviar 2 itens');
  });
});
