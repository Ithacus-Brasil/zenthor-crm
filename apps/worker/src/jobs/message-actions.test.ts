import type { ChannelProvider } from '../channel/types.js';
import type { Job, JobContext } from './runner.js';
import { describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import type { Pool } from 'pg';
import {
  handleMessageReaction,
  handleMessageRevoke,
} from './message-actions.js';

const messageId = 'f7740000-0000-4000-8000-000000000001';

function actionJob(
  type: 'message.revoke' | 'message.react',
  payload: Record<string, unknown>,
  attempts = 1,
  maxAttempts = 3,
): Job {
  return {
    id: 'f7740000-0000-4000-8000-000000000002',
    type,
    payload: { message_id: messageId, ...payload },
    attempts,
    max_attempts: maxAttempts,
  };
}

function context(
  query: ReturnType<typeof vi.fn>,
  provider: ChannelProvider | null,
) {
  return {
    logger: pino({ enabled: false }),
    pool: { query } as unknown as Pool,
    provider,
    config: null,
  } satisfies JobContext;
}

const messageRow = {
  provider_message_id: 'provider-message-1',
  direction: 'in',
  type: 'image',
  sender_kind: 'contact',
  deleted_at: new Date(),
  wa_jid: null,
  phone_e164: '+5511991234567',
};

describe('message action job handlers', () => {
  it('revokes the provider message and restores exhausted failures', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [messageRow] })
      .mockResolvedValueOnce({ rows: [] });
    const provider = {
      deleteMessage: vi.fn().mockRejectedValue(new Error('revoke failed')),
    };

    await expect(
      handleMessageRevoke(
        actionJob('message.revoke', {}, 3, 3),
        context(query, provider as unknown as ChannelProvider),
      ),
    ).rejects.toThrow('revoke failed');

    expect(provider.deleteMessage).toHaveBeenCalledWith(
      '5511991234567@s.whatsapp.net',
      'provider-message-1',
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining(
        'select public.restore_message_after_failed_revoke($1)',
      ),
      [messageId],
    );
  });

  it('does not restore a revoke before the final attempt', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [messageRow] });
    const provider = {
      deleteMessage: vi.fn().mockRejectedValue(new Error('revoke failed')),
    };

    await expect(
      handleMessageRevoke(
        actionJob('message.revoke', {}, 2, 3),
        context(query, provider as unknown as ChannelProvider),
      ),
    ).rejects.toThrow('revoke failed');

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).not.toContain(
      'restore_message_after_failed_revoke',
    );
  });

  it('sends reactions to the message key, including empty removals', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ ...messageRow, deleted_at: null }],
    });
    const provider = { sendReaction: vi.fn().mockResolvedValue(undefined) };

    await handleMessageReaction(
      actionJob('message.react', { emoji: '' }),
      context(query, provider as unknown as ChannelProvider),
    );

    expect(provider.sendReaction).toHaveBeenCalledWith(
      '5511991234567@s.whatsapp.net',
      { fromMe: false, id: 'provider-message-1' },
      '',
    );
  });

  it('skips revokes after message deletion and reactions for deleted targets', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ ...messageRow, deleted_at: new Date() }],
      });
    const provider = {
      deleteMessage: vi.fn(),
      sendReaction: vi.fn(),
    };
    const jobContext = context(query, provider as unknown as ChannelProvider);

    await handleMessageRevoke(actionJob('message.revoke', {}), jobContext);
    await handleMessageReaction(
      actionJob('message.react', { emoji: '👍' }),
      jobContext,
    );

    expect(provider.deleteMessage).not.toHaveBeenCalled();
    expect(provider.sendReaction).not.toHaveBeenCalled();
  });
});
