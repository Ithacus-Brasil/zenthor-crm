import type { ChannelProvider } from '../channel/types.js';
import type { Job, JobContext } from './runner.js';
import { describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import type { Pool } from 'pg';
import { handleMessageEdit } from './message-edit.js';

const messageId = 'f7730000-0000-4000-8000-000000000001';

function messageEditJob(attempts = 1, maxAttempts = 3, body?: string): Job {
  return {
    id: 'f7730000-0000-4000-8000-000000000002',
    type: 'message.edit',
    payload: {
      message_id: messageId,
      ...(body === undefined ? {} : { body }),
    },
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

describe('handleMessageEdit', () => {
  it('loads the message and recipient and calls the provider edit API', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          provider_message_id: 'provider-message-1',
          body: 'Updated text',
          wa_jid: null,
          phone_e164: '+5511991234567',
        },
      ],
    });
    const provider = { editMessage: vi.fn().mockResolvedValue(undefined) };

    await handleMessageEdit(
      messageEditJob(),
      context(query, provider as unknown as ChannelProvider),
    );

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('contact.phone_e164'),
      [messageId],
    );
    expect(provider.editMessage).toHaveBeenCalledWith(
      '5511991234567@s.whatsapp.net',
      'provider-message-1',
      'Updated text',
    );
  });

  it('skips a body snapshot when the row contains newer text', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          provider_message_id: 'provider-message-1',
          body: 'Correction C',
          wa_jid: null,
          phone_e164: '+5511991234567',
        },
      ],
    });
    const provider = { editMessage: vi.fn().mockResolvedValue(undefined) };

    await handleMessageEdit(
      messageEditJob(1, 3, 'Correction B'),
      context(query, provider as unknown as ChannelProvider),
    );

    expect(provider.editMessage).not.toHaveBeenCalled();
  });

  it('does not retry an older failed edit after a newer edit succeeds', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            provider_message_id: 'provider-message-1',
            body: 'Correction A',
            wa_jid: null,
            phone_e164: '+5511991234567',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            provider_message_id: 'provider-message-1',
            body: 'Correction B',
            wa_jid: null,
            phone_e164: '+5511991234567',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            provider_message_id: 'provider-message-1',
            body: 'Correction B',
            wa_jid: null,
            phone_e164: '+5511991234567',
          },
        ],
      });
    const provider = {
      editMessage: vi
        .fn()
        .mockRejectedValueOnce(new Error('edit A failed'))
        .mockResolvedValueOnce(undefined),
    };
    const jobContext = context(
      query,
      provider as unknown as ChannelProvider,
    );

    await expect(
      handleMessageEdit(messageEditJob(1, 3, 'Correction A'), jobContext),
    ).rejects.toThrow('edit A failed');
    await handleMessageEdit(
      messageEditJob(1, 3, 'Correction B'),
      jobContext,
    );
    await handleMessageEdit(
      messageEditJob(2, 3, 'Correction A'),
      jobContext,
    );

    expect(provider.editMessage).toHaveBeenCalledTimes(2);
    expect(provider.editMessage).toHaveBeenNthCalledWith(
      1,
      '5511991234567@s.whatsapp.net',
      'provider-message-1',
      'Correction A',
    );
    expect(provider.editMessage).toHaveBeenNthCalledWith(
      2,
      '5511991234567@s.whatsapp.net',
      'provider-message-1',
      'Correction B',
    );
  });

  it('marks the message after its final failed attempt', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            provider_message_id: 'provider-message-1',
            body: 'Updated text',
            wa_jid: '5511991234567@s.whatsapp.net',
            phone_e164: null,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });
    const provider = {
      editMessage: vi.fn().mockRejectedValue(new Error('edit delivery failed')),
    };

    await expect(
      handleMessageEdit(
        messageEditJob(3, 3),
        context(query, provider as unknown as ChannelProvider),
      ),
    ).rejects.toThrow('edit delivery failed');

    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("set error = 'edit_failed'"),
      [messageId],
    );
  });
});
