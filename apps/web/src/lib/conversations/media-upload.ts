import { getSupabaseEnv } from '@/lib/supabase/env';

export class MediaObjectConflictError extends Error {
  constructor() {
    super('Media object already exists');
  }
}

export function uploadConversationMedia(
  file: File,
  storagePath: string,
  accessToken: string,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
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
      `${url.replace(/\/$/, '')}/storage/v1/object/media/${encodedPath}`,
    );
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', anonKey);
    xhr.setRequestHeader(
      'Content-Type',
      file.type || 'application/octet-stream',
    );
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
