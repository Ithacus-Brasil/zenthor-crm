import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { getSignedMediaUrls } from './media-server';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('getSignedMediaUrls', () => {
  it('returns signed URLs for available media and warns by id for one missing item', async () => {
    const createSignedUrls = vi.fn().mockResolvedValue({
      data: [
        {
          path: 'products/product-1/photo-1.jpg',
          signedUrl: 'signed-photo-1',
          error: null,
        },
        {
          path: 'products/product-1/photo-2.jpg',
          signedUrl: 'signed-photo-2',
          error: null,
        },
        {
          path: 'products/product-1/photo-3.jpg',
          signedUrl: 'signed-photo-3',
          error: null,
        },
        {
          path: 'products/product-1/photo-4.jpg',
          signedUrl: null,
          error: 'Object not found',
        },
      ],
      error: null,
    });
    const supabase = {
      storage: {
        from: vi.fn(() => ({ createSignedUrls })),
      },
    } as unknown as SupabaseClient<Database>;
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const signedUrls = await getSignedMediaUrls(
      supabase,
      Array.from({ length: 4 }, (_, index) => ({
        id: `media-${index + 1}`,
        storage_path: `products/product-1/photo-${index + 1}.jpg`,
      })),
    );

    expect(signedUrls).toEqual(
      new Map([
        ['media-1', 'signed-photo-1'],
        ['media-2', 'signed-photo-2'],
        ['media-3', 'signed-photo-3'],
      ]),
    );
    expect(warning).toHaveBeenCalledOnce();
    expect(warning).toHaveBeenCalledWith('Unable to sign inventory media URL', {
      mediaId: 'media-4',
    });
  });
});
