import pino from 'pino';
import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseConfig } from '../config.js';
import type { Job } from './runner.js';
import { handleMediaPurge, MEDIA_PURGE_BATCH_SIZE } from './media-purge.js';

const config = parseConfig({
  DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_SERVICE_ROLE_KEY: 'local-test-service-role',
});

function purgeJob(paths: string[]): Job {
  return {
    id: 'f7230000-0000-4000-8000-000000000003',
    type: 'media.purge',
    payload: { bucket: 'media', paths },
    attempts: 1,
    max_attempts: 3,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('handleMediaPurge', () => {
  it('deletes storage paths in batches of 100', async () => {
    const paths = Array.from(
      { length: MEDIA_PURGE_BATCH_SIZE + 1 },
      (_, index) => `conversation/${index}.jpg`,
    );
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 200 }));
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const logger = pino({ enabled: false });
    vi.stubGlobal('fetch', fetchMock);

    await handleMediaPurge(purgeJob(paths), {
      logger,
      pool: { query } as unknown as Pool,
      provider: null,
      config,
    });

    const url = 'http://127.0.0.1:54321/storage/v1/object/media';
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('is_message_media_path_referenced'),
      [paths],
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      url,
      expect.objectContaining({
        method: 'DELETE',
        headers: {
          Authorization: 'Bearer local-test-service-role',
          apikey: 'local-test-service-role',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: paths.slice(0, 100) }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      url,
      expect.objectContaining({
        body: JSON.stringify({ prefixes: paths.slice(100) }),
      }),
    );
  });

  it('treats missing storage objects as success', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    const query = vi.fn().mockResolvedValue({ rows: [] });
    await expect(
      handleMediaPurge(purgeJob(['conversation/missing.jpg']), {
        logger: pino({ enabled: false }),
        pool: { query } as unknown as Pool,
        provider: null,
        config,
      }),
    ).resolves.toBeUndefined();
  });

  it('throws other storage failures so the job can retry', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('temporary failure', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);

    const query = vi.fn().mockResolvedValue({ rows: [] });
    await expect(
      handleMediaPurge(purgeJob(['conversation/retry.jpg']), {
        logger: pino({ enabled: false }),
        pool: { query } as unknown as Pool,
        provider: null,
        config,
      }),
    ).rejects.toThrow('Storage purge failed (503): temporary failure');
  });

  it('rejects invalid paths before making a request', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    const query = vi.fn();

    await expect(
      handleMediaPurge(purgeJob(['../other-contact/private.jpg']), {
        logger: pino({ enabled: false }),
        pool: { query } as unknown as Pool,
        provider: null,
        config,
      }),
    ).rejects.toThrow('Invalid media.purge payload.');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });

  it('skips media paths still referenced by live or deleted messages', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const query = vi.fn().mockResolvedValue({
      rows: [{ path: 'conversation/reused.jpg' }],
    });
    const paths = ['conversation/reused.jpg', 'conversation/orphan.jpg'];

    await handleMediaPurge(purgeJob(paths), {
      logger: pino({ enabled: false }),
      pool: { query } as unknown as Pool,
      provider: null,
      config,
    });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('is_message_media_path_referenced'),
      [paths],
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/storage/v1/object/media'),
      expect.objectContaining({
        body: JSON.stringify({ prefixes: ['conversation/orphan.jpg'] }),
      }),
    );
  });
});
