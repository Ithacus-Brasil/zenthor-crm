import { describe, expect, it } from 'vitest';
import pino from 'pino';
import type { Pool } from 'pg';
import { BaileysProvider } from './provider.js';

describe('BaileysProvider', () => {
  it('defers messaging operations to T4.4/T4.6', async () => {
    const provider = new BaileysProvider({
      pool: {} as Pool,
      channelId: 'f7200000-0000-4000-8000-000000000001',
      logger: pino({ enabled: false }),
    });
    const content = { type: 'text' as const, text: 'Olá' };
    const media = { mimeType: 'image/png' };

    await expect(
      provider.sendMessage('55119999', content, {
        idempotencyKey: 'message-1',
      }),
    ).rejects.toThrow('T4.4/T4.6');
    await expect(
      provider.editMessage('55119999', 'message-1', 'Olá novamente'),
    ).rejects.toThrow('T4.4/T4.6');
    await expect(
      provider.sendPresence('55119999', 'composing'),
    ).rejects.toThrow('T4.4/T4.6');
    await expect(provider.markRead('55119999', ['message-1'])).rejects.toThrow(
      'T4.4/T4.6',
    );
    await expect(provider.downloadMedia(media)).rejects.toThrow('T4.4/T4.6');
  });
});
