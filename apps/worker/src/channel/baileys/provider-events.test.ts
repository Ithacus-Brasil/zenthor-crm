import { proto, type WAMessage, type WASocket } from '@whiskeysockets/baileys';
import type { Logger } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import type { ChannelEvents } from '../types.js';
import { TypedEmitter } from '../typed-emitter.js';
import { attachBaileysInboundEvents } from './provider.js';

function fixture(id: string, message: Record<string, unknown>): WAMessage {
  return {
    key: {
      remoteJid: '5511991234567@s.whatsapp.net',
      fromMe: false,
      id,
    },
    messageTimestamp: 1_765_534_800,
    message,
  } as unknown as WAMessage;
}

function eventHarness(onInboundChat?: (chatId: string) => void) {
  const handlers = new Map<string, (payload: unknown) => void>();
  const socketEvents = {
    on: (event: string, callback: (payload: unknown) => void) => {
      handlers.set(event, callback);
    },
  } as unknown as WASocket['ev'];
  const events = new TypedEmitter<ChannelEvents>();
  const logger = { debug: vi.fn() };
  attachBaileysInboundEvents(
    socketEvents,
    events,
    logger as unknown as Pick<Logger, 'debug'>,
    onInboundChat,
  );
  const emit = (event: string, payload: unknown) => {
    handlers.get(event)?.(payload);
  };
  return { emit, events, logger };
}

