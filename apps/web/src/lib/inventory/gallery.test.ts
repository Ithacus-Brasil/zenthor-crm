import { describe, expect, it } from 'vitest';
import type { MediaLibrary } from './media';
import {
  buildGalleryCaptions,
  groupGalleryMedia,
  maxGallerySelection,
  shouldConfirmGallerySend,
  toggleGallerySelection,
} from './gallery';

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
});
