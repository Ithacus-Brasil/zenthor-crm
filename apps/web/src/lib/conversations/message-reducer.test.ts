import { describe, expect, it } from 'vitest';
import { mergeRealtimeMessage } from './message-reducer';

function message(
  id: string,
  overrides: Partial<{
    client_id: string | null;
    created_at: string;
    seq: number;
    status: 'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
    optimistic: boolean;
    body: string;
    transcript: string | null;
  }> = {},
) {
  return {
    id,
    client_id: null,
    created_at: '2026-12-12T20:00:00.000Z',
    status: 'queued' as const,
    ...overrides,
  };
}

describe('mergeRealtimeMessage', () => {
  it('deduplicates optimistic messages by client id when the insert arrives', () => {
    const optimistic = message('client-1', {
      client_id: 'client-1',
      optimistic: true,
      body: 'Olá',
    });
    const server = message('server-1', {
      client_id: 'client-1',
      body: 'Olá',
    });

    expect(mergeRealtimeMessage([optimistic], server)).toEqual([
      expect.objectContaining({
        id: 'server-1',
        client_id: 'client-1',
        optimistic: false,
      }),
    ]);
  });

  it('deduplicates an update that arrives before its insert', () => {
    const update = message('server-1', {
      client_id: 'client-1',
      status: 'sent',
    });
    const insert = message('server-1', {
      client_id: 'client-1',
      status: 'queued',
      body: 'Persisted',
    });

    expect(mergeRealtimeMessage([update], insert)).toEqual([
      expect.objectContaining({
        id: 'server-1',
        status: 'sent',
        body: 'Persisted',
      }),
    ]);
  });

  it('orders tied messages by sequence and optimistic rows last', () => {
    const messages = [
      message('sequence-2', { seq: 2 }),
      message('optimistic', { optimistic: true }),
    ];

    expect(
      mergeRealtimeMessage(messages, message('sequence-1', { seq: 1 })).map(
        ({ id }) => id,
      ),
    ).toEqual(['sequence-1', 'sequence-2', 'optimistic']);
  });

  it('keeps status monotonic except when a failed message is requeued', () => {
    let messages = [message('server-1', { status: 'read' })];
    messages = mergeRealtimeMessage(
      messages,
      message('server-1', { status: 'delivered' }),
    );
    expect(messages[0]?.status).toBe('read');

    messages = mergeRealtimeMessage(
      [message('server-2', { status: 'failed' })],
      message('server-2', { status: 'queued' }),
    );
    expect(messages[0]?.status).toBe('queued');
  });

  it('merges a realtime transcript update over the existing audio message', () => {
    const messages = [message('audio-1', { transcript: null })];

    expect(
      mergeRealtimeMessage(
        messages,
        message('audio-1', { transcript: 'Transcrição pronta.' }),
      )[0]?.transcript,
    ).toBe('Transcrição pronta.');
  });
});
