import { describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import type { Pool } from 'pg';
import { type WAMessage, type WASocket } from '@whiskeysockets/baileys';
import {
  BaileysProvider,
  getOutboundMessageForRetry,
  remapPtvMessage,
} from './provider.js';

describe('BaileysProvider', () => {
  it('classifies business and personal credential platforms', () => {
    const provider = new BaileysProvider({
      pool: {} as Pool,
      channelId: 'f7200000-0000-4000-8000-000000000001',
      logger: pino({ enabled: false }),
    });
    const internals = provider as unknown as {
      authState: { state: { creds: { platform?: string } } } | null;
    };

    internals.authState = { state: { creds: { platform: 'smba' } } };
    expect(provider.getAccountType()).toBe('business');

    internals.authState = { state: { creds: { platform: 'android' } } };
    expect(provider.getAccountType()).toBe('personal');

    internals.authState = { state: { creds: {} } };
    expect(provider.getAccountType()).toBeNull();
  });

  it('remaps PTV content to the video message type', () => {
    const ptvMessage = {
      directPath: '/video',
    } as NonNullable<NonNullable<WAMessage['message']>['ptvMessage']>;

    const remapped = remapPtvMessage({ ptvMessage } as NonNullable<
      WAMessage['message']
    >);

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

  it('clears persisted auth before finishing logout', async () => {
    const provider = new BaileysProvider({
      pool: {} as Pool,
      channelId: 'f7200000-0000-4000-8000-000000000001',
      logger: pino({ enabled: false }),
    });
    const calls: string[] = [];
    const logout = vi.fn(async () => {
      calls.push('logout');
    });
    const clear = vi.fn(async () => {
      calls.push('clear');
    });
    const internals = provider as unknown as {
      authState: { clear: () => Promise<void> };
      socket: WASocket;
    };
    internals.authState = { clear };
    internals.socket = {
      logout,
      ws: { isOpen: true },
    } as unknown as WASocket;

    await provider.disconnect({ logout: true });

    expect(calls).toEqual(['logout', 'clear']);
    expect(clear).toHaveBeenCalledOnce();
    expect(provider.getStatus()).toBe('logged_out');
  });

  it('requires a connected socket for send operations', async () => {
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
    ).rejects.toThrow('WhatsApp is not connected');
    await expect(
      provider.sendPresence('55119999', 'composing'),
    ).rejects.toThrow('WhatsApp is not connected');
  });

  it('loads only stored outbound text for Baileys retry requests', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [{ type: 'text', body: 'Stored body', caption: 'Caption' }],
      })
      .mockResolvedValueOnce({
        rows: [{ type: 'text', body: null, caption: 'Stored caption' }],
      })
      .mockResolvedValueOnce({
        rows: [{ type: 'image', body: 'not text', caption: null }],
      })
      .mockResolvedValueOnce({ rows: [] });
    const pool = { query } as unknown as Pool;
    const channelId = 'f7200000-0000-4000-8000-000000000001';

    await expect(
      getOutboundMessageForRetry(pool, channelId, 'outbound-1'),
    ).resolves.toEqual({ conversation: 'Stored body' });
    await expect(
      getOutboundMessageForRetry(pool, channelId, 'outbound-2'),
    ).resolves.toEqual({ conversation: 'Stored caption' });
    await expect(
      getOutboundMessageForRetry(pool, channelId, 'outbound-3'),
    ).resolves.toBeUndefined();
    await expect(
      getOutboundMessageForRetry(pool, channelId, 'missing'),
    ).resolves.toBeUndefined();
    await expect(
      getOutboundMessageForRetry(pool, channelId, undefined),
    ).resolves.toBeUndefined();

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("direction = 'out'"),
      [channelId, 'outbound-1'],
    );
  });

  it('passes the deterministic id, quote, and presence to Baileys', async () => {
    const provider = new BaileysProvider({
      pool: {} as Pool,
      channelId: 'f7200000-0000-4000-8000-000000000001',
      logger: pino({ enabled: false }),
    });
    const providerMessageId = '3EB0AC136E1FED8A3D1363F3';
    const sendMessage = vi
      .fn()
      .mockResolvedValue({ key: { id: providerMessageId } });
    const sendPresenceUpdate = vi.fn().mockResolvedValue(undefined);
    const socket = {
      sendMessage,
      sendPresenceUpdate,
    } as unknown as WASocket;
    const state = provider as unknown as {
      socket: WASocket;
      connectionState: 'connected';
    };
    state.socket = socket;
    state.connectionState = 'connected';
    const quoted = {
      key: {
        remoteJid: '55119999@s.whatsapp.net',
        fromMe: false,
        id: 'quoted-message',
      },
      message: { conversation: 'Original text' },
    };

    await provider.sendMessage(
      '55119999@s.whatsapp.net',
      { type: 'text', text: 'Olá' },
      { idempotencyKey: providerMessageId, quoted },
    );
    await provider.sendPresence('55119999@s.whatsapp.net', 'composing');

    expect(sendMessage).toHaveBeenCalledWith(
      '55119999@s.whatsapp.net',
      { text: 'Olá' },
      { messageId: providerMessageId, quoted },
    );
    expect(sendPresenceUpdate).toHaveBeenCalledWith(
      'composing',
      '55119999@s.whatsapp.net',
    );
  });

  it('maps media and location content to Baileys', async () => {
    const provider = new BaileysProvider({
      pool: {} as Pool,
      channelId: 'f7200000-0000-4000-8000-000000000001',
      logger: pino({ enabled: false }),
    });
    const providerMessageId = 'message-id';
    const sendMessage = vi
      .fn()
      .mockResolvedValue({ key: { id: providerMessageId } });
    const state = provider as unknown as {
      socket: WASocket;
      connectionState: 'connected';
    };
    state.socket = { sendMessage } as unknown as WASocket;
    state.connectionState = 'connected';
    const buffer = Buffer.from('media bytes');

    await provider.sendMessage(
      '55119999@s.whatsapp.net',
      {
        type: 'image',
        media: { buffer, mimeType: 'image/jpeg' },
        caption: 'Photo',
      },
      { idempotencyKey: providerMessageId },
    );
    await provider.sendMessage(
      '55119999@s.whatsapp.net',
      {
        type: 'video',
        media: { buffer, mimeType: 'video/mp4' },
        caption: 'Video',
      },
      { idempotencyKey: providerMessageId },
    );
    await provider.sendMessage(
      '55119999@s.whatsapp.net',
      {
        type: 'document',
        media: {
          buffer,
          mimeType: 'application/pdf',
          fileName: 'contrato.pdf',
        },
        caption: 'Document',
      },
      { idempotencyKey: providerMessageId },
    );
    await provider.sendMessage(
      '55119999@s.whatsapp.net',
      {
        type: 'document',
        media: {
          buffer,
          mimeType: 'text/plain',
          fileName: 'regras.txt',
        },
        caption: 'Rules',
      },
      { idempotencyKey: providerMessageId },
    );
    await provider.sendMessage(
      '55119999@s.whatsapp.net',
      {
        type: 'audio',
        media: {
          buffer,
          mimeType: 'audio/ogg; codecs=opus',
          seconds: 3,
        },
      },
      { idempotencyKey: providerMessageId },
    );
    await provider.sendMessage(
      '55119999@s.whatsapp.net',
      {
        type: 'location',
        latitude: -23.55,
        longitude: -46.63,
        name: 'Loja',
        address: 'Centro',
      },
      { idempotencyKey: providerMessageId },
    );

    expect(sendMessage.mock.calls.map((call) => call[1])).toEqual([
      { image: buffer, mimetype: 'image/jpeg', caption: 'Photo' },
      { video: buffer, mimetype: 'video/mp4', caption: 'Video' },
      {
        document: buffer,
        mimetype: 'application/pdf',
        caption: 'Document',
        fileName: 'contrato.pdf',
      },
      {
        document: buffer,
        mimetype: 'text/plain',
        caption: 'Rules',
        fileName: 'regras.txt',
      },
      {
        audio: buffer,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
        seconds: 3,
      },
      {
        location: {
          degreesLatitude: -23.55,
          degreesLongitude: -46.63,
          name: 'Loja',
          address: 'Centro',
        },
      },
    ]);
    expect(sendMessage).toHaveBeenCalledTimes(6);
  });

  it('sends text and caption edits, revokes, and reactions through Baileys', async () => {
    const provider = new BaileysProvider({
      pool: {} as Pool,
      channelId: 'f7200000-0000-4000-8000-000000000001',
      logger: pino({ enabled: false }),
    });
    await expect(
      provider.editMessage('55119999', 'message-1', {
        type: 'text',
        body: 'Olá novamente',
      }),
    ).rejects.toThrow('WhatsApp is not connected');
    await expect(
      provider.deleteMessage('55119999', 'message-1'),
    ).rejects.toThrow('WhatsApp is not connected');
    await expect(
      provider.sendReaction(
        '55119999',
        { fromMe: false, id: 'message-1' },
        '👍',
      ),
    ).rejects.toThrow('WhatsApp is not connected');
    await expect(provider.markRead('55119999', ['message-1'])).rejects.toThrow(
      'T4.4/T4.6',
    );

    const sendMessage = vi.fn().mockResolvedValue(undefined);
    const internals = provider as unknown as {
      socket: WASocket;
      connectionState: 'connected';
    };
    internals.socket = { sendMessage } as unknown as WASocket;
    internals.connectionState = 'connected';
    const mediaBuffer = Buffer.from('image');

    await provider.editMessage(
      '55119999@s.whatsapp.net',
      'provider-message-1',
      { type: 'text', body: 'Olá novamente' },
    );
    await provider.editMessage('55119999@s.whatsapp.net', 'provider-image-1', {
      type: 'image',
      caption: 'Legenda alterada',
      buffer: mediaBuffer,
      mimeType: 'image/jpeg',
    });
    await provider.editMessage('55119999@s.whatsapp.net', 'provider-video-1', {
      type: 'video',
      caption: 'Vídeo editado',
      buffer: mediaBuffer,
      mimeType: 'video/mp4',
      seconds: 5,
    });
    await provider.editMessage(
      '55119999@s.whatsapp.net',
      'provider-document-1',
      {
        type: 'document',
        caption: 'Documento editado',
        buffer: mediaBuffer,
        mimeType: 'application/pdf',
        fileName: 'documento.pdf',
      },
    );
    await provider.deleteMessage(
      '55119999@s.whatsapp.net',
      'provider-message-1',
    );
    await provider.sendReaction(
      '55119999@s.whatsapp.net',
      { fromMe: false, id: 'inbound-message-1' },
      '❤️',
    );

    expect(sendMessage).toHaveBeenCalledWith('55119999@s.whatsapp.net', {
      text: 'Olá novamente',
      edit: {
        remoteJid: '55119999@s.whatsapp.net',
        fromMe: true,
        id: 'provider-message-1',
      },
    });
    expect(sendMessage).toHaveBeenCalledWith('55119999@s.whatsapp.net', {
      image: mediaBuffer,
      mimetype: 'image/jpeg',
      caption: 'Legenda alterada',
      edit: {
        remoteJid: '55119999@s.whatsapp.net',
        fromMe: true,
        id: 'provider-image-1',
      },
    });
    expect(sendMessage).toHaveBeenCalledWith('55119999@s.whatsapp.net', {
      video: mediaBuffer,
      mimetype: 'video/mp4',
      caption: 'Vídeo editado',
      seconds: 5,
      edit: {
        remoteJid: '55119999@s.whatsapp.net',
        fromMe: true,
        id: 'provider-video-1',
      },
    });
    expect(sendMessage).toHaveBeenCalledWith('55119999@s.whatsapp.net', {
      document: mediaBuffer,
      mimetype: 'application/pdf',
      fileName: 'documento.pdf',
      caption: 'Documento editado',
      edit: {
        remoteJid: '55119999@s.whatsapp.net',
        fromMe: true,
        id: 'provider-document-1',
      },
    });
    expect(sendMessage).toHaveBeenCalledWith('55119999@s.whatsapp.net', {
      delete: {
        remoteJid: '55119999@s.whatsapp.net',
        fromMe: true,
        id: 'provider-message-1',
      },
    });
    expect(sendMessage).toHaveBeenCalledWith('55119999@s.whatsapp.net', {
      react: {
        text: '❤️',
        key: {
          remoteJid: '55119999@s.whatsapp.net',
          fromMe: false,
          id: 'inbound-message-1',
        },
      },
    });
  });
});
