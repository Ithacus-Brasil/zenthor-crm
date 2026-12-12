import { Readable } from 'node:stream';
import type {
  ChannelEvents,
  ChannelProvider,
  ConnectionState,
  HistoryBatch,
  InboundMessage,
  OutboundContent,
  ProviderMediaRef,
  StatusUpdate,
} from './types.js';
import { TypedEmitter } from './typed-emitter.js';

function isIndividualChatJid(jid: string): boolean {
  return jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid');
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`;
  }
  if (typeof value === 'object' && value !== null) {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(object[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export type SentMessage = {
  to: string;
  content: OutboundContent;
  idempotencyKey: string;
  providerMessageId: string;
};

export class FakeChannelProvider implements ChannelProvider {
  readonly sentMessages: SentMessage[] = [];
  readonly readMessages: { to: string; providerMessageId: string }[] = [];
  private readonly events = new TypedEmitter<ChannelEvents>();
  private readonly messageIds = new Map<string, string>();
  private readonly downloadBuffers = new Map<string, Buffer>();
  private defaultDownloadBuffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  private connectionState: ConnectionState = 'disconnected';
  private connectTimer: NodeJS.Timeout | null = null;
  private registered: boolean;

  constructor(
    private readonly connectDelayMs = 5000,
    registered = false,
  ) {
    this.registered = registered;
  }

  async isRegistered() {
    return this.registered;
  }

  async connect() {
    if (this.connectionState === 'qr_pending') return;

    if (this.registered) {
      this.setConnectionState('connecting');
    } else {
      this.events.emit('qr', 'zenthor-fake-qr');
      this.setConnectionState('qr_pending');
    }
    this.connectTimer = setTimeout(() => {
      this.connectTimer = null;
      this.registered = true;
      this.setConnectionState('connected');
    }, this.connectDelayMs);
  }

  async disconnect(options?: { logout?: boolean }) {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
    if (options?.logout) this.registered = false;
    this.setConnectionState(options?.logout ? 'logged_out' : 'disconnected');
  }

  async sendMessage(
    to: string,
    content: OutboundContent,
    options: { idempotencyKey: string },
  ) {
    const existingId = this.messageIds.get(options.idempotencyKey);
    if (existingId) {
      return { providerMessageId: existingId };
    }

    const providerMessageId = `fake-${this.sentMessages.length + 1}`;
    this.messageIds.set(options.idempotencyKey, providerMessageId);
    this.sentMessages.push({
      to,
      content,
      idempotencyKey: options.idempotencyKey,
      providerMessageId,
    });

    return { providerMessageId };
  }

  async editMessage(_to: string, providerMessageId: string, newText: string) {
    const message = this.sentMessages.find(
      (item) => item.providerMessageId === providerMessageId,
    );
    if (message) {
      message.content = { type: 'text', text: newText };
    }
  }

  async sendPresence(to: string, state: 'composing' | 'paused') {
    this.events.emit('presence', { chatId: to, state });
  }

  async markRead(to: string, providerMessageIds: string[]) {
    for (const providerMessageId of providerMessageIds) {
      this.readMessages.push({ to, providerMessageId });
      this.events.emit('status-update', {
        providerMessageId,
        status: 'read',
      });
    }
  }

  async downloadMedia(ref: ProviderMediaRef) {
    const buffer =
      this.downloadBuffers.get(stableJson(ref)) ?? this.defaultDownloadBuffer;
    this.downloadBuffers.delete(stableJson(ref));
    return Readable.from(buffer.length > 0 ? [buffer] : []);
  }

  getStatus() {
    return this.connectionState;
  }

  getPhoneNumber() {
    return null;
  }

  on<K extends keyof ChannelEvents>(
    event: K,
    callback: (payload: ChannelEvents[K]) => void,
  ) {
    this.events.on(event, callback);
  }

  simulateInbound(message: InboundMessage) {
    this.events.emit('message', message);
  }

  simulateHistory(batch: HistoryBatch) {
    this.events.emit('history', {
      messages: batch.messages.filter((message) =>
        isIndividualChatJid(message.chatJid),
      ),
      contacts: batch.contacts.filter((contact) =>
        isIndividualChatJid(contact.jid),
      ),
      chats: batch.chats.filter((chat) => isIndividualChatJid(chat.jid)),
    });
  }

  setDownloadBuffer(buffer: Buffer, ref?: ProviderMediaRef) {
    if (ref) {
      this.downloadBuffers.set(stableJson(ref), buffer);
    } else {
      this.defaultDownloadBuffer = buffer;
    }
  }

  simulateStatus(update: StatusUpdate) {
    this.events.emit('status-update', update);
  }

  private setConnectionState(state: ConnectionState) {
    this.connectionState = state;
    this.events.emit('connection', state);
  }
}
