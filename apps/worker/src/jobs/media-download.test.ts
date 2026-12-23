import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import type { AddressInfo } from 'node:net';
import pino from 'pino';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { ChannelProvider, ProviderMediaRef } from '../channel/types.js';
import { parseConfig } from '../config.js';
import { NonRetryableError } from '../errors.js';
import type { Job } from './runner.js';
import { handleMediaDownload, MAX_MEDIA_BYTES } from './media-download.js';

const messageId = 'f7230000-0000-4000-8000-000000000001';
const conversationId = 'f7230000-0000-4000-8000-000000000002';
const mediaRef: ProviderMediaRef = { provider: 'fake', id: 'image-1' };
const config = parseConfig({
  DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_SERVICE_ROLE_KEY: 'local-test-service-role',
});

function mediaJob(attempts = 1, maxAttempts = 3): Job {
  return {
    id: 'f7230000-0000-4000-8000-000000000003',
    type: 'media.download',
    payload: { messageId, ref: mediaRef, mime: 'image/png' },
    attempts,
    max_attempts: maxAttempts,
  };
}

function fakePool() {
  const query = vi.fn();
  query.mockResolvedValueOnce({ rows: [{ conversation_id: conversationId }] });
  query.mockResolvedValue({ rows: [] });
  return { pool: { query } as unknown as Pool, query };
}

describe('handleMediaDownload', () => {
  it('uses the 50 MiB Storage limit', () => {
    expect(MAX_MEDIA_BYTES).toBe(50 * 1024 * 1024);
  });

  it('uploads media to its conversation path and marks it ready', async () => {
    const server = createServer();
    let requestPath = '';
    let requestHeaders: Record<string, string | string[] | undefined> = {};
    let uploaded = Buffer.alloc(0);
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const address = server.address() as AddressInfo;
    server.on('request', async (request, response) => {
      requestPath = request.url ?? '';
      requestHeaders = request.headers;
      const chunks: Buffer[] = [];
      for await (const chunk of request) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      uploaded = Buffer.concat(chunks);
      response.writeHead(200).end('{}');
    });

    const { pool, query } = fakePool();
    const provider = {
      downloadMedia: vi
        .fn()
        .mockResolvedValue(Readable.from([Buffer.from('image bytes')])),
    } as unknown as ChannelProvider;

    try {
      await handleMediaDownload(mediaJob(), {
        logger: pino({ enabled: false }),
        pool,
        provider,
        config: {
          ...config,
          SUPABASE_URL: `http://127.0.0.1:${address.port}`,
        },
      });
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }

    expect(requestPath).toBe(
      `/storage/v1/object/media/${conversationId}/${messageId}.png`,
    );
    expect(requestHeaders['content-type']).toBe('image/png');
    expect(requestHeaders['x-upsert']).toBe('true');
    expect(uploaded).toEqual(Buffer.from('image bytes'));
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("media_status = 'ready'"),
      [messageId, `${conversationId}/${messageId}.png`, uploaded.length],
    );
  });

  it('deletes the uploaded object when the message row is gone', async () => {
    const server = createServer();
    const requests: string[] = [];
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const address = server.address() as AddressInfo;
    server.on('request', async (request, response) => {
      requests.push(`${request.method} ${request.url}`);
      request.resume();
      await new Promise<void>((resolve) => request.on('end', resolve));
      response.writeHead(200).end('{}');
    });

    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ conversation_id: conversationId }] })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const pool = { query } as unknown as Pool;
    const provider = {
      downloadMedia: vi
        .fn()
        .mockResolvedValue(Readable.from([Buffer.from('image bytes')])),
    } as unknown as ChannelProvider;
    const objectPath = `${conversationId}/${messageId}.png`;

    try {
      await handleMediaDownload(mediaJob(), {
        logger: pino({ enabled: false }),
        pool,
        provider,
        config: {
          ...config,
          SUPABASE_URL: `http://127.0.0.1:${address.port}`,
        },
      });
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }

    expect(requests).toEqual([
      `POST /storage/v1/object/media/${objectPath}`,
      `DELETE /storage/v1/object/media/${objectPath}`,
    ]);
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('stores completed media with deleted content after the message is revoked', async () => {
    const server = createServer();
    const requests: string[] = [];
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const address = server.address() as AddressInfo;
    server.on('request', async (request, response) => {
      requests.push(`${request.method} ${request.url}`);
      request.resume();
      await new Promise<void>((resolve) => request.on('end', resolve));
      response.writeHead(200).end('{}');
    });

    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [{ conversation_id: conversationId }] })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });
    const pool = { query } as unknown as Pool;
    const provider = {
      downloadMedia: vi
        .fn()
        .mockResolvedValue(Readable.from([Buffer.from('image bytes')])),
    } as unknown as ChannelProvider;
    const objectPath = `${conversationId}/${messageId}.png`;

    try {
      await handleMediaDownload(mediaJob(), {
        logger: pino({ enabled: false }),
        pool,
        provider,
        config: {
          ...config,
          SUPABASE_URL: `http://127.0.0.1:${address.port}`,
        },
      });
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }

    expect(requests).toEqual([
      `POST /storage/v1/object/media/${objectPath}`,
    ]);
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('where id = $1 and deleted_at is null'),
      [messageId, objectPath, Buffer.byteLength('image bytes')],
    );
    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('update public.message_deleted_contents'),
      [messageId, objectPath, 'image/png', Buffer.byteLength('image bytes')],
    );
    expect(query.mock.calls[2]?.[0]).toContain(
      'and message.deleted_at is not null',
    );
  });

  it('marks over-limit media as too large without uploading', async () => {
    const { pool, query } = fakePool();
    const provider = {
      downloadMedia: vi
        .fn()
        .mockResolvedValue(Readable.from([Buffer.alloc(MAX_MEDIA_BYTES + 1)])),
    } as unknown as ChannelProvider;

    await handleMediaDownload(mediaJob(), {
      logger: pino({ enabled: false }),
      pool,
      provider,
      config,
    });

    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("error = 'too large'"),
      [messageId],
    );
  });

  it('marks terminal download failures before rethrowing', async () => {
    const { pool, query } = fakePool();
    const provider = {
      downloadMedia: vi.fn().mockRejectedValue(new Error('download failed')),
    } as unknown as ChannelProvider;

    await expect(
      handleMediaDownload(mediaJob(3, 3), {
        logger: pino({ enabled: false }),
        pool,
        provider,
        config,
      }),
    ).rejects.toThrow('download failed');

    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("media_status = 'failed'"),
      [messageId, 'download failed'],
    );
  });

  it('marks invalid media paths failed without retrying the job', async () => {
    const { pool, query } = fakePool();
    const provider = {
      downloadMedia: vi
        .fn()
        .mockRejectedValue(new NonRetryableError('invalid media path')),
    } as unknown as ChannelProvider;

    await expect(
      handleMediaDownload(mediaJob(1, 3), {
        logger: pino({ enabled: false }),
        pool,
        provider,
        config,
      }),
    ).resolves.toBeUndefined();

    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("media_status = 'failed'"),
      [messageId, 'invalid media path'],
    );
  });
});
