import type { ChannelProvider } from '../channel/types.js';
import type { Job, JobContext } from './runner.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import type { Pool } from 'pg';
import { handleMessageEdit } from './message-edit.js';

const {
  downloadPrivateInventoryMediaMock,
  downloadPrivateMediaMock,
  downloadPrivateSavedFileMock,
} = vi.hoisted(() => ({
  downloadPrivateInventoryMediaMock: vi.fn(),
  downloadPrivateMediaMock: vi.fn(),
  downloadPrivateSavedFileMock: vi.fn(),
}));

vi.mock('../outbound/media.js', () => ({
  downloadPrivateInventoryMedia: downloadPrivateInventoryMediaMock,
  downloadPrivateMedia: downloadPrivateMediaMock,
  downloadPrivateSavedFile: downloadPrivateSavedFileMock,
}));

beforeEach(() => {
  downloadPrivateInventoryMediaMock
    .mockReset()
    .mockResolvedValue(Buffer.from('image'));
  downloadPrivateMediaMock.mockReset().mockResolvedValue(Buffer.from('image'));
  downloadPrivateSavedFileMock
    .mockReset()
    .mockResolvedValue(Buffer.from('image'));
});

const messageId = 'f7730000-0000-4000-8000-000000000001';

function messageEditJob(
  attempts = 1,
  maxAttempts = 3,
  body?: string,
  caption?: string,
  type?: string,
): Job {
  return {
    id: 'f7730000-0000-4000-8000-000000000002',
    type: 'message.edit',
    payload: {
      message_id: messageId,
      ...(body === undefined ? {} : { body }),
      ...(caption === undefined ? {} : { caption }),
      ...(type === undefined ? {} : { type }),
    },
    attempts,
    max_attempts: maxAttempts,
  };
}

function context(
  query: ReturnType<typeof vi.fn>,
  provider: ChannelProvider | null,
  config: JobContext['config'] = null,
) {
  return {
    logger: pino({ enabled: false }),
    pool: { query } as unknown as Pool,
    provider,
    config,
  } satisfies JobContext;
}

