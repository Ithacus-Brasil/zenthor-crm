import { spawn } from 'node:child_process';
import { basename } from 'node:path';
import { NonRetryableError } from '../errors.js';
import type { OutboundContent } from '../channel/types.js';

export const MAX_OUTBOUND_MEDIA_BYTES = 50 * 1024 * 1024;
export const FFMPEG_TIMEOUT_MS = 60_000;

type MediaType = 'image' | 'video' | 'audio' | 'document';

type MediaStorageOptions = {
  supabaseUrl: string;
  serviceRoleKey: string;
  conversationId: string;
  mediaPath: string;
  mediaSize: number | string | null;
  fetcher?: typeof fetch;
};

type InventoryStorageOptions = {
  supabaseUrl: string;
  serviceRoleKey: string;
  storagePath: string;
  mediaSize: number | string | null;
  fetcher?: typeof fetch;
};

type SavedFileStorageOptions = {
  supabaseUrl: string;
  serviceRoleKey: string;
  storagePath: string;
  mediaSize: number | string | null;
  fetcher?: typeof fetch;
};

type UploadMediaOptions = {
  supabaseUrl: string;
  serviceRoleKey: string;
  conversationId: string;
  mediaPath: string;
  buffer: Buffer;
  mimeType: string;
  fetcher?: typeof fetch;
};

type PrivateObjectOptions = {
  supabaseUrl: string;
  serviceRoleKey: string;
  objectPath: string;
  mediaSize: number | string | null;
  fetcher?: typeof fetch;
};

type FfmpegRunner = (
  buffer: Buffer,
  args: readonly string[],
) => Promise<Buffer>;

type OutboundMediaOptions = {
  type: MediaType;
  buffer: Buffer;
  mimeType: string;
  caption: string | null;
  durationS: number | null;
  fileName: string;
};

export async function runFfmpeg(
  buffer: Buffer,
  args: readonly string[],
  spawnProcess: typeof spawn = spawn,
) {
  return new Promise<Buffer>((resolve, reject) => {
    const child = spawnProcess('ffmpeg', [...args], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    let timeout: ReturnType<typeof setTimeout> | null = null;
    const clearDeadline = () => {
      if (timeout !== null) clearTimeout(timeout);
      timeout = null;
    };
    const rejectOnce = (error: Error) => {
      if (settled) return;
      settled = true;
      clearDeadline();
      reject(error);
    };

    child.stdout.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const output = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += output.length;
      if (size > MAX_OUTBOUND_MEDIA_BYTES) {
        child.kill('SIGKILL');
        rejectOnce(new Error('Converted media exceeds 50 MB.'));
        return;
      }
      chunks.push(output);
    });
    child.stderr.on('data', () => undefined);
    child.stdin.on('error', () => undefined);
    child.on('error', (error) => {
      rejectOnce(error);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearDeadline();
      if (code !== 0) {
        reject(new Error('Unable to convert audio to Ogg Opus.'));
        return;
      }
      const output = Buffer.concat(chunks, size);
      if (output.length === 0) {
        reject(new Error('Audio conversion produced an empty file.'));
        return;
      }
      resolve(output);
    });
    timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      clearDeadline();
      try {
        child.kill('SIGKILL');
      } catch {
        // The timeout remains terminal even if the child has already exited.
      }
      reject(new NonRetryableError('media_conversion_timeout'));
    }, FFMPEG_TIMEOUT_MS);
    child.stdin.end(buffer);
  });
}

