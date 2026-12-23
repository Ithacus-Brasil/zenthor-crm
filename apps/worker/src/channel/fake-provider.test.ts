import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeChannelProvider } from './fake-provider.js';
import type { HistoryBatch, InboundMessage } from './types.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('FakeChannelProvider', () => {
  it('emits a QR code before connecting after the configured delay', async () => {
    vi.useFakeTimers();
    const provider = new FakeChannelProvider(5000);
    const events: string[] = [];
    provider.on('qr', () => events.push('qr'));
    provider.on('connection', (state) => events.push(state));

    expect(await provider.isRegistered()).toBe(false);
    await provider.connect();

    expect(events).toEqual(['qr', 'qr_pending']);
    expect(provider.getStatus()).toBe('qr_pending');

    await vi.advanceTimersByTimeAsync(5000);

    expect(events).toEqual(['qr', 'qr_pending', 'connecting']);
    expect(provider.getStatus()).toBe('connecting');

    await vi.advanceTimersByTimeAsync(5000);

    expect(events).toEqual(['qr', 'qr_pending', 'connecting', 'connected']);
    expect(provider.getStatus()).toBe('connected');
    expect(await provider.isRegistered()).toBe(true);
    vi.useRealTimers();
  });

  it('returns a stable id and records only one message per idempotency key', async () => {
    const provider = new FakeChannelProvider();
    const content = { type: 'text' as const, text: 'Olá' };

    const first = await provider.sendMessage('55119999', content, {
      idempotencyKey: 'same-key',
    });
    const retry = await provider.sendMessage('55119999', content, {
      idempotencyKey: 'same-key',
    });

    expect(retry).toEqual(first);
    expect(first.providerMessageId).toBe('same-key');
    expect(provider.sentMessages).toHaveLength(1);
  });

  it('can fail controlled sends and records presence updates', async () => {
    const provider = new FakeChannelProvider();
    const content = { type: 'text' as const, text: 'Olá' };
    provider.failNextSends(1);

    await expect(
      provider.sendMessage('55119999', content, {
        idempotencyKey: 'retry-key',
      }),
    ).rejects.toThrow('fake send failure');

    await provider.sendMessage('55119999', content, {
      idempotencyKey: 'retry-key',
    });
    await provider.sendPresence('55119999', 'composing');

    expect(provider.sentMessages).toHaveLength(1);
    expect(provider.presenceUpdates).toEqual([
      { chatId: '55119999', state: 'composing' },
    ]);
  });

  it('emits simulated inbound messages and status updates', () => {
    const provider = new FakeChannelProvider();
    const message: InboundMessage = {
      providerMessageId: 'inbound-1',
      chatJid: '55119999@s.whatsapp.net',
      phoneE164: '+55119999',
      fromMe: false,
      timestamp: new Date('2026-01-01T00:00:00Z'),
      pushName: 'Contato',
      type: 'text',
      body: 'Oi',
      caption: null,
      quotedProviderMessageId: null,
      reactionTargetId: null,
      adReferral: null,
    };
    const status = {
      providerMessageId: 'outbound-1',
      status: 'delivered' as const,
    };
    const onMessage = vi.fn();
    const onStatus = vi.fn();

    provider.on('message', onMessage);
    provider.on('status-update', onStatus);
    provider.simulateInbound(message);
    provider.simulateStatus(status);

    expect(onMessage).toHaveBeenCalledWith(message);
    expect(onStatus).toHaveBeenCalledWith(status);
  });

  it('records provider message edits', async () => {
    const provider = new FakeChannelProvider(0, true);

    await provider.sendMessage(
      '5511991234567@s.whatsapp.net',
      { type: 'text', text: 'Original' },
      { idempotencyKey: 'provider-edit-1' },
    );
    await provider.editMessage(
      '5511991234567@s.whatsapp.net',
      'provider-edit-1',
      { type: 'text', body: 'Atualizada' },
    );

    expect(provider.editedMessages).toEqual([
      {
        to: '5511991234567@s.whatsapp.net',
        providerMessageId: 'provider-edit-1',
        edit: { type: 'text', body: 'Atualizada' },
      },
    ]);
    expect(provider.sentMessages[0]?.content).toEqual({
      type: 'text',
      text: 'Atualizada',
    });
  });

  it('records media caption edits, revocations, and reactions', async () => {
    const provider = new FakeChannelProvider(0, true);
    const mediaBuffer = Buffer.from('image');
    await provider.sendMessage(
      '5511991234567@s.whatsapp.net',
      {
        type: 'image',
        media: { buffer: mediaBuffer, mimeType: 'image/jpeg' },
        caption: 'Original',
      },
      { idempotencyKey: 'provider-caption-1' },
    );

    await provider.editMessage(
      '5511991234567@s.whatsapp.net',
      'provider-caption-1',
      {
        type: 'image',
        caption: 'Atualizada',
        buffer: mediaBuffer,
        mimeType: 'image/jpeg',
      },
    );
    await provider.deleteMessage(
      '5511991234567@s.whatsapp.net',
      'provider-caption-1',
    );
    await provider.sendReaction(
      '5511991234567@s.whatsapp.net',
      { fromMe: true, id: 'provider-caption-1' },
      '👍',
    );

    expect(provider.editedMessages[0]?.edit).toEqual({
      type: 'image',
      caption: 'Atualizada',
      buffer: mediaBuffer,
      mimeType: 'image/jpeg',
    });
    expect(provider.sentMessages[0]?.content).toMatchObject({
      type: 'image',
      caption: 'Atualizada',
    });
    expect(provider.deletedMessages).toEqual([
      {
        to: '5511991234567@s.whatsapp.net',
        providerMessageId: 'provider-caption-1',
      },
    ]);
    expect(provider.reactions).toEqual([
      {
        to: '5511991234567@s.whatsapp.net',
        target: { fromMe: true, id: 'provider-caption-1' },
        emoji: '👍',
      },
    ]);
  });

  it('emits simulated history batches', () => {
    const provider = new FakeChannelProvider();
    const batch: HistoryBatch = {
      messages: [],
      contacts: [{ jid: '55119999@s.whatsapp.net', name: 'Contato' }],
      chats: [{ jid: '55119999@s.whatsapp.net', unreadCount: 2 }],
      progress: 38,
    };
    const onHistory = vi.fn();

    provider.on('history', onHistory);
    provider.simulateHistory(batch);

    expect(onHistory).toHaveBeenCalledWith(batch);
  });

  it('reports its configured account type', () => {
    const provider = new FakeChannelProvider();

    expect(provider.getAccountType()).toBeNull();
    provider.setAccountType('business');
    expect(provider.getAccountType()).toBe('business');
  });

  it('filters group chats from simulated history batches', () => {
    const provider = new FakeChannelProvider();
    const message = {
      providerMessageId: 'group-1',
      chatJid: '120363000000000000@g.us',
      phoneE164: null,
      fromMe: false,
      timestamp: new Date('2026-01-01T00:00:00Z'),
      pushName: null,
      type: 'text' as const,
      body: 'Group message',
      caption: null,
      quotedProviderMessageId: null,
      reactionTargetId: null,
      adReferral: null,
    };
    const batch: HistoryBatch = {
      messages: [message],
      contacts: [
        { jid: '120363000000000000@g.us', name: 'Group' },
        { jid: '55119999@s.whatsapp.net', name: 'Contact' },
      ],
      chats: [
        { jid: '120363000000000000@g.us', unreadCount: 2 },
        { jid: '55119999@s.whatsapp.net', unreadCount: 1 },
      ],
    };
    const onHistory = vi.fn();

    provider.on('history', onHistory);
    provider.simulateHistory(batch);

    expect(onHistory).toHaveBeenCalledWith({
      messages: [],
      contacts: [{ jid: '55119999@s.whatsapp.net', name: 'Contact' }],
      chats: [{ jid: '55119999@s.whatsapp.net', unreadCount: 1 }],
    });
  });

  it('returns its configured download buffer', async () => {
    const provider = new FakeChannelProvider();
    const ref = { provider: 'fake' as const, id: 'media-1' };
    const expected = Buffer.from('fake media');
    provider.setDownloadBuffer(expected, ref);

    const stream = await provider.downloadMedia(ref);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));

    expect(Buffer.concat(chunks)).toEqual(expected);
  });

  it('records read receipts and emits presence and status events', async () => {
    const provider = new FakeChannelProvider();
    const presenceUpdates: { chatId: string; state: 'composing' | 'paused' }[] =
      [];
    const statusUpdates: {
      providerMessageId: string;
      status: string;
    }[] = [];
    provider.on('presence', (update) => presenceUpdates.push(update));
    provider.on('status-update', (update) => statusUpdates.push(update));

    await provider.sendPresence('55119999', 'composing');
    await provider.markRead('55119999', ['message-1']);

    expect(presenceUpdates).toEqual([
      { chatId: '55119999', state: 'composing' },
    ]);
    expect(provider.readMessages).toEqual([
      { to: '55119999', providerMessageId: 'message-1' },
    ]);
    expect(statusUpdates).toHaveLength(1);
    expect(statusUpdates[0]).toMatchObject({
      providerMessageId: 'message-1',
      status: 'read',
    });
  });

  it('cancels the pending fake connection when disconnected', async () => {
    vi.useFakeTimers();
    const provider = new FakeChannelProvider(5000);

    await provider.connect();
    await provider.disconnect();
    await vi.advanceTimersByTimeAsync(5000);

    expect(provider.getStatus()).toBe('disconnected');
    expect(await provider.isRegistered()).toBe(false);
    vi.useRealTimers();
  });
});