describe('handleMessageEdit', () => {
  it('loads the message and recipient and calls the provider edit API', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          provider_message_id: 'provider-message-1',
          type: 'text',
          body: 'Updated text',
          caption: null,
          deleted_at: null,
          wa_jid: null,
          phone_e164: '+5511991234567',
        },
      ],
    });
    const provider = { editMessage: vi.fn().mockResolvedValue(undefined) };

    await handleMessageEdit(
      messageEditJob(),
      context(query, provider as unknown as ChannelProvider),
    );

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('contact.phone_e164'),
      [messageId],
    );
    expect(provider.editMessage).toHaveBeenCalledWith(
      '5511991234567@s.whatsapp.net',
      'provider-message-1',
      { type: 'text', body: 'Updated text' },
    );
  });

  it('skips a body snapshot when the row contains newer text', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          provider_message_id: 'provider-message-1',
          type: 'text',
          body: 'Correction C',
          caption: null,
          deleted_at: null,
          wa_jid: null,
          phone_e164: '+5511991234567',
        },
      ],
    });
    const provider = { editMessage: vi.fn().mockResolvedValue(undefined) };

    await handleMessageEdit(
      messageEditJob(1, 3, 'Correction B'),
      context(query, provider as unknown as ChannelProvider),
    );

    expect(provider.editMessage).not.toHaveBeenCalled();
  });

  it('does not retry an older failed edit after a newer edit succeeds', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            provider_message_id: 'provider-message-1',
            type: 'text',
            body: 'Correction A',
            caption: null,
            deleted_at: null,
            wa_jid: null,
            phone_e164: '+5511991234567',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            provider_message_id: 'provider-message-1',
            type: 'text',
            body: 'Correction B',
            caption: null,
            deleted_at: null,
            wa_jid: null,
            phone_e164: '+5511991234567',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            provider_message_id: 'provider-message-1',
            type: 'text',
            body: 'Correction B',
            caption: null,
            deleted_at: null,
            wa_jid: null,
            phone_e164: '+5511991234567',
          },
        ],
      });
    const provider = {
      editMessage: vi
        .fn()
        .mockRejectedValueOnce(new Error('edit A failed'))
        .mockResolvedValueOnce(undefined),
    };
    const jobContext = context(query, provider as unknown as ChannelProvider);

    await expect(
      handleMessageEdit(messageEditJob(1, 3, 'Correction A'), jobContext),
    ).rejects.toThrow('edit A failed');
    await handleMessageEdit(messageEditJob(1, 3, 'Correction B'), jobContext);
    await handleMessageEdit(messageEditJob(2, 3, 'Correction A'), jobContext);

    expect(provider.editMessage).toHaveBeenCalledTimes(2);
    expect(provider.editMessage).toHaveBeenNthCalledWith(
      1,
      '5511991234567@s.whatsapp.net',
      'provider-message-1',
      { type: 'text', body: 'Correction A' },
    );
    expect(provider.editMessage).toHaveBeenNthCalledWith(
      2,
      '5511991234567@s.whatsapp.net',
      'provider-message-1',
      { type: 'text', body: 'Correction B' },
    );
  });

  it('marks the message after its final failed attempt', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            provider_message_id: 'provider-message-1',
            type: 'text',
            body: 'Updated text',
            caption: null,
            deleted_at: null,
            wa_jid: '5511991234567@s.whatsapp.net',
            phone_e164: null,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });
    const provider = {
      editMessage: vi.fn().mockRejectedValue(new Error('edit delivery failed')),
    };

    await expect(
      handleMessageEdit(
        messageEditJob(3, 3),
        context(query, provider as unknown as ChannelProvider),
      ),
    ).rejects.toThrow('edit delivery failed');

    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("set error = 'edit_failed'"),
      [messageId],
    );
  });

  it('sends media caption edits and skips jobs for deleted messages', async () => {
    const config = {
      SUPABASE_URL: 'https://supabase.example',
      SUPABASE_SERVICE_ROLE_KEY: 'local-service-role',
    } as NonNullable<JobContext['config']>;
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            provider_message_id: 'provider-image-1',
            type: 'image',
            body: null,
            caption: 'Nova legenda',
            deleted_at: null,
            media_path: 'source-conversation/photo.jpg',
            media_mime: 'image/jpeg',
            media_size: 1024,
            media_duration_s: null,
            media_file_name: 'photo.jpg',
            wa_jid: null,
            phone_e164: '+5511991234567',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            provider_message_id: 'provider-image-1',
            type: 'image',
            body: null,
            caption: 'Nova legenda',
            deleted_at: new Date(),
            media_path: 'source-conversation/photo.jpg',
            media_mime: 'image/jpeg',
            media_size: 1024,
            media_duration_s: null,
            media_file_name: 'photo.jpg',
            wa_jid: null,
            phone_e164: '+5511991234567',
          },
        ],
      });
    const provider = { editMessage: vi.fn().mockResolvedValue(undefined) };
    const jobContext = context(
      query,
      provider as unknown as ChannelProvider,
      config,
    );

    await handleMessageEdit(
      messageEditJob(1, 3, undefined, 'Nova legenda', 'image'),
      jobContext,
    );
    await handleMessageEdit(
      messageEditJob(1, 3, undefined, 'Nova legenda', 'image'),
      jobContext,
    );

    expect(provider.editMessage).toHaveBeenCalledTimes(1);
    expect(provider.editMessage).toHaveBeenCalledWith(
      '5511991234567@s.whatsapp.net',
      'provider-image-1',
      {
        type: 'image',
        caption: 'Nova legenda',
        buffer: Buffer.from('image'),
        mimeType: 'image/jpeg',
      },
    );
    expect(downloadPrivateMediaMock).toHaveBeenCalledWith({
      supabaseUrl: 'https://supabase.example',
      serviceRoleKey: 'local-service-role',
      conversationId: 'source-conversation',
      mediaPath: 'source-conversation/photo.jpg',
      mediaSize: 1024,
    });
  });

  it('loads gallery media from inventory storage for caption edits', async () => {
    const config = {
      SUPABASE_URL: 'https://supabase.example',
      SUPABASE_SERVICE_ROLE_KEY: 'local-service-role',
    } as NonNullable<JobContext['config']>;
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          provider_message_id: 'provider-image-2',
          type: 'image',
          body: null,
          caption: 'Nova legenda',
          deleted_at: null,
          media_path: null,
          media_mime: 'image/jpeg',
          media_size: null,
          media_duration_s: null,
          media_file_name: null,
          source_media_path:
            'products/00000000-0000-4000-8000-000000000001/photo.jpg',
          saved_file_path: null,
          wa_jid: null,
          phone_e164: '+5511991234567',
        },
      ],
    });
    const provider = { editMessage: vi.fn().mockResolvedValue(undefined) };

    await handleMessageEdit(
      messageEditJob(1, 3, undefined, 'Nova legenda', 'image'),
      context(query, provider as unknown as ChannelProvider, config),
    );

    expect(downloadPrivateInventoryMediaMock).toHaveBeenCalledWith({
      supabaseUrl: 'https://supabase.example',
      serviceRoleKey: 'local-service-role',
      storagePath: 'products/00000000-0000-4000-8000-000000000001/photo.jpg',
      mediaSize: null,
    });
    expect(provider.editMessage).toHaveBeenCalledWith(
      '5511991234567@s.whatsapp.net',
      'provider-image-2',
      expect.objectContaining({ type: 'image', caption: 'Nova legenda' }),
    );
  });

  it('loads saved-file media for caption edits', async () => {
    const config = {
      SUPABASE_URL: 'https://supabase.example',
      SUPABASE_SERVICE_ROLE_KEY: 'local-service-role',
    } as NonNullable<JobContext['config']>;
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          provider_message_id: 'provider-document-1',
          type: 'document',
          body: null,
          caption: 'Nova legenda',
          deleted_at: null,
          media_path: null,
          media_mime: 'application/pdf',
          media_size: 2048,
          media_duration_s: null,
          media_file_name: 'manual.pdf',
          source_media_path: null,
          saved_file_path: '00000000-0000-4000-8000-000000000002.pdf',
          wa_jid: null,
          phone_e164: '+5511991234567',
        },
      ],
    });
    const provider = { editMessage: vi.fn().mockResolvedValue(undefined) };

    await handleMessageEdit(
      messageEditJob(1, 3, undefined, 'Nova legenda', 'document'),
      context(query, provider as unknown as ChannelProvider, config),
    );

    expect(downloadPrivateSavedFileMock).toHaveBeenCalledWith({
      supabaseUrl: 'https://supabase.example',
      serviceRoleKey: 'local-service-role',
      storagePath: '00000000-0000-4000-8000-000000000002.pdf',
      mediaSize: 2048,
    });
    expect(provider.editMessage).toHaveBeenCalledWith(
      '5511991234567@s.whatsapp.net',
      'provider-document-1',
      expect.objectContaining({
        type: 'document',
        caption: 'Nova legenda',
        fileName: 'manual.pdf',
      }),
    );
  });

  it('converts numeric database values for video caption edits', async () => {
    const config = {
      SUPABASE_URL: 'https://supabase.example',
      SUPABASE_SERVICE_ROLE_KEY: 'local-service-role',
    } as NonNullable<JobContext['config']>;
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          provider_message_id: 'provider-video-1',
          type: 'video',
          body: null,
          caption: 'Nova legenda',
          deleted_at: null,
          media_path: 'source-conversation/clip.mp4',
          media_mime: 'video/mp4',
          media_size: '4096',
          media_duration_s: '3.500',
          media_file_name: 'clip.mp4',
          source_media_path: null,
          saved_file_path: null,
          wa_jid: null,
          phone_e164: '+5511991234567',
        },
      ],
    });
    const provider = { editMessage: vi.fn().mockResolvedValue(undefined) };

    await handleMessageEdit(
      messageEditJob(1, 3, undefined, 'Nova legenda', 'video'),
      context(query, provider as unknown as ChannelProvider, config),
    );

    expect(downloadPrivateMediaMock).toHaveBeenCalledWith(
      expect.objectContaining({ mediaSize: '4096' }),
    );
    expect(provider.editMessage).toHaveBeenCalledWith(
      '5511991234567@s.whatsapp.net',
      'provider-video-1',
      expect.objectContaining({
        type: 'video',
        caption: 'Nova legenda',
        seconds: 3.5,
      }),
    );
  });
});
