import { z } from 'zod';
import type { JobHandler } from './runner.js';

const mediaPurgePayloadSchema = z.object({
  bucket: z.literal('media'),
  paths: z.array(
    z
      .string()
      .min(1)
      .refine(
        (path) =>
          !path.startsWith('/') &&
          !path
            .split('/')
            .some(
              (segment) =>
                segment === '' || segment === '.' || segment === '..',
            ),
        'Invalid media path.',
      ),
  ),
});

export const MEDIA_PURGE_BATCH_SIZE = 100;

export const handleMediaPurge: JobHandler = async (job, { logger, config }) => {
  const payload = mediaPurgePayloadSchema.safeParse(job.payload);
  if (!payload.success) {
    throw new Error('Invalid media.purge payload.');
  }
  if (!config?.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Supabase Storage credentials are not configured.');
  }

  const paths = [...new Set(payload.data.paths)];
  if (paths.length === 0) return;

  const storageUrl =
    `${config.SUPABASE_URL.replace(/\/+$/, '')}` +
    `/storage/v1/object/${payload.data.bucket}`;

  for (
    let offset = 0;
    offset < paths.length;
    offset += MEDIA_PURGE_BATCH_SIZE
  ) {
    const prefixes = paths.slice(offset, offset + MEDIA_PURGE_BATCH_SIZE);
    const response = await fetch(storageUrl, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: config.SUPABASE_SERVICE_ROLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes }),
    });

    if (response.status === 404) continue;
    if (!response.ok) {
      throw new Error(
        `Storage purge failed (${response.status}): ${await response.text()}`,
      );
    }
  }

  logger.info({ pathCount: paths.length }, 'media.purge handled');
};