export async function convertAudioToOgg(
  buffer: Buffer,
  mimeType: string,
  runner: FfmpegRunner = runFfmpeg,
): Promise<Buffer> {
  const normalizedMimeType = mimeType.trim().toLowerCase();
  if (normalizedMimeType.split(';', 1)[0] === 'audio/ogg') return buffer;

  if (
    normalizedMimeType.startsWith('audio/webm') &&
    normalizedMimeType.includes('opus')
  ) {
    try {
      return await runner(buffer, [
        '-i',
        'pipe:0',
        '-vn',
        '-c:a',
        'copy',
        '-f',
        'ogg',
        'pipe:1',
      ]);
    } catch (error) {
      if (error instanceof NonRetryableError) throw error;
      return runner(buffer, [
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
    }
  }

  return runner(buffer, [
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
}

export async function downloadPrivateMedia({
  supabaseUrl,
  serviceRoleKey,
  conversationId,
  mediaPath,
  mediaSize,
  fetcher = fetch,
}: MediaStorageOptions): Promise<Buffer> {
  const segments = mediaPath.split('/');
  if (
    segments.length !== 2 ||
    segments[0] !== conversationId ||
    segments.some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    throw new Error('Invalid outbound media path.');
  }
  return downloadPrivateObject('media', {
    supabaseUrl,
    serviceRoleKey,
    objectPath: segments.join('/'),
    mediaSize,
    fetcher,
  });
}

export async function uploadPrivateMedia({
  supabaseUrl,
  serviceRoleKey,
  conversationId,
  mediaPath,
  buffer,
  mimeType,
  fetcher = fetch,
}: UploadMediaOptions): Promise<void> {
  const segments = mediaPath.split('/');
  if (
    segments.length !== 2 ||
    segments[0] !== conversationId ||
    segments.some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    throw new Error('Invalid outbound media path.');
  }
  if (buffer.length > MAX_OUTBOUND_MEDIA_BYTES) {
    throw new Error('Outbound media exceeds 50 MB.');
  }

  const encodedPath = segments
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const url =
    `${supabaseUrl.replace(/\/+$/, '')}` +
    `/storage/v1/object/media/${encodedPath}`;
  const response = await fetcher(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
      'Content-Type': mimeType,
      'x-upsert': 'true',
    },
    body: buffer,
  });
  if (!response.ok) {
    throw new Error(`Storage upload failed (${response.status}).`);
  }
}

export async function downloadPrivateInventoryMedia({
  supabaseUrl,
  serviceRoleKey,
  storagePath,
  mediaSize,
  fetcher = fetch,
}: InventoryStorageOptions): Promise<Buffer> {
  const segments = storagePath.split('/');
  if (
    segments.length !== 3 ||
    segments[0] !== 'products' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      segments[1] ?? '',
    ) ||
    !/^[a-z0-9][a-z0-9._-]*$/i.test(segments[2] ?? '')
  ) {
    throw new Error('Invalid outbound inventory media path.');
  }
  return downloadPrivateObject('inventory', {
    supabaseUrl,
    serviceRoleKey,
    objectPath: segments.join('/'),
    mediaSize,
    fetcher,
  });
}

export async function downloadPrivateSavedFile({
  supabaseUrl,
  serviceRoleKey,
  storagePath,
  mediaSize,
  fetcher = fetch,
}: SavedFileStorageOptions): Promise<Buffer> {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{1,10}$/i.test(
      storagePath,
    )
  ) {
    throw new Error('Invalid outbound saved file path.');
  }
  return downloadPrivateObject('files', {
    supabaseUrl,
    serviceRoleKey,
    objectPath: storagePath,
    mediaSize,
    fetcher,
  });
}

async function downloadPrivateObject(
  bucketId: 'media' | 'inventory' | 'files',
  {
    supabaseUrl,
    serviceRoleKey,
    objectPath,
    mediaSize,
    fetcher = fetch,
  }: PrivateObjectOptions,
): Promise<Buffer> {
  if (mediaSize !== null && Number(mediaSize) > MAX_OUTBOUND_MEDIA_BYTES) {
    throw new Error('Outbound media exceeds 50 MB.');
  }

  const encodedPath = objectPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const url =
    `${supabaseUrl.replace(/\/+$/, '')}` +
    `/storage/v1/object/${bucketId}/${encodedPath}`;
  const response = await fetcher(url, {
    headers: {
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
    },
  });
  if (!response.ok) {
    throw new Error(`Storage download failed (${response.status}).`);
  }

  const contentLength = Number(response.headers.get('content-length'));
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_OUTBOUND_MEDIA_BYTES
  ) {
    await response.body?.cancel();
    throw new Error('Outbound media exceeds 50 MB.');
  }
  if (!response.body) throw new Error('Storage returned an empty media body.');

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      size += chunk.length;
      if (size > MAX_OUTBOUND_MEDIA_BYTES) {
        await reader.cancel();
        throw new Error('Outbound media exceeds 50 MB.');
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock();
  }

  if (size === 0) throw new Error('Storage returned an empty media body.');
  return Buffer.concat(chunks, size);
}

export async function buildOutboundMediaContent({
  type,
  buffer,
  mimeType,
  caption,
  durationS,
  fileName,
}: OutboundMediaOptions): Promise<OutboundContent> {
  const media = {
    buffer:
      type === 'audio' ? await convertAudioToOgg(buffer, mimeType) : buffer,
    mimeType: type === 'audio' ? 'audio/ogg; codecs=opus' : mimeType,
    ...(type === 'audio' && durationS !== null ? { seconds: durationS } : {}),
    ...(type === 'document' ? { fileName: basename(fileName) } : {}),
  };

  if (type === 'audio') return { type, media };
  return {
    type,
    media,
    ...(caption ? { caption } : {}),
  };
}
