import { getSupabaseEnv } from '@/lib/supabase/env';

export class MediaObjectConflictError extends Error {
  constructor() {
    super('Media object already exists');
  }
}

export type PendingMediaCleanupByPath = Map<string, Promise<void>>;

export function trackMediaCleanup(
  paths: readonly string[],
  pendingCleanupByPath: PendingMediaCleanupByPath,
  cleanup: () => Promise<void>,
) {
  const uniquePaths = Array.from(new Set(paths));
  if (uniquePaths.length === 0) return Promise.resolve();

  const previousCleanups = Array.from(
    new Set(
      uniquePaths.flatMap((path) => {
        const pending = pendingCleanupByPath.get(path);
        return pending ? [pending] : [];
      }),
    ),
  );
  const cleanupPromise = Promise.all(previousCleanups)
    .catch(() => undefined)
    .then(cleanup);
  uniquePaths.forEach((path) => pendingCleanupByPath.set(path, cleanupPromise));
  const removeFinishedCleanup = () => {
    uniquePaths.forEach((path) => {
      if (pendingCleanupByPath.get(path) === cleanupPromise) {
        pendingCleanupByPath.delete(path);
      }
    });
  };
  void cleanupPromise.then(removeFinishedCleanup, removeFinishedCleanup);

  return cleanupPromise;
}

export async function retryMediaAfterPendingCleanup<T>(
  path: string,
  pendingCleanupByPath: PendingMediaCleanupByPath,
  upload: () => Promise<void>,
  persist: () => Promise<T>,
) {
  while (pendingCleanupByPath.has(path)) {
    await pendingCleanupByPath.get(path)?.catch(() => undefined);
  }
  await upload();
  return persist();
}

export function uploadConversationMedia(
  file: File,
  storagePath: string,
  accessToken: string,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
  options: { bucket?: 'media' | 'files'; upsert?: boolean } = {},
) {
  const { url, anonKey } = getSupabaseEnv();

  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Upload cancelled', 'AbortError'));
      return;
    }

    const xhr = new XMLHttpRequest();
    const encodedPath = storagePath
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/');
    let settled = false;
    const bucket = options.bucket ?? 'media';

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve();
    };
    const abort = () => xhr.abort();

    xhr.open(
      'POST',
      `${url.replace(/\/$/, '')}/storage/v1/object/${bucket}/${encodedPath}`,
    );
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', anonKey);
    xhr.setRequestHeader(
      'Content-Type',
      file.type || 'application/octet-stream',
    );
    if (options.upsert) xhr.setRequestHeader('x-upsert', 'true');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress((event.loaded / event.total) * 100);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        finish();
      } else if (xhr.status === 409) {
        finish(new MediaObjectConflictError());
      } else {
        finish(new Error('Media upload failed'));
      }
    };
    xhr.onerror = () => finish(new Error('Media upload failed'));
    xhr.onabort = () =>
      finish(new DOMException('Upload cancelled', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    xhr.send(file);
  });
}
