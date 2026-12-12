import { describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import type { Pool } from 'pg';
import type { WAMessage } from '@whiskeysockets/baileys';
import { BaileysProvider, remapPtvMessage } from './provider.js';

describe('BaileysProvider', () => {
  it('remaps PTV content to the video message type', () => {
    const ptvMessage = {
      directPath: '/video',
    } as NonNullable<NonNullable<WAMessage['message']>['ptvMessage']>;

    const remapped = remapPtvMessage(
      { ptvMessage } as NonNullable<WAMessage['message']>,
    );

    expect(remapped?.videoMessage).toBe(ptvMessage);
    expect(remapped?.ptvMessage).toBeUndefined();
  });

  it('remaps PTV content inside an ephemeral message', () => {
    const ptvMessage = {
      directPath: '/video',
    } as NonNullable<NonNullable<WAMessage['message']>['ptvMessage']>;

    const remapped = remapPtvMessage({
      ephemeralMessage: { message: { ptvMessage } },
    } as NonNullable<WAMessage['message']>);

    expect(remapped?.ephemeralMessage?.message?.videoMessage).toBe(ptvMessage);
  });

  it('keeps auth and status when logout is requested without an open socket', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const provider = new BaileysProvider({
      pool: { query } as unknown as Pool,
      channelId: 'f7200000-0000-4000-8000-000000000001',
      logger: pino({ enabled: false }),
    });
    await provider.isRegistered();

    await expect(provider.disconnect({ logout: true })).rejects.toThrow(
      'WhatsApp offline: não foi possível desconectar o aparelho. Tente novamente quando estiver conectado.',
    );

    expect(provider.getStatus()).toBe('disconnected');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('defers outbound operations to T4.4/T4.6', async () => {
    const provider = new BaileysProvider({
      pool: {} as Pool,
      channelId: 'f7200000-0000-4000-8000-000000000001',
      logger: pino({ enabled: false }),
    });
    const content = { type: 'text' as const, text: 'Olá' };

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
  });
});
