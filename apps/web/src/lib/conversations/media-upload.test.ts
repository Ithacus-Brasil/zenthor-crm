import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MediaObjectConflictError,
  retryMediaAfterPendingCleanup,
  trackMediaCleanup,
  uploadConversationMedia,
} from './media-upload';

vi.mock('@/lib/supabase/env', () => ({
  getSupabaseEnv: () => ({
    url: 'http://supabase.local',
    anonKey: 'local-anon-key',
  }),
}));

type UploadProgressHandler = ((event: ProgressEvent) => void) | null;

class TestXMLHttpRequest {
  static instances: TestXMLHttpRequest[] = [];

  upload: { onprogress: UploadProgressHandler } = { onprogress: null };
  status = 0;
  onload: ((event: ProgressEvent) => void) | null = null;
  onerror: ((event: ProgressEvent) => void) | null = null;
  onabort: ((event: ProgressEvent) => void) | null = null;
  open = vi.fn();
  setRequestHeader = vi.fn();
  send = vi.fn();
  abort = vi.fn(() => this.onabort?.({} as ProgressEvent));

  constructor() {
    TestXMLHttpRequest.instances.push(this);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  TestXMLHttpRequest.instances = [];
});

describe('uploadConversationMedia', () => {
  it('posts the file with the session token and reports upload progress', async () => {
    vi.stubGlobal('XMLHttpRequest', TestXMLHttpRequest);
    const file = { type: 'image/jpeg' } as File;
    const controller = new AbortController();
    const onProgress = vi.fn();
    const result = uploadConversationMedia(
      file,
      'conversation-1/client-1.jpg',
      'session-token',
      controller.signal,
      onProgress,
    );
    const xhr = TestXMLHttpRequest.instances[0]!;

    expect(xhr.open).toHaveBeenCalledWith(
      'POST',
      'http://supabase.local/storage/v1/object/media/conversation-1/client-1.jpg',
    );
    expect(xhr.setRequestHeader).toHaveBeenCalledWith(
      'Authorization',
      'Bearer session-token',
    );
    expect(xhr.setRequestHeader).toHaveBeenCalledWith(
      'apikey',
      'local-anon-key',
    );
    expect(xhr.setRequestHeader).toHaveBeenCalledWith(
      'Content-Type',
      'image/jpeg',
    );
    expect(xhr.send).toHaveBeenCalledWith(file);

    xhr.upload.onprogress?.({
      lengthComputable: true,
      loaded: 25,
      total: 100,
    } as ProgressEvent);
    expect(onProgress).toHaveBeenCalledWith(25);

    xhr.status = 201;
    xhr.onload?.({} as ProgressEvent);
    await expect(result).resolves.toBeUndefined();
    expect(onProgress).toHaveBeenLastCalledWith(100);
  });

  it('reports an existing object for a storage conflict', async () => {
    vi.stubGlobal('XMLHttpRequest', TestXMLHttpRequest);
    const controller = new AbortController();
    const result = uploadConversationMedia(
      { type: 'image/jpeg' } as File,
      'conversation-1/client-1.jpg',
      'session-token',
      controller.signal,
      vi.fn(),
    );
    const xhr = TestXMLHttpRequest.instances[0]!;

    xhr.status = 409;
    xhr.onload?.({} as ProgressEvent);

    await expect(result).rejects.toBeInstanceOf(MediaObjectConflictError);
  });

  it('waits for pending cleanup before uploading and persisting a retry', async () => {
    const path = 'conversation-1/client-1.jpg';
    const pendingCleanupByPath = new Map<string, Promise<void>>();
    const events: string[] = [];
    let releaseDelete: () => void = () => undefined;
    let markDeleteStarted: () => void = () => undefined;
    const deleteStarted = new Promise<void>((resolve) => {
      markDeleteStarted = resolve;
    });
    const deleteGate = new Promise<void>((resolve) => {
      releaseDelete = resolve;
    });
    const cleanup = trackMediaCleanup(
      [path],
      pendingCleanupByPath,
      async () => {
        events.push('delete:start');
        markDeleteStarted();
        await deleteGate;
        events.push('delete:finish');
      },
    );
    await deleteStarted;

    const retry = retryMediaAfterPendingCleanup(
      path,
      pendingCleanupByPath,
      async () => {
        events.push('upload');
      },
      async () => {
        events.push('persist');
        return 'saved';
      },
    );

    expect(events).toEqual(['delete:start']);
    releaseDelete();
    await expect(retry).resolves.toBe('saved');
    await cleanup;
    expect(events).toEqual([
      'delete:start',
      'delete:finish',
      'upload',
      'persist',
    ]);
    expect(pendingCleanupByPath.has(path)).toBe(false);
  });

  it('uses upsert when replacing an existing media object', async () => {
    vi.stubGlobal('XMLHttpRequest', TestXMLHttpRequest);
    const controller = new AbortController();
    const result = uploadConversationMedia(
      { type: 'image/jpeg' } as File,
      'conversation-1/client-1.jpg',
      'session-token',
      controller.signal,
      vi.fn(),
      { upsert: true },
    );
    const xhr = TestXMLHttpRequest.instances[0]!;

    expect(xhr.setRequestHeader).toHaveBeenCalledWith('x-upsert', 'true');
    xhr.status = 201;
    xhr.onload?.({} as ProgressEvent);
    await expect(result).resolves.toBeUndefined();
  });

  it('uploads saved files to the private files bucket', async () => {
    vi.stubGlobal('XMLHttpRequest', TestXMLHttpRequest);
    const file = { type: 'application/pdf' } as File;
    const controller = new AbortController();
    const result = uploadConversationMedia(
      file,
      '123e4567-e89b-12d3-a456-426614174000.pdf',
      'session-token',
      controller.signal,
      vi.fn(),
      { bucket: 'files' },
    );
    const xhr = TestXMLHttpRequest.instances[0]!;

    expect(xhr.open).toHaveBeenCalledWith(
      'POST',
      'http://supabase.local/storage/v1/object/files/123e4567-e89b-12d3-a456-426614174000.pdf',
    );
    xhr.status = 201;
    xhr.onload?.({} as ProgressEvent);
    await expect(result).resolves.toBeUndefined();
  });

  it('aborts the request when the upload is cancelled', async () => {
    vi.stubGlobal('XMLHttpRequest', TestXMLHttpRequest);
    const controller = new AbortController();
    const result = uploadConversationMedia(
      { type: 'image/jpeg' } as File,
      'conversation-1/client-1.jpg',
      'session-token',
      controller.signal,
      vi.fn(),
    );
    const xhr = TestXMLHttpRequest.instances[0]!;

    controller.abort();

    expect(xhr.abort).toHaveBeenCalledOnce();
    await expect(result).rejects.toHaveProperty('name', 'AbortError');
  });
});
