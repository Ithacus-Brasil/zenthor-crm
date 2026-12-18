import { describe, expect, it, vi } from 'vitest';
import {
  classifyMediaFile,
  conversationMediaStoragePath,
  createWaveformBars,
  formatMediaDuration,
  formatMediaSize,
  insertUploadedInOrder,
  mediaTrayCapacity,
  mediaTrayReducer,
  maxMediaAttachments,
  preferredVoiceMimeType,
  formatUploadProgress,
  updateMediaUploadProgress,
  uploadWithConcurrency,
  type MediaTrayState,
} from './media';

function mediaFile(name: string, type: string, size: number): File {
  return { name, type, size } as File;
}

describe('conversation media helpers', () => {
  it('classifies supported images, videos and other files as documents', () => {
    expect(classifyMediaFile(mediaFile('foto.jpg', 'image/jpeg', 10))).toEqual({
      type: 'image',
      maxBytes: 10 * 1024 * 1024,
    });
    expect(classifyMediaFile(mediaFile('video.mp4', 'video/mp4', 10))).toEqual({
      type: 'video',
      maxBytes: 16 * 1024 * 1024,
    });
    expect(
      classifyMediaFile(mediaFile('ficha.pdf', 'application/pdf', 10)),
    ).toEqual({ type: 'document', maxBytes: 50 * 1024 * 1024 });
  });

  it('rejects unsupported image and video formats and oversized files', () => {
    expect(() =>
      classifyMediaFile(mediaFile('animacao.gif', 'image/gif', 10)),
    ).toThrow('animacao.gif: formato não suportado');
    expect(() =>
      classifyMediaFile(mediaFile('clip.webm', 'video/webm', 10)),
    ).toThrow('clip.webm: formato não suportado');
    expect(() =>
      classifyMediaFile(
        mediaFile('foto.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1),
      ),
    ).toThrow('foto.jpg: maior que 10 MB');
    expect(() =>
      classifyMediaFile(
        mediaFile('ficha.pdf', 'application/pdf', 50 * 1024 * 1024 + 1),
      ),
    ).toThrow('ficha.pdf: maior que 50 MB');
    expect(() =>
      classifyMediaFile(
        mediaFile('video.mp4', 'video/mp4', 16 * 1024 * 1024 + 1),
      ),
    ).toThrow('video.mp4: maior que 16 MB');
  });

  it('adds, removes and caps tray items while retaining one caption', () => {
    const state: MediaTrayState = {
      items: [],
      caption: '',
    };
    const items = Array.from({ length: maxMediaAttachments + 2 }, (_, id) => ({
      id: String(id),
      file: mediaFile(`${id}.jpg`, 'image/jpeg', 10),
      type: 'image' as const,
      previewUrl: null,
    }));
    const added = mediaTrayReducer(state, { type: 'add', items });

    expect(added.items).toHaveLength(maxMediaAttachments);
    expect(mediaTrayCapacity(added.items.length, 2)).toEqual({
      acceptedCount: 0,
      rejectedCount: 2,
    });

    const captioned = mediaTrayReducer(added, {
      type: 'setCaption',
      caption: 'Legenda',
    });
    const removed = mediaTrayReducer(captioned, {
      type: 'remove',
      id: '0',
    });

    expect(removed.items).toHaveLength(maxMediaAttachments - 1);
    expect(removed.caption).toBe('Legenda');
    expect(mediaTrayReducer(removed, { type: 'reset' })).toEqual({
      items: [],
      caption: '',
    });
  });

  it('formats media size and duration in pt-BR', () => {
    expect(formatMediaSize(1234567)).toBe('1,2 MB');
    expect(formatMediaDuration(63.9)).toBe('1:03');
    expect(formatUploadProgress(37.8)).toBe('Enviando 37%');
    expect(formatUploadProgress(101)).toBe('Enviando 100%');
  });

  it('updates bounded progress for the matching optimistic message', () => {
    const messages = [
      { client_id: 'first', uploadProgress: 0 },
      { client_id: 'second', uploadProgress: 25 },
    ];

    expect(updateMediaUploadProgress(messages, 'first', 47.5)).toEqual([
      { client_id: 'first', uploadProgress: 47.5 },
      { client_id: 'second', uploadProgress: 25 },
    ]);
    expect(updateMediaUploadProgress(messages, 'first', 120)[0]).toEqual({
      client_id: 'first',
      uploadProgress: 100,
    });
  });

  it('builds conversation-scoped media storage paths', () => {
    expect(
      conversationMediaStoragePath('conversation-1', 'client-1', 'Resumo.PDF'),
    ).toBe('conversation-1/client-1.pdf');
    expect(
      conversationMediaStoragePath(
        'conversation-1',
        'client-2',
        'audio',
        'audio/ogg;codecs=opus',
      ),
    ).toBe('conversation-1/client-2.ogg');
  });

  it('prefers Ogg/Opus and falls back to WebM/Opus for recordings', () => {
    expect(
      preferredVoiceMimeType((mimeType) => mimeType.startsWith('audio/ogg')),
    ).toBe('audio/ogg;codecs=opus');
    expect(
      preferredVoiceMimeType((mimeType) => mimeType.startsWith('audio/webm')),
    ).toBe('audio/webm;codecs=opus');
    expect(preferredVoiceMimeType(() => false)).toBeNull();
  });

  it('creates deterministic waveform bars from the message id', () => {
    expect(createWaveformBars('message-1')).toHaveLength(28);
    expect(createWaveformBars('message-1')).toEqual(
      createWaveformBars('message-1'),
    );
    expect(createWaveformBars('message-1')).not.toEqual(
      createWaveformBars('message-2'),
    );
  });

  it('limits concurrent uploads and inserts completed uploads in input order', async () => {
    const events: string[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const uploads = await uploadWithConcurrency(
      ['one', 'two', 'three', 'four', 'five'],
      3,
      async (item) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        events.push(`upload:${item}`);
        await Promise.resolve();
        inFlight -= 1;
        return item;
      },
    );

    await insertUploadedInOrder(uploads, async (item) => {
      events.push(`insert:${item}`);
      await Promise.resolve();
      return item;
    });

    expect(maxInFlight).toBeLessThanOrEqual(3);
    expect(events.filter((event) => event.startsWith('insert:'))).toEqual([
      'insert:one',
      'insert:two',
      'insert:three',
      'insert:four',
      'insert:five',
    ]);
  });

  it('continues to insert later uploads after a failed upload', async () => {
    const insert = vi.fn(async (item: string) => item);
    const results = await insertUploadedInOrder(
      [
        { status: 'rejected', reason: new Error('failed') },
        { status: 'fulfilled', value: 'second' },
      ],
      insert,
    );

    expect(results[0]?.status).toBe('rejected');
    expect(insert).toHaveBeenCalledWith('second', 1);
  });
});
