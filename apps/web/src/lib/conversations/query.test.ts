import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { describe, expect, it, vi } from 'vitest';
import {
  fetchConversationById,
  signConversationMessageMedia,
  signConversationMessageDownloadUrl,
  fetchUnreadConversationCount,
  type ConversationMessageRow,
} from './query';

describe('fetchUnreadConversationCount', () => {
  it('counts only unread conversations in the requested inbox under RLS', async () => {
    const query = {
      eq: vi.fn(),
      is: vi.fn(),
      gt: vi.fn().mockResolvedValue({ count: 4, error: null }),
    };
    query.eq.mockReturnValue(query);
    query.is.mockReturnValue(query);
    const select = vi.fn(() => query);
    const from = vi.fn(() => ({ select }));
    const supabase = { from } as unknown as SupabaseClient<Database>;

    await expect(fetchUnreadConversationCount(supabase, 'other')).resolves.toBe(
      4,
    );

    expect(from).toHaveBeenCalledWith('conversations');
    expect(select).toHaveBeenCalledWith(
      'id,contact:contacts!conversations_contact_id_fkey!inner(anonymized_at)',
      { count: 'exact', head: true },
    );
    expect(query.is).toHaveBeenCalledWith('contact.anonymized_at', null);
    expect(query.eq).toHaveBeenCalledWith('inbox', 'other');
    expect(query.gt).toHaveBeenCalledWith('unread_count', 0);
  });
});