describe('Baileys inbound provider events', () => {
  it('normalizes notify and append upserts and debug-logs protocol messages', () => {
    const { emit, events, logger } = eventHarness();
    const messages: string[] = [];
    events.on('message', (message) => messages.push(message.providerMessageId));

    emit('messages.upsert', {
      type: 'notify',
      messages: [fixture('notify-1', { conversation: 'Oi' })],
    });
    emit('messages.upsert', {
      type: 'append',
      messages: [fixture('append-1', { conversation: 'Histórico' })],
    });
    emit('messages.upsert', {
      type: 'notify',
      messages: [fixture('protocol-1', { protocolMessage: { type: 0 } })],
    });

    expect(messages).toEqual(['notify-1', 'append-1']);
    expect(logger.debug).toHaveBeenCalledWith(
      { providerMessageId: 'protocol-1' },
      'Ignoring WhatsApp protocol message',
    );
  });

  it('subscribes to inbound chats and maps presence updates', () => {
    const onInboundChat = vi.fn();
    const { emit, events } = eventHarness(onInboundChat);
    const updates: unknown[] = [];
    events.on('presence', (update) => updates.push(update));

    emit('messages.upsert', {
      type: 'notify',
      messages: [fixture('inbound-1', { conversation: 'Oi' })],
    });
    emit('presence.update', {
      id: '5511991234567@s.whatsapp.net',
      presences: {
        '5511991234567@s.whatsapp.net': { lastKnownPresence: 'composing' },
      },
    });
    emit('presence.update', {
      id: '5511991234567@s.whatsapp.net',
      presences: {
        '5511991234567@s.whatsapp.net': { lastKnownPresence: 'available' },
      },
    });

    expect(onInboundChat).toHaveBeenCalledWith('5511991234567@s.whatsapp.net');
    expect(updates).toEqual([
      { chatId: '5511991234567@s.whatsapp.net', state: 'composing' },
      { chatId: '5511991234567@s.whatsapp.net', state: 'paused' },
    ]);
  });

  it('emits text and caption edits from protocol upserts', () => {
    const { emit, events } = eventHarness();
    const edits: unknown[] = [];
    events.on('message-edit', (edit) => edits.push(edit));

    emit('messages.upsert', {
      type: 'notify',
      messages: [
        fixture('edit-text', {
          protocolMessage: {
            type: proto.Message.ProtocolMessage.Type.MESSAGE_EDIT,
            key: { id: 'target-text', fromMe: false },
            editedMessage: { conversation: 'Texto editado' },
          },
        }),
        fixture('edit-caption', {
          protocolMessage: {
            type: proto.Message.ProtocolMessage.Type.MESSAGE_EDIT,
            key: { id: 'target-image', fromMe: true },
            editedMessage: { imageMessage: { caption: 'Legenda editada' } },
          },
        }),
      ],
    });

    expect(edits).toEqual([
      {
        providerMessageId: 'target-text',
        chatJid: '5511991234567@s.whatsapp.net',
        phoneE164: '+5511991234567',
        fromMe: false,
        body: 'Texto editado',
        caption: null,
      },
      {
        providerMessageId: 'target-image',
        chatJid: '5511991234567@s.whatsapp.net',
        phoneE164: '+5511991234567',
        fromMe: false,
        body: null,
        caption: 'Legenda editada',
      },
    ]);
  });

  it('emits revoke protocol upserts with the revoked message key', () => {
    const { emit, events } = eventHarness();
    const revokes: unknown[] = [];
    events.on('message-revoke', (revoke) => revokes.push(revoke));

    emit('messages.upsert', {
      type: 'notify',
      messages: [
        fixture('revoke-1', {
          protocolMessage: {
            type: proto.Message.ProtocolMessage.Type.REVOKE,
            key: { id: 'target-message', fromMe: true },
          },
        }),
      ],
    });

    expect(revokes).toEqual([
      {
        providerMessageId: 'target-message',
        chatJid: '5511991234567@s.whatsapp.net',
        phoneE164: '+5511991234567',
        fromMe: false,
      },
    ]);
  });

  it('normalizes messaging history into a provider history batch', () => {
    const { emit, events } = eventHarness();
    const histories: unknown[] = [];
    events.on('history', (batch) => histories.push(batch));

    emit('messaging-history.set', {
      chats: [{ id: '5511991234567@s.whatsapp.net', unreadCount: 2 }],
      contacts: [
        {
          id: '5511991234567@s.whatsapp.net',
          name: 'Contato salvo',
        },
      ],
      messages: [fixture('history-1', { conversation: 'Antiga' })],
      syncType: 0,
      isLatest: true,
      progress: 20,
    });

    expect(histories).toEqual([
      {
        messages: [
          expect.objectContaining({
            providerMessageId: 'history-1',
            body: 'Antiga',
          }),
        ],
        contacts: [
          {
            jid: '5511991234567@s.whatsapp.net',
            name: 'Contato salvo',
          },
        ],
        chats: [{ jid: '5511991234567@s.whatsapp.net', unreadCount: 2 }],
        progress: 20,
      },
    ]);
  });

  it('emits message status updates and own-message receipts only', () => {
    const { emit, events } = eventHarness();
    const updates: { providerMessageId: string; status: string }[] = [];
    events.on('status-update', (update) => updates.push(update));

    emit('messages.update', [
      { key: { fromMe: true, id: 'sent-1' }, update: { status: 2 } },
      { key: { fromMe: true, id: 'error-1' }, update: { status: 0 } },
      { key: { fromMe: false, id: 'ignored-1' }, update: { status: 4 } },
      { key: { fromMe: true, id: 'ignored-2' }, update: { status: 1 } },
    ]);
    emit('message-receipt.update', [
      {
        key: { fromMe: true, id: 'delivered-1' },
        receipt: { receiptTimestamp: 1 },
      },
      { key: { fromMe: true, id: 'read-1' }, receipt: { readTimestamp: 1 } },
      {
        key: { fromMe: false, id: 'ignored-3' },
        receipt: { receiptTimestamp: 1 },
      },
    ]);

    expect(updates).toEqual([
      { providerMessageId: 'sent-1', status: 'sent' },
      { providerMessageId: 'error-1', status: 'error' },
      { providerMessageId: 'delivered-1', status: 'delivered' },
      { providerMessageId: 'read-1', status: 'read' },
    ]);
  });
});
