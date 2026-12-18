export type ConversationMediaType = 'image' | 'video' | 'audio' | 'document';

export type MediaAttachment = {
  file: File;
  type: ConversationMediaType;
  durationS?: number;
};

export type MediaTrayItem = MediaAttachment & {
  id: string;
  previewUrl: string | null;
};

export type MediaTrayState = {
  items: MediaTrayItem[];
  caption: string;
};

export type MediaTrayAction =
  | { type: 'add'; items: MediaTrayItem[] }
  | { type: 'remove'; id: string }
  | { type: 'setCaption'; caption: string }
  | { type: 'reset' };

export const maxMediaAttachments = 10;
export const maxConcurrentMediaUploads = 3;

const fileLimits = {
  image: 10 * 1024 * 1024,
  video: 16 * 1024 * 1024,
  document: 50 * 1024 * 1024,
} satisfies Record<Exclude<ConversationMediaType, 'audio'>, number>;

export function classifyMediaFile(file: Pick<File, 'name' | 'size' | 'type'>): {
  type: Exclude<ConversationMediaType, 'audio'>;
  maxBytes: number;
} {
  const mime = file.type.toLowerCase();
  let type: Exclude<ConversationMediaType, 'audio'>;

  if (['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
    type = 'image';
  } else if (['video/mp4', 'video/3gpp'].includes(mime)) {
    type = 'video';
  } else if (mime.startsWith('image/') || mime.startsWith('video/')) {
    throw new Error(`${file.name}: formato não suportado`);
  } else {
    type = 'document';
  }

  const maxBytes = fileLimits[type];
  const maxMegabytes = maxBytes / (1024 * 1024);
  if (file.size > maxBytes) {
    throw new Error(`${file.name}: maior que ${maxMegabytes} MB`);
  }

  return { type, maxBytes };
}

export function mediaTrayReducer(
  state: MediaTrayState,
  action: MediaTrayAction,
): MediaTrayState {
  switch (action.type) {
    case 'add':
      return {
        ...state,
        items: [...state.items, ...action.items].slice(0, maxMediaAttachments),
      };
    case 'remove':
      return {
        ...state,
        items: state.items.filter((item) => item.id !== action.id),
      };
    case 'setCaption':
      return {
        ...state,
        caption: action.caption,
      };
    case 'reset':
      return { items: [], caption: '' };
  }
}

export function mediaTrayCapacity(
  currentCount: number,
  requestedCount: number,
) {
  const available = Math.max(0, maxMediaAttachments - currentCount);
  return {
    acceptedCount: Math.min(available, requestedCount),
    rejectedCount: Math.max(0, requestedCount - available),
  };
}

export function formatMediaSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) {
    return `${new Intl.NumberFormat('pt-BR', {
      maximumFractionDigits: 1,
    }).format(size / 1024)} KB`;
  }
  return `${new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(size / (1024 * 1024))} MB`;
}

export function formatMediaDuration(seconds: number) {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

export function preferredVoiceMimeType(
  isTypeSupported: (mimeType: string) => boolean,
) {
  const preferred = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus'].find(
    isTypeSupported,
  );
  return preferred ?? null;
}

export function formatUploadProgress(progress: number) {
  return `Enviando ${Math.max(0, Math.min(100, Math.floor(progress)))}%`;
}

export function updateMediaUploadProgress<
  T extends { client_id: string | null; uploadProgress?: number },
>(messages: readonly T[], clientId: string, progress: number) {
  const uploadProgress = Math.max(0, Math.min(100, progress));
  return messages.map((message) =>
    message.client_id === clientId ? { ...message, uploadProgress } : message,
  );
}

export function conversationMediaStoragePath(
  conversationId: string,
  clientId: string,
  fileName: string,
  mimeType?: string,
) {
  const extension =
    fileName.match(/\.([a-zA-Z0-9]{1,10})$/)?.[1]?.toLowerCase() ??
    (
      {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'video/mp4': 'mp4',
        'video/3gpp': '3gp',
        'audio/ogg': 'ogg',
        'audio/ogg;codecs=opus': 'ogg',
        'audio/webm': 'webm',
        'audio/webm;codecs=opus': 'webm',
        'application/pdf': 'pdf',
      } as Record<string, string>
    )[mimeType ?? ''] ??
    'bin';
  return `${conversationId}/${clientId}.${extension}`;
}

export function createWaveformBars(seed: string, count = 28) {
  let hash = 2166136261;
  for (const character of seed) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }

  return Array.from({ length: count }, () => {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    return 18 + (hash % 83);
  });
}

export async function uploadWithConcurrency<T, U>(
  items: readonly T[],
  limit: number,
  upload: (item: T, index: number) => Promise<U>,
): Promise<PromiseSettledResult<U>[]> {
  const results = new Array<PromiseSettledResult<U>>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(items.length, Math.max(1, limit));

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex++;
        try {
          results[index] = {
            status: 'fulfilled',
            value: await upload(items[index]!, index),
          };
        } catch (reason) {
          results[index] = { status: 'rejected', reason };
        }
      }
    }),
  );

  return results;
}

export async function insertUploadedInOrder<T, U>(
  uploads: readonly PromiseSettledResult<T>[],
  insert: (value: T, index: number) => Promise<U>,
): Promise<PromiseSettledResult<U>[]> {
  const results: PromiseSettledResult<U>[] = [];

  for (const [index, upload] of uploads.entries()) {
    if (upload.status === 'rejected') {
      results.push({ status: 'rejected', reason: upload.reason });
      continue;
    }

    try {
      results.push({
        status: 'fulfilled',
        value: await insert(upload.value, index),
      });
    } catch (reason) {
      results.push({ status: 'rejected', reason });
    }
  }

  return results;
}
