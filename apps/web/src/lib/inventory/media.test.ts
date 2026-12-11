import { describe, expect, it } from 'vitest';
import {
  buildMediaPath,
  groupMedia,
  isAllowedMediaMime,
  isValidStoredMediaObject,
  maxBytesFor,
  mediaForGroup,
  mediaKindFromMime,
  reorderPositions,
  type InventoryMedia,
} from './media';

const productId = '00000000-0000-4000-8000-000000000001';

function createMedia(
  id: string,
  variantId: string | null,
  position: number,
): InventoryMedia {
  return {
    id,
    product_id: productId,
    variant_id: variantId,
    storage_path: `products/${productId}/${id}.jpg`,
    mime: 'image/jpeg',
    kind: 'image',
    position,
    created_at: '2026-12-11T00:00:00.000Z',
    signedUrl: `https://storage.example.test/${id}`,
  };
}

describe('inventory media helpers', () => {
  it('allows only the configured media MIME types', () => {
    expect(isAllowedMediaMime('image/jpeg')).toBe(true);
    expect(isAllowedMediaMime('IMAGE/PNG')).toBe(true);
    expect(isAllowedMediaMime('image/gif')).toBe(false);
  });

  it('returns the kind and size limit for allowed MIME types', () => {
    expect(mediaKindFromMime('image/webp')).toBe('image');
    expect(mediaKindFromMime('video/mp4')).toBe('video');
    expect(maxBytesFor('image/jpeg')).toBe(10 * 1024 * 1024);
    expect(maxBytesFor('video/mp4')).toBe(50 * 1024 * 1024);
  });

  it('validates stored object presence, size, and MIME', () => {
    expect(
      isValidStoredMediaObject(
        { size: 10 * 1024 * 1024, contentType: 'image/jpeg' },
        'image/jpeg',
      ),
    ).toBe(true);
    expect(
      isValidStoredMediaObject(
        { size: 10 * 1024 * 1024 + 1, contentType: 'image/jpeg' },
        'image/jpeg',
      ),
    ).toBe(false);
    expect(
      isValidStoredMediaObject(
        { size: 100, contentType: 'image/png' },
        'image/jpeg',
      ),
    ).toBe(false);
    expect(isValidStoredMediaObject(null, 'image/jpeg')).toBe(false);
  });

  it('builds a randomized path with an extension derived from MIME', () => {
    const path = buildMediaPath(productId, {
      name: 'bike.JPEG',
      type: 'IMAGE/JPEG',
    });

    expect(path).toMatch(
      new RegExp(`^products/${productId}/[0-9a-f-]{36}\\.jpg$`),
    );
    expect(buildMediaPath(productId, 'bike.JPEG')).toMatch(/\.jpg$/);
  });

  it('groups general and color media with ordered items and sorted colors', () => {
    const media = [
      createMedia('white-2', 'variant-white', 2),
      createMedia('general-1', null, 1),
      createMedia('gray-1', 'variant-gray', 1),
      createMedia('white-1', 'variant-white', 1),
    ];
    const variants = [
      {
        id: 'variant-gray',
        color: 'Cinza',
        color_hex: null,
        quantity: 2,
      },
      {
        id: 'variant-white',
        color: 'Branco',
        color_hex: '#ffffff',
        quantity: 5,
      },
    ];

    expect(
      groupMedia(media, variants).map((group) => ({
        key: group.key,
        label: group.label,
        items: group.items.map((item) => item.id),
      })),
    ).toEqual([
      { key: 'general', label: 'Geral', items: ['general-1'] },
      { key: 'variant-white', label: 'Branco', items: ['white-1', 'white-2'] },
      { key: 'variant-gray', label: 'Cinza', items: ['gray-1'] },
    ]);
  });

  it('filters media for a selected group and sorts it by position', () => {
    const media = [
      createMedia('color-2', 'variant-white', 2),
      createMedia('general-1', null, 1),
      createMedia('color-1', 'variant-white', 1),
    ];

    expect(
      mediaForGroup(media, 'variant-white').map((item) => item.id),
    ).toEqual(['color-1', 'color-2']);
  });

  it('keeps empty general and color groups for the gallery', () => {
    expect(
      groupMedia(
        [],
        [
          {
            id: 'variant-white',
            color: 'Branco',
            color_hex: null,
            quantity: 0,
          },
        ],
      ),
    ).toEqual([
      { key: 'general', label: 'Geral', items: [] },
      { key: 'variant-white', label: 'Branco', items: [] },
    ]);
  });

  it('reorders one slot and returns only changed positions', () => {
    expect(
      reorderPositions(
        [
          { id: 'first', position: 0 },
          { id: 'middle', position: 1 },
          { id: 'last', position: 2 },
        ],
        'middle',
        'right',
      ),
    ).toEqual([
      { id: 'last', position: 1 },
      { id: 'middle', position: 2 },
    ]);
  });

  it('reindexes tied positions while moving an item', () => {
    expect(
      reorderPositions(
        [
          { id: 'first', position: 0 },
          { id: 'middle', position: 0 },
          { id: 'last', position: 0 },
        ],
        'middle',
        'right',
      ),
    ).toEqual([
      { id: 'last', position: 1 },
      { id: 'middle', position: 2 },
    ]);
  });
});
