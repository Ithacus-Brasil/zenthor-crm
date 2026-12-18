import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { NonRetryableError } from '../errors.js';
import {
  buildOutboundMediaContent,
  convertAudioToOgg,
  downloadPrivateInventoryMedia,
  downloadPrivateMedia,
  downloadPrivateSavedFile,
  FFMPEG_TIMEOUT_MS,
  MAX_OUTBOUND_MEDIA_BYTES,
  runFfmpeg,
  uploadPrivateMedia,
} from './media.js';

describe('outbound media helpers', () => {
  it('downloads private media with the service-role bearer token', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(new Uint8Array([1, 2, 3])));

    const result = await downloadPrivateMedia({
      supabaseUrl: 'http://127.0.0.1:54321/',
      serviceRoleKey: 'service-role-token',
      conversationId: 'conversation-1',
      mediaPath: 'conversation-1/media-1.jpg',
      mediaSize: 3,
      fetcher,
    });

    expect(result).toEqual(Buffer.from([1, 2, 3]));
    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:54321/storage/v1/object/media/conversation-1/media-1.jpg',
      {
        headers: {
          Authorization: 'Bearer service-role-token',
          apikey: 'service-role-token',
        },
      },
    );
  });

  it('uploads message media with service-role credentials and upsert enabled', async () => {
    const buffer = Buffer.from([1, 2, 3]);
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 200 }));

    await uploadPrivateMedia({
      supabaseUrl: 'http://127.0.0.1:54321/',
      serviceRoleKey: 'service-role-token',
      conversationId: 'conversation-1',
      mediaPath: 'conversation-1/message-1.jpg',
      buffer,
      mimeType: 'image/jpeg',
      fetcher,
    });

    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:54321/storage/v1/object/media/conversation-1/message-1.jpg',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer service-role-token',
          apikey: 'service-role-token',
          'Content-Type': 'image/jpeg',
          'x-upsert': 'true',
        },
        body: buffer,
      },
    );
  });

  it('downloads inventory media from its separate private bucket', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(new Uint8Array([4, 5, 6])));

    const result = await downloadPrivateInventoryMedia({
      supabaseUrl: 'http://127.0.0.1:54321/',
      serviceRoleKey: 'service-role-token',
      storagePath: 'products/123e4567-e89b-12d3-a456-426614174000/photo_01.jpg',
      mediaSize: 3,
      fetcher,
    });

    expect(result).toEqual(Buffer.from([4, 5, 6]));
    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:54321/storage/v1/object/inventory/products/123e4567-e89b-12d3-a456-426614174000/photo_01.jpg',
      {
        headers: {
          Authorization: 'Bearer service-role-token',
          apikey: 'service-role-token',
        },
      },
    );
  });

  it('downloads saved files from their private bucket', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(new Uint8Array([7, 8, 9])));

    const result = await downloadPrivateSavedFile({
      supabaseUrl: 'http://127.0.0.1:54321/',
      serviceRoleKey: 'service-role-token',
      storagePath: '123e4567-e89b-12d3-a456-426614174000.pdf',
      mediaSize: 3,
      fetcher,
    });

    expect(result).toEqual(Buffer.from([7, 8, 9]));
    expect(fetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:54321/storage/v1/object/files/123e4567-e89b-12d3-a456-426614174000.pdf',
      {
        headers: {
          Authorization: 'Bearer service-role-token',
          apikey: 'service-role-token',
        },
      },
    );
  });

  it('rejects paths outside the message conversation and media above 50 MB', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const storage = {
      supabaseUrl: 'http://127.0.0.1:54321',
      serviceRoleKey: 'service-role-token',
      conversationId: 'conversation-1',
      mediaPath: 'conversation-2/media-1.jpg',
      mediaSize: null,
      fetcher,
    };

    await expect(downloadPrivateMedia(storage)).rejects.toThrow(
      'Invalid outbound media path.',
    );
    await expect(
      downloadPrivateMedia({
        ...storage,
        mediaPath: 'conversation-1/media-1.jpg',
        mediaSize: String(MAX_OUTBOUND_MEDIA_BYTES + 1),
      }),
    ).rejects.toThrow('Outbound media exceeds 50 MB.');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('rejects invalid inventory paths and oversized inventory objects', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const storage = {
      supabaseUrl: 'http://127.0.0.1:54321',
      serviceRoleKey: 'service-role-token',
      storagePath: 'products/../photo.jpg',
      mediaSize: null,
      fetcher,
    };

    await expect(downloadPrivateInventoryMedia(storage)).rejects.toThrow(
      'Invalid outbound inventory media path.',
    );
    await expect(
      downloadPrivateInventoryMedia({
        ...storage,
        storagePath: 'products/123e4567-e89b-12d3-a456-426614174000/photo.jpg',
        mediaSize: MAX_OUTBOUND_MEDIA_BYTES + 1,
      }),
    ).rejects.toThrow('Outbound media exceeds 50 MB.');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('rejects invalid saved file paths and oversized saved files', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const storage = {
      supabaseUrl: 'http://127.0.0.1:54321',
      serviceRoleKey: 'service-role-token',
      storagePath: '../unsafe.pdf',
      mediaSize: null,
      fetcher,
    };

    await expect(downloadPrivateSavedFile(storage)).rejects.toThrow(
      'Invalid outbound saved file path.',
    );
    await expect(
      downloadPrivateSavedFile({
        ...storage,
        storagePath: '123e4567-e89b-12d3-a456-426614174000.pdf',
        mediaSize: MAX_OUTBOUND_MEDIA_BYTES + 1,
      }),
    ).rejects.toThrow('Outbound media exceeds 50 MB.');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('rejects a Storage response whose declared size exceeds the limit', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, {
        headers: {
          'content-length': String(MAX_OUTBOUND_MEDIA_BYTES + 1),
        },
      }),
    );

    await expect(
      downloadPrivateMedia({
        supabaseUrl: 'http://127.0.0.1:54321',
        serviceRoleKey: 'service-role-token',
        conversationId: 'conversation-1',
        mediaPath: 'conversation-1/media-1.jpg',
        mediaSize: null,
        fetcher,
      }),
    ).rejects.toThrow('Outbound media exceeds 50 MB.');
  });

  it('kills a stalled ffmpeg process and marks the timeout non-retryable', async () => {
    vi.useFakeTimers();
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: vi.fn(() => true),
    });
    const spawnProcess = vi.fn(
      () => child,
    ) as unknown as typeof import('node:child_process').spawn;
    const pending = runFfmpeg(
      Buffer.from('webm'),
      ['-i', 'pipe:0'],
      spawnProcess,
    );
    const rejection = expect(pending).rejects.toMatchObject({
      message: 'media_conversion_timeout',
      name: 'NonRetryableError',
    });

    await vi.advanceTimersByTimeAsync(FFMPEG_TIMEOUT_MS);
    await rejection;

    expect(child.kill).toHaveBeenCalledWith('SIGKILL');
    vi.useRealTimers();
  });

  it('copies webm Opus first and falls back to the requested Ogg transcode', async () => {
    const runner = vi
      .fn()
      .mockRejectedValueOnce(new Error('copy failed'))
      .mockResolvedValueOnce(Buffer.from('converted'));

    await expect(
      convertAudioToOgg(Buffer.from('webm'), 'audio/webm; codecs=opus', runner),
    ).resolves.toEqual(Buffer.from('converted'));
    expect(runner).toHaveBeenNthCalledWith(1, Buffer.from('webm'), [
      '-i',
      'pipe:0',
      '-vn',
      '-c:a',
      'copy',
      '-f',
      'ogg',
      'pipe:1',
    ]);
    expect(runner).toHaveBeenNthCalledWith(2, Buffer.from('webm'), [
      '-i',
      'pipe:0',
      '-vn',
      '-c:a',
      'libopus',
      '-b:a',
      '32k',
      '-ac',
      '1',
      '-ar',
      '48000',
      '-f',
      'ogg',
      'pipe:1',
    ]);
  });

  it('does not retry a non-retryable ffmpeg timeout with a fallback conversion', async () => {
    const timeoutError = new NonRetryableError('media_conversion_timeout');
    const runner = vi.fn().mockRejectedValue(timeoutError);

    await expect(
      convertAudioToOgg(Buffer.from('webm'), 'audio/webm; codecs=opus', runner),
    ).rejects.toBe(timeoutError);
    expect(runner).toHaveBeenCalledOnce();
  });

  it('keeps Ogg audio unchanged and maps audio, documents, and images', async () => {
    const audio = Buffer.from('ogg');
    await expect(
      convertAudioToOgg(audio, 'audio/ogg; codecs=opus', vi.fn()),
    ).resolves.toBe(audio);

    await expect(
      buildOutboundMediaContent({
        type: 'audio',
        buffer: audio,
        mimeType: 'audio/ogg',
        caption: null,
        durationS: 3,
        fileName: 'voice.ogg',
      }),
    ).resolves.toEqual({
      type: 'audio',
      media: {
        buffer: audio,
        mimeType: 'audio/ogg; codecs=opus',
        seconds: 3,
      },
    });
    await expect(
      buildOutboundMediaContent({
        type: 'document',
        buffer: Buffer.from('pdf'),
        mimeType: 'application/pdf',
        caption: 'Documento',
        durationS: null,
        fileName: 'folder/contrato.pdf',
      }),
    ).resolves.toEqual({
      type: 'document',
      media: {
        buffer: Buffer.from('pdf'),
        mimeType: 'application/pdf',
        fileName: 'contrato.pdf',
      },
      caption: 'Documento',
    });
    await expect(
      buildOutboundMediaContent({
        type: 'image',
        buffer: Buffer.from('image'),
        mimeType: 'image/jpeg',
        caption: 'Legenda',
        durationS: null,
        fileName: 'photo.jpg',
      }),
    ).resolves.toEqual({
      type: 'image',
      media: {
        buffer: Buffer.from('image'),
        mimeType: 'image/jpeg',
      },
      caption: 'Legenda',
    });
  });
});
