import { describe, expect, it, vi } from 'vitest';
import { FakeChannelProvider } from './fake-provider.js';
import { createChannelProvider } from './provider.js';

describe('FakeChannelProvider', () => {
  it('emits a QR code and the connection states in order', async () => {
    const provider = new FakeChannelProvider();
    const events: string[] = [];
    provider.on('qr', () => events.push('qr'));
    provider.on('connection', (state) => events.push(state));

    await provider.connect();

    expect(events).toEqual(['qr', 'connecting', 'connected']);
    expect(provider.getStatus()).toBe('connected');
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
    expect(provider.sentMessages).toHaveLength(1);
  });

  it('emits simulated inbound messages and status updates', () => {
    const provider = new FakeChannelProvider();
    const message = {
      providerMessageId: 'inbound-1',
      from: '55119999',
      to: '55118888',
      content: { type: 'text' as const, text: 'Oi' },
      timestamp: new Date('2026-01-01T00:00:00Z'),
    };
    const status = {
      providerMessageId: 'outbound-1',
      status: 'delivered' as const,
      timestamp: new Date('2026-01-01T00:00:00Z'),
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

  it('rejects the unimplemented Baileys provider', () => {
    expect(() => createChannelProvider('baileys')).toThrow(
      'not implemented yet',
    );
  });
});