describe('fetchConversationById', () => {
  it('excludes conversations linked to anonymized contacts', async () => {
    const query = {
      eq: vi.fn(),
      is: vi.fn(),
      maybeSingle: vi.fn(),
      returns: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    query.eq.mockReturnValue(query);
    query.is.mockReturnValue(query);
    query.maybeSingle.mockReturnValue(query);
    const select = vi.fn(() => query);
    const from = vi.fn(() => ({ select }));
    const supabase = { from } as unknown as SupabaseClient<Database>;

    await expect(
      fetchConversationById(supabase, 'conversation-1'),
    ).resolves.toBe(null);

    expect(query.is).toHaveBeenCalledWith('contact.anonymized_at', null);
    expect(select).toHaveBeenCalledWith(
      expect.stringContaining(
        'in_goiania,\n    purchase_type,\n    payment_interest,\n    color_interest,\n    usage,\n    daily_distance_km',
      ),
    );
    expect(select).toHaveBeenCalledWith(
      expect.stringContaining(
        'daily_distance_km,\n    handoff_reason,\n    handoff_question,\n    handoff_at',
      ),
    );
  });
});

describe('signConversationMessageMedia', () => {
  it('signs unique ready paths in one one-hour batch per page', async () => {
    const createSignedUrls = vi.fn().mockResolvedValue({
      data: [
        { path: 'conversation-1/one.jpg', signedUrl: 'signed-one' },
        { path: 'conversation-1/two.mp4', signedUrl: 'signed-two' },
      ],
      error: null,
    });
    const supabase = {
      storage: {
        from: vi.fn(() => ({ createSignedUrls })),
      },
    } as unknown as SupabaseClient<Database>;
    const messages = [
      {
        id: 'message-1',
        media_path: 'conversation-1/one.jpg',
        media_status: 'ready',
      },
      {
        id: 'message-2',
        media_path: 'conversation-1/two.mp4',
        media_status: 'ready',
      },
      {
        id: 'message-3',
        media_path: 'conversation-1/one.jpg',
        media_status: 'ready',
      },
      {
        id: 'message-4',
        media_path: 'conversation-1/pending.jpg',
        media_status: 'pending',
      },
    ] as ConversationMessageRow[];

    const signed = await signConversationMessageMedia(supabase, messages);

    expect(createSignedUrls).toHaveBeenCalledOnce();
    expect(createSignedUrls).toHaveBeenCalledWith(
      ['conversation-1/one.jpg', 'conversation-1/two.mp4'],
      3600,
    );
    expect(signed.map((message) => message.media_signed_url)).toEqual([
      'signed-one',
      'signed-two',
      'signed-one',
      null,
    ]);
    expect(signed[0]?.media_signed_expires_at).toBeGreaterThan(Date.now());
    expect(signed[3]?.media_unavailable).toBe(false);
  });

  it('marks a ready media row unavailable when signing fails', async () => {
    const createSignedUrls = vi.fn().mockResolvedValue({
      data: null,
      error: new Error('Storage signing failed'),
    });
    const supabase = {
      storage: {
        from: vi.fn(() => ({ createSignedUrls })),
      },
    } as unknown as SupabaseClient<Database>;

    const [message] = await signConversationMessageMedia(supabase, [
      {
        id: 'message-1',
        media_path: 'conversation-1/one.jpg',
        media_status: 'ready',
      } as ConversationMessageRow,
    ]);

    expect(message?.media_signed_url).toBeNull();
    expect(message?.media_unavailable).toBe(true);
  });

  it('signs gallery media from the private inventory bucket', async () => {
    const createInventorySignedUrls = vi.fn().mockResolvedValue({
      data: [
        {
          path: 'products/product-1/photo.jpg',
          signedUrl: 'signed-inventory-photo',
        },
      ],
      error: null,
    });
    const createMediaSignedUrls = vi.fn().mockResolvedValue({
      data: [],
      error: null,
    });
    const from = vi.fn((bucket: string) => ({
      createSignedUrls:
        bucket === 'inventory'
          ? createInventorySignedUrls
          : createMediaSignedUrls,
    }));
    const supabase = {
      storage: { from },
    } as unknown as SupabaseClient<Database>;

    const [message] = await signConversationMessageMedia(supabase, [
      {
        id: 'gallery-message',
        media_path: null,
        media_status: 'ready',
        source_media: {
          storage_path: 'products/product-1/photo.jpg',
          mime: 'image/jpeg',
        },
      } as ConversationMessageRow,
    ]);

    expect(from).toHaveBeenCalledWith('inventory');
    expect(createInventorySignedUrls).toHaveBeenCalledWith(
      ['products/product-1/photo.jpg'],
      3600,
    );
    expect(message?.media_signed_url).toBe('signed-inventory-photo');
    expect(message?.media_unavailable).toBe(false);
  });

  it('signs unsent saved files from the private files bucket', async () => {
    const createFileSignedUrls = vi.fn().mockResolvedValue({
      data: [
        {
          path: '123e4567-e89b-12d3-a456-426614174000.pdf',
          signedUrl: 'signed-saved-file',
        },
      ],
      error: null,
    });
    const from = vi.fn((bucket: string) => ({
      createSignedUrls:
        bucket === 'files'
          ? createFileSignedUrls
          : vi.fn().mockResolvedValue({ data: [], error: null }),
    }));
    const supabase = {
      storage: { from },
    } as unknown as SupabaseClient<Database>;

    const [message] = await signConversationMessageMedia(supabase, [
      {
        id: 'saved-file-message',
        media_path: null,
        media_status: 'ready',
        saved_file: {
          storage_path: '123e4567-e89b-12d3-a456-426614174000.pdf',
          mime: 'application/pdf',
          file_name: 'catalogo.pdf',
        },
      } as ConversationMessageRow,
    ]);

    expect(from).toHaveBeenCalledWith('files');
    expect(createFileSignedUrls).toHaveBeenCalledWith(
      ['123e4567-e89b-12d3-a456-426614174000.pdf'],
      3600,
    );
    expect(message?.media_signed_url).toBe('signed-saved-file');
  });

  it('prefers chat media and falls back to inventory when signing it fails', async () => {
    const createMediaSignedUrls = vi.fn().mockResolvedValue({
      data: [
        {
          path: 'conversation-1/archived.jpg',
          signedUrl: 'signed-chat-media',
        },
        {
          path: 'conversation-1/missing.jpg',
          signedUrl: null,
          error: 'Object not found',
        },
      ],
      error: null,
    });
    const createInventorySignedUrls = vi.fn().mockResolvedValue({
      data: [
        {
          path: 'products/product-1/archived.jpg',
          signedUrl: 'signed-inventory-fallback',
        },
        {
          path: 'products/product-1/missing.jpg',
          signedUrl: 'signed-inventory-only',
        },
      ],
      error: null,
    });
    const supabase = {
      storage: {
        from: vi.fn((bucket: string) => ({
          createSignedUrls:
            bucket === 'media'
              ? createMediaSignedUrls
              : createInventorySignedUrls,
        })),
      },
    } as unknown as SupabaseClient<Database>;
    const messages = [
      {
        id: 'archived-gallery-message',
        media_path: 'conversation-1/archived.jpg',
        media_status: 'ready',
        source_media: {
          storage_path: 'products/product-1/archived.jpg',
          mime: 'image/jpeg',
        },
      },
      {
        id: 'legacy-gallery-message',
        media_path: 'conversation-1/missing.jpg',
        media_status: 'ready',
        source_media: {
          storage_path: 'products/product-1/missing.jpg',
          mime: 'image/jpeg',
        },
      },
    ] as ConversationMessageRow[];

    const signed = await signConversationMessageMedia(supabase, messages);

    expect(signed.map((message) => message.media_signed_url)).toEqual([
      'signed-chat-media',
      'signed-inventory-only',
    ]);
    expect(signed.map((message) => message.media_unavailable)).toEqual([
      false,
      false,
    ]);
  });

  it('signs document downloads with the original filename', async () => {
    const createSignedUrl = vi.fn().mockResolvedValue({
      data: { signedUrl: 'signed-download' },
      error: null,
    });
    const supabase = {
      storage: {
        from: vi.fn(() => ({ createSignedUrl })),
      },
    } as unknown as SupabaseClient<Database>;

    const signedUrl = await signConversationMessageDownloadUrl(supabase, {
      media_path: 'conversation-1/uuid.pdf',
      media_file_name: 'Contrato original.pdf',
    });

    expect(createSignedUrl).toHaveBeenCalledWith(
      'conversation-1/uuid.pdf',
      3600,
      { download: 'Contrato original.pdf' },
    );
    expect(signedUrl).toBe('signed-download');
  });

  it('downloads a pending saved file from its private bucket', async () => {
    const createSignedUrl = vi.fn().mockResolvedValue({
      data: { signedUrl: 'signed-saved-download' },
      error: null,
    });
    const from = vi.fn(() => ({ createSignedUrl }));
    const supabase = {
      storage: { from },
    } as unknown as SupabaseClient<Database>;

    await expect(
      signConversationMessageDownloadUrl(supabase, {
        media_path: null,
        saved_file: {
          storage_path: '123e4567-e89b-12d3-a456-426614174000.pdf',
          file_name: 'catalogo-original.pdf',
        },
      }),
    ).resolves.toBe('signed-saved-download');

    expect(from).toHaveBeenCalledWith('files');
    expect(createSignedUrl).toHaveBeenCalledWith(
      '123e4567-e89b-12d3-a456-426614174000.pdf',
      3600,
      { download: 'catalogo-original.pdf' },
    );
  });
});
