import type { Readable } from 'node:stream';
import type { ProviderMediaRef } from '../channel/types.js';
import { NonRetryableError } from '../errors.js';
import type { JobHandler } from './runner.js';

export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'audio/aac': 'aac',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/3gpp': '3gp',
  'video/mp4': 'mp4',
};

type MediaDownloadPayload = {
  messageId: string;
  ref: ProviderMediaRef;
  mime: string;
};

async function collectMedia(
  stream: Readable,
): Promise<{ buffer: Buffer; tooLarge: false } | { tooLarge: true }> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_MEDIA_BYTES) {
      stream.destroy();
      return { tooLarge: true };
    }
    chunks.push(buffer);
  }

  return { buffer: Buffer.concat(chunks, size), tooLarge: false };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const handleMediaDownload: JobHandler = async (
  job,
  { logger, pool, provider, config },
) => {
  const payload = job.payload as Partial<MediaDownloadPayload>;
  const messageId = payload.messageId;
  const mime = payload.mime;
  const ref = payload.ref;

  if (typeof messageId !== 'string' || messageId.length === 0) {
    throw new Error('Invalid media.download payload.');
  }

  try {
    if (typeof mime !== 'string' || mime.length === 0 || !ref) {
      throw new Error('Invalid media.download payload.');
    }
    if (!provider) throw new Error('Channel provider is not ready.');
    if (!config?.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error('Supabase Storage credentials are not configured.');
    }

    const { rows } = await pool.query<{ conversation_id: string }>(
      `select conversation_id
       from public.messages
       where id = $1`,
      [messageId],
    );
    const conversationId = rows[0]?.conversation_id;
    if (!conversationId) throw new Error('Media message was not found.');

    const stream = await provider.downloadMedia(ref);
    const result = await collectMedia(stream);
    if (result.tooLarge) {
      await pool.query(
        `update public.messages
         set media_status = 'failed', error = 'too large',
             updated_at = pg_catalog.now()
         where id = $1`,
        [messageId],
      );
      return;
    }

    const extension =
      EXTENSIONS[mime.split(';', 1)[0]!.trim().toLowerCase()] ?? 'bin';
    const path = `${conversationId}/${messageId}.${extension}`;
    const objectPath = path
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    const storageUrl =
      `${config.SUPABASE_URL.replace(/\/+$/, '')}` +
      `/storage/v1/object/media/${objectPath}`;
    const response = await fetch(storageUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`,
        apikey: config.SUPABASE_SERVICE_ROLE_KEY,
        'Content-Type': mime,
        'x-upsert': 'true',
      },
      body: result.buffer,
    });
    if (!response.ok) {
      const responseText = await response.text();
      throw new Error(
        `Storage upload failed (${response.status}): ${responseText}`,
      );
    }

    const messageUpdate = await pool.query(
      `update public.messages
       set media_path = $2, media_size = $3, media_status = 'ready',
           error = null, updated_at = pg_catalog.now()
       where id = $1 and deleted_at is null`,
      [messageId, path, result.buffer.length],
    );
    if (messageUpdate.rowCount === 0) {
      const deletedContentUpdate = await pool.query(
        `update public.message_deleted_contents as deleted_content
         set media_path = $2, media_mime = $3, media_size = $4
         from public.messages as message
         where deleted_content.message_id = $1
           and message.id = deleted_content.message_id
           and message.deleted_at is not null`,
        [messageId, path, mime, result.buffer.length],
      );
      if (deletedContentUpdate.rowCount !== 1) {
        const cleanupResponse = await fetch(storageUrl, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`,
            apikey: config.SUPABASE_SERVICE_ROLE_KEY,
          },
        });
        if (!cleanupResponse.ok) {
          throw new Error(
            `Storage cleanup failed (${cleanupResponse.status}).`,
          );
        }
      }
    }
  } catch (error) {
    if (error instanceof NonRetryableError) {
      await pool.query(
        `update public.messages
         set media_status = 'failed', error = $2,
             updated_at = pg_catalog.now()
         where id = $1`,
        [messageId, error.message],
      );
      return;
    }
    if (job.attempts >= job.max_attempts) {
      try {
        await pool.query(
          `update public.messages
           set media_status = 'failed', error = $2,
               updated_at = pg_catalog.now()
           where id = $1`,
          [messageId, errorMessage(error)],
        );
      } catch (updateError) {
        logger.error(
          { err: updateError, jobId: job.id, messageId },
          'Unable to mark media message as failed',
        );
      }
    }
    throw error;
  }
};
